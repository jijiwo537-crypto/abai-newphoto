import Foundation
import Metal

/// 原生光學效果：柔焦（soft）、光暈（fringe／halo）、漏光（leak）、模糊（blur）、彩色雜訊＋暈影（simple）。
///
/// 每一步的數學照網頁 utils/halationLayer.ts 的 GPU（presentation）路線：
///   照片 → 面積平均縮成長邊 ≤800 的工作複本 → 亮部種子 → 四次（橫直橫直）方框模糊，每次取整成 8 位元
///   → 圖層（光暈：只染在暗部旁邊；柔焦：亮部顏色或指定色，預乘）→ 放大回原尺寸跟照片合成（screen 或依強度混合）
/// 網頁同時開兩種以上時走 CPU 畫布，順序是 雜訊 → 模糊 → 柔焦 → 漏光 → 光暈 → 暈影；原生一律走 GPU、照這個順序串。
/// 座標一律照 WebGL（原點在左下，見 glUv），貼圖第 0 列在上。
final class ABAIOptics {
    static let shared = ABAIOptics()
    let device: MTLDevice?
    private let queue: MTLCommandQueue?
    private var pipes: [String: MTLComputePipelineState] = [:]
    private var linear: MTLSamplerState?, nearest: MTLSamplerState?, repeatLinear: MTLSamplerState?
    private(set) var setupError: String?

