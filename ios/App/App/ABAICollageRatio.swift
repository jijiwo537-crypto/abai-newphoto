import UIKit

/* 創意拼圖切換比例的動畫（12/29 使用者：要純原生、超級順暢）：
   照片、色塊、每顆圖案、每個物件各自一個圖層，位置由 utils/ratioStage.ts 算好「從哪裡、到哪裡」。
   全部在同一個交易裡交給系統（CoreAnimation）：同一個開始時間、同一條曲線，由系統的繪圖程序一格一格走（最高 120 幀），
   主執行緒或網頁在忙也不會掉格，照片和色塊也不可能一個快一個慢。 */
final class ABAICollageRatio {
    struct Plate { let photo: Int, part: Int, was: CGRect, crop: CGRect, place: CGRect }
    final class Node {
        let id: String, a: CGRect, b: CGRect, clip: Bool, color: CGColor?, img: Int?, plate: Int?, on: [Bool]?, kids: [Node], mask: [Node]
        /// 跨頁拼圖用的（utils/crossRatio.ts）：圖只有整件的這一塊、圓角從多少到多少、固定的旋轉、整排外圍的影子、粗細不變的虛線
        let crop: CGRect?, radius: (CGFloat, CGFloat), turn: CGFloat, shade: Bool, lines: Lines?
        init?(_ o: [String: Any], _ plates: inout [Plate], _ count: inout Int) {
            guard let id = o["id"] as? String, let a = Plan.rect(o["a"]), let b = Plan.rect(o["b"]) else { return nil }
            self.id = id; self.a = a; self.b = b; clip = o["clip"] as? Bool ?? false; count += 1
            if let c = o["color"] as? String { guard let v = Plan.color(c) else { return nil }; color = v } else { color = nil }
            img = (o["img"] as? NSNumber)?.intValue
            crop = Plan.rect(o["crop"]); turn = CGFloat((o["turn"] as? NSNumber)?.doubleValue ?? 0) * .pi / 180; shade = o["shade"] as? Bool ?? false
            let r = (o["radius"] as? [Any])?.compactMap { ($0 as? NSNumber).map { CGFloat($0.doubleValue) } } ?? []; radius = r.count == 2 ? (r[0], r[1]) : (0, 0)
            if let v = o["lines"] as? [String: Any] { guard let q = Lines(v) else { return nil }; lines = q } else { lines = nil }
            on = (o["on"] as? [Any])?.map { ($0 as? NSNumber)?.boolValue ?? true }
            if let p = o["plate"] as? [String: Any] {
                guard let was = Plan.rect(p["was"]), let crop = Plan.rect(p["crop"]) else { return nil }
                plate = plates.count; plates.append(Plate(photo: (p["photo"] as? NSNumber)?.intValue ?? 0, part: (p["part"] as? NSNumber)?.intValue ?? 0, was: was, crop: crop, place: b))
            } else { plate = nil }
            var k: [Node] = [], m: [Node] = []
            for q in o["kids"] as? [[String: Any]] ?? [] { guard let n = Node(q, &plates, &count) else { return nil }; k.append(n) }
            for q in o["mask"] as? [[String: Any]] ?? [] { guard let n = Node(q, &plates, &count) else { return nil }; m.append(n) }
            kids = k; mask = m
        }
    }
    struct Lines {
        var a: [[CGFloat]], b: [[CGFloat]], dash: (CGFloat, CGFloat), color: CGColor
        /// 圖案之間的連線（創意拼圖）：粗細跟著整張縮放、實線圓頭；沒給就是一個點粗、實段空段一樣長
        var gap: (CGFloat, CGFloat), wide: (CGFloat, CGFloat) = (1, 1), round = false, blur: (CGFloat, CGFloat)?   // blur＝線的光（canvas 的 shadowBlur；圖層的 shadowRadius 是它的一半）
        init?(_ o: [String: Any]) {
            func list(_ k: String) -> [[CGFloat]]? { (o[k] as? [[Any]])?.map { $0.compactMap { ($0 as? NSNumber).map { CGFloat($0.doubleValue) } } } }
            guard let a = list("a"), let b = list("b"), a.count == b.count, (a + b).allSatisfy({ $0.count == 4 }), let d = (o["dash"] as? [Any])?.compactMap({ ($0 as? NSNumber)?.doubleValue }), d.count == 2, let c = (o["color"] as? String).flatMap(Plan.color) else { return nil }
            self.a = a; self.b = b; dash = (CGFloat(d[0]), CGFloat(d[1])); color = c; gap = dash
            func pair(_ k: String) -> (CGFloat, CGFloat)? { guard let v = (o[k] as? [Any])?.compactMap({ ($0 as? NSNumber)?.doubleValue }), v.count == 2 else { return nil }; return (CGFloat(v[0]), CGFloat(v[1])) }
            if let v = pair("gap") { gap = v }; if let v = pair("wide") { wide = v }; blur = pair("blur"); round = o["round"] as? Bool ?? false
        }
        static func path(_ v: [[CGFloat]], _ o: CGPoint) -> CGPath { let p = CGMutablePath(); for s in v { p.move(to: CGPoint(x: s[0] - o.x, y: s[1] - o.y)); p.addLine(to: CGPoint(x: s[2] - o.x, y: s[3] - o.y)) }; return p }
        static func mix(_ a: [[CGFloat]], _ b: [[CGFloat]], _ e: CGFloat) -> [[CGFloat]] { zip(a, b).map { p, q in zip(p, q).map { $0 + ($1 - $0) * e } } }
    }
    /// 所有的圖排在一張上（網頁送來的圖檔、或直接是一塊畫面記憶體）
    struct Sheet { let contents: Any, w: CGFloat, h: CGFloat; init(_ i: CGImage) { contents = i; w = CGFloat(i.width); h = CGFloat(i.height) }; init(_ s: IOSurface) { contents = s; w = CGFloat(s.width); h = CGFloat(s.height) } }
    struct Plan {
        let nodes: [Node], plates: [Plate], sprites: [CGRect], more: CGFloat, seconds: Double, curve: [Float], count: Int
        private let path: String
        var needsSheet: Bool { !sprites.isEmpty }
        init?(_ o: [AnyHashable: Any]) {
            guard let list = o["nodes"] as? [[String: Any]], let c = (o["curve"] as? [Any])?.compactMap({ ($0 as? NSNumber)?.floatValue }), c.count == 4 else { return nil }
            var p: [Plate] = [], n: [Node] = [], q = 0
            for x in list { guard let y = Node(x, &p, &q) else { return nil }; n.append(y) }
            nodes = n; plates = p; curve = c; count = q; more = CGFloat((o["more"] as? NSNumber)?.doubleValue ?? 1); seconds = ((o["ms"] as? NSNumber)?.doubleValue ?? 400) / 1000
            sprites = (o["at"] as? [Any] ?? []).compactMap(Plan.rect); path = o["sheet"] as? String ?? ""
            guard sprites.count == (o["at"] as? [Any] ?? []).count, seconds > 0 else { return nil }
        }
        static func rect(_ v: Any?) -> CGRect? {
            guard let a = (v as? [Any])?.compactMap({ ($0 as? NSNumber)?.doubleValue }), a.count == 4, a.allSatisfy({ $0.isFinite }) else { return nil }
            return CGRect(x: a[0], y: a[1], width: max(0, a[2]), height: max(0, a[3]))
        }
        static func color(_ s: String) -> CGColor? {
            guard s.hasPrefix("#"), let v = UInt32(s.dropFirst(), radix: 16) else { return nil }
            func f(_ x: UInt32) -> CGFloat { CGFloat(x & 255) / 255 }
            if s.count == 9 { return CGColor(srgbRed: f(v >> 24), green: f(v >> 16), blue: f(v >> 8), alpha: f(v)) }
            if s.count == 7 { return CGColor(srgbRed: f(v >> 16), green: f(v >> 8), blue: f(v), alpha: 1) }
            if s.count == 4 { return CGColor(srgbRed: f((v >> 8 & 15) * 17), green: f((v >> 4 & 15) * 17), blue: f((v & 15) * 17), alpha: 1) }
            return nil
        }
        /// 所有圖案、物件排在一張圖裡；背景先解碼好
        func loadSheet(_ done: @escaping (CGImage?) -> Void) {
            guard needsSheet, !path.isEmpty else { done(nil); return }
            let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
            DispatchQueue.global(qos: .userInteractive).async {
                let img = CGImageSourceCreateWithURL(url as CFURL, nil).flatMap { CGImageSourceCreateImageAtIndex($0, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary) }
                try? FileManager.default.removeItem(at: url)
                DispatchQueue.main.async { done(img) }
            }
        }
    }

