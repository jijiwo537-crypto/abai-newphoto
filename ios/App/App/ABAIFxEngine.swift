import Foundation
import Metal

/// 原生影像引擎（Metal）第一塊：把 ABAIColorCore 烤好的 33³ 色彩表套到照片上。
///
/// 跟網頁版 utils/lutGpu.ts 的 main()（非 uFront 那條）一模一樣：
///   c = base * (size-1)/size + 0.5/size → 3D 貼圖（RGBA8、線性取樣、邊緣夾住）
///   有「無濾鏡」那張時 mix(plain, lut, weight)
///   輸出前加 ±1 階的三角分佈抖色（同一支 hash，用像素座標）
/// iPhone 上 WebKit 的 WebGL 底層就是 Metal（ANGLE），同樣的貼圖格式＋同樣的取樣器＋同樣的數學，
/// 同一支手機上結果應該逐像素一樣 —— 用實機比對測試確認（tests/native-parity）。
final class ABAIFxEngine {
    static let shared = ABAIFxEngine()

    let device: MTLDevice?
    private let queue: MTLCommandQueue?
    private let pipeline: MTLComputePipelineState?
    private let sampler: MTLSamplerState?
    private(set) var setupError: String?

    static let source = """
    #include <metal_stdlib>
    using namespace metal;
    struct Params { float scale; float offset; float mix; uint dither; uint flipY; uint height; };
    static float hashq(uint2 q) { q = q * uint2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; return float(n) * (1.0 / 4294967296.0); }
    kernel void applyLut(texture2d<float, access::read> src [[texture(0)]],
                         texture3d<float> lut [[texture(1)]],
                         texture3d<float> plain [[texture(2)]],
                         texture2d<float, access::write> dst [[texture(3)]],
                         sampler s [[sampler(0)]],
                         constant Params& p [[buffer(0)]],
                         uint2 gid [[thread_position_in_grid]]) {
        if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
        float4 px = src.read(gid);
        float3 base = clamp(px.rgb, 0.0, 1.0);
        float3 c = base * p.scale + p.offset;
        float3 colour = lut.sample(s, c).rgb;
        if (p.mix >= 0.0) colour = mix(plain.sample(s, c).rgb, colour, p.mix);
        if (p.dither != 0) {
            // gl_FragCoord 的原點在左下；網頁畫布讀回來是上下顛倒存的，所以照網頁的座標取
            uint2 q = uint2(gid.x, p.flipY != 0 ? (p.height - 1 - gid.y) : gid.y);
            float d = hashq(q) + hashq(q + uint2(7919u, 104729u)) - 1.0;
            colour = clamp(colour + d / 255.0, 0.0, 1.0);
        }
        dst.write(float4(colour, px.a), gid);
    }
    """

    private init() {
        device = MTLCreateSystemDefaultDevice()
        queue = device?.makeCommandQueue()
        var pipe: MTLComputePipelineState? = nil, samp: MTLSamplerState? = nil
        if let d = device {
            do {
                let lib = try d.makeLibrary(source: ABAIFxEngine.source, options: nil)
                if let fn = lib.makeFunction(name: "applyLut") { pipe = try d.makeComputePipelineState(function: fn) }
            } catch { setupError = "著色器：\(error.localizedDescription)" }
            let sd = MTLSamplerDescriptor()
            sd.minFilter = .linear; sd.magFilter = .linear
            sd.sAddressMode = .clampToEdge; sd.tAddressMode = .clampToEdge; sd.rAddressMode = .clampToEdge
            sd.normalizedCoordinates = true
            samp = d.makeSamplerState(descriptor: sd)
        } else { setupError = "沒有 Metal 裝置" }
        pipeline = pipe; sampler = samp
    }

    var ready: Bool { device != nil && pipeline != nil && sampler != nil && queue != nil }

    func makeLut3D(_ rgba: [UInt8], size: Int) -> MTLTexture? {
        guard let d = device else { return nil }
        let td = MTLTextureDescriptor()
        td.textureType = .type3D; td.pixelFormat = .rgba8Unorm; td.width = size; td.height = size; td.depth = size
        td.usage = .shaderRead; td.storageMode = .shared
        guard let t = d.makeTexture(descriptor: td) else { return nil }
        rgba.withUnsafeBytes { raw in
            t.replace(region: MTLRegionMake3D(0, 0, 0, size, size, size), mipmapLevel: 0, slice: 0,
                      withBytes: raw.baseAddress!, bytesPerRow: size * 4, bytesPerImage: size * size * 4)
        }
        return t
    }

    func makeImage(_ rgba: [UInt8], width: Int, height: Int, writable: Bool = false) -> MTLTexture? {
        guard let d = device else { return nil }
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: false)
        td.usage = writable ? [.shaderRead, .shaderWrite] : .shaderRead; td.storageMode = .shared
        guard let t = d.makeTexture(descriptor: td) else { return nil }
        if !rgba.isEmpty { rgba.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: width * 4) } }
        return t
    }

    /// 套色彩表。plain／mix：網頁版的「濾鏡強度」混合（mix < 0 表示不混）
    func apply(image: MTLTexture, lut: MTLTexture, size: Int, plain: MTLTexture? = nil, mix: Float = -1,
               dither: Bool = true, flipY: Bool = true, into out: MTLTexture) -> Bool {
        guard ready, let q = queue, let cb = q.makeCommandBuffer(), let enc = cb.makeComputeCommandEncoder() else { return false }
        struct P { var scale: Float; var offset: Float; var mix: Float; var dither: UInt32; var flipY: UInt32; var height: UInt32 }
        var p = P(scale: Float(size - 1) / Float(size), offset: 0.5 / Float(size), mix: mix, dither: dither ? 1 : 0, flipY: flipY ? 1 : 0, height: UInt32(out.height))
        enc.setComputePipelineState(pipeline!)
        enc.setTexture(image, index: 0); enc.setTexture(lut, index: 1); enc.setTexture(plain ?? lut, index: 2); enc.setTexture(out, index: 3)
        enc.setSamplerState(sampler!, index: 0)
        enc.setBytes(&p, length: MemoryLayout<P>.stride, index: 0)
        let w = pipeline!.threadExecutionWidth, h = max(1, pipeline!.maxTotalThreadsPerThreadgroup / w)
        enc.dispatchThreadgroups(MTLSize(width: (out.width + w - 1) / w, height: (out.height + h - 1) / h, depth: 1),
                                 threadsPerThreadgroup: MTLSize(width: w, height: h, depth: 1))
        enc.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        return cb.status == .completed
    }

    func read(_ t: MTLTexture) -> [UInt8] {
        var out = [UInt8](repeating: 0, count: t.width * t.height * 4)
        out.withUnsafeMutableBytes { t.getBytes($0.baseAddress!, bytesPerRow: t.width * 4, from: MTLRegionMake2D(0, 0, t.width, t.height), mipmapLevel: 0) }
        return out
    }
}
