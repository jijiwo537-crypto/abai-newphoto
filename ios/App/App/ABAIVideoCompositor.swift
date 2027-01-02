import Foundation
import Metal

/// The five straight-alpha RGBA8 references have the same dimensions as the output.
/// UV recovery runs once. The two endpoint textures and UV map are the only
/// reference data retained while decoding and encoding each frame.
final class ABAIVideoCompositor {
    static let maxPixels = 2_100_000

    let device: MTLDevice
    let width: Int
    let height: Int
    private let queue: MTLCommandQueue
    private let pipeline: MTLComputePipelineState
    private let downsample: MTLComputePipelineState
    private let black: MTLTexture
    private let white: MTLTexture
    private let coordinates: MTLTexture
    /// 第 2 組參考圖量到的對應（只有 1 組時跟 coordinates 是同一張）：第 1 組量不到的點用它
    private let coordinates2: MTLTexture
    private var mipTexture: MTLTexture?
    /// 動畫作品（12/7）：每一格換上那個動畫時間點的「影片全黑／全白」兩張。uv 只在第 0 秒算一次；
    /// 某一格露出影片的地方第 0 秒沒露出（uv 不知道）就記一筆，呼叫端整個改走網頁逐格
    private let missBuffer: MTLBuffer
    private(set) var misses: UInt32 = 0
    /// 影片在畫面上只有平移／縮放／旋轉／翻轉（構圖、變形的作品不走原生），所以「畫面哪一點 → 影片哪一點」是一條一次式。
    /// 從第 0 秒參考圖還原出來的點擬合這條式子（誤差不到半個像素才用）：動畫之後才露出的影片地方用它補，不用整支退回網頁
    private var affine: [Float] = [0, 0, 0, 0, 0, 0, 0, 0]   // u = a0 + a1·x + a2·y；v = a4 + a5·x + a6·y；a3 = 1 表示可用
    private(set) var affineNote = "沒擬合"

    /// variants＝參考圖組數（每組 5 張）。動畫作品給 2 組：第 1 組蓋在影片上的東西全拿掉、第 2 組當「窗戶」的洞放大，
    /// 第 1 組量不到的點用第 2 組量到的補（12/7：創意拼圖同時有兩種，只用一組一定漏一種）
    init?(width: Int, height: Int, variants: Int = 1, references: (Int) throws -> Data) {
        guard width > 0, height > 0, width <= 4096, height <= 4096,
              width * height <= Self.maxPixels,
              let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
              let library = try? device.makeLibrary(source: Self.shader, options: nil),
              let recover = library.makeFunction(name: "recoverCoordinates"),
              let compose = library.makeFunction(name: "composite"),
              let halfSize = library.makeFunction(name: "halfSize"),
              let downsample = try? device.makeComputePipelineState(function: halfSize),
              let recovery = try? device.makeComputePipelineState(function: recover),
              let pipeline = try? device.makeComputePipelineState(function: compose) else { return nil }

        func makeReference(_ index: Int) -> MTLTexture? {
            guard let bytes = try? references(index), bytes.count == width * height * 4 else { return nil }
            let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: false)
            desc.usage = .shaderRead
            desc.storageMode = .shared
            guard let t = device.makeTexture(descriptor: desc) else { return nil }
            bytes.withUnsafeBytes { raw in
                if let p = raw.baseAddress { t.replace(region: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0, withBytes: p, bytesPerRow: width * 4) }
            }
            return t
        }

