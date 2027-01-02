import UIKit

/// 跨頁拼圖欄位升降（12/31）：欄位和頁面的位移縮放由網頁交給系統動畫播，播的地方就在 App 這一側（CAAnimation），
/// 舊系統沒有要求高更新率、通常只給 60（iOS 27 實測本來就是 120）。這裡找到「這一次」的那幾個動畫，換成同一段、但要求 80～120 的版本，
/// 並把頁面動畫真正的開始時間交給原生的加號，兩邊用同一個起點，不必各自猜時間。
/// 找不到就什麼都不做：照原本的 60 播，畫面內容完全一樣。
final class ABAISheetClock: NSObject {
    static let shared = ABAISheetClock()
    static let fast = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
    private var link: CADisplayLink?
    private var until: CFTimeInterval = 0, duration = 0.32
    private weak var root: CALayer?
    private var asked: CFTimeInterval = 0, ready: ((CFTimeInterval) -> Void)?, giveUp: CFTimeInterval = 0, needPage = false
    private var early: CFRunLoopObserver?
    #if DEBUG
    /// 測試用：找到幾個、原本要求多少、頁面動畫每一格走到哪（跟加號比）
    private(set) var tree: [String] = [], late: Double = -1
    private func dump(_ a: CAAnimation) -> String { "\(type(of: a))[b\(String(format: "%.3f", a.beginTime)) d\(a.duration > 1e6 ? -1 : a.duration) \((a as? CAPropertyAnimation)?.keyPath ?? "") \(a.preferredFrameRateRange.preferred)]" + (((a as? CAAnimationGroup)?.animations).map { "{" + $0.map(dump).joined(separator: ",") + "}" } ?? "") }
    /// base：加號的位置拿掉動畫位移之後在哪裡（整路都要等於網頁說的終點）
    struct Sample { var at: CFTimeInterval; var page: CGFloat; var plus: CGFloat; var base: CGFloat; var zoom: CGFloat; /** 頁面那一層在畫面上真正的左邊和寬度（圖換成清楚的那張時，變換會改、看到的不變） */ var left: CGFloat = 0, wide: CGFloat = 0 }
    /// 頁面動畫還沒出現時加號的位移（要停在原地不動）
    private(set) var pre: [Double] = []
    private(set) var found = 0, wanted: Float = 0, kinds: [String] = [], samples: [Sample] = []
    private weak var pageLayer: CALayer?
    weak var plusLayer: CALayer?
    private var sampling = false
    func resetStats() { found = 0; wanted = 0; kinds = []; samples = []; pre = []; tree = []; late = -1; pageLayer = nil; plusLayer = nil; sampling = true }
    #endif

    private override init() { super.init() }

