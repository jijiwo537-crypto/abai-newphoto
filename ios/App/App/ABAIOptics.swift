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
            for n in ["down", "softSeed", "haloSeed", "softBlur", "layer", "composite", "leak", "simple", "editorGrain", "editorNoiseMask", "editorNoiseOver"] { pipes[n] = try d.makeComputePipelineState(function: lib.makeFunction(name: n)!) }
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
        func runV<T>(_ name: String, _ ins: [MTLTexture?], _ out: MTLTexture, _ v: T) { var x = v; withUnsafeBytes(of: &x) { run(name, ins, out, $0) } }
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
    /// 測試用：換成網頁那次用的雜訊圖樣
    var noiseOverride: MTLTexture?
}
