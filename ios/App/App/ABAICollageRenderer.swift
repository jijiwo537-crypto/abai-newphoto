import Foundation
import Metal

/// 原生的照片區繪製（網頁 utils/creativePhotoLayout.paintPhotoRegion ＋ utils/coveredPhoto.drawCoveredPhoto）：
///   每一格：裁切（photoCrop）→ 換算成照片像素 → 格子的點陣邊界（scenePixelEdge，像素中心在 [left,right) 才屬於這格）
///   → 每個像素反推回照片座標、雙線性取樣、邊緣夾住（＝網頁在裁切下面延伸最外排像素）
/// 空的格子塗 #0c0c0c（同網頁）。照片的濾鏡／特效先用 ABAIPipeline 處理好再交進來。
final class ABAICollageRenderer {
    static let shared = ABAICollageRenderer()
    let device: MTLDevice?
    private let queue: MTLCommandQueue?
    private var pipe: MTLComputePipelineState?
    private var sampler: MTLSamplerState?
    private(set) var setupError: String?

    static let source = """
    #include <metal_stdlib>
    using namespace metal;
    struct CellU { int4 clip; float4 map; float2 size; uint empty; uint pad; };
    kernel void cell(texture2d<float> photo [[texture(0)]], texture2d<float, access::write> dst [[texture(1)]], sampler s [[sampler(0)]],
                     constant CellU& u [[buffer(0)]], uint2 gid [[thread_position_in_grid]]) {
      int2 p = int2(gid) + u.clip.xy;
      if (p.x >= u.clip.z || p.y >= u.clip.w || p.x < 0 || p.y < 0 || p.x >= int(dst.get_width()) || p.y >= int(dst.get_height())) return;
      if (u.empty != 0) { dst.write(float4(12. / 255., 12. / 255., 12. / 255., 1.), uint2(p)); return; }
      // 畫布像素中心 → 照片像素座標：(p + .5 − i) / k
      float2 src = (float2(p) + .5 - u.map.xy) / u.map.zw;
      dst.write(photo.sample(s, src / u.size), uint2(p));
    }
    """

    private init() {
        device = MTLCreateSystemDefaultDevice()
        queue = device?.makeCommandQueue()
        guard let d = device else { setupError = "沒有 Metal 裝置"; return }
        do {
            let lib = try d.makeLibrary(source: ABAICollageRenderer.source, options: nil)
            pipe = try d.makeComputePipelineState(function: lib.makeFunction(name: "cell")!)
        } catch { setupError = "照片區著色器：\(error)" }
        let sd = MTLSamplerDescriptor(); sd.minFilter = .linear; sd.magFilter = .linear; sd.sAddressMode = .clampToEdge; sd.tAddressMode = .clampToEdge
        sampler = d.makeSamplerState(descriptor: sd)
    }
    var ready: Bool { pipe != nil && sampler != nil && queue != nil }
    private lazy var placeholder: MTLTexture? = {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false); td.usage = .shaderRead
        return device?.makeTexture(descriptor: td)
    }()

    /// region 的格子畫進 dst（canvas 像素座標，dst 要可寫）。photos[i]：第 i 格處理好的照片貼圖（nil＝空格）；
    /// x,y,w,h：照片區在畫布上的位置（同網頁 paintPhotoRegion 的參數，已經乘過縮放）
    func paint(_ region: ABAICollageLayout.Region, photos: [MTLTexture?], into dst: MTLTexture, x: Double, y: Double, w: Double, h: Double) -> Bool {
        guard ready, let q = queue, let cb = q.makeCommandBuffer() else { return false }
        let rects = ABAICollageLayout.regionRects(region, width: w, height: h)
        struct U { var clip: SIMD4<Int32>; var map: SIMD4<Float>; var size: SIMD2<Float>; var empty: UInt32; var pad: UInt32 }
        for (i, r) in rects.enumerated() where i < region.photos.count {
            /* 網頁 12/9 起每一格的邊先對齊整數像素、裁切也用對齊後的大小算（相鄰兩格剛好接上）；這裡同一套，不然差半個像素 */
            func snap(_ v: Double) -> Double { (v + 0.5).rounded(.down) }
            let dx = snap(x + r.x * w), dy = snap(y + r.y * h), dw = snap(x + (r.x + r.w) * w) - dx, dh = snap(y + (r.y + r.h) * h) - dy
            if dw <= 0 || dh <= 0 { continue }
            let left = ABAICollageLayout.scenePixelEdge(dx), top = ABAICollageLayout.scenePixelEdge(dy)
            let right = ABAICollageLayout.scenePixelEdge(dx + dw), bottom = ABAICollageLayout.scenePixelEdge(dy + dh)
            if right <= left || bottom <= top { continue }
            var u = U(clip: SIMD4(Int32(left), Int32(top), Int32(right), Int32(bottom)), map: .zero, size: SIMD2(1, 1), empty: 1, pad: 0)
            let photo = i < photos.count ? photos[i] : nil
            if let t = photo {
                let p = region.photos[i]
                let c = ABAICollageLayout.photoCrop(p, dw, dh)
                let iw = Double(t.width), ih = Double(t.height), kxp = iw / max(1, p.width), kyp = ih / max(1, p.height)
                let sx = c.sx * kxp, sy = c.sy * kyp, sw = c.sw * kxp, sh = c.sh * kyp
                let kx = dw / sw, ky = dh / sh, ix = dx - sx * kx, iy = dy - sy * ky
                u.map = SIMD4(Float(ix), Float(iy), Float(kx), Float(ky)); u.size = SIMD2(Float(iw), Float(ih)); u.empty = 0
            }
            guard let enc = cb.makeComputeCommandEncoder(), let pipe = pipe else { return false }
            enc.setComputePipelineState(pipe)
            enc.setTexture(photo ?? placeholder, index: 0); enc.setTexture(dst, index: 1); enc.setSamplerState(sampler, index: 0)
            enc.setBytes(&u, length: MemoryLayout<U>.stride, index: 0)
            let cw = right - left, ch = bottom - top, tw = pipe.threadExecutionWidth, th = max(1, pipe.maxTotalThreadsPerThreadgroup / tw)
            enc.dispatchThreadgroups(MTLSize(width: (cw + tw - 1) / tw, height: (ch + th - 1) / th, depth: 1), threadsPerThreadgroup: MTLSize(width: tw, height: th, depth: 1))
            enc.endEncoding()
        }
        cb.commit(); cb.waitUntilCompleted()
        return cb.status == .completed
    }
}