    /// duration：這次升降多久（秒）。begin：頁面動畫開始的時間（CACurrentMediaTime 的時鐘）；0.12 秒內找不到就用現在。
    /// page：頁面這次一定會縮放 → 一直等到看見它（最多 0.8 秒）。頁面那一格畫得久時，以前等 0.08 秒就先走，加號會比頁面早兩格（12/31 使用者錄影）
    func follow(_ root: CALayer, duration: Double, page: Bool = false, begin: ((CFTimeInterval) -> Void)? = nil) {
        self.root = root; self.duration = duration
        let now = CACurrentMediaTime(); until = max(until, now + 0.12)
        if let begin {
            ready = begin; needPage = page; giveUp = now + (page ? 0.8 : 0.12); asked = now
            /* 頁面的動畫掛上去的同一輪、畫面送出去之前就接上，第一格就同步（等下一次螢幕更新才看會晚一格） */
            if early == nil {
                let o = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue | CFRunLoopActivity.exit.rawValue, true, 1_999_000) { [weak self] _, _ in
                    guard let self else { return }
                    if self.ready != nil { self.sweep() }; if self.ready == nil { self.dropEarly() }
                }
                early = o; CFRunLoopAddObserver(CFRunLoopGetMain(), o, .commonModes)
            }
        }
        sweep()
        if link == nil {
            let l = CADisplayLink(target: self, selector: #selector(tick)); l.preferredFrameRateRange = Self.fast
            l.add(to: .main, forMode: .common); link = l
        }
    }
    private func dropEarly() { if let o = early { CFRunLoopRemoveObserver(CFRunLoopGetMain(), o, .commonModes); early = nil } }
    /// 已經走完或被打斷：不用再等頁面
    func stopWaiting() { ready = nil; dropEarly() }
    /// 這一次升降用的動畫：長度剛好一樣的才算。iOS 27 起系統把它包在「長度無限」的群組裡（而且本來就用 120），要往裡面找；回傳它在群組裡的起點。
    /// sheet、sheetSlide 是我們自己原生按鈕的動畫，不能當成頁面的
    private func inner(_ a: CAAnimation) -> CFTimeInterval? {
        if abs(a.duration - duration) < 0.004 { return 0 }
        for x in (a as? CAAnimationGroup)?.animations ?? [] { if let t = inner(x) { return x.beginTime + t } }
        return nil
    }
    private func each(_ l: CALayer, _ body: (CALayer, String, CAAnimation) -> Void) {
        for k in l.animationKeys() ?? [] where k != "sheetSlide" && k != "sheet" { if let a = l.animation(forKey: k), inner(a) != nil { body(l, k, a) } }
        for s in l.sublayers ?? [] { each(s, body) }
    }
    /// 頁面那一段會縮放，欄位只有上下移動：同時在播時，加號要跟的是頁面
    private func scales(_ a: CAAnimation) -> Bool {
        if let g = a as? CAAnimationGroup { return (g.animations ?? []).contains { scales($0) } }
        /* 系統常把「移動、縮放」拆成兩段，各用一個 valueFunction，數值只是一般數字 */
        if let f = (a as? CAPropertyAnimation)?.valueFunction?.name { return f == .scale || f == .scaleX || f == .scaleY }
        let v = (a as? CAKeyframeAnimation)?.values ?? [(a as? CABasicAnimation)?.fromValue, (a as? CABasicAnimation)?.toValue].compactMap { $0 }
        return v.contains { ($0 as? NSValue).map { String(cString: $0.objCType).contains("CATransform3D") && abs($0.caTransform3DValue.m11 - 1) > 1e-4 } ?? false }
    }
    private func sweep() {
        guard let root else { return }
        var hits: [(CALayer, String, CAAnimation)] = []
        each(root) { hits.append(($0, $1, $2)) }
        var start: (at: CFTimeInterval, layer: CALayer, page: Bool)?
        let now = CACurrentMediaTime()
        for (l, k, a) in hits {
            let local = l.convertTime(now, from: nil), at = a.beginTime > 0 ? a.beginTime : local, real = at + (inner(a) ?? 0)
            /* 頁面動畫可能比加號的指令早到或晚到，所以看它「什麼時候開始」，不看它先前在不在 */
            let t = l.convertTime(real, to: nil)
            if ready != nil, t > asked - 0.15 { let page = scales(a); if start == nil || (page && !start!.page) || (page == start!.page && t > start!.at) { start = (t, l, page) } }
            #if DEBUG
            if tree.count < 6 { tree.append(dump(a)) }
            #endif
            guard a.preferredFrameRateRange.preferred != Self.fast.preferred, let c = a.copy() as? CAAnimation else { continue }
            #if DEBUG
            found += 1; wanted = max(wanted, a.preferredFrameRateRange.maximum); kinds.append("\(type(of: a)):\((a as? CAPropertyAnimation)?.keyPath ?? "")")
            #endif
            c.beginTime = at; c.preferredFrameRateRange = Self.fast
            if let g = c as? CAAnimationGroup { g.animations = g.animations?.map { x in let y = x.copy() as! CAAnimation; y.preferredFrameRateRange = Self.fast; return y } }
            l.add(c, forKey: k)
        }
        /* 只看到欄位、還沒看到頁面：再等一下（最多 80 毫秒），頁面沒有縮放（欄位高度不影響頁面）才用欄位的時間 */
        if let start, let go = ready, start.page || (!needPage && now > giveUp - 0.04) {
            /* 接上之後馬上送出去：新系統要等所有畫面更新的回呼跑完才一起送，頁面要是早一步送出，加號就會晚一格才動（1/2 實機量到第一格差 6～38 點） */
            ready = nil; go(start.at); CATransaction.flush()
            #if DEBUG
            late = now - start.at
            pageLayer = start.layer
            #endif
        } else if let go = ready, now > giveUp { ready = nil; go(now) }
    }
    @objc private func tick(_ l: CADisplayLink) {
        let now = CACurrentMediaTime()
        if now < until || ready != nil { sweep() }
        #if DEBUG
        if sampling {
            if pageLayer == nil, let q = plusLayer?.presentation(), let home = plusLayer { pre.append(Double(q.position.x - home.position.x)) }
            if let p = pageLayer?.presentation(), let q = plusLayer?.presentation(), let home = plusLayer { let seen = (root?.presentation() ?? root).map { p.convert(p.bounds, to: $0) } ?? .zero; samples.append(Sample(at: now, page: p.transform.m41 + p.transform.m42 + (p.transform.m11 - 1) * 300, plus: q.position.x - home.position.x, base: home.position.x, zoom: p.transform.m11 - 1, left: seen.minX, wide: seen.width)) }
            if now < until + duration + 0.1 { return }
            sampling = false
        }
        #endif
        if now >= until, ready == nil { l.invalidate(); link = nil }
    }
}
