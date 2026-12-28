import CoreGraphics
import Foundation

/// 拼圖物件的手勢規則（原生版）：對齊、吸附、快速移動不吸、兩指縮放與旋轉。
/// 規則跟 utils/objectSnap.ts、dragSnap.ts、dragSpeed.ts、pinchTransform.ts 同一套，
/// tests/native-parity/gesture 用隨機狀況逐筆比對。純計算，不碰畫面，每個觸控事件都能直接在主執行緒算完。
enum ABAIObjectGesture {
    struct Extent { var l, r, t, b: Double }
    struct Lines { var cw, ch: Double; var xs, ys, seamXs, seamYs, midXs, midYs: [Double] }
    struct Guide: Equatable { var vertical: Bool; var at: Double }
    /// 現在貼著哪一條（哪一邊、哪條線）
    struct Key: Equatable { var edge: Character; var line: Int }
    struct Held { var x: Key?; var y: Key? }
    private struct Cand { var d: Double; var key: Key }

    private static func cand(_ e: Character, _ line: Double, _ at: Double) -> Cand { Cand(d: line - at, key: Key(edge: e, line: Int((line * 100).rounded()))) }
    /// 貼最近的；貼住後 1.75 倍距離才放開；兩條差不多近就留在原本那條
    private static func choose(_ c: [Cand], _ reach: Double, _ held: Key?) -> Cand? {
        var best: Cand?, keep: Cand?
        for q in c {
            let a = abs(q.d)
            if a < reach, best == nil || a < abs(best!.d) - 1e-6 { best = q }
            if let h = held, q.key == h, a < reach * 1.75 { keep = q }
        }
        if let k = keep, best == nil || abs(k.d) - abs(best!.d) <= reach * 0.25 { return k }
        return best
    }

    static func guides(_ o: Lines, cx: Double, cy: Double, w: Double, h: Double, edgeOnly: Bool = false) -> [Guide] {
        var out: [Guide] = []
        func add(_ v: Bool, _ at: Double) { if !out.contains(where: { $0.vertical == v && (($0.at * 10) + 0.5).rounded(.down) == ((at * 10) + 0.5).rounded(.down) }) { out.append(Guide(vertical: v, at: at)) } }
        if !edgeOnly {
            if abs(cx - o.cw / 2) < 0.75 { add(true, o.cw / 2) }
            if abs(cy - o.ch / 2) < 0.75 { add(false, o.ch / 2) }
            for v in o.midXs where abs(cx - v) < 0.75 { add(true, v) }
            for v in o.midYs where abs(cy - v) < 0.75 { add(false, v) }
        }
        func edges(_ vertical: Bool, _ list: [Double], _ seams: [Double], _ c: Double, _ half: Double) {
            for v in list where abs(c - half - v) < 0.6 || abs(c + half - v) < 0.6 || (!edgeOnly && seams.contains(v) && abs(c - v) < 0.75) { add(vertical, v) }
        }
        edges(true, [0, o.cw] + o.seamXs + (edgeOnly ? [] : o.xs), o.seamXs, cx, w / 2)
        edges(false, [0, o.ch] + o.seamYs + (edgeOnly ? [] : o.ys), o.seamYs, cy, h / 2)
        return out
    }