    static let source = """
    #include <metal_stdlib>
    #pragma METAL fp contract(off)
    using namespace metal;
    static float2 glUv(float2 p) { return float2(p.x, 1.0 - p.y); }
    static float2 vuv(uint2 gid, uint w, uint h) { return float2((float(gid.x) + .5) / float(w), 1. - (float(gid.y) + .5) / float(h)); }
    #define G(t, s, p) t.sample(s, glUv(p))
    #define GUARD if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return; float2 uv = vuv(gid, dst.get_width(), dst.get_height());
    #define OUT texture2d<float, access::write> dst [[texture(7)]], uint2 gid [[thread_position_in_grid]]

    /* 面積平均縮圖（sampleFromBase）：每個來源像素依蓋到輸出像素的比例貢獻 */
    kernel void down(texture2d<float> src [[texture(0)]], sampler nsm [[sampler(1)]], constant float4& sz [[buffer(0)]], OUT) {
      GUARD
      float2 srcSize = sz.xy, dstSize = sz.zw;
      float2 o = floor(float2(gid.x, dst.get_height() - 1 - gid.y)), r = srcSize / dstSize, a = o * r, b = (o + 1.) * r;
      float4 sum = 0.; float total = 0.;
      for (int j = 0; j < 16; j++) { float y = floor(a.y) + float(j); if (y >= b.y) break; float wy = min(y + 1., b.y) - max(y, a.y);
        for (int i = 0; i < 16; i++) { float x = floor(a.x) + float(i); if (x >= b.x) break; float wt = (min(x + 1., b.x) - max(x, a.x)) * wy;
          sum += G(src, nsm, (float2(x, y) + .5) / srcSize) * wt; total += wt; } }
      dst.write(sum / total, gid);
    }
    /* 分塊匯出：在同一個全圖取樣網格下，讀入這一批縮圖列需要的來源列。 */
    kernel void tiledDown(texture2d<float, access::read> src [[texture(0)]],
                          constant float4& sz [[buffer(0)]], constant uint2& rows [[buffer(1)]], OUT) {
      GUARD
      uint dstY = gid.y + rows.y;
      float2 o = float2(gid.x, uint(sz.w) - 1 - dstY), r = sz.xy / sz.zw, a = o * r, b = (o + 1.) * r;
      float4 sum = 0.; float total = 0.;
      for (int j = 0; j < 16; j++) {
        float y = floor(a.y) + float(j); if (y >= b.y) break;
        float wy = min(y + 1., b.y) - max(y, a.y);
        for (int i = 0; i < 16; i++) {
          float x = floor(a.x) + float(i); if (x >= b.x) break;
          float wt = (min(x + 1., b.x) - max(x, a.x)) * wy;
          uint row = uint(sz.y) - 1 - min(uint(y), uint(sz.y) - 1);
          uint col = min(uint(x), uint(sz.x) - 1);
          sum += src.read(uint2(col, clamp(int(row) - int(rows.x), 0, int(src.get_height()) - 1))) * wt;
          total += wt;
        }
      }
      dst.write(sum / total, gid);
    }
    kernel void tiledBlurMix(texture2d<float, access::read> base [[texture(0)]], texture2d<float> lay [[texture(1)]],
                             sampler sm [[sampler(0)]], constant float4& params [[buffer(0)]], OUT) {
      GUARD
      float2 pos = (float2(gid) + float2(.5, .5 + params.x)) / float2(dst.get_width(), params.y);
      float4 b = base.read(gid), l = lay.sample(sm, pos);
      bool screen = params.w >= 2.0, keepAlpha = fract(params.w * .5) > .25;
      // 照片沒有透明：透明度讀成 0（iPhone 上懷疑是這個讓整張變黑）一律當成不透明
      if (keepAlpha && b.a <= 0.0) { b.a = 1.0; l.a = 1.0; }
      float4 result = screen ? float4(b.rgb + (1.0 - b.rgb) * l.rgb * params.z, b.a) : mix(b, l, params.z);
      dst.write(float4(keepAlpha ? min(result.rgb, float3(result.a)) : result.rgb, keepAlpha ? result.a : 1.), gid);
    }
    kernel void tiledPoint(texture2d<float, access::read> base [[texture(0)]], texture2d<float> noise [[texture(1)]],
                           sampler sm [[sampler(2)]], constant float *u [[buffer(0)]], OUT) {
      GUARD
      float2 size = float2(u[0], u[1]);
      float2 pixel = float2(gid) + float2(.5, .5 + u[2]);
      float4 c = base.read(gid);
      if (u[5] > .5f && c.a <= 0.0f) c.a = 1.0f;   // 同上：透明度 0 當成不透明
      float a = u[5] > .5f ? c.a : 1.0f;
      float3 b = u[5] > .5f ? c.rgb / max(c.a, .00001f) : c.rgb;
      float amount = u[4], longest = max(size.x, size.y);
      if (u[3] < .5f) {
        float3 n = noise.sample(sm, fract(pixel / (longest / 1080.0f * 512.0f))).rgb;
        float3 overlay = mix(2.0f * b * n, 1.0f - 2.0f * (1.0f - b) * (1.0f - n), step(float3(.5), b));
        b = mix(b, overlay, amount * .63f);
      } else if (u[3] < 1.5f) {
        float radial = clamp((length(pixel - size * .5f) - size.x / 3.0f) / (longest - size.x / 3.0f), 0.0f, 1.0f);
        b *= 1.0f - radial * min(1.0f, amount * .8f);
      } else {
        float2 direction = float2(u[6], u[7]);
        float3 color = float3(u[8], u[9], u[10]);
        float strength = clamp(dot(pixel - size * .5f, direction) / (longest * 1.5f), 0.0f, 1.0f) * amount;
        b += (1.0f - b) * color * strength;
      }
      dst.write(float4(b * a, a), gid);
    }
    kernel void histogramInput(texture2d<float, access::read> src [[texture(0)]], OUT) {
      GUARD
      dst.write(src.read(gid), gid);
    }
    kernel void softSeed(texture2d<float> src [[texture(0)]], sampler sm [[sampler(0)]], constant float2& ct [[buffer(0)]], OUT) {
      GUARD
      float3 c = G(src, sm, uv).rgb; float bin = floor(dot(c, float3(.299, .587, .114)) * 255. + .5);
      float a = bin > ct.x ? 1. : bin == ct.x ? ct.y : 0.;
      dst.write(float4(c, a), gid);
    }
    kernel void haloSeed(texture2d<float> src [[texture(0)]], sampler sm [[sampler(0)]], OUT) {
      GUARD
      float l = dot(G(src, sm, uv).rgb, float3(.299, .587, .114)); float a = pow(max(0., (l - 160. / 255.) / (95. / 255.)), 1.5);
      dst.write(float4(0., 0., 0., floor(a * 255. + .5) / 255.), gid);
    }
    /* 方框模糊：線性取樣剛好落在兩個像素中間＝兩者平均，所以一次讀兩個（跟網頁 softBlur 一樣） */
    kernel void softBlur(texture2d<float> src [[texture(0)]], sampler sm [[sampler(0)]], constant float3& sr [[buffer(0)]], OUT) {
      GUARD
      float2 step = sr.xy; float radius = sr.z;
      float4 sum = G(src, sm, uv);
      for (int k = 0; k < 30; k++) { float i = float(2 * k) + 1.; if (i > radius) break;
        if (i + 1. <= radius) sum += 2. * (G(src, sm, uv + (i + .5) * step) + G(src, sm, uv - (i + .5) * step));
        else sum += G(src, sm, uv + i * step) + G(src, sm, uv - i * step); }
      dst.write(floor(sum * 255. / (radius * 2. + 1.) + .5) / 255., gid);
    }
    struct LayerU { float3 color; float amount; float falloff; float soft; float premultiply; };
    kernel void layer(texture2d<float> src [[texture(0)]], texture2d<float> mask [[texture(1)]], sampler nsm [[sampler(1)]], constant LayerU& u [[buffer(0)]], OUT) {
      GUARD
      if (u.soft > .5) { float4 c = G(src, nsm, uv); float3 rgb = u.color.x < 0. ? c.rgb : u.color / 255.; dst.write(float4(rgb * (u.premultiply > .5 ? c.a : 1.), c.a), gid); return; }
      float a = G(mask, nsm, uv).a;
      float darkness = 1. - dot(G(src, nsm, uv).rgb, float3(.299, .587, .114));
      float s = min(1., a * pow(max(0., darkness), u.falloff) * u.amount);
      dst.write(a > .005 && s > .001 ? float4(floor(u.color * s + .5) / 255., 1.) : float4(0.), gid);
    }
    kernel void composite(texture2d<float> base [[texture(0)]], texture2d<float> lay [[texture(1)]], sampler sm [[sampler(0)]], constant float2& sm2 [[buffer(0)]], OUT) {
      GUARD
      float3 b = G(base, sm, uv).rgb, l = G(lay, sm, uv).rgb; float strength = sm2.x;
      dst.write(float4(sm2.y > .5 ? mix(b, l, strength) : b + (1. - b) * l * strength, 1.), gid);
    }
    struct LeakU { float2 size; float2 direction; float3 color; float amount; };
    kernel void leak(texture2d<float> base [[texture(0)]], sampler sm [[sampler(0)]], constant LeakU& u [[buffer(0)]], OUT) {
      GUARD
      float3 b = G(base, sm, uv).rgb; float2 pixel = (float2(uv.x, 1. - uv.y) - .5) * u.size;
      float a = clamp(dot(pixel, u.direction) / (max(u.size.x, u.size.y) * 1.5), 0., 1.) * u.amount;
      dst.write(float4(b + (1. - b) * u.color * a, 1.), gid);
    }
    struct SimpleU { float2 size; float vignette; float grain; };
    kernel void simple(texture2d<float> base [[texture(0)]], texture2d<float> noise [[texture(1)]], sampler sm [[sampler(0)]], sampler rsm [[sampler(2)]], constant SimpleU& u [[buffer(0)]], OUT) {
      GUARD
      float3 b = G(base, sm, uv).rgb; float2 pixel = float2(uv.x, 1. - uv.y) * u.size;
      /* 噪點圖樣以 1080 長邊為基準鋪成 512 一格（網頁沒有整張噪點層時的那條） */
      float3 n = noise.sample(rsm, fract(pixel / (max(u.size.x, u.size.y) / 1080. * 512.))).rgb;
      float3 overlay = mix(2. * b * n, 1. - 2. * (1. - b) * (1. - n), step(float3(.5), b)); b = mix(b, overlay, u.grain * .63);
      float radial = clamp((length(pixel - u.size * .5) - u.size.x / 3.) / (max(u.size.x, u.size.y) - u.size.x / 3.), 0., 1.);
      b *= 1. - radial * min(1., u.vignette * .8);
      dst.write(float4(b, 1.), gid);
    }
    kernel void editorGrain(texture2d<float> base [[texture(0)]], texture2d<float> noise [[texture(1)]],
                            sampler sm [[sampler(0)]], sampler rsm [[sampler(2)]], constant float& amount [[buffer(0)]], OUT) {
      GUARD
      float4 pixel = G(base, sm, uv);
      float frequency = 1080. / (max(dst.get_width(), dst.get_height()) * 512.);
      float n = noise.sample(rsm, (float2(gid) + .5) * frequency).r;
      float3 overlay = select(2. * pixel.rgb * n, 1. - 2. * (1. - pixel.rgb) * (1. - n), pixel.rgb >= .5);
      dst.write(float4(mix(pixel.rgb, overlay, amount * .42), pixel.a), gid);
    }
    kernel void editorNoiseMask(texture2d<float> base [[texture(0)]], texture2d<float> noise [[texture(1)]],
                                sampler sm [[sampler(0)]], sampler rsm [[sampler(2)]], constant float& amount [[buffer(0)]], OUT) {
      GUARD
      float3 pixel = G(base, sm, uv).rgb;
      float luma = dot(pixel, float3(.299, .587, .114));
      float alpha = rint(255. * amount * .756 * (1. - luma * luma * luma)) / 255.;
      float frequency = 1080. / (max(dst.get_width(), dst.get_height()) * 1024.);
      float3 rgb = noise.sample(rsm, (float2(gid) + .5) * frequency).rgb;
      dst.write(float4(rgb * alpha, alpha), gid);
    }
    kernel void editorNoiseOver(texture2d<float> base [[texture(0)]], texture2d<float> mask [[texture(1)]], sampler sm [[sampler(0)]], OUT) {
      GUARD
      float4 pixel = G(base, sm, uv), overlay = G(mask, sm, uv);
      dst.write(overlay + pixel * (1. - overlay.a), gid);
    }
    """