    let root = CALayer(), count: Int
    private var begin = CACurrentMediaTime()
    private let plan: Plan, curve: CAMediaTimingFunction
    /// 每一件從哪裡到哪裡（預覽區座標；照片是整張的框）：途中改按別的比例時，用來算現在在哪裡
    private struct Way { var a: CGRect, b: CGRect, radius: (CGFloat, CGFloat), lines: Lines? }
    private var ways: [String: Way] = [:]
    private var moves: [(CALayer, CAAnimation, String)] = []
    var left: Double { max(0, begin + plan.seconds - CACurrentMediaTime()) }
    /// 走了多少（已經過曲線）
    var progress: Double { ease(min(1, max(0, (CACurrentMediaTime() - begin) / plan.seconds))) }
    /// 專業測試：整張拼圖現在在畫面上的框（系統還沒畫第一格時讀不到，回空的，不拿終點充數）
    var shownPage: [Double] { guard let p = root.sublayers?.first?.presentation() else { return [] }; return [p.position.x, p.position.y, p.bounds.width, p.bounds.height].map(Double.init) }

    init(plan: Plan, plates: [ABAICollageLayerView.RatioPlate], sheet: Sheet?, scale: CGFloat, from: ABAICollageRatio?) {
        self.plan = plan; count = plan.count
        curve = CAMediaTimingFunction(controlPoints: plan.curve[0], plan.curve[1], plan.curve[2], plan.curve[3])
        let e = CGFloat(from?.progress ?? 0)
        for n in plan.nodes { root.addSublayer(make(n, .zero, .zero, plates, sheet, scale, from, e)) }
    }
    static func mix(_ a: CGRect, _ b: CGRect, _ e: CGFloat) -> CGRect {
        CGRect(x: a.minX + (b.minX - a.minX) * e, y: a.minY + (b.minY - a.minY) * e, width: a.width + (b.width - a.width) * e, height: a.height + (b.height - a.height) * e)
    }
    private func make(_ n: Node, _ oa: CGPoint, _ ob: CGPoint, _ plates: [ABAICollageLayerView.RatioPlate], _ sheet: Sheet?, _ scale: CGFloat, _ from: ABAICollageRatio?, _ e: CGFloat) -> CALayer {
        var a = n.a, b = n.b
        var r = n.radius, lines = n.lines
        if let w = from?.ways[n.id] { a = Self.mix(w.a, w.b, e); r.0 = w.radius.0 + (w.radius.1 - w.radius.0) * e
            if let q = w.lines, q.b.count == lines?.a.count { lines!.a = Lines.mix(q.a, q.b, e); lines!.dash.0 = q.dash.0 + (q.dash.1 - q.dash.0) * e; lines!.gap.0 = q.gap.0 + (q.gap.1 - q.gap.0) * e; lines!.wide.0 = q.wide.0 + (q.wide.1 - q.wide.0) * e; if let g = q.blur { lines!.blur?.0 = g.0 + (g.1 - g.0) * e } } }
        ways[n.id] = Way(a: a, b: b, radius: r, lines: lines)
        if let v = lines {   // 粗細永遠一個點，所以不是圖：線的兩端自己走
            let l = CAShapeLayer(); l.anchorPoint = .zero; l.fillColor = nil; l.strokeColor = v.color; l.lineWidth = v.wide.1; l.contentsScale = scale; l.lineCap = v.round ? .round : .butt
            let to = Lines.path(v.b, ob), d = [NSNumber(value: Double(v.dash.1)), NSNumber(value: Double(v.gap.1))]; l.path = to
            move(l, "path", Lines.path(v.a, oa), to); if abs(v.wide.0 - v.wide.1) > 0.0001 { move(l, "lineWidth", v.wide.0, v.wide.1) }
            if v.dash.1 > 0 { l.lineDashPattern = d; move(l, "lineDashPattern", [NSNumber(value: Double(v.dash.0)), NSNumber(value: Double(v.gap.0))], d) }
            if let g = v.blur { l.shadowColor = v.color; l.shadowOpacity = 1; l.shadowOffset = .zero; l.shadowRadius = g.1 / 2; if abs(g.0 - g.1) > 0.0001 { move(l, "shadowRadius", g.0 / 2, g.1 / 2) } }
            blink(l, n.on); return l
        }
        let l = n.shade ? ABAIStripShade() : CALayer(); l.anchorPoint = .zero; l.contentsScale = scale; l.isOpaque = false
        if n.shade { a = ABAIStripShade.around(a); b = ABAIStripShade.around(b) }
        if let i = n.plate, i < plates.count {
            let c = plates[i].crop; func cut(_ r: CGRect) -> CGRect { CGRect(x: r.minX + c.minX * r.width, y: r.minY + c.minY * r.height, width: c.width * r.width, height: c.height * r.height) }
            a = cut(a); b = cut(b); l.contents = plates[i].image; l.contentsGravity = .resize
        } else if let i = n.img, i < plan.sprites.count, let s = sheet {
            let r = plan.sprites[i], w = s.w, h = s.h
            if let c = n.crop { func cut(_ r: CGRect) -> CGRect { CGRect(x: r.minX + c.minX * r.width, y: r.minY + c.minY * r.height, width: c.width * r.width, height: c.height * r.height) }; a = cut(a); b = cut(b) }
            l.contents = s.contents; l.contentsGravity = .resize; l.contentsRect = CGRect(x: r.minX / w, y: r.minY / h, width: r.width / w, height: r.height / h)
        }
        if let c = n.color { l.backgroundColor = c }
        l.masksToBounds = n.clip
        if n.clip, n.color == nil, r.0 <= 0.01, r.1 <= 0.01, n.id.hasPrefix("格:") { l.allowsEdgeAntialiasing = true }
        if r.0 > 0.01 || r.1 > 0.01 { l.cornerRadius = r.1; if abs(r.0 - r.1) > 0.0001 { move(l, "cornerRadius", r.0, r.1) } }
        /// 轉了角度的：繞自己的中心轉，角度整段不變，所以左上角也是走直線
        func corner(_ q: CGRect) -> CGPoint { guard n.turn != 0 else { return q.origin }; let c = cos(n.turn), s = sin(n.turn), x = -q.width / 2, y = -q.height / 2; return CGPoint(x: q.midX + x * c - y * s, y: q.midY + x * s + y * c) }
        if n.turn != 0 { l.setAffineTransform(CGAffineTransform(rotationAngle: n.turn)); l.allowsEdgeAntialiasing = true }
        l.position = CGPoint(x: corner(b).x - ob.x, y: corner(b).y - ob.y); l.bounds = CGRect(origin: .zero, size: b.size)
        let p0 = CGPoint(x: corner(a).x - oa.x, y: corner(a).y - oa.y)
        if abs(p0.x - l.position.x) > 0.0001 || abs(p0.y - l.position.y) > 0.0001 { move(l, "position", NSValue(cgPoint: p0), NSValue(cgPoint: l.position)) }
        if abs(a.width - b.width) > 0.0001 || abs(a.height - b.height) > 0.0001 { move(l, "bounds.size", NSValue(cgSize: a.size), NSValue(cgSize: b.size)) }
        blink(l, n.on)
        for k in n.kids { l.addSublayer(make(k, a.origin, b.origin, plates, sheet, scale, from, e)) }
        if !n.mask.isEmpty {   // 洞的形狀：每顆各自動，照片只從這些形狀露出來
            let m = CALayer(); m.anchorPoint = .zero; m.position = .zero; m.bounds = CGRect(origin: .zero, size: b.size)
            for k in n.mask { m.addSublayer(make(k, a.origin, b.origin, plates, sheet, scale, from, e)) }
            l.mask = m
        }
        return l
    }
    /// 半路才出現、消失的（紋理的邊、超出遮罩的圖案、換了對象的連線）
    private func blink(_ l: CALayer, _ on: [Bool]?) {
        guard let on = on, on.count > 1, on.contains(false) else { return }
        let q = CAKeyframeAnimation(keyPath: "opacity"); q.calculationMode = .discrete
        q.values = on.map { $0 ? 1 : 0 }; q.keyTimes = (0...on.count).map { NSNumber(value: Swift.min(1, Double($0) / Double(on.count - 1))) }
        time(q); moves.append((l, q, "opacity")); l.opacity = on.last! ? 1 : 0
    }
    private func time(_ q: CAAnimation) {
        q.duration = plan.seconds; q.fillMode = .both; q.isRemovedOnCompletion = false
        q.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
    }
    private func move(_ l: CALayer, _ key: String, _ from: Any, _ to: Any) {
        let q = CABasicAnimation(keyPath: key); q.fromValue = from; q.toValue = to; q.timingFunction = curve; time(q); moves.append((l, q, key))
    }
    /// 不在這棵圖層裡、但要一起走的（跨頁拼圖頁面下方的原生按鈕）。l 已經放在終點
    func along(_ l: CALayer, from a: CGPoint) { move(l, "position", NSValue(cgPoint: a), NSValue(cgPoint: l.position)) }
    /// 全部一起開始（呼叫端包在同一個交易裡）
    func start() { begin = CACurrentMediaTime(); for (l, q, key) in moves { q.beginTime = begin; l.add(q, forKey: "ratio." + key) }; moves = [] }

    private func ease(_ u: Double) -> Double {
        if u <= 0 { return 0 }; if u >= 1 { return 1 }
        func at(_ a: Double, _ b: Double, _ t: Double) -> Double { ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t }
        let c = plan.curve.map(Double.init); var lo = 0.0, hi = 1.0
        for _ in 0..<40 { let m = (lo + hi) / 2; if at(c[0], c[2], m) < u { lo = m } else { hi = m } }
        return at(c[1], c[3], (lo + hi) / 2)
    }
}
