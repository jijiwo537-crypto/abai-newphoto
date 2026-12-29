import Foundation
import Metal
import QuartzCore
import CoreGraphics
import simd

/// 會跟底下畫面混在一起的東西（毛玻璃、馬賽克、玻璃磚、負片、混合模式的照片）移動、縮放、旋轉時的合成。
/// 一般物件各自一個系統圖層就好；這幾種每移動一格，底下透出來的樣子都不同，所以把整疊依序畫進同一張。
/// 材質的公式就是 ABAIGLHost 裡 BackdropMetal 那一份（跟網頁逐項對過），這裡只多了「只算蓋到的那一塊」。
final class ABAIMixEngine {
    /// utils/backdropMasks.ts 的 maskPlan：材質、外形、強度、格數、磚數、折射、模糊佔短邊的比例、羽化、不透明度
    struct Glass {
        var mode: Float, shape: Float, amount: Float, cells: Float, bricks: Float, refract: Float, soft: Float, feather: Float, opacity: Float
        init?(_ p: [Double]) { guard p.count == 9, p.allSatisfy({ $0.isFinite }) else { return nil }; let f = p.map { Float($0) }; mode = f[0]; shape = f[1]; amount = f[2]; cells = f[3]; bricks = f[4]; refract = f[5]; soft = f[6]; feather = f[7]; opacity = f[8] }
    }
    /// 中心、寬高、角度（畫布像素）
    struct Pose { var cx: Double, cy: Double, w: Double, h: Double, rot: Double }
    enum Item {
        /// 四個角：左上、右上、左下、右下（畫布像素 x、y，圖上的 u、v）
        case image(MTLTexture, [SIMD4<Float>], blend: Int, mask: MTLTexture?)
        case glass(Glass, Pose)
    }
    static let blends = ["normal", "darken", "multiply", "color-burn", "lighten", "screen", "color-dodge", "overlay", "soft-light", "hard-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"]
    static let shared = ABAIMixEngine()

    let device: MTLDevice, queue: MTLCommandQueue
    private let image: MTLRenderPipelineState, glass: MTLRenderPipelineState, blank: MTLTexture
    private var kernels: [String: MTLComputePipelineState] = [:]
    private var kept: [Key: MTLTexture] = [:], used = Set<Key>()
    private struct Key: Hashable { let slot: Int, w: Int, h: Int }