    private init() {
        device = MTLCreateSystemDefaultDevice()
        queue = device?.makeCommandQueue()
        guard let d = device else { setupError = "沒有 Metal 裝置"; return }
        do {
            let opts = MTLCompileOptions()
            if #available(iOS 18.0, macOS 15.0, *) { opts.mathMode = .safe } else { opts.fastMathEnabled = false }
            let lib = try d.makeLibrary(source: ABAIOptics.source, options: opts)
            for n in ["down", "tiledDown", "tiledBlurMix", "tiledPoint", "histogramInput", "softSeed", "haloSeed", "softBlur", "layer", "composite", "leak", "simple", "editorGrain", "editorNoiseMask", "editorNoiseOver"] { pipes[n] = try d.makeComputePipelineState(function: lib.makeFunction(name: n)!) }
        } catch { setupError = "光學著色器：\(error)" }
        func samp(_ f: MTLSamplerMinMagFilter, _ a: MTLSamplerAddressMode) -> MTLSamplerState? {
            let sd = MTLSamplerDescriptor(); sd.minFilter = f; sd.magFilter = f; sd.sAddressMode = a; sd.tAddressMode = a
            return d.makeSamplerState(descriptor: sd)
        }
        linear = samp(.linear, .clampToEdge); nearest = samp(.nearest, .clampToEdge); repeatLinear = samp(.linear, .repeat)
    }
    var ready: Bool { setupError == nil && queue != nil }