        let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rg32Float, width: width, height: height, mipmapped: false)
        desc.usage = [.shaderRead, .shaderWrite]
        desc.storageMode = .private
        guard variants >= 1, variants <= 2, let a = makeReference(0), let b = makeReference(1),
              let map = device.makeTexture(descriptor: desc),
              let map2 = variants == 2 ? device.makeTexture(descriptor: desc) : map else { return nil }
        for v in 0..<variants {
            let o = v * 5
            guard let va = v == 0 ? a : makeReference(o), let vb = v == 0 ? b : makeReference(o + 1),
                  let c = makeReference(o + 2), let d = makeReference(o + 3), let e = makeReference(o + 4),
                  let cmd = queue.makeCommandBuffer(), let encoder = cmd.makeComputeCommandEncoder() else { return nil }
            encoder.setComputePipelineState(recovery)
            for (index, texture) in [va, vb, c, d, e, v == 0 ? map : map2].enumerated() { encoder.setTexture(texture, index: index) }
            Self.dispatch(encoder, recovery, width, height)
            encoder.endEncoding()
            cmd.commit()
            cmd.waitUntilCompleted()
            guard cmd.status == .completed else { return nil }
        }
        self.coordinates2 = map2
        let fit = Self.fitAffine(device: device, queue: queue, map: map, width: width, height: height)
        guard let miss = device.makeBuffer(length: 4, options: .storageModeShared) else { return nil }
        miss.contents().storeBytes(of: UInt32(0), as: UInt32.self)
        self.missBuffer = miss
        self.device = device
        self.queue = queue
        self.pipeline = pipeline
        self.downsample = downsample
        self.black = a
        self.white = b
        self.coordinates = map
        self.width = width
        self.height = height
        if let f = fit { self.affine = f.coef; self.affineNote = f.note } else { self.affineNote = "點太少或讀不回" }
    }

    /// 把還原出來的對應圖讀回來（每 3 點取 1 點），最小平方擬合 u、v 對 (x, y) 的一次式，再檢查最大誤差
    private static func fitAffine(device: MTLDevice, queue: MTLCommandQueue, map: MTLTexture, width: Int, height: Int) -> (coef: [Float], note: String)? {
        let row = width * 8
        guard let buf = device.makeBuffer(length: row * height, options: .storageModeShared),
              let cmd = queue.makeCommandBuffer(), let blit = cmd.makeBlitCommandEncoder() else { return nil }
        blit.copy(from: map, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0), sourceSize: MTLSize(width: width, height: height, depth: 1),
                  to: buf, destinationOffset: 0, destinationBytesPerRow: row, destinationBytesPerImage: row * height)
        blit.endEncoding(); cmd.commit(); cmd.waitUntilCompleted()
        guard cmd.status == .completed else { return nil }
        let f = buf.contents().assumingMemoryBound(to: Float.self)
        // 正規方程：[1 x y] 的 3×3 和右邊兩個向量（座標先除以邊長，數值穩定）
        var m = [Double](repeating: 0, count: 9), ru = [Double](repeating: 0, count: 3), rv = [Double](repeating: 0, count: 3)
        var n = 0
        let sx = 1 / Double(width), sy = 1 / Double(height)
        var pts: [(Double, Double, Double, Double)] = []
        for y in stride(from: 0, to: height, by: 3) {
            for x in stride(from: 0, to: width, by: 3) {
                let i = (y * width + x) * 2
                let u = Double(f[i]), v = Double(f[i + 1])
                if u < 0 { continue }
                let X = Double(x) * sx, Y = Double(y) * sy, r = [1, X, Y]
                for a in 0..<3 { for b in 0..<3 { m[a * 3 + b] += r[a] * r[b] }; ru[a] += r[a] * u; rv[a] += r[a] * v }
                n += 1
                if n % 7 == 0 { pts.append((X, Y, u, v)) }
            }
        }
        guard n >= 500 else { return nil }
        func solve(_ rhs: [Double]) -> [Double]? {
            let a = m, d = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6])
            guard abs(d) > 1e-12 else { return nil }
            func det(_ c: Int) -> Double {
                var b = a; for r in 0..<3 { b[r * 3 + c] = rhs[r] }
                return b[0] * (b[4] * b[8] - b[5] * b[7]) - b[1] * (b[3] * b[8] - b[5] * b[6]) + b[2] * (b[3] * b[7] - b[4] * b[6])
            }
            return [det(0) / d, det(1) / d, det(2) / d]
        }
        guard let cu = solve(ru), let cv = solve(rv) else { return nil }
        var worst = 0.0
        for (X, Y, u, v) in pts { worst = max(worst, abs(cu[0] + cu[1] * X + cu[2] * Y - u), abs(cv[0] + cv[1] * X + cv[2] * Y - v)) }
        // 還原的座標本身精度約 1/4096；最大誤差 0.002（1080 寬的影片約 2 像素以內、通常遠小於）才當可用
        /* 12/7 CI：畫面上可能有第二份影片（例如旁邊色塊的洞裡），用一次式推會補錯地方 —— 只記錄、不用；
           改由網頁把參考圖的洞放大到涵蓋所有動畫格，對應都是實際量到的 */
        let usable = false && worst < 0.002
        let coef: [Float] = [Float(cu[0]), Float(cu[1] * sx), Float(cu[2] * sy), usable ? 1 : 0, Float(cv[0]), Float(cv[1] * sx), Float(cv[2] * sy), 0]
        return (coef, String(format: "%@（%d 點，最大誤差 %.5f）", usable ? "可用" : "不可用", n, worst))
    }

    /// 換上這一格的兩張端點（RGBA8、由上往下、跟輸出一樣大）。GPU 用完上一格才會呼叫（render 會等完成）
    func setEndpoints(low: Data, high: Data) -> Bool {
        let bytes = width * height * 4
        guard low.count >= bytes, high.count >= bytes else { return false }
        for (d, t) in [(low, black), (high, white)] {
            d.withUnsafeBytes { raw in
                if let p = raw.baseAddress { t.replace(region: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0, withBytes: p, bytesPerRow: width * 4) }
            }
        }
        return true
    }

    /// Both textures are top-left origin, with non-sRGB pixel formats so Metal
    /// interpolates the same encoded component values as Canvas2D.
    func render(source: MTLTexture, into output: MTLTexture) -> Bool {
        guard output.width == width, output.height == height,
              output.pixelFormat == .bgra8Unorm || output.pixelFormat == .rgba8Unorm,
              source.pixelFormat == .bgra8Unorm || source.pixelFormat == .rgba8Unorm,
              source.width * source.height <= Self.maxPixels,
              let cmd = queue.makeCommandBuffer() else { return false }

        if mipTexture?.width != source.width || mipTexture?.height != source.height || mipTexture?.pixelFormat != source.pixelFormat {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: source.pixelFormat, width: source.width, height: source.height, mipmapped: false)
            var w = source.width, h = source.height
            while w >= 4 && h >= 4 {   // 一路縮到底：影片縮得再小也有剛好的那一層
                d.mipmapLevelCount += 1
                w /= 2
                h /= 2
            }
            d.storageMode = .private
            d.usage = [.shaderRead, .shaderWrite, .pixelFormatView]
            mipTexture = device.makeTexture(descriptor: d)
        }
        guard let mipTexture, let blit = cmd.makeBlitCommandEncoder() else { return false }
        blit.copy(from: source, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                  sourceSize: MTLSize(width: source.width, height: source.height, depth: 1),
                  to: mipTexture, destinationSlice: 0, destinationLevel: 0, destinationOrigin: MTLOrigin(x: 0, y: 0, z: 0))
        blit.endEncoding()
        for level in 1..<mipTexture.mipmapLevelCount {
            guard let small = mipTexture.makeTextureView(pixelFormat: mipTexture.pixelFormat,
                    textureType: .type2D, levels: level..<(level + 1), slices: 0..<1),
                  let down = cmd.makeComputeCommandEncoder() else { return false }
            var previous = UInt32(level - 1)
            down.setComputePipelineState(downsample)
            down.setTexture(mipTexture, index: 0); down.setTexture(small, index: 1)
            down.setBytes(&previous, length: MemoryLayout<UInt32>.stride, index: 0)
            Self.dispatch(down, downsample, small.width, small.height)
            down.endEncoding()
        }

        guard let encoder = cmd.makeComputeCommandEncoder() else { return false }
        encoder.setComputePipelineState(pipeline)
        for (index, texture) in [black, white, coordinates, mipTexture, output, coordinates2].enumerated() { encoder.setTexture(texture, index: index) }
        encoder.setBuffer(missBuffer, offset: 0, index: 0)
        encoder.setBytes(affine, length: affine.count * 4, index: 1)
        Self.dispatch(encoder, pipeline, width, height)
        encoder.endEncoding()
        cmd.commit()
        cmd.waitUntilCompleted()
        misses = missBuffer.contents().load(as: UInt32.self)
        return cmd.status == .completed
    }

    private static func dispatch(_ encoder: MTLComputeCommandEncoder, _ pipeline: MTLComputePipelineState, _ w: Int, _ h: Int) {
        let x = pipeline.threadExecutionWidth
        let y = max(1, min(8, pipeline.maxTotalThreadsPerThreadgroup / x))
        encoder.dispatchThreads(MTLSize(width: w, height: h, depth: 1), threadsPerThreadgroup: MTLSize(width: x, height: y, depth: 1))
    }

    private static let shader = """
    #include <metal_stdlib>
    using namespace metal;

    float triangle(float p) { return 1 - abs(2 * fract(p) - 1); }
    float unfold(float c, float t1, float t2) {
        bool first = abs(t1 - .5f) <= abs(t2 - .5f);
        float t = first ? t1 : t2, shift = first ? 0 : .25f;
        float other = first ? t2 : t1, otherShift = first ? .25f : 0;
        float k = floor(c * 16), best = c, bestScore = INFINITY;
        for (int i = -2; i <= 2; ++i) {
            for (int branch = 0; branch < 2; ++branch) {
                float f = branch == 0 ? t / 2 : 1 - t / 2;
                float u = (k + i + f - shift) / 16;
                float score = abs(triangle(u * 16 + otherShift) - other) * 4 + abs(u - c) * 16;
                if (score < bestScore) { bestScore = score; best = u; }
            }
        }
        return clamp(best, 0.0f, 1.0f);
    }

    kernel void recoverCoordinates(texture2d<float, access::read> a [[texture(0)]],
        texture2d<float, access::read> b [[texture(1)]],
        texture2d<float, access::read> c [[texture(2)]],
        texture2d<float, access::read> d [[texture(3)]],
        texture2d<float, access::read> e [[texture(4)]],
        texture2d<float, access::write> coordinates [[texture(5)]], uint2 p [[thread_position_in_grid]]) {
        if (p.x >= a.get_width() || p.y >= a.get_height()) return;
        // Quantize input components to the bytes used in the JS score and tie-break.
        float3 low = round(a.read(p).rgb * 255), high = round(b.read(p).rgb * 255), k = high - low;
        if (all(k <= 0)) { coordinates.write(float4(-1), p); return; }
        uint channel = k.r >= k.b ? 0 : 2;
        float3 coarse = round(c.read(p).rgb * 255), fine = round(d.read(p).rgb * 255), second = round(e.read(p).rgb * 255);
        float2 gain = float2(k[channel], k.g), base = float2(low[channel], low.g);
        float2 safe = max(gain, 1.0f);
        float2 pivot = select(float2(.5), clamp((float2(coarse[channel], coarse.g) - base) / safe, 0.0f, 1.0f), gain > 0);
        float2 t1 = select(float2(0), clamp((float2(fine[channel], fine.g) - base) / safe, 0.0f, 1.0f), gain > 0);
        float2 t2 = select(float2(0), clamp((float2(second[channel], second.g) - base) / safe, 0.0f, 1.0f), gain > 0);
        coordinates.write(float4(unfold(pivot.x, t1.x, t2.x), unfold(pivot.y, t1.y, t2.y), 0, 1), p);
    }

    kernel void halfSize(texture2d<float, access::read> upper [[texture(0)]],
        texture2d<float, access::write> lower [[texture(1)]],
        constant uint &lod [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
        if (p.x >= lower.get_width() || p.y >= lower.get_height()) return;
        uint2 q = p * 2;
        float4 total = upper.read(q, lod) + upper.read(q + uint2(1, 0), lod)
                     + upper.read(q + uint2(0, 1), lod) + upper.read(q + uint2(1, 1), lod);
        lower.write(floor(total * (255 * .25f) + .50001f) / 255, p);
    }

    float stepAt(texture2d<float, access::read> map, int2 p, float2 uv, float2 size) {
        if (any(p < 0) || p.x >= int(map.get_width()) || p.y >= int(map.get_height())) return INFINITY;
        float2 q = map.read(uint2(p)).xy;
        if (q.x < 0) return INFINITY;
        float distance = length((q - uv) * size);
        /* 1/2 影片縮到 1/16 以下也要算對：門檻跟著影片大小走（相鄰兩點差超過畫面 1/8＝不是同一塊） */
        return distance > max(16.0f, length(size) / 8) ? INFINITY : distance;
    }

    /* 往 d 走一個像素，影片走多少：兩邊都有就取平均（座標只存到 1/4096，平均比較準） */
    float2 across(texture2d<float, access::read> map, int2 p, int2 d, float2 uv, float2 size) {
        float2 sum = 0; int n = 0;
        for (int k = 3; k >= 1; --k) for (int s = -1; s <= 1; s += 2) {
            int2 q = p + d * k * s; if (!isfinite(stepAt(map, q, uv, size))) continue;
            sum += (map.read(uint2(q)).xy - uv) * s / k; n++;
        }
        return n ? sum / n : float2(0);
    }

    kernel void composite(texture2d<float, access::read> a [[texture(0)]],
        texture2d<float, access::read> b [[texture(1)]],
        texture2d<float, access::read> map [[texture(2)]],
        texture2d<float, access::sample> film [[texture(3)]],
        texture2d<float, access::write> result [[texture(4)]], device atomic_uint* miss [[buffer(0)]],
        constant float4 *aff [[buffer(1)]], texture2d<float, access::read> map2 [[texture(5)]], uint2 p [[thread_position_in_grid]]) {
        if (p.x >= a.get_width() || p.y >= a.get_height()) return;
        float3 low = a.read(p).rgb;
        float2 uv = map.read(p).xy;
        bool second = false;
        if (uv.x < 0) { uv = map2.read(p).xy; second = uv.x >= 0; }
        constexpr sampler filtered(coord::normalized, address::clamp_to_edge, filter::linear, mip_filter::linear);
        float2 size = float2(film.get_width(), film.get_height());
        float fp; float2 ux = 0, uy = 0;   // 成品往右、往下一個像素，影片走多少
        if (uv.x < 0) {
          if (!any(b.read(p).rgb - low > 2.5f / 255)) { result.write(float4(low, 1), p); return; }
          /* 第 0 秒沒露出、動畫後才露出的影片：用擬合的一次式補（不可用、或算出來在影片外面才算漏掉） */
          float4 cu = aff[0], cv = aff[1];
          float2 e = float2(cu.x + cu.y * p.x + cu.z * p.y, cv.x + cv.y * p.x + cv.z * p.y);
          if (cu.w < .5f || any(e < -0.002f) || any(e > 1.002f)) {
            atomic_fetch_add_explicit(miss, 1u, memory_order_relaxed);
            result.write(float4(low, 1), p); return;
          }
          uv = clamp(e, 0.0f, 1.0f);
          fp = max(length(float2(cu.y, cv.y) * size), length(float2(cu.z, cv.z) * size)); ux = float2(cu.y, cv.y); uy = float2(cu.z, cv.z);
        } else {
          int2 q = int2(p);
          float dx, dy;
          if (second) {
            dx = min(stepAt(map2, q + int2(1, 0), uv, size), stepAt(map2, q - int2(1, 0), uv, size));
            dy = min(stepAt(map2, q + int2(0, 1), uv, size), stepAt(map2, q - int2(0, 1), uv, size));
          } else {
            dx = min(stepAt(map, q + int2(1, 0), uv, size), stepAt(map, q - int2(1, 0), uv, size));
            dy = min(stepAt(map, q + int2(0, 1), uv, size), stepAt(map, q - int2(0, 1), uv, size));
          }
          fp = max(isfinite(dx) ? dx : 0, isfinite(dy) ? dy : 0);
          ux = second ? across(map2, q, int2(1, 0), uv, size) : across(map, q, int2(1, 0), uv, size); uy = second ? across(map2, q, int2(0, 1), uv, size) : across(map, q, int2(0, 1), uv, size);
          /* 影片只露出一條線那麼寬：另一個方向照這個方向轉 90 度推 */
          if (!any(ux != 0) && any(uy != 0)) { float2 v = uy * size; ux = float2(v.y, -v.x) / size; }
          if (!any(uy != 0) && any(ux != 0)) { float2 v = ux * size; uy = float2(-v.y, v.x) / size; }
        }
        float3 high = b.read(p).rgb, sample;
        if (fp > 1.02f && any(ux != 0)) {
          /* 縮小：跟預覽同一套（utils/videoFrameGL）—— 留 2～4 倍細節的那一層，再用 Lanczos-2 取 12×12 點 */
          constexpr sampler one(coord::normalized, address::clamp_to_edge, filter::linear, mip_filter::nearest);
          const float W[12] = {-.0078f,-.0637f,-.0719f,.1409f,.5732f,.9441f,.9441f,.5732f,.1409f,-.0719f,-.0637f,-.0078f};
          float small = max(1.0f, min(length(ux * size), length(uy * size))), at = clamp(floor(log2(small) + 1e-4f) - 1, 0.0f, float(film.get_num_mip_levels() - 1)), n = 0;
          float3 sum = 0;
          for (int y = 0; y < 12; ++y) for (int x = 0; x < 12; ++x) { float w = W[x] * W[y]; sum += film.sample(one, uv + (ux * (x - 5.5f) + uy * (y - 5.5f)) / 3.0f, level(at)).rgb * w; n += w; }
          sample = clamp(sum / n, 0.0f, 1.0f);
        } else sample = film.sample(filtered, uv, level(0)).rgb;
        result.write(float4(low + max(float3(0), high - low) * sample, 1), p);
    }
    """
}
