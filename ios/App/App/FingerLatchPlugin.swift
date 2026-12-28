import UIKit
import WebKit
import Capacitor

/// 讓正在拖動、縮放、旋轉的東西一秒跟手 120 次。
///
/// 網頁每秒最多更新 60 次（WebKit 的限制，沒有公開的開關）。物件該在哪裡、要不要吸附、什麼時候震動，仍然全部由網頁決定；
/// 這裡只在兩次網頁更新「之間」，照手指最新的位置把同一個圖層補移過去：
///   畫面上的位置 ＝ 網頁上一次畫的位置 ＋（手指現在的位置 － 網頁畫那一次用的手指位置）
/// 所以沒有換圖、沒有放手時的交接；這裡哪一步沒接上，就只是回到原本的 60 格。
///
/// 怎麼知道網頁哪一次畫的用了哪個手指位置：東西裡面放一個看不見的小捲動區當記號，
/// 記號的內容寬度就是「第幾次」。寬度跟位置在同一次畫面更新送到，永遠對得上。只用公開的 UIKit 介面。
final class ABAITouches: UIGestureRecognizer {
    private(set) var list: [UITouch] = []
    private(set) var lifted: [CGPoint] = []
    var onChange: (() -> Void)?
    override init(target: Any?, action: Selector?) {
        super.init(target: target, action: action)
        cancelsTouchesInView = false; delaysTouchesBegan = false; delaysTouchesEnded = false
    }
    override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
    override func shouldRequireFailure(of other: UIGestureRecognizer) -> Bool { false }
    override func shouldBeRequiredToFail(by other: UIGestureRecognizer) -> Bool { false }
    var points: [CGPoint] { list.map { $0.location(in: view) } }
    override func touchesBegan(_ t: Set<UITouch>, with e: UIEvent) { for x in t where !list.contains(x) { list.append(x) }; lifted = [] }
    override func touchesMoved(_ t: Set<UITouch>, with e: UIEvent) { onChange?() }
    private func up(_ t: Set<UITouch>) {
        /* 少一根手指：停在離開那一刻，等網頁收尾（剩下的手指再動也不能拿來補） */
        if lifted.isEmpty { lifted = points }
        list.removeAll { t.contains($0) }
        if list.isEmpty { state = .failed }
    }
    override func touchesEnded(_ t: Set<UITouch>, with e: UIEvent) { up(t) }
    override func touchesCancelled(_ t: Set<UITouch>, with e: UIEvent) { up(t) }
    override func reset() { list = [] }
    func clearLift() { if list.isEmpty { lifted = [] } }
}

