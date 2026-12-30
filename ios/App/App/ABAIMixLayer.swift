import UIKit
import Metal

/// 拖動會透出底下的東西時的畫面（合成在 ABAIMixEngine）。跟著 ABAIObjectLift 的位置每格重畫，每秒 120 格
final class ABAIMixLayer {
    /// 物件上面的每一層（由下往上）
    enum Above { case picture(MTLTexture, CGRect, blend: Int); case glass(ABAIMixEngine.Glass, ABAIMixEngine.Pose) }
    /// 會動的那個：照片（怎麼混合）或玻璃
    enum Mine { case picture(blend: Int); case glass(ABAIMixEngine.Glass) }
    /// 一定要在主執行緒建立（第一次用到是 set）。貼圖是在背景準備的，圖層如果也在背景建立，
    /// 系統不會把它送上螢幕：程式每格都畫了，手機上卻是黑的（12/30 實機：畫了 190 格、上螢幕 0 格）
    private(set) lazy var metal: CAMetalLayer = {
        dispatchPrecondition(condition: .onQueue(.main))
        let l = CAMetalLayer(); l.device = engine.device; l.pixelFormat = .bgra8Unorm; l.framebufferOnly = false; l.isOpaque = false; l.maximumDrawableCount = 3; l.allowsNextDrawableTimeout = true
        l.colorspace = CGColorSpace(name: CGColorSpace.sRGB); l.wantsExtendedDynamicRangeContent = false
        l.actions = ["bounds": NSNull(), "position": NSNull(), "hidden": NSNull(), "contents": NSNull()]
        return l
    }()
    private let engine: ABAIMixEngine
    private var below: MTLTexture?, above: [Above] = [], mask: MTLTexture?, region = CGRect.zero, scale: CGFloat = 3
    private(set) var mine = Mine.picture(blend: 0)
    private(set) var frames = 0, missed = 0, errors = 0
    /// 系統回報真的顯示到螢幕上的格數（畫了但沒上螢幕的不算）
    private(set) var shown = 0
    /// 專業測試：最近一段手勢裡，等系統給畫布最久幾毫秒、畫一格最久幾毫秒、切換同步方式幾次
    var slow = (wait: 0.0, draw: 0.0, turns: 0)
    /// 專業測試：同一段手勢裡，螢幕上相鄰兩格實際隔最久幾毫秒（系統回報的上屏時間）、畫布還沒到所以晚一格畫的次數
    var screen = (gap: 0.0, late: 0, first: 0.0)
    private var lastShown = 0.0, linked = false, revealed = 0.0
    /// 專業測試：畫好交出去到真的上屏，每一格幾毫秒；direct＝照舊在主執行緒等畫布（對照用）
    var delays: [Double] = [], direct = false
    /// 現身那一刻：之前藏著畫的不算；到第一格真的上屏隔多久另外記
    func reveal() { lastShown = 0; revealed = CACurrentMediaTime() }
    /// 這一格沒有東西要畫：下一次上屏的間隔不算停頓
    func rested() { linked = false }

    // MARK: 先拿好下一張畫布
    /* 系統給畫布有時要等 10 毫秒以上（網頁同時在重畫時）。在背景先拿好，主執行緒不等；還沒到就下一格再畫最新的位置 */
    private let fetcher = DispatchQueue(label: "abai.mix.drawable", qos: .userInteractive), gate = NSLock()
    private var ahead: CAMetalDrawable?, asking = false
    private func ask() {
        gate.lock(); let go = !asking && ahead == nil; if go { asking = true }; gate.unlock()
        guard go else { return }
        let l = metal
        fetcher.async { [weak self] in autoreleasepool {
            let d = l.nextDrawable(); guard let s = self else { return }
            s.gate.lock(); s.ahead = d; s.asking = false; s.gate.unlock()
        } }
    }
    private func take() -> CAMetalDrawable? { gate.lock(); defer { gate.unlock() }; let d = ahead; ahead = nil; return d }
    /// 改圖層設定、同步上屏之前：等背景那次拿完，還沒用的還給系統
    private func settle() { fetcher.sync {}; _ = take() }
    private var last: [ABAIMixEngine.Item] = []
    var isGlass: Bool { if case .glass = mine { return true }; return false }