    /// 拖動：給中心，回傳吸附後的中心、貼著哪條、要亮哪些線
    static func move(_ o: Lines, cx: Double, cy: Double, ext e: Extent, reach: Double, held: Held?, edgeOnly: Bool = false) -> (x: Double, y: Double, held: Held, guides: [Guide]) {
        func axis(_ c0: Double, _ lo: Double, _ hi: Double, _ centre: Double, _ edges: [Double], _ seams: [Double], _ mids: [Double], _ h: Key?) -> Cand? {
            var c: [Cand] = []; let mid = c0 + (lo + hi) / 2
            if !edgeOnly { c.append(cand("c", centre, mid)); for v in seams + mids { c.append(cand("c", v, mid)) } }
            for v in edges + seams { c.append(cand("a", v, c0 + lo)); c.append(cand("b", v, c0 + hi)) }
            return choose(c, reach, h)
        }
        let px = axis(cx, e.l, e.r, o.cw / 2, [0, o.cw] + (edgeOnly ? [] : o.xs), o.seamXs, o.midXs, held?.x)
        let py = axis(cy, e.t, e.b, o.ch / 2, [0, o.ch] + (edgeOnly ? [] : o.ys), o.seamYs, o.midYs, held?.y)
        let x = cx + (px?.d ?? 0), y = cy + (py?.d ?? 0)
        return (x, y, Held(x: px?.key, y: py?.key), guides(o, cx: x + (e.l + e.r) / 2, cy: y + (e.t + e.b) / 2, w: e.r - e.l, h: e.b - e.t, edgeOnly: edgeOnly))
    }

    /// 兩指縮放：讓外框某一邊剛好貼在線上的倍率
    static func scale(_ k: Double, cx: Double, cy: Double, ext e: Extent, xs: [Double], ys: [Double], perPoint: Double) -> (k: Double, guides: [Guide]) {
        guard e.r - e.l >= 1, e.b - e.t >= 1 else { return (k, []) }
        let reach = max(0.75, perPoint * 4), eps = max(0.35, perPoint * 0.75)
        var best: (k: Double, delta: Double)?
        func push(_ c: Double, _ v: Double, _ edge: Double) {
            guard abs(edge) >= 1e-6 else { return }
            let q = (v - c) / edge, d = abs(q - k) * abs(edge)
            if q > 0.05, q <= 8, d < reach, best == nil || d < best!.delta { best = (q, d) }
        }
        for v in xs { push(cx, v, e.l); push(cx, v, e.r) }
        for v in ys { push(cy, v, e.t); push(cy, v, e.b) }
        guard let b = best else { return (k, []) }
        var g: [Guide] = []
        for v in xs where min(abs(cx + e.l * b.k - v), abs(cx + e.r * b.k - v)) < eps { g.append(Guide(vertical: true, at: v)) }
        for v in ys where min(abs(cy + e.t * b.k - v), abs(cy + e.b * b.k - v)) < eps { g.append(Guide(vertical: false, at: v)) }
        return (b.k, g)
    }

    private static func turn(_ d: Double) -> Double { (d.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360) }
    /// 兩指旋轉：剛開始 8 度內不轉，之後 24 度內平順補回；靠近 0/90/180/270 貼正
    static func rotation(base: Double, travel: Double) -> (rotation: Double, straight: Bool) {
        let delta = turn(travel + 180) - 180, far = abs(delta)
        if far <= 8 { return (base, false) }
        let angle = turn(base + delta - (delta < 0 ? -1 : 1) * max(0, (32 - far) / 3))
        let near = (angle / 90 + 0.5).rounded(.down) * 90
        let straight = abs(angle - near) <= 6 && (far >= 14 || abs(turn(base - near + 180) - 180) > 6 || base.truncatingRemainder(dividingBy: 90) == 0)
        return (straight ? turn(near) : angle, straight)
    }

    /// 手指移動得快就不吸附：取最近 70 毫秒的平均速度（螢幕點／秒），進入 480、離開 260
    struct Speed {
        private var log: [(t: Double, pts: [CGPoint])] = []
        private(set) var fast = false
        mutating func reset() { log = []; fast = false }
        /// t：毫秒；pts 照手指固定順序
        @discardableResult mutating func add(_ t: Double, _ pts: [CGPoint]) -> Bool {
            if let last = log.last, last.pts.count != pts.count || t < last.t { log = [] }
            log.append((t, pts))
            while log.count > 2, t - log[1].t >= 70 { log.removeFirst() }
            let from = log[0], dt = t - from.t
            if dt < 12 { return fast }
            var v = 0.0
            for (a, b) in zip(pts, from.pts) { v = max(v, Double(hypot(a.x - b.x, a.y - b.y)) / dt * 1000) }
            fast = v > (fast ? 260 : 480)
            return fast
        }
    }
}
