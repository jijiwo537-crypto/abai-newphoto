import UIKit
import Metal

/// 拖動會透出底下的東西時的畫面（合成在 ABAIMixEngine）。跟著 ABAIObjectLift 的位置每格重畫，每秒 120 格
final class ABAIMixLayer {
    /// 物件上面的每一層（由下往上）
    enum Above { case picture(MTLTexture, CGRect, blend: Int); case glass(ABAIMixEngine.Glass, ABAIMixEngine.Pose) }
    /// 會動的那個：照片（怎麼混合）或玻璃
    enum Mine { case picture(blend: Int); case glass(ABAIMixEngine.Glass) }
    let metal = CAMetalLayer()
    private let engine: ABAIMixEngine
    private var below: MTLTexture?, above: [Above] = [], mask: MTLTexture?, region = CGRect.zero, scale: CGFloat = 3
    private(set) var mine = Mine.picture(blend: 0)
    private(set) var frames = 0, missed = 0
    var isGlass: Bool { if case .glass = mine { return true }; return false }

    init?() {
        guard let e = ABAIMixEngine.shared else { return nil }
        engine = e; metal.device = e.device; metal.pixelFormat = .bgra8Unorm; metal.framebufferOnly = false; metal.isOpaque = false; metal.maximumDrawableCount = 3; metal.allowsNextDrawableTimeout = true
        metal.colorspace = CGColorSpace(name: CGColorSpace.sRGB); metal.wantsExtendedDynamicRangeContent = false
        metal.actions = ["bounds": NSNull(), "position": NSNull(), "hidden": NSNull(), "contents": NSNull()]
    }
    /// region：這塊畫面在宿主圖層裡的範圍（點）；下面、上面每一張都照它的像素畫好
    func set(below b: MTLTexture, above a: [Above], mine m: Mine, mask k: MTLTexture?, region r: CGRect) {
        below = b; above = a; mine = m; mask = k; region = r; scale = CGFloat(b.width) / max(1, r.width)
        metal.frame = r; metal.contentsScale = scale; metal.drawableSize = CGSize(width: b.width, height: b.height)
    }
    static func texture(_ i: CGImage, chain: Bool = false) -> MTLTexture? {
        guard let e = ABAIMixEngine.shared, i.bitsPerPixel == 32, let d = i.dataProvider?.data, let p = CFDataGetBytePtr(d) else { return nil }
        return e.texture(p, w: i.width, h: i.height, row: i.bytesPerRow, chain: chain)
    }
    /// corners：照片四個角（宿主圖層的點）；pose：玻璃的中心、寬高、角度（宿主圖層的點）。still＝手指沒在動：跟畫面上別的改變同一次出現
    func draw(_ tex: MTLTexture?, corners c: [CGPoint], pose p: ABAIMixEngine.Pose, still: Bool) {
        guard let low = below else { return }
        if metal.presentsWithTransaction != still { metal.presentsWithTransaction = still }
        guard let d = metal.nextDrawable(), let cb = engine.queue.makeCommandBuffer() else { missed += 1; return }
        let s = Double(scale), x0 = Double(region.minX), y0 = Double(region.minY)
        var items: [ABAIMixEngine.Item] = [.image(low, ABAIMixEngine.quad(CGRect(x: 0, y: 0, width: low.width, height: low.height)), blend: 0, mask: nil)]
        switch mine {
        case let .picture(blend):
            guard let t = tex, c.count == 4 else { missed += 1; return }
            let uv: [(Float, Float)] = [(0, 0), (1, 0), (0, 1), (1, 1)]
            items.append(.image(t, zip(c, uv).map { SIMD4(Float((Double($0.x) - x0) * s), Float((Double($0.y) - y0) * s), $1.0, $1.1) }, blend: blend, mask: mask))
        case let .glass(g): items.append(.glass(g, .init(cx: (p.cx - x0) * s, cy: (p.cy - y0) * s, w: p.w * s, h: p.h * s, rot: p.rot)))
        }
        for a in above { switch a { case let .picture(t, r, blend): items.append(.image(t, ABAIMixEngine.quad(r), blend: blend, mask: nil)); case let .glass(g, q): items.append(.glass(g, q)) } }
        guard engine.draw(items, into: d.texture, cb) else { missed += 1; return }
        if still { cb.commit(); cb.waitUntilScheduled(); d.present() } else { cb.present(d); cb.commit() }
        frames += 1
    }
    func close() { metal.removeFromSuperlayer(); below = nil; above = []; mask = nil; engine.rest() }
}