    init?() {
        guard let e = ABAIMixEngine.shared else { return nil }
        engine = e
    }
    /// region：這塊畫面在宿主圖層裡的範圍（點）；下面、上面每一張都照它的像素畫好
    func set(below b: MTLTexture, above a: [Above], mine m: Mine, mask k: MTLTexture?, region r: CGRect) {
        below = b; above = a; mine = m; mask = k; region = r; scale = CGFloat(b.width) / max(1, r.width)
        settle(); metal.frame = r; metal.contentsScale = scale; metal.drawableSize = CGSize(width: b.width, height: b.height)
    }
    static func texture(_ i: CGImage, chain: Bool = false) -> MTLTexture? {
        guard let e = ABAIMixEngine.shared, i.bitsPerPixel == 32, let d = i.dataProvider?.data, let p = CFDataGetBytePtr(d) else { return nil }
        return e.texture(p, w: i.width, h: i.height, row: i.bytesPerRow, chain: chain)
    }
    /// corners：照片四個角（宿主圖層的點）；pose：玻璃的中心、寬高、角度（宿主圖層的點）。still＝手指沒在動：跟畫面上別的改變同一次出現
    func draw(_ tex: MTLTexture?, corners c: [CGPoint], pose p: ABAIMixEngine.Pose, still: Bool) -> Bool {
        guard let low = below else { return true }
        let t0 = CACurrentMediaTime(); defer { slow.draw = max(slow.draw, (CACurrentMediaTime() - t0) * 1000) }
        if still || metal.presentsWithTransaction { settle() }
        if metal.presentsWithTransaction != still { metal.presentsWithTransaction = still; slow.turns += 1 }
        let next = still || direct ? metal.nextDrawable() : take()
        if !still, next == nil { screen.late += 1; ask(); return false }
        slow.wait = max(slow.wait, (CACurrentMediaTime() - t0) * 1000)
        guard let d = next, let cb = engine.queue.makeCommandBuffer() else { missed += 1; return true }
        let s = Double(scale), x0 = Double(region.minX), y0 = Double(region.minY)
        var items: [ABAIMixEngine.Item] = [.image(low, ABAIMixEngine.quad(CGRect(x: 0, y: 0, width: low.width, height: low.height)), blend: 0, mask: nil)]
        switch mine {
        case let .picture(blend):
            guard let t = tex, c.count == 4 else { missed += 1; return true }
            let uv: [(Float, Float)] = [(0, 0), (1, 0), (0, 1), (1, 1)]
            items.append(.image(t, zip(c, uv).map { SIMD4(Float((Double($0.x) - x0) * s), Float((Double($0.y) - y0) * s), $1.0, $1.1) }, blend: blend, mask: mask))
        case let .glass(g): items.append(.glass(g, .init(cx: (p.cx - x0) * s, cy: (p.cy - y0) * s, w: p.w * s, h: p.h * s, rot: p.rot)))
        }
        for a in above { switch a { case let .picture(t, r, blend): items.append(.image(t, ABAIMixEngine.quad(r), blend: blend, mask: nil)); case let .glass(g, q): items.append(.glass(g, q)) } }
        guard engine.draw(items, into: d.texture, cb) else { missed += 1; return true }
        last = items; cb.addCompletedHandler { [weak self] c in if c.status == .error { DispatchQueue.main.async { self?.errors += 1 } } }
        let joined = linked; linked = !still
        d.addPresentedHandler { [weak self] q in let at = q.presentedTime; if at > 0 { DispatchQueue.main.async {
            guard let s = self else { return }
            if !still, s.delays.count < 400 { s.delays.append((at - t0) * 1000) }
            s.shown += 1; if s.revealed > 0, at >= s.revealed { s.screen.first = (at - s.revealed) * 1000; s.revealed = 0 }; if joined, s.lastShown > 0 { s.screen.gap = max(s.screen.gap, (at - s.lastShown) * 1000) }; s.lastShown = at
        } } }
        if still { cb.commit(); cb.waitUntilScheduled(); d.present() } else { cb.present(d); cb.commit(); if !direct { ask() } }
        frames += 1; return true
    }
    /// 專業測試：把現在這一格另外畫一次讀回來（不經過螢幕、不經過系統截圖）
    private func read() -> (px: [UInt8], w: Int, h: Int)? {
        guard let b = below, !last.isEmpty else { return nil }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: b.width, height: b.height, mipmapped: false); d.usage = [.renderTarget, .shaderRead]; d.storageMode = .shared
        guard let t = engine.device.makeTexture(descriptor: d), let cb = engine.queue.makeCommandBuffer(), engine.draw(last, into: t, cb) else { return nil }
        cb.commit(); cb.waitUntilCompleted(); guard cb.status == .completed else { return nil }
        let row = b.width * 4; var px = [UInt8](repeating: 0, count: row * b.height)
        t.getBytes(&px, bytesPerRow: row, from: MTLRegionMake2D(0, 0, b.width, b.height), mipmapLevel: 0)
        return (px, b.width, b.height)
    }
    /// 平均色
    func shot() -> [Double]? {
        guard let r = read() else { return nil }
        var sum = [0.0, 0.0, 0.0], n = 0.0
        for y in stride(from: 0, to: r.h, by: 7) { for x in stride(from: 0, to: r.w, by: 7) { let i = (y * r.w + x) * 4; for c in 0..<3 { sum[c] += Double(r.px[i + 2 - c]) }; n += 1 } }
        return sum.map { $0 / max(1, n) }
    }
    /// 讀回來的那張用一般圖層蓋在同一個位置：系統截圖拍不到 Metal 時，用它核對內容和位置（不能證明螢幕真的有顯示，那要看 shown）
    private var double: CALayer?
    func stand(_ on: Bool) {
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        double?.removeFromSuperlayer(); double = nil
        guard on, let r = read(), let p = CGDataProvider(data: Data(r.px) as CFData), let up = metal.superlayer, let space = CGColorSpace(name: CGColorSpace.sRGB),
              let i = CGImage(width: r.w, height: r.h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: r.w * 4, space: space, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue), provider: p, decode: nil, shouldInterpolate: true, intent: .defaultIntent) else { return }
        let l = CALayer(); l.contents = i; l.contentsGravity = .resize; l.frame = metal.frame; up.insertSublayer(l, above: metal); double = l
    }
    func close() { stand(false); settle(); metal.removeFromSuperlayer(); last = []; below = nil; above = []; mask = nil; engine.rest() }
}