@objc(FingerLatchPlugin)
public class FingerLatchPlugin: CAPPlugin, CAPBridgedPlugin, WKScriptMessageHandler {
    public let identifier = "FingerLatchPlugin"
    public let jsName = "ABAIFingerLatch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fakeFinger", returnType: CAPPluginReturnPromise),
    ]

    /// 網頁某一次畫面用的手指位置，以及那一刻哪些方向可以跟著手指走（吸住、頂到極限的方向不補）
    private struct Shot { var pts: [CGPoint]; var x, y, s, r: Bool; var c: CGPoint; var end: Bool }
    /// 一個跟著走的圖層
    private final class Target {
        let id: Int; weak var mark: UIScrollView?; let host: UIView
        var pos: CGPoint, tf: CATransform3D, watching: [NSKeyValueObservation] = [], writing = false
        init(_ id: Int, _ mark: UIScrollView, _ host: UIView) { self.id = id; self.mark = mark; self.host = host; pos = host.layer.position; tf = host.layer.transform }
        var seq: Int { guard let m = mark, m.bounds.width > 0 else { return -1 }; return Int((m.contentSize.width / m.bounds.width).rounded()) - 2 }
    }
    private var touches: ABAITouches?
    private var link: CADisplayLink?
    private var ids: [Int] = [], shots: [Int: Shot] = [:], targets: [Target] = [], began: CFTimeInterval = 0, session = 0, ending: CFTimeInterval?
    private var fake: ((CFTimeInterval) -> [CGPoint])?
    private var rec = Rec()
    private struct Rec { var ticks = 0, moved = 0, commits = 0, missing = 0, attached = 0, wanted = 0; var last: CFTimeInterval = 0, slowest: CFTimeInterval = 0, t0: CFTimeInterval = 0, t1: CFTimeInterval = 0, attachMs = -1.0, maxFix: CGFloat = 0, why = ""; var path: [[Double]] = [] }

    public override func load() {
        DispatchQueue.main.async { [weak self] in
            guard let self, let web = self.bridge?.webView else { return }
            web.configuration.userContentController.add(Weak(self), name: "abaiLatch")
        }
        NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.finish("背景") }
    }
    /// 訊息通道會一直抓住處理者，隔一層才不會漏掉
    private final class Weak: NSObject, WKScriptMessageHandler { weak var p: FingerLatchPlugin?; init(_ p: FingerLatchPlugin) { self.p = p }
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { p?.userContentController(c, didReceive: m) } }

    /// 網頁端先問「在不在」才會用這個外掛（見 nativeBridge 的 nativePlugin）；沒有這個回應就會一直退回網頁畫
    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }
    @objc func watch(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? true
        DispatchQueue.main.async {
            if on, self.touches == nil, let web = self.bridge?.webView { let t = ABAITouches(target: nil, action: nil); web.addGestureRecognizer(t); self.touches = t }
            if !on { self.finish("關閉"); if let t = self.touches { t.view?.removeGestureRecognizer(t) }; self.touches = nil }
            call.resolve()
        }
    }

    /// 網頁直接送來的訊息：在主執行緒、照順序，而且一定比同一格的畫面更新早到
    public func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let o = m.body as? [String: Any], let op = o["op"] as? String else { return }
        func n(_ k: String) -> CGFloat { CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }
        func b(_ k: String) -> Bool { (o[k] as? NSNumber)?.boolValue ?? false }
        switch op {
        case "begin":
            finish("換下一次"); ids = (o["ids"] as? [NSNumber])?.map(\.intValue) ?? []; shots = [:]; session += 1; ending = nil
            began = CACurrentMediaTime(); rec = Rec(); rec.t0 = began; rec.wanted = ids.count
            let l = CADisplayLink(target: Relay(self), selector: #selector(Relay.tick(_:)))
            l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
            l.add(to: .main, forMode: .common); link = l
        case "shot":
            guard link != nil else { return }
            let p = (o["pts"] as? [[NSNumber]] ?? []).compactMap { $0.count == 2 ? CGPoint(x: $0[0].doubleValue, y: $0[1].doubleValue) : nil }
            shots[Int(n("seq"))] = Shot(pts: p, x: b("x"), y: b("y"), s: b("s"), r: b("r"), c: CGPoint(x: n("cx"), y: n("cy")), end: b("end"))
            if b("end") { ending = CACurrentMediaTime() }
            if shots.count > 40 { let now = Int(n("seq")); shots = shots.filter { (now - $0.key + 64) % 64 < 24 } }
        case "stop": finish("")
        default: break
        }
    }

    private var fingers: [CGPoint] { if let f = fake { return f(CACurrentMediaTime()) }; guard let t = touches else { return [] }; return t.lifted.isEmpty ? t.points : t.lifted }

    /// 記號長這樣：內容高是框高的 600＋10×編號 倍。別的捲動區不可能是這個比例
    private func attach() {
        guard targets.count < ids.count, let web = bridge?.webView else { return }
        var want = Set(ids); targets.forEach { want.remove($0.id) }
        func look(_ v: UIView) {
            if want.isEmpty { return }
            if let s = v as? UIScrollView, s !== web.scrollView, s.bounds.height > 0, s.bounds.height < 60 {
                let q = (s.contentSize.height / s.bounds.height - 600) / 10, id = Int(q.rounded())
                if abs(q - CGFloat(id)) < 0.25, want.contains(id), let h = Self.host(of: s) {
                    want.remove(id); let t = Target(id, s, h); targets.append(t)
                    let again: () -> Void = { [weak self, weak t] in guard let self, let t, !t.writing else { return }; self.webMoved(t) }
                    t.watching = [h.layer.observe(\.position) { _, _ in again() }, h.layer.observe(\.transform) { _, _ in again() }, s.observe(\.contentSize) { [weak self, weak t] _, _ in if let t { self?.place(t) } }]
                    rec.attached += 1; if rec.attachMs < 0 { rec.attachMs = (CACurrentMediaTime() - began) * 1000 }
                }
            }
            for c in v.subviews { look(c) }
        }
        look(web.scrollView)
    }
    /// 記號 → 它自己的圖層 → 要跟著走的那個東西
    private static func host(of s: UIScrollView) -> UIView? { s.superview?.superview }

    /// 網頁把這個圖層放到新的位置了
    private func webMoved(_ t: Target) { t.pos = t.host.layer.position; t.tf = t.host.layer.transform; rec.commits += 1; place(t) }

    private func place(_ t: Target) {
        guard let web = bridge?.webView, let sup = t.host.layer.superlayer else { return }
        let seq = t.seq
        var fix = CGAffineTransform.identity
        if let s = shots[seq], !s.end { fix = Self.delta(s, fingers) } else if shots[seq] == nil { rec.missing += 1; return }
        /* 圖層的座標 → 畫面座標（上層可能有縮放） */
        let o = sup.convert(CGPoint.zero, to: web.layer), i = sup.convert(CGPoint(x: 1, y: 0), to: web.layer), j = sup.convert(CGPoint(x: 0, y: 1), to: web.layer)
        let a = CGAffineTransform(a: i.x - o.x, b: i.y - o.y, c: j.x - o.x, d: j.y - o.y, tx: o.x, ty: o.y)
        guard abs(a.a * a.d - a.b * a.c) > 1e-9 else { return }
        let d = a.concatenating(fix).concatenating(a.inverted())
        let pos = t.pos.applying(d), lin = CATransform3DMakeAffineTransform(CGAffineTransform(a: d.a, b: d.b, c: d.c, d: d.d, tx: 0, ty: 0))
        let tf = fix.isIdentity || (abs(d.a - 1) < 1e-9 && abs(d.b) < 1e-9 && abs(d.c) < 1e-9 && abs(d.d - 1) < 1e-9) ? t.tf : CATransform3DConcat(t.tf, lin)
        t.writing = true
        CATransaction.begin(); CATransaction.setDisableActions(true)
        if t.host.layer.position != pos { t.host.layer.position = pos }
        if !CATransform3DEqualToTransform(t.host.layer.transform, tf) { t.host.layer.transform = tf }
        CATransaction.commit(); t.writing = false
        let c = t.pos.applying(a), c2 = pos.applying(a); rec.maxFix = max(rec.maxFix, hypot(c2.x - c.x, c2.y - c.y))
    }

    /// 網頁那一次之後，手指又走了多少
    private static func delta(_ s: Shot, _ now: [CGPoint]) -> CGAffineTransform {
        if s.pts.count == 1, let q = now.first {
            /* 網頁的手指跟這裡的手指差太遠：不是同一根，不補 */
            let dx = q.x - s.pts[0].x, dy = q.y - s.pts[0].y; guard hypot(dx, dy) < 240 else { return .identity }
            return CGAffineTransform(translationX: s.x ? dx : 0, y: s.y ? dy : 0)
        }
        guard s.pts.count == 2, now.count >= 2 else { return .identity }
        var p = now[0], q = now[1]; let a = s.pts[0], b = s.pts[1]
        if hypot(p.x - a.x, p.y - a.y) + hypot(q.x - b.x, q.y - b.y) > hypot(p.x - b.x, p.y - b.y) + hypot(q.x - a.x, q.y - a.y) { swap(&p, &q) }
        let d0 = hypot(b.x - a.x, b.y - a.y), d1 = hypot(q.x - p.x, q.y - p.y); guard d0 > 8, d1 > 8 else { return .identity }
        let k = s.s ? max(0.5, min(2, d1 / d0)) : 1
        var r = atan2(q.y - p.y, q.x - p.x) - atan2(b.y - a.y, b.x - a.x); if r > .pi { r -= 2 * .pi }; if r < -.pi { r += 2 * .pi }; if !s.r { r = 0 }
        return CGAffineTransform(translationX: -s.c.x, y: -s.c.y).concatenating(CGAffineTransform(scaleX: k, y: k)).concatenating(CGAffineTransform(rotationAngle: r)).concatenating(CGAffineTransform(translationX: s.c.x, y: s.c.y))
    }

    fileprivate func tick(_ l: CADisplayLink) {
        let now = CACurrentMediaTime()
        if rec.last > 0 { rec.slowest = max(rec.slowest, l.timestamp - rec.last) }; rec.last = l.timestamp; rec.ticks += 1
        if targets.count < ids.count, now - began < 1.5 { attach() }
        for t in targets where t.mark?.superview == nil || t.host.superview == nil { t.watching = []; rec.why = "圖層換掉了" }
        targets.removeAll { $0.watching.isEmpty }
        for t in targets { let p = t.host.layer.position; place(t); if p != t.host.layer.position { rec.moved += 1 } }
        if let t = targets.first, let web = bridge?.webView, fake != nil, rec.path.count < 1500 {
            let r = t.host.layer.convert(t.host.layer.bounds, to: web.layer), f = fingers.first ?? .zero
            rec.path.append([l.targetTimestamp, Double(r.midX), Double(r.midY), Double(r.width), Double(f.x), Double(f.y), Double(t.seq)])
        }
        /* 網頁說結束了：等它最後那一次畫面到了就收；0.4 秒還沒到也收 */
        if let e = ending { let landed = targets.allSatisfy { shots[$0.seq]?.end == true }; if landed && !targets.isEmpty || now - e > 0.4 { finish(landed ? "" : "最後一格沒等到") } }
        else if fake == nil, let t = touches, t.list.isEmpty, now - began > 0.05 { ending = now }
    }
    private func finish(_ why: String) {
        guard link != nil else { return }
        link?.invalidate(); link = nil; rec.t1 = CACurrentMediaTime(); if !why.isEmpty { rec.why = why }
        for t in targets {
            t.watching.forEach { $0.invalidate() }; t.watching = []
            /* 回到網頁認定的位置 */
            CATransaction.begin(); CATransaction.setDisableActions(true); t.host.layer.position = t.pos; t.host.layer.transform = t.tf; CATransaction.commit()
        }
        targets = []; ids = []; shots = [:]; ending = nil; touches?.clearLift()
    }
    private final class Relay { weak var p: FingerLatchPlugin?; init(_ p: FingerLatchPlugin) { self.p = p }
        @objc func tick(_ l: CADisplayLink) { if let p { p.tick(l) } else { l.invalidate() } } }

    /// 上一次手勢：畫了幾格、最久隔多久、接上幾個圖層（測試用）
    @objc func stats(_ call: CAPPluginCall) { DispatchQueue.main.async {
        let r = self.rec, end = r.t1 > 0 ? r.t1 : CACurrentMediaTime()
        call.resolve(["ticks": r.ticks, "ms": (end - r.t0) * 1000, "slowest": r.slowest * 1000, "moved": r.moved, "commits": r.commits, "missing": r.missing, "attached": r.attached, "wanted": r.wanted, "attachMs": r.attachMs,
                      "maxFix": Double(r.maxFix), "why": r.why, "path": r.path, "running": self.link != nil, "maxHz": UIScreen.main.maximumFramesPerSecond, "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled])
    } }
    /// 測試用的假手指：網頁送不出真的觸控，兩邊照同一個時鐘、同一條路線算手指在哪
    @objc func fakeFinger(_ call: CAPPluginCall) {
        #if DEBUG
        let on = call.getBool("on") ?? false, kind = call.getString("kind") ?? "drag"
        let t0 = call.getDouble("t0") ?? 0, x = call.getDouble("x") ?? 0, y = call.getDouble("y") ?? 0, ax = call.getDouble("ax") ?? 0, ay = call.getDouble("ay") ?? 0, w = call.getDouble("w") ?? 1000, r = call.getDouble("r") ?? 60, turn = call.getDouble("turn") ?? 0
        let clock = Date().timeIntervalSince1970 * 1000 - CACurrentMediaTime() * 1000
        DispatchQueue.main.async {
            self.fake = !on ? nil : { now in
                let u = max(0, now * 1000 + clock - t0) / w * 2 * .pi, s = sin(u), c = 1 - cos(u)
                if kind == "drag" { return [CGPoint(x: x + ax * s, y: y + ay * c / 2)] }
                let k = r * (1 + ax * s), a = turn * s; return [CGPoint(x: x - k * cos(a), y: y - k * sin(a)), CGPoint(x: x + k * cos(a), y: y + k * sin(a))]
            }
            call.resolve()
        }
        #else
        call.reject("只有測試版有")
        #endif
    }
}
