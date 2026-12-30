import UIKit

/// 跨頁拼圖欄位升降（12/31）：欄位和頁面的位移縮放由網頁交給系統動畫播，播的地方就在 App 這一側（CAAnimation），
/// 只是沒有要求高更新率，系統通常只給 60。這裡找到「這一次」的那幾個動畫，換成同一段、但要求 80～120 的版本，
/// 並把頁面動畫真正的開始時間交給原生的加號，兩邊用同一個起點，不必各自猜時間。
/// 找不到就什麼都不做：照原本的 60 播，畫面內容完全一樣。
final class ABAISheetClock: NSObject {
    static let shared = ABAISheetClock()
    static let fast = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
    private var link: CADisplayLink?
    private var until: CFTimeInterval = 0, duration = 0.32
    private weak var root: CALayer?
    private var before = Set<String>(), ready: ((CFTimeInterval) -> Void)?, giveUp: CFTimeInterval = 0
    #if DEBUG
    /// 測試用：找到幾個、原本要求多少、頁面動畫每一格走到哪（跟加號比）
    struct Sample { var at: CFTimeInterval; var page: CGFloat; var plus: CGFloat }
    private(set) var found = 0, wanted: Float = 0, kinds: [String] = [], samples: [Sample] = []
    private weak var pageLayer: CALayer?
    weak var plusLayer: CALayer?
    private var sampling = false
    func resetStats() { found = 0; wanted = 0; kinds = []; samples = []; pageLayer = nil; plusLayer = nil; sampling = true }
    #endif

    private override init() { super.init() }

    /// duration：這次升降多久（秒）。begin：頁面動畫開始的時間（CACurrentMediaTime 的時鐘）；0.12 秒內找不到就用現在
    func follow(_ root: CALayer, duration: Double, begin: ((CFTimeInterval) -> Void)? = nil) {
        self.root = root; self.duration = duration
        let now = CACurrentMediaTime(); until = max(until, now + 0.12)
        if let begin { ready = begin; giveUp = now + 0.12; before = []; each(root) { l, k, _ in before.insert(name(l, k)) } }
        sweep()
        if link == nil {
            let l = CADisplayLink(target: self, selector: #selector(tick)); l.preferredFrameRateRange = Self.fast
            l.add(to: .main, forMode: .common); link = l
        }
    }
    private func name(_ l: CALayer, _ key: String) -> String { "\(ObjectIdentifier(l).hashValue):\(key)" }
    /// 這一次升降用的動畫：長度剛好一樣的才算
    private func each(_ l: CALayer, _ body: (CALayer, String, CAAnimation) -> Void) {
        for k in l.animationKeys() ?? [] { if let a = l.animation(forKey: k), abs(a.duration - duration) < 0.004 { body(l, k, a) } }
        for s in l.sublayers ?? [] { each(s, body) }
    }
    private func sweep() {
        guard let root else { return }
        var hits: [(CALayer, String, CAAnimation)] = []
        each(root) { hits.append(($0, $1, $2)) }
        var start: (at: CFTimeInterval, layer: CALayer)?
        let now = CACurrentMediaTime()
        for (l, k, a) in hits {
            let local = l.convertTime(now, from: nil), at = a.beginTime > 0 ? a.beginTime : local
            if ready != nil, !before.contains(name(l, k)) { let t = l.convertTime(at, to: nil); if start == nil || t > start!.at { start = (t, l) } }
            guard a.preferredFrameRateRange.preferred != Self.fast.preferred, let c = a.copy() as? CAAnimation else { continue }
            #if DEBUG
            found += 1; wanted = max(wanted, a.preferredFrameRateRange.maximum); kinds.append("\(type(of: a)):\((a as? CAPropertyAnimation)?.keyPath ?? "")")
            #endif
            c.beginTime = at; c.preferredFrameRateRange = Self.fast
            if let g = c as? CAAnimationGroup { g.animations = g.animations?.map { x in let y = x.copy() as! CAAnimation; y.preferredFrameRateRange = Self.fast; return y } }
            l.add(c, forKey: k)
        }
        if let start, let go = ready {
            ready = nil; go(start.at)
            #if DEBUG
            pageLayer = start.layer
            #endif
        } else if let go = ready, now > giveUp { ready = nil; go(now) }
    }
    @objc private func tick(_ l: CADisplayLink) {
        let now = CACurrentMediaTime()
        if now < until || ready != nil { sweep() }
        #if DEBUG
        if sampling {
            if let p = pageLayer?.presentation(), let q = plusLayer?.presentation(), let home = plusLayer { samples.append(Sample(at: now, page: p.transform.m41, plus: q.position.x - home.position.x)) }
            if now < until + duration + 0.1 { return }
            sampling = false
        }
        #endif
        if now >= until, ready == nil { l.invalidate(); link = nil }
    }
}