    /// 彩色雜訊圖樣（512²）。網頁每次開 App 用亂數產生；原生用固定種子，同一張照片每次存出來都一樣
    lazy var noise: MTLTexture? = {
        var rng: UInt64 = 0x9E3779B97F4A7C15
        var px = [UInt8](repeating: 255, count: 512 * 512 * 4)
        for i in stride(from: 0, to: px.count, by: 4) { for c in 0..<3 { rng ^= rng << 13; rng ^= rng >> 7; rng ^= rng << 17; px[i + c] = UInt8(truncatingIfNeeded: rng >> 32) } }
        return makeShared(px, 512, 512)
    }()
    func makeShared(_ rgba: [UInt8], _ w: Int, _ h: Int) -> MTLTexture? {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        td.usage = .shaderRead; td.storageMode = .shared
        guard let t = device?.makeTexture(descriptor: td) else { return nil }
        rgba.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) }
        return t
    }
    private func tex(_ w: Int, _ h: Int) -> MTLTexture? {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        td.usage = [.shaderRead, .shaderWrite]; td.storageMode = .private
        return device?.makeTexture(descriptor: td)
    }

    static func hslToRgb(_ h: Double, _ s: Double, _ l: Double) -> (Double, Double, Double) {
        // 同 photoFx.hslToRgb：回傳 0…255 整數
        if s == 0 { let v = (l * 255).rounded(); return (v, v, v) }
        func hue(_ p: Double, _ q: Double, _ t0: Double) -> Double {
            var t = t0; if t < 0 { t += 1 }; if t > 1 { t -= 1 }
            if t < 1.0 / 6 { return p + (q - p) * 6 * t }; if t < 0.5 { return q }; if t < 2.0 / 3 { return p + (q - p) * (2.0 / 3 - t) * 6 }; return p
        }
        let q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
        return ((hue(p, q, h + 1.0 / 3) * 255).rounded(), (hue(p, q, h) * 255).rounded(), (hue(p, q, h - 1.0 / 3) * 255).rounded())
    }

    /// 拼圖原生照片層的整體特效（12/7 總計畫 P3 第四段）：網頁交來整張拼圖（已套整體顏色）的工作複本（長邊 ≤800，RGBA8、第 0 列在上），
    /// 這裡照 apply 同一套做出「光暈層」，不在這裡合成 —— 照片層每一格畫面把它放大到整張拼圖的位置、跟從原圖畫的照片合成（見 compositeOptics）。
    /// 光暈層只跟整張拼圖的內容有關，捏合、平移都不用重算。只接單一特效：soft（柔光）、fringeIntensity（光暈）、blur（朦朧）。
    /// 回傳 (光暈層, 強度, true＝依強度混合／false＝濾色)
    func sceneLayers(_ p: [String: Double], working px: [UInt8], _ mw: Int, _ mh: Int) -> [(MTLTexture, Float, Bool)]? {
        guard ready, mw > 0, mh > 0, px.count == mw * mh * 4, let q = queue, let cb = q.makeCommandBuffer(), let ws = makeShared(px, mw, mh) else { return nil }
        func run<T>(_ name: String, _ ins: [MTLTexture?], _ out: MTLTexture, _ v: T) {
            guard let pipe = pipes[name], let enc = cb.makeComputeCommandEncoder() else { return }
            enc.setComputePipelineState(pipe)
            for (i, t) in ins.enumerated() { enc.setTexture(t, index: i) }
            enc.setTexture(out, index: 7)
            enc.setSamplerState(linear, index: 0); enc.setSamplerState(nearest, index: 1); enc.setSamplerState(repeatLinear, index: 2)
            var padded = [UInt8](repeating: 0, count: MemoryLayout<T>.stride)
            withUnsafeBytes(of: v) { b in for (i, x) in b.enumerated() where i < padded.count { padded[i] = x } }
            padded.withUnsafeBytes { enc.setBytes($0.baseAddress!, length: $0.count, index: 0) }
            let tw = pipe.threadExecutionWidth, th = max(1, pipe.maxTotalThreadsPerThreadgroup / tw)
            enc.dispatchThreadgroups(MTLSize(width: (out.width + tw - 1) / tw, height: (out.height + th - 1) / th, depth: 1), threadsPerThreadgroup: MTLSize(width: tw, height: th, depth: 1))
            enc.endEncoding()
        }
        func blur4(_ start: MTLTexture, radius: Double, into last: MTLTexture? = nil) -> MTLTexture? {
            guard let a = tex(mw, mh), let b = tex(mw, mh) else { return nil }
            var s = start
            for i in 0..<4 {
                let target = i == 3 ? (last ?? (i % 2 == 0 ? a : b)) : (i % 2 == 0 ? a : b)
                run("softBlur", [s], target, SIMD4<Float>(i % 2 == 0 ? 1 / Float(mw) : 0, i % 2 == 0 ? 0 : 1 / Float(mh), Float(radius), 0))
                s = target
            }
            return s
        }
        /* apply 裡的 scale1080 × ratio：整張長邊 ≥800 時 ratio＝800／長邊，兩者相乘＝工作複本長邊／1080；不到 800 時 ratio＝1，一樣＝工作複本長邊／1080 */
        let k = Double(max(mw, mh)) / 1080
        struct L { var color: SIMD3<Float>; var amount: Float; var falloff: Float; var soft: Float; var premultiply: Float }
        var out: [(MTLTexture, Float, Bool)] = []
        let active = ["soft", "fringeIntensity", "blur"].filter { (p[$0] ?? 0) > 0 }
        guard active.count == 1 else { return nil }
        if let amount = p["blur"], amount > 0 {
            let radius = floor(amount / 6 * k * 1.5)
            guard let blurred = blur4(ws, radius: radius) else { return nil }
            out.append((blurred, Float(min(1, amount / 240 * 1.5)), true))
        }
        if let soft = p["soft"], soft > 0 {
            guard let seed = tex(mw, mh), let lay = tex(mw, mh) else { return nil }
            let sel = ABAIFx.highlightSelection(px, coverage: 100 - (p["softThreshold"] ?? 0))
            run("softSeed", [ws], seed, SIMD2<Float>(sel.0, sel.1))
            let radius = floor((p["softRadius"] ?? 100) / 100 * 80 * k)
            guard let b = radius >= 1 ? blur4(seed, radius: radius) : seed else { return nil }
            let sc = p["softColor"] ?? 0, col = ABAIOptics.hslToRgb(sc / 100, 1, 0.5)
            run("layer", [b, b], lay, L(color: SIMD3(sc > 0 ? Float(col.0) : -1, Float(col.1), Float(col.2)), amount: 0, falloff: 1, soft: 1, premultiply: 1))
            out.append((lay, Float(min(1, soft / 100 * (sc > 0 ? 3 : 1.5))), false))
        }
        if let fi = p["fringeIntensity"], fi > 0 {
            guard let seed = tex(mw, mh), let mask = tex(mw, mh), let lay = tex(mw, mh) else { return nil }
            run("haloSeed", [ws], seed, 0 as Float)
            let radius = floor(max(1, Double(mw) * 0.08 * 0.8553125 * (p["fringeSize"] ?? 10) / 100))
            guard blur4(seed, radius: radius, into: mask) != nil else { return nil }
            let col = ABAIOptics.hslToRgb((p["fringeHue"] ?? 8) / 360, 0.8, 0.35)
            run("layer", [ws, mask], lay, L(color: SIMD3(Float(col.0), Float(col.1), Float(col.2)), amount: Float(fi / 50 * 3), falloff: Float(1 + (100 - (p["fringeFeather"] ?? 100)) / 100 * 4), soft: 0, premultiply: 1))
            out.append((lay, 1, false))
        }
        cb.commit(); cb.waitUntilCompleted()
        return cb.status == .completed ? out : nil
    }

    /// p：網頁 PhotoFx 同名的參數（soft、softThreshold、softRadius、softColor、fringeIntensity、fringeSize、fringeFeather、fringeHue、
    /// leakOpacity、leakAngle、leakHue、blur、colorNoise、vignette）
    func apply(_ p: [String: Double], src: MTLTexture) -> MTLTexture? {
        guard ready, let q = queue, var cb = q.makeCommandBuffer() else { return nil }
        let w = src.width, h = src.height
        let ratio = min(1, 800 / Double(max(w, h))), mw = max(1, Int(Double(w) * ratio)), mh = max(1, Int(Double(h) * ratio))
        func run(_ name: String, _ ins: [MTLTexture?], _ out: MTLTexture, _ bytes: UnsafeRawBufferPointer?) {
            guard let pipe = pipes[name], let enc = cb.makeComputeCommandEncoder() else { return }
            enc.setComputePipelineState(pipe)
            for (i, t) in ins.enumerated() { enc.setTexture(t, index: i) }
            enc.setTexture(out, index: 7)
            enc.setSamplerState(linear, index: 0); enc.setSamplerState(nearest, index: 1); enc.setSamplerState(repeatLinear, index: 2)
            if let b = bytes { enc.setBytes(b.baseAddress!, length: b.count, index: 0) }
            let tw = pipe.threadExecutionWidth, th = max(1, pipe.maxTotalThreadsPerThreadgroup / tw)
            enc.dispatchThreadgroups(MTLSize(width: (out.width + tw - 1) / tw, height: (out.height + th - 1) / th, depth: 1), threadsPerThreadgroup: MTLSize(width: tw, height: th, depth: 1))
            enc.endEncoding()
        }
        func runV<T>(_ name: String, _ ins: [MTLTexture?], _ out: MTLTexture, _ v: T) {
            withUnsafeBytes(of: v) { bytes in
                if bytes.count == MemoryLayout<T>.stride {
                    run(name, ins, out, bytes)
                } else {
                    // Metal 驗證使用結構的 stride，包含 float3 等向量後面的對齊空間。
                    var padded = [UInt8](repeating: 0, count: MemoryLayout<T>.stride)
                    for (index, byte) in bytes.enumerated() { padded[index] = byte }
                    padded.withUnsafeBytes { run(name, ins, out, $0) }
                }
            }
        }
        var cur: MTLTexture = src
        func next() -> MTLTexture? { tex(w, h) }
        /// 從目前的照片做工作複本（面積平均縮圖）
        func work() -> MTLTexture? {
            guard let t = tex(mw, mh) else { return nil }
            runV("down", [cur], t, SIMD4<Float>(Float(w), Float(h), Float(mw), Float(mh)))
            return t
        }
        func blur4(_ start: MTLTexture, radius: Double, into last: MTLTexture? = nil) -> MTLTexture? {
            guard let a = tex(mw, mh), let b = tex(mw, mh) else { return nil }
            var s = start
            for i in 0..<4 {
                let target = i == 3 ? (last ?? (i % 2 == 0 ? a : b)) : (i % 2 == 0 ? a : b)
                runV("softBlur", [s], target, SIMD4<Float>(i % 2 == 0 ? 1 / Float(mw) : 0, i % 2 == 0 ? 0 : 1 / Float(mh), Float(radius), 0))
                s = target
            }
            return s
        }
        func composite(_ layer: MTLTexture, strength: Double, mix: Bool) -> Bool {
            guard let o = next() else { return false }
            runV("composite", [cur, layer], o, SIMD2<Float>(Float(min(1, strength)), mix ? 1 : 0)); cur = o; return true
        }
        let scale1080 = Double(max(w, h)) / 1080
        // 1. 彩色雜訊＋暈影（網頁 renderSimple：一次做完；CPU 順序裡雜訊在最前、暈影在最後 —— 只有其中一個開著時兩者相同）
        let colorNoise = p["colorNoise"] ?? 0, vignette = p["vignette"] ?? 0
        if let grain = p["grain"], grain > 0 {
            guard let o = next(), let pattern = noiseOverride ?? noise else { return nil }
            runV("editorGrain", [cur, pattern], o, Float(grain / 100))
            cur = o
        }
        if colorNoise > 0, let o = next(), let n = noiseOverride ?? noise {
            struct S { var size: SIMD2<Float>; var vignette: Float; var grain: Float }
            runV("simple", [cur, n], o, S(size: SIMD2(Float(w), Float(h)), vignette: 0, grain: Float(colorNoise / 100))); cur = o
        }
        if let amount = p["colorNoise2"], amount > 0 {
            guard let layer = tex(mw, mh), let o = next(), let pattern = noiseOverride ?? noise else { return nil }
            runV("editorNoiseMask", [cur, pattern], layer, Float(amount / 100))
            run("editorNoiseOver", [cur, layer], o, nil)
            cur = o
        }
        // 2. 模糊
        if let amount = p["blur"], amount > 0 {
            guard let ws = work() else { return nil }
            let radius = floor(amount / 6 * scale1080 * ratio * 1.5)
            guard let blurred = blur4(ws, radius: radius), composite(blurred, strength: amount / 240 * 1.5, mix: true) else { return nil }
        }
        // 3. 柔焦
        if let soft = p["soft"], soft > 0 {
            /* 亮部門檻＝工作複本亮度的百分位數（網頁用 GPU 直方圖算同一件事）：先把工作複本做好、讀回來算 */
            let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: mw, height: mh, mipmapped: false)
            td.usage = [.shaderRead, .shaderWrite]; td.storageMode = .shared
            guard let ws = device?.makeTexture(descriptor: td), let seed = tex(mw, mh) else { return nil }
            runV("down", [cur], ws, SIMD4<Float>(Float(w), Float(h), Float(mw), Float(mh)))
            cb.commit(); cb.waitUntilCompleted()
            guard cb.status == .completed, let nb = q.makeCommandBuffer() else { return nil }
            cb = nb
            var px = [UInt8](repeating: 0, count: mw * mh * 4)
            px.withUnsafeMutableBytes { ws.getBytes($0.baseAddress!, bytesPerRow: mw * 4, from: MTLRegionMake2D(0, 0, mw, mh), mipmapLevel: 0) }
            let sel = ABAIFx.highlightSelection(px, coverage: 100 - (p["softThreshold"] ?? 0))
            runV("softSeed", [ws], seed, SIMD2<Float>(sel.0, sel.1))
            let radius = floor((p["softRadius"] ?? 100) / 100 * 80 * scale1080 * ratio)
            let blurred = radius >= 1 ? blur4(seed, radius: radius) : seed
            guard let b = blurred, let lay = tex(mw, mh) else { return nil }
            let sc = p["softColor"] ?? 0, col = ABAIOptics.hslToRgb(sc / 100, 1, 0.5)
            struct L { var color: SIMD3<Float>; var amount: Float; var falloff: Float; var soft: Float; var premultiply: Float }
            runV("layer", [b, b], lay, L(color: SIMD3(sc > 0 ? Float(col.0) : -1, Float(col.1), Float(col.2)), amount: 0, falloff: 1, soft: 1, premultiply: 1))
            guard composite(lay, strength: soft / 100 * (sc > 0 ? 3 : 1.5), mix: false) else { return nil }
        }
        // 4. 漏光
        if let op = p["leakOpacity"], op > 0, let o = next() {
            let angle = ((p["leakAngle"] ?? 45) - 180) * .pi / 180, col = ABAIOptics.hslToRgb((p["leakHue"] ?? 15) / 360, 1, 0.5)
            struct K { var size: SIMD2<Float>; var direction: SIMD2<Float>; var color: SIMD3<Float>; var amount: Float }
            runV("leak", [cur], o, K(size: SIMD2(Float(w), Float(h)), direction: SIMD2(Float(cos(angle)), Float(sin(angle))), color: SIMD3(Float(col.0 / 255), Float(col.1 / 255), Float(col.2 / 255)), amount: Float(op / 100)))
            cur = o
        }
        // 5. 光暈
        if let fi = p["fringeIntensity"], fi > 0 {
            guard let ws = work(), let seed = tex(mw, mh), let mask = tex(mw, mh), let lay = tex(mw, mh) else { return nil }
            runV("haloSeed", [ws], seed, 0 as Float)
            let radius = floor(max(1, Double(mw) * 0.08 * 0.8553125 * (p["fringeSize"] ?? 10) / 100))
            guard blur4(seed, radius: radius, into: mask) != nil else { return nil }
            let col = ABAIOptics.hslToRgb((p["fringeHue"] ?? 8) / 360, 0.8, 0.35)
            struct L { var color: SIMD3<Float>; var amount: Float; var falloff: Float; var soft: Float; var premultiply: Float }
            runV("layer", [ws, mask], lay, L(color: SIMD3(Float(col.0), Float(col.1), Float(col.2)), amount: Float(fi / 50 * 3), falloff: Float(1 + (100 - (p["fringeFeather"] ?? 100)) / 100 * 4), soft: 0, premultiply: 1))
            guard composite(lay, strength: 1, mix: false) else { return nil }
        }
        // 6. 暈影
        if vignette > 0, let o = next(), let n = noise {
            struct S { var size: SIMD2<Float>; var vignette: Float; var grain: Float }
            runV("simple", [cur, n], o, S(size: SIMD2(Float(w), Float(h)), vignette: Float(vignette / 100), grain: 0)); cur = o
        }
        cb.commit(); cb.waitUntilCompleted()
        return cb.status == .completed && cur !== src ? cur : nil
    }
    enum TiledEffectError: Error { case render }

    enum TiledEffect {
        case blur(amount: Double)
        case soft(amount: Double, threshold: Double, radius: Double, hue: Double)
        case halo(amount: Double, size: Double, feather: Double, hue: Double)

        case grain(amount: Double)
        case leak(amount: Double, angle: Double, hue: Double)
        case vignette(amount: Double)

        var needsProxy: Bool {
            switch self {
            case .blur, .soft, .halo: return true
            default: return false
            }
        }

        var values: [Double] {
            switch self {
            case .blur(let amount): return [amount]
            case .soft(let amount, let threshold, let radius, let hue): return [amount, threshold, radius, hue]
            case .halo(let amount, let size, let feather, let hue): return [amount, size, feather, hue]
            case .grain(let amount), .vignette(let amount): return [amount]
            case .leak(let amount, let angle, let hue): return [amount, angle, hue]
            }
        }
    }

    /// 模糊、柔焦、光暈先產生全圖共用的工作縮圖，再逐條混合。
    /// read 的列序從上到下；同一列可能被讀取兩次。輸出以相同列序交給 write。
    func tiledEffect(width: Int, height: Int, effect: TiledEffect, format: MTLPixelFormat,
                      stripPixels: Int = 524_288, read: (Int, Int, Int) throws -> Data,
                      write: (Int, Int, Data) throws -> Void) throws {
        let half = format == .rgba16Float
        let failure = TiledEffectError.render
        guard let device, let queue, let nearest, let linear, let repeatLinear, effect.values.allSatisfy({ $0.isFinite }),
              (1...16384).contains(width), (1...16384).contains(height),
              [.rgba8Unorm, .rgba16Float].contains(format), (width...2_097_152).contains(stripPixels) else { throw failure }
        let bytesPerRow = width * (half ? 8 : 4)
        let longest = max(width, height)
        let ratio = min(1, 800 / Double(longest))
        let pw = max(1, Int(Double(width) * ratio)), ph = max(1, Int(Double(height) * ratio))
        let scale1080 = Double(longest) / 1080
        func texture(_ w: Int, _ h: Int, _ pixelFormat: MTLPixelFormat? = nil) throws -> MTLTexture {
            let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: pixelFormat ?? format, width: w, height: h, mipmapped: false)
            desc.storageMode = .shared
            desc.usage = [.shaderRead, .shaderWrite]
            guard let t = device.makeTexture(descriptor: desc) else { throw failure }
            return t
        }
        func pass(_ name: String, _ command: MTLCommandBuffer, _ input: [MTLTexture], _ output: MTLTexture,
                  _ params: [Float], rows: SIMD2<UInt32>? = nil) throws {
            guard let pipe = pipes[name], let encoder = command.makeComputeCommandEncoder() else { throw failure }
            encoder.setComputePipelineState(pipe)
            for (i, t) in input.enumerated() { encoder.setTexture(t, index: i) }
            encoder.setTexture(output, index: 7)
            encoder.setSamplerState(linear, index: 0)
            encoder.setSamplerState(nearest, index: 1)
            encoder.setSamplerState(repeatLinear, index: 2)
            params.withUnsafeBytes { bytes in
                if let p = bytes.baseAddress { encoder.setBytes(p, length: bytes.count, index: 0) }
            }
            if var rows { encoder.setBytes(&rows, length: MemoryLayout.size(ofValue: rows), index: 1) }
            let tx = pipe.threadExecutionWidth, ty = min(8, pipe.maxTotalThreadsPerThreadgroup / tx)
            encoder.dispatchThreads(MTLSize(width: output.width, height: output.height, depth: 1),
                                    threadsPerThreadgroup: MTLSize(width: tx, height: ty, depth: 1))
            encoder.endEncoding()
        }
        func finish(_ command: MTLCommandBuffer) throws {
            command.commit()
            command.waitUntilCompleted()
            if command.status != .completed { throw failure }
        }
        func upload(_ first: Int, _ rows: Int) throws -> MTLTexture {
            let rgba = try read(first, rows, bytesPerRow)
            guard rgba.count == bytesPerRow * rows else { throw failure }
            let image = try texture(width, rows)
            rgba.withUnsafeBytes {
                if let base = $0.baseAddress {
                    image.replace(region: MTLRegionMake2D(0, 0, width, rows), mipmapLevel: 0, withBytes: base, bytesPerRow: bytesPerRow)
                }
            }
            return image
        }

        func makeOverlay() throws -> (MTLTexture, Float, Bool) {
            let proxy = try texture(pw, ph)
            let sourcePerProxyRow = Double(height) / Double(ph)
            // 兩個額外來源列涵蓋浮點邊界；不把條帶邊緣當成整張照片的邊緣。
            let group = max(1, Int(Double(stripPixels / width) / sourcePerProxyRow) - 1)
            let global = [Float(width), Float(height), Float(pw), Float(ph)]
            for row in stride(from: 0, to: ph, by: group) {
                try autoreleasepool {
                    let count = min(group, ph - row)
                    let first = max(0, Int(floor(Double(row) * sourcePerProxyRow)) - 2)
                    let end = min(height, Int(ceil(Double(row + count) * sourcePerProxyRow)) + 2)
                    let src = try upload(first, end - first), dest = try texture(pw, count)
                    guard let command = queue.makeCommandBuffer() else { throw failure }
                    try pass("tiledDown", command, [src], dest, global, rows: SIMD2(UInt32(first), UInt32(row)))
                    guard let copy = command.makeBlitCommandEncoder() else { throw failure }
                    copy.copy(from: dest, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                              sourceSize: MTLSize(width: pw, height: count, depth: 1), to: proxy, destinationSlice: 0,
                              destinationLevel: 0, destinationOrigin: MTLOrigin(x: 0, y: row, z: 0))
                    copy.endEncoding()
                    try finish(command)
                }
            }

            func blurred(_ original: MTLTexture, radius: Double, command: MTLCommandBuffer) throws -> MTLTexture {
                let a = try texture(pw, ph), b = try texture(pw, ph)
                var now = original
                for i in 0..<4 {
                    let target = i.isMultiple(of: 2) ? a : b
                    try pass("softBlur", command, [now], target, [i.isMultiple(of: 2) ? 1 / Float(pw) : 0,
                                                                   i.isMultiple(of: 2) ? 0 : 1 / Float(ph), Float(radius), 0])
                    now = target
                }
                return now
            }
            guard let command = queue.makeCommandBuffer() else { throw failure }
            let overlay: MTLTexture, strength: Float, screen: Bool
            switch effect {
            case .blur(let amount):
                overlay = try blurred(proxy, radius: floor(amount / 6 * scale1080 * ratio * 1.5), command: command)
                strength = Float(min(1, amount / 240 * 1.5))
                screen = false
            case .soft(let amount, let threshold, let radius, let hue):
                let histogram: MTLTexture
                if half {
                    histogram = try texture(pw, ph, .rgba8Unorm)
                    guard let copy = queue.makeCommandBuffer() else { throw failure }
                    try pass("histogramInput", copy, [proxy], histogram, [])
                    try finish(copy)
                } else { histogram = proxy }
                var rgba = [UInt8](repeating: 0, count: pw * ph * 4)
                rgba.withUnsafeMutableBytes { bytes in
                    if let p = bytes.baseAddress {
                        histogram.getBytes(p, bytesPerRow: pw * 4, from: MTLRegionMake2D(0, 0, pw, ph), mipmapLevel: 0)
                    }
                }
                let selection = ABAIFx.highlightSelection(rgba, coverage: 100 - threshold)
                let seed = try texture(pw, ph)
                try pass("softSeed", command, [proxy], seed, [selection.0, selection.1])
                let effectiveRadius = floor(radius / 100 * 80 * scale1080 * ratio)
                let mask = effectiveRadius >= 1 ? try blurred(seed, radius: effectiveRadius, command: command) : seed
                overlay = try texture(pw, ph)
                let color = ABAIOptics.hslToRgb(hue / 100, 1, 0.5)
                try pass("layer", command, [mask, mask], overlay,
                         [hue > 0 ? Float(color.0) : -1, Float(color.1), Float(color.2), 0, 0, 1, 1, 1])
                strength = Float(min(1, amount / 100 * (hue > 0 ? 3 : 1.5)))
                screen = true
            case .halo(let amount, let size, let feather, let hue):
                let seed = try texture(pw, ph)
                try pass("haloSeed", command, [proxy], seed, [0])
                let radius = floor(max(1, Double(pw) * 0.08 * 0.8553125 * size / 100))
                let mask = try blurred(seed, radius: radius, command: command)
                overlay = try texture(pw, ph)
                let color = ABAIOptics.hslToRgb(hue / 360, 0.8, 0.35)
                try pass("layer", command, [proxy, mask], overlay,
                         [Float(color.0), Float(color.1), Float(color.2), 0,
                          Float(amount / 50 * 3), Float(1 + (100 - feather) / 100 * 4), 0, 1])
                strength = 1
                screen = true
            default:
                throw failure
            }
            try finish(command)
            return (overlay, strength, screen)

        }
        let spatial = effect.needsProxy ? try makeOverlay() : nil
        func pointParams(_ row: Int) throws -> [Float] {
            let header = [Float(width), Float(height), Float(row)]
            let keepAlpha: Float = half ? 1 : 0
            switch effect {
            case .grain(let amount): return header + [0, Float(amount / 100), keepAlpha]
            case .vignette(let amount): return header + [1, Float(amount / 100), keepAlpha]
            case .leak(let amount, let angle, let hue):
                let radians = (angle - 180) * .pi / 180
                let col = Self.hslToRgb(hue / 360, 1, 0.5)
                return header + [2, Float(amount / 100), keepAlpha, Float(cos(radians)), Float(sin(radians)),
                                 Float(col.0 / 255), Float(col.1 / 255), Float(col.2 / 255)]
            default: throw failure
            }
        }
        let rows = stripPixels / width
        for row in stride(from: 0, to: height, by: rows) {
            try autoreleasepool {
                let count = min(rows, height - row)
                let base = try upload(row, count), dest = try texture(width, count)
                guard let command = queue.makeCommandBuffer() else { throw failure }
                if let (overlay, strength, screen) = spatial {
                    try pass("tiledBlurMix", command, [base, overlay], dest,
                             [Float(row), Float(height), strength, (screen ? 2 : 0) + (half ? 1 : 0)])
                } else {
                    // Only the grain branch samples the noise texture.
                    let secondary: MTLTexture
                    if case .grain = effect {
                        guard let texture = noiseOverride ?? noise else { throw failure }
                        secondary = texture
                    } else { secondary = base }
                    try pass("tiledPoint", command, [base, secondary], dest, try pointParams(row))
                }
                try finish(command)
                var data = Data(count: bytesPerRow * count)
                data.withUnsafeMutableBytes {
                    if let p = $0.baseAddress {
                        dest.getBytes(p, bytesPerRow: bytesPerRow, from: MTLRegionMake2D(0, 0, width, count), mipmapLevel: 0)
                    }
                }
                if row == 0, let diagnostic {
                    let input = try read(0, count, bytesPerRow)
                    let i = Self.stripStats(input, half: half), o = Self.stripStats(data, half: half)
                    var line = "原生光學診斷：\(effect) \(width)×\(height) \(half ? "16F" : "8bit") 第一塊 輸入亮度 \(Int(i.luma)) 透明度 \(Int(i.alpha)) → 輸出亮度 \(Int(o.luma)) 透明度 \(Int(o.alpha))"
                    if let (overlay, strength, screen) = spatial {
                        var px = Data(count: overlay.width * overlay.height * (half ? 8 : 4))
                        px.withUnsafeMutableBytes { if let p = $0.baseAddress { overlay.getBytes(p, bytesPerRow: overlay.width * (half ? 8 : 4), from: MTLRegionMake2D(0, 0, overlay.width, overlay.height), mipmapLevel: 0) } }
                        let ov = Self.stripStats(px, half: half)
                        line += "；疊層 \(overlay.width)×\(overlay.height) 亮度 \(Int(ov.luma)) 透明度 \(Int(ov.alpha))、強度 \(strength)、\(screen ? "濾色" : "混合")"
                    }
                    diagnostic(line)
                }
                try write(row, count, data)
            }
        }
    }

    /// 測試用：換成網頁那次用的雜訊圖樣
    var noiseOverride: MTLTexture?
    /// App 裡接到穩定性紀錄（NativeImagePlugin 設定）；Mac 上的比對測試不接。
    /// 用來查「iPhone 上原生光學存檔整張變黑、Mac 上卻正常」：第一塊的輸入／輸出亮度與透明度各記一筆
    var diagnostic: ((String) -> Void)?
    /// 半精度／8 位元像素的平均 RGB 亮度與平均透明度（0–255），每隔幾個像素取一個
    static func stripStats(_ data: Data, half: Bool) -> (luma: Double, alpha: Double) {
        func h2f(_ h: UInt16) -> Float {
            let sign: UInt32 = UInt32(h & 0x8000) << 16, exp = Int((h >> 10) & 0x1F), frac = UInt32(h & 0x3FF)
            if exp == 0 { return (sign != 0 ? -1 : 1) * Float(frac) / 1024 / 16384 }
            if exp == 31 { return Float(bitPattern: sign | 0x7F80_0000 | (frac << 13)) }
            return Float(bitPattern: sign | (UInt32(exp - 15 + 127) << 23) | (frac << 13))
        }
        var l = 0.0, a = 0.0, n = 0.0
        data.withUnsafeBytes { raw in
            if half {
                let px = raw.bindMemory(to: UInt16.self), count = px.count / 4
                for i in stride(from: 0, to: count, by: max(1, count / 4096)) {
                    let r = Double(h2f(px[i * 4])), g = Double(h2f(px[i * 4 + 1])), b = Double(h2f(px[i * 4 + 2]))
                    l += (r * 0.299 + g * 0.587 + b * 0.114) * 255; a += Double(h2f(px[i * 4 + 3])) * 255; n += 1
                }
            } else {
                let px = raw.bindMemory(to: UInt8.self), count = px.count / 4
                for i in stride(from: 0, to: count, by: max(1, count / 4096)) {
                    l += Double(px[i * 4]) * 0.299 + Double(px[i * 4 + 1]) * 0.587 + Double(px[i * 4 + 2]) * 0.114
                    a += Double(px[i * 4 + 3]); n += 1
                }
            }
        }
        return n > 0 ? (l / n, a / n) : (0, 0)
    }
}