    init?() {
        guard let d = MTLCreateSystemDefaultDevice(), let q = d.makeCommandQueue() else { return nil }
        let o = MTLCompileOptions(); if #available(iOS 18, macOS 15, *) { o.mathMode = .safe } else { o.fastMathEnabled = false }
        /* 同一份公式，多一個起點：只算玻璃蓋到的那一塊，不必每格整張重算 */
        let kernelText = BackdropMetal.shaders.replacingOccurrences(of: "uint2 p [[thread_position_in_grid]]) {", with: "uint2 p0 [[thread_position_in_grid]], constant uint2 &at [[buffer(1)]]) { uint2 p = p0 + at;")
        guard let k = try? d.makeLibrary(source: kernelText, options: o), let l = try? d.makeLibrary(source: Self.source, options: nil), let g = l.makeFunction(name: "mixSoft"), let soft = try? d.makeComputePipelineState(function: g) else { return nil }
        kernels["soft"] = soft
        for n in ["cellAverage"] { guard let f = k.makeFunction(name: n), let p = try? d.makeComputePipelineState(function: f) else { return nil }; kernels[n] = p }
        func pipe(_ n: String) -> MTLRenderPipelineState? { let r = MTLRenderPipelineDescriptor(); r.vertexFunction = l.makeFunction(name: "mixVertex"); r.fragmentFunction = l.makeFunction(name: n); r.colorAttachments[0].pixelFormat = .bgra8Unorm; return try? d.makeRenderPipelineState(descriptor: r) }
        let one = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: 1, height: 1, mipmapped: false)
        guard let a = pipe("mixImage"), let b = pipe("mixGlass"), let w = d.makeTexture(descriptor: one) else { return nil }
        w.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: [UInt8](repeating: 255, count: 4), bytesPerRow: 4)
        device = d; queue = q; image = a; glass = b; blank = w
    }

    /// 預乘的 BGRA 像素 → 貼圖。chain：會縮小著用的那張要有多層小圖
    func texture(_ bytes: UnsafeRawPointer, w: Int, h: Int, row: Int, chain: Bool) -> MTLTexture? {
        guard w > 0, h > 0, max(w, h) <= 16384 else { return nil }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: chain); d.usage = .shaderRead
        guard let t = device.makeTexture(descriptor: d) else { return nil }
        t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: bytes, bytesPerRow: row)
        if t.mipmapLevelCount > 1, let c = queue.makeCommandBuffer(), let b = c.makeBlitCommandEncoder() { b.generateMipmaps(for: t); b.endEncoding(); c.commit() }
        return t
    }
    /// 每個東西蓋到的四個角
    static func quad(_ r: CGRect) -> [SIMD4<Float>] { let a = Float(r.minX), b = Float(r.minY), c = Float(r.maxX), d = Float(r.maxY); return [SIMD4(a, b, 0, 0), SIMD4(c, b, 1, 0), SIMD4(a, d, 0, 1), SIMD4(c, d, 1, 1)] }
    /// 不再用了：暫存還掉
    func rest() { kept.removeAll(); used.removeAll() }

    /// 給 BackdropMetal 那幾支公式用的 29 個數字（跟 utils/backdropMasks.ts 的 nativeMaskLayer 同一個算法；寬高直接用像素）
    static func row(_ g: Glass, _ p: Pose) -> [Float] {
        let a = p.rot * .pi / 180, c = cos(a), s = sin(a), n = Double(max(1, g.cells))
        let samples = max(5, min(32, (p.w / n / 2).rounded(.up))), aa = 1 / max(1, min(p.w, p.h))
        let v: [Double] = [p.w, p.h, c, -s, p.cx, s, c, p.cy, c, s, -(c * p.cx + s * p.cy), -s, c, s * p.cx - c * p.cy,
                           Double(g.mode), 0, aa, Double(g.amount), 1, n, Double(g.bricks), Double(g.refract), min(p.w, p.h) * Double(g.soft), samples, 0, 0, 0, 0, Double(g.feather)]
        return v.map { Float($0) }
    }

    /// 依序畫進 target（要能畫也能讀）。回 false＝這一格畫不了，不要拿出來顯示
    func draw(_ items: [Item], into target: MTLTexture, _ cb: MTLCommandBuffer) -> Bool {
        let W = target.width, H = target.height; used.removeAll(keepingCapacity: true)
        var enc: MTLRenderCommandEncoder?, fresh = true
        func paint() -> MTLRenderCommandEncoder? {
            if let e = enc { return e }
            let d = MTLRenderPassDescriptor(); d.colorAttachments[0].texture = target; d.colorAttachments[0].loadAction = fresh ? .clear : .load; d.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 0); d.colorAttachments[0].storeAction = .store
            fresh = false; enc = cb.makeRenderCommandEncoder(descriptor: d); return enc
        }
        defer { enc?.endEncoding(); for k in kept.keys where !used.contains(k) { kept[k] = nil } }
        guard paint() != nil else { return false }
        for item in items {
            switch item {
            case let .image(tex, corners, blend, mask):
                guard corners.count == 4, let e = paint() else { return false }
                var u = SIMD4<Float>(Float(W), Float(H), Float(blend), 0)
                e.setRenderPipelineState(image); e.setVertexBytes(corners, length: 64, index: 0); e.setVertexBytes(&u, length: 16, index: 1); e.setFragmentBytes(&u, length: 16, index: 0)
                e.setFragmentTexture(tex, index: 0); e.setFragmentTexture(mask ?? blank, index: 1); e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
            case let .glass(g, p):
                guard p.w > 0, p.h > 0, g.opacity > 0 else { continue }
                enc?.endEncoding(); enc = nil
                let row = Self.row(g, p); guard row.allSatisfy({ $0.isFinite }) else { return false }
                let hit = Self.bounds(p).insetBy(dx: -2, dy: -2).integral, box = hit.intersection(CGRect(x: 0, y: 0, width: W, height: H)); if box.isNull || box.isEmpty { continue }
                guard let result = material(g, row, target, box, cb), let e = paint() else { return false }
                var u = SIMD4<Float>(Float(W), Float(H), g.shape, 0), alpha = g.opacity
                e.setRenderPipelineState(glass); e.setVertexBytes(Self.quad(box), length: 64, index: 0); e.setVertexBytes(&u, length: 16, index: 1); e.setFragmentBytes(row, length: row.count * 4, index: 0)
                e.setFragmentBytes(&u, length: 16, index: 1); e.setFragmentBytes(&alpha, length: 4, index: 2); e.setFragmentTexture(result, index: 0); e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
            }
        }
        return true
    }
    static func bounds(_ p: Pose) -> CGRect {
        let a = p.rot * .pi / 180, c = abs(cos(a)), s = abs(sin(a)), w = p.w * c + p.h * s, h = p.w * s + p.h * c
        return CGRect(x: p.cx - w / 2, y: p.cy - h / 2, width: w, height: h)
    }
    static func bandwidth(_ sigma: Double) -> Double { min(1, pow(2, floor(log2(6 / max(1, sigma)) * 4) / 4)) }

    private func temp(_ slot: Int, _ w: Int, _ h: Int, _ f: MTLPixelFormat = .rgba8Unorm) -> MTLTexture? {
        let k = Key(slot: slot, w: w, h: h); used.insert(k); if let t = kept[k] { return t }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: w, height: h, mipmapped: false); d.usage = f == .rgba8Unorm ? [.shaderRead, .shaderWrite] : .shaderRead; d.storageMode = .private
        let t = device.makeTexture(descriptor: d); kept[k] = t; return t
    }
    private func run(_ name: String, _ cb: MTLCommandBuffer, _ input: [MTLTexture], _ out: MTLTexture, _ v: [Float], _ area: CGRect) -> Bool {
        let r = area.integral.intersection(CGRect(x: 0, y: 0, width: out.width, height: out.height)); if r.isNull || r.isEmpty { return true }
        guard let s = kernels[name], let e = cb.makeComputeCommandEncoder() else { return false }
        e.setComputePipelineState(s); for (i, t) in input.enumerated() { e.setTexture(t, index: i) }; e.setTexture(out, index: input.count)
        var at = SIMD2<UInt32>(UInt32(r.minX), UInt32(r.minY)); e.setBytes(v, length: v.count * 4, index: 0); e.setBytes(&at, length: 8, index: 1)
        let tx = s.threadExecutionWidth
        e.dispatchThreads(MTLSize(width: Int(r.width), height: Int(r.height), depth: 1), threadsPerThreadgroup: MTLSize(width: tx, height: min(8, s.maxTotalThreadsPerThreadgroup / tx), depth: 1)); e.endEncoding(); return true
    }
    /// 模糊要取的點：離中心多遠（來源像素）、多重。相鄰兩點併成一次取樣（線性取樣剛好就是兩點的加權平均），太輕、加起來不到一階的不取
    static func taps(radius: Double) -> [Float] {
        let raw = (0...24).map { exp(-Double($0 * $0) / (2 * radius * radius)) }, n = max(1, raw.lastIndex { $0 > 0.0008 } ?? 1), total = raw[0] + 2 * raw[1...n].reduce(0, +)
        var out: [Double] = [0, raw[0] / total], i = 1
        while i <= n { if i < n { let w = raw[i] + raw[i + 1]; out += [(Double(i) * raw[i] + Double(i + 1) * raw[i + 1]) / w, w / total]; i += 2 } else { out += [Double(i), raw[i] / total]; i += 1 } }
        return out.map { Float($0) }
    }
    /// 材質要用的那張：模糊好的、每格的平均色、或底下那一塊的複製（玻璃磚）；負片、黑白、熱感直接在畫布上算，回傳一張空的
    private func material(_ g: Glass, _ row: [Float], _ canvas: MTLTexture, _ box: CGRect, _ cb: MTLCommandBuffer) -> MTLTexture? {
        let W = canvas.width, H = canvas.height, sigma = Double(row[22])
        if g.mode == 2 {
            let b = Self.bandwidth(sigma), bw = max(1, Int((Double(W) * b).rounded(.up))), bh = max(1, Int((Double(H) * b).rounded(.up))), radius = max(0.25, sigma * b), step = max(1, radius / 8)
            guard step == 1, let across = temp(1, bw, bh), let soft = temp(2, bw, bh) else { return nil }
            let kx = CGFloat(bw) / CGFloat(W), ky = CGFloat(bh) / CGFloat(H), low = CGRect(x: box.minX * kx, y: box.minY * ky, width: box.width * kx, height: box.height * ky).insetBy(dx: -2, dy: -2), up: CGFloat = 26, tap = Self.taps(radius: radius), n = Float(tap.count / 2)
            /* 網頁每個取樣點剛好都在縮小後那張的像素正中央：先縮好再模糊，結果一樣、次數少很多 */
            var from = canvas; if b < 1 { guard let t = temp(3, bw, bh), run("soft", cb, [canvas], t, [0, 0, 1, 0, 0, 1], low.insetBy(dx: -up, dy: -up)) else { return nil }; from = t }
            guard run("soft", cb, [from], across, [1 / Float(bw), 0, n, 0] + tap, low.insetBy(dx: 0, dy: -up)), run("soft", cb, [across], soft, [0, 1 / Float(bh), n, 0] + tap, low) else { return nil }
            return soft
        }
        if g.mode == 0 {
            let n = Int(row[19]), rows = max(1, Int((Double(n) * Double(row[1]) / Double(row[0]) - 1e-6).rounded(.up)))
            guard n <= 16384, rows <= 16384, let t = temp(5, n, rows), run("cellAverage", cb, [canvas], t, row + [1], CGRect(x: 0, y: 0, width: n, height: rows)) else { return nil }
            return t
        }
        guard g.mode == 1 else { return blank }
        guard let t = temp(6, W, H, .bgra8Unorm), let e = cb.makeBlitCommandEncoder() else { return nil }
        let r = box.insetBy(dx: -2, dy: -2).intersection(CGRect(x: 0, y: 0, width: W, height: H)), o = MTLOrigin(x: Int(r.minX), y: Int(r.minY), z: 0)
        e.copy(from: canvas, sourceSlice: 0, sourceLevel: 0, sourceOrigin: o, sourceSize: MTLSize(width: Int(r.width), height: Int(r.height), depth: 1), to: t, destinationSlice: 0, destinationLevel: 0, destinationOrigin: o); e.endEncoding(); return t
    }

    static let source = """
    #include <metal_stdlib>
    using namespace metal;
    struct MixOut { float4 at [[position]]; float2 uv; };
    vertex MixOut mixVertex(uint i [[vertex_id]], constant float4 *q [[buffer(0)]], constant float4 &u [[buffer(1)]]) {
        MixOut o; o.at = float4(q[i].x / u.x * 2 - 1, 1 - q[i].y / u.y * 2, 0, 1); o.uv = q[i].zw; return o;
    }
    // W3C Compositing and Blending Level 1（跟 CSS mix-blend-mode、Canvas 的 globalCompositeOperation 同一組公式）
    static float dodge(float b, float s) { return b <= 0 ? 0 : s >= 1 ? 1 : min(1.0f, b / (1 - s)); }
    static float burn(float b, float s) { return b >= 1 ? 1 : s <= 0 ? 0 : 1 - min(1.0f, (1 - b) / s); }
    static float hard(float b, float s) { return s <= .5f ? b * 2 * s : b + (2 * s - 1) - b * (2 * s - 1); }
    static float soft(float b, float s) { if (s <= .5f) return b - (1 - 2 * s) * b * (1 - b); float d = b <= .25f ? ((16 * b - 12) * b + 4) * b : sqrt(b); return b + (2 * s - 1) * (d - b); }
    static float lum(float3 c) { return dot(c, float3(.3f, .59f, .11f)); }
    static float sat(float3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
    static float3 clipped(float3 c) {
        float l = lum(c), n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b));
        if (n < 0) c = l + (c - l) * l / max(1e-6f, l - n);
        if (x > 1) c = l + (c - l) * (1 - l) / max(1e-6f, x - l);
        return c;
    }
    static float3 setLum(float3 c, float l) { return clipped(c + (l - lum(c))); }
    static float3 setSat(float3 c, float s) { float n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b)); return x > n ? (c - n) * s / (x - n) : float3(0); }
    static float3 mixed(int m, float3 b, float3 s) {
        switch (m) {
            case 1: return min(b, s);
            case 2: return b * s;
            case 3: return float3(burn(b.r, s.r), burn(b.g, s.g), burn(b.b, s.b));
            case 4: return max(b, s);
            case 5: return b + s - b * s;
            case 6: return float3(dodge(b.r, s.r), dodge(b.g, s.g), dodge(b.b, s.b));
            case 7: return float3(hard(s.r, b.r), hard(s.g, b.g), hard(s.b, b.b));
            case 8: return float3(soft(b.r, s.r), soft(b.g, s.g), soft(b.b, s.b));
            case 9: return float3(hard(b.r, s.r), hard(b.g, s.g), hard(b.b, s.b));
            case 10: return abs(b - s);
            case 11: return b + s - 2 * b * s;
            case 12: return setLum(setSat(s, sat(b)), lum(b));
            case 13: return setLum(setSat(b, sat(s)), lum(b));
            case 14: return setLum(s, lum(b));
            case 15: return setLum(b, lum(s));
            default: return s;
        }
    }
    fragment float4 mixImage(MixOut in [[stage_in]], float4 dst [[color(0)]], texture2d<float> t [[texture(0)]], texture2d<float> shape [[texture(1)]], constant float4 &u [[buffer(0)]]) {
        constexpr sampler smooth(coord::normalized, address::clamp_to_zero, filter::linear, mip_filter::linear);
        constexpr sampler edge(coord::normalized, address::clamp_to_edge, filter::linear);
        float4 s = t.sample(smooth, in.uv) * shape.sample(edge, in.at.xy / u.xy).a;
        int m = int(u.z);
        if (m == 0 || s.a <= 0 || dst.a <= 0) return s + dst * (1 - s.a);
        float3 c = mixed(m, saturate(dst.rgb / dst.a), saturate(s.rgb / s.a));
        return float4(s.rgb * (1 - dst.a) + dst.rgb * (1 - s.a) + s.a * dst.a * c, s.a + dst.a - s.a * dst.a);
    }
    /* 外形的邊：這個像素有多少在裡面。t＝角度的 cos、sin；斜的邊一個像素的寬度比較長，要照方向算 */
    static float inside(float2 p, float2 h, int shape, float2 t) {
        if (shape == 0) { float2 q = (h - abs(p)) / (abs(t.x) + abs(t.y)), o = (-h - abs(p)) / (abs(t.x) + abs(t.y)); q = saturate(q + .5f) - saturate(o + .5f); return q.x * q.y; }
        if (shape == 1) { float a = length(p / h), b = length(p / (h * h)); return b <= 1e-9f ? 1 : saturate(.5f - a * (a - 1) / b); }
        bool in = false; float near = 1e9f;
        for (int i = 0; i < 10; ++i) {
            float ia = -M_PI_F / 2 + float(i) * M_PI_F / 5, ja = ia + M_PI_F / 5;
            float2 a = float2(cos(ia), sin(ia)) * h * (i % 2 ? .45f : 1), b = float2(cos(ja), sin(ja)) * h * (i % 2 ? 1 : .45f), v = b - a;
            near = min(near, length(p - a - v * saturate(dot(p - a, v) / dot(v, v))));
            if ((a.y > p.y) != (b.y > p.y) && p.x < v.x * (p.y - a.y) / v.y + a.x) in = !in;
        }
        return saturate(.5f + (in ? near : -near));
    }
    static float4 plain(float4 c) { return float4(c.rgb / max(c.a, .00001f), c.a); }
    /* 材質本身：跟 BackdropMetal 的 material、featherMask 同一組公式，差別只有直接在畫布上算、不多複製一張 */
    fragment float4 mixGlass(MixOut in [[stage_in]], float4 dst [[color(0)]], texture2d<float> t [[texture(0)]], constant float *r [[buffer(0)]], constant float4 &u [[buffer(1)]], constant float &alpha [[buffer(2)]]) {
        constexpr sampler smooth(coord::normalized, address::clamp_to_edge, filter::linear);
        float3 at = float3(in.at.xy, 1); float2 dims = float2(r[0], r[1]), p = float2(dot(float3(r[8], r[9], r[10]), at), dot(float3(r[11], r[12], r[13]), at));
        float edge = inside(p, dims / 2, int(u.z), float2(r[2], r[5])) * alpha; if (edge <= 0) return dst;
        float2 local = p / dims + .5f; float mode = r[14]; float4 s;
        if (mode > 1.5f && mode < 2.5f) {
            s = t.sample(smooth, in.at.xy / u.xy); s.rgb *= s.a;
            if (r[28] > 0) s *= saturate((.5f - length(p / dims)) / min(.5f, r[28]));
        } else {
            float4 raw = plain(dst); float3 c = raw.rgb; float2 d = abs(local - .5f);
            if (mode < .5f) { float2 grid = r[19] * float2(1, dims.y / dims.x), size = float2(t.get_width(), t.get_height()); c = t.read(uint2(clamp(floor(local * grid), float2(0), size - 1))).rgb; }
            else if (mode < 1.5f) {
                float2 grid = float2(r[20], max(1.0f, floor(r[20] * dims.y / dims.x + .001f))), f = fract(local * grid) - .5f, q = (saturate(local - f * 2 * r[21] * .1875f / grid) - .5f) * dims;
                c = plain(t.sample(smooth, float2(r[2] * q.x + r[3] * q.y + r[4], r[5] * q.x + r[6] * q.y + r[7]) / u.xy)).rgb;
            } else if (mode < 3.5f) c = 1 - c;
            else { float l = dot(c, float3(.2126f, .7152f, .0722f));
                if (mode < 4.5f) c = float3(l); else if (mode > 5.5f) c = float3(1 - l);
                else { constexpr float3 stops[] = {float3(8,4,40),float3(45,14,124),float3(190,20,101),float3(255,85,25),float3(255,222,66),float3(255,255,238)}; l = saturate(l) * 5; int i = min(4, int(l)); c = mix(stops[i], stops[i + 1], min(1.0f, l - float(i))) / 255; } }
            float a = (1 - smoothstep(.5f - r[16], .5f, max(d.x, d.y))) * raw.a; s = float4(mix(raw.rgb, c, r[17]) * a, a);
        }
        s *= edge; return s + dst * (1 - s.a);
    }
    kernel void mixSoft(texture2d<float> t [[texture(0)]], texture2d<float, access::write> out [[texture(1)]], constant float *u [[buffer(0)]], constant uint2 &from [[buffer(1)]], uint2 p0 [[thread_position_in_grid]]) {
        constexpr sampler smooth(coord::normalized, address::clamp_to_edge, filter::linear);
        uint2 p = p0 + from; float2 uv = (float2(p) + .5f) / float2(out.get_width(), out.get_height()), way = u[0] > 0 ? float2(u[0], 0) : float2(0, u[1]);
        float4 c = t.sample(smooth, uv) * u[5];
        for (int i = 1, n = int(u[2]); i < n; ++i) { float2 d = way * u[4 + i * 2]; c += (t.sample(smooth, uv + d) + t.sample(smooth, uv - d)) * u[5 + i * 2]; }
        out.write(c, p);
    }
    """
}
