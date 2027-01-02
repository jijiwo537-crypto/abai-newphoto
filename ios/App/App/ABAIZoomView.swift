//
//  ABAIZoomView.swift
//  編輯頁縮放照片時的畫面：整塊預覽區一張畫布（大小固定，縮放途中不用重新配置），
//  每一格只把「已經調好色的那張照片」取樣到現在的位置，一格不到 1 毫秒，跟得上 120 格。
//  取樣規則跟停著時的 ABAIMetalView 一樣（在 sRGB 數值上做雙線性、照片四邊對齊實體像素、角落同樣的圓角），
//  所以手指一放、換回停著的那張時看不出來。只出現在縮放途中，平常是藏著的。
//
import UIKit
import Metal
import QuartzCore

final class ABAIZoomView: UIView {
    override class var layerClass: AnyClass { CAMetalLayer.self }
    private var metal: CAMetalLayer { layer as! CAMetalLayer }
    private let queue: MTLCommandQueue
    private let pipe: MTLRenderPipelineState
    private(set) var frames = 0, missed = 0

    private static let source = """
    #include <metal_stdlib>
    using namespace metal;
    struct U { float4 photo; float4 edge; float4 bg; float radius; float pad0, pad1, pad2; };
    vertex float4 zv(uint i [[vertex_id]]) { return float4(i == 1 ? 3.0 : -1.0, i == 2 ? 3.0 : -1.0, 0, 1); }
    static float3 enc(float3 c) { float3 a = abs(c); return sign(c) * select(1.055 * pow(a, 1.0 / 2.4) - 0.055, a * 12.92, a <= 0.0031308); }
    fragment float4 zf(float4 pos [[position]], constant U &u [[buffer(0)]], texture2d<float, access::read> t [[texture(0)]]) {
        float2 p = pos.xy;
        if (p.x < u.edge.x || p.y < u.edge.y || p.x > u.edge.z || p.y > u.edge.w) return u.bg;
        float2 size = float2(t.get_width(), t.get_height());
        float2 s = (p - u.photo.xy) / u.photo.zw * size - 0.5, f0 = floor(s), f = s - f0;
        int2 hi = int2(size) - 1, a = clamp(int2(f0), int2(0), hi), b = clamp(int2(f0) + 1, int2(0), hi);
        float4 c00 = t.read(uint2(a)), c10 = t.read(uint2(b.x, a.y)), c01 = t.read(uint2(a.x, b.y)), c11 = t.read(uint2(b));
        float4 c = mix(mix(float4(enc(c00.rgb), c00.a), float4(enc(c10.rgb), c10.a), f.x), mix(float4(enc(c01.rgb), c01.a), float4(enc(c11.rgb), c11.a), f.x), f.y);
        float cover = 1;
        if (u.radius > 0) {
            float2 h = (u.edge.zw - u.edge.xy) * 0.5, q = abs(p - (u.edge.xy + h)) - (h - u.radius);
            if (q.x > 0 && q.y > 0) cover = clamp(u.radius - length(q) + 0.5, 0.0, 1.0);
        }
        return float4(c.rgb * cover + u.bg.rgb * (1 - c.a * cover), 1);
    }
    """

    init?(device: MTLDevice, queue q: MTLCommandQueue) {
        guard let lib = try? device.makeLibrary(source: Self.source, options: nil) else { return nil }
        let d = MTLRenderPipelineDescriptor()
        d.vertexFunction = lib.makeFunction(name: "zv"); d.fragmentFunction = lib.makeFunction(name: "zf")
        d.colorAttachments[0].pixelFormat = .bgr10a2Unorm
        guard let p = try? device.makeRenderPipelineState(descriptor: d) else { return nil }
        queue = q; pipe = p
        super.init(frame: .zero)
        isUserInteractionEnabled = false; isOpaque = true; isHidden = true
        metal.device = device; metal.pixelFormat = .bgr10a2Unorm; metal.framebufferOnly = true; metal.isOpaque = true
        metal.colorspace = CGColorSpace(name: CGColorSpace.displayP3)
        metal.wantsExtendedDynamicRangeContent = false
        metal.maximumDrawableCount = 3; metal.allowsNextDrawableTimeout = true
        layer.actions = ["bounds": NSNull(), "position": NSNull(), "hidden": NSNull(), "contents": NSNull()]
    }
    required init?(coder: NSCoder) { nil }
    /// 照片像素的色彩空間（編輯頁是 P3；從網頁畫布複製來的是 sRGB）
    func space(_ s: CGColorSpace?) { if let s = s { metal.colorspace = s } }

    /// photo：整張照片現在在這塊畫布裡的位置（點）。first＝剛接手的那一格：跟「顯示出來」同一次上屏，不會露出舊的一格
    func draw(_ tex: MTLTexture, photo: CGRect, radius: CGFloat, bg: SIMD4<Float>, first: Bool) -> Bool {
        let k = contentScaleFactor, size = CGSize(width: (bounds.width * k).rounded(), height: (bounds.height * k).rounded())
        guard size.width >= 1, size.height >= 1 else { return false }
        if metal.drawableSize != size { metal.drawableSize = size }
        if metal.presentsWithTransaction != first { metal.presentsWithTransaction = first }
        guard let dr = metal.nextDrawable(), let cb = queue.makeCommandBuffer() else { missed += 1; return false }
        let rp = MTLRenderPassDescriptor()
        rp.colorAttachments[0].texture = dr.texture; rp.colorAttachments[0].loadAction = .dontCare; rp.colorAttachments[0].storeAction = .store
        guard let e = cb.makeRenderCommandEncoder(descriptor: rp) else { return false }
        struct U { var photo, edge, bg: SIMD4<Float>; var radius: Float; var pad: (Float, Float, Float) }
        func snap(_ v: CGFloat) -> Float { Float((v * k).rounded(.toNearestOrAwayFromZero)) }
        var u = U(photo: SIMD4(Float(photo.minX * k), Float(photo.minY * k), Float(photo.width * k), Float(photo.height * k)),
                  edge: SIMD4(snap(photo.minX), snap(photo.minY), snap(photo.maxX), snap(photo.maxY)), bg: bg, radius: Float(radius * k), pad: (0, 0, 0))
        e.setRenderPipelineState(pipe); e.setFragmentBytes(&u, length: MemoryLayout<U>.stride, index: 0); e.setFragmentTexture(tex, index: 0)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3); e.endEncoding()
        if first { cb.commit(); cb.waitUntilScheduled(); dr.present() } else { cb.present(dr); cb.commit() }
        frames += 1
        return true
    }
}
