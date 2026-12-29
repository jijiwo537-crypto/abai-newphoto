import UIKit

/* 創意拼圖切換比例的動畫（12/29 使用者：要純原生、超級順暢）：
   照片、色塊、每顆圖案、每個物件各自一個圖層，位置由 utils/ratioStage.ts 算好「從哪裡、到哪裡」。
   全部在同一個交易裡交給系統（CoreAnimation）：同一個開始時間、同一條曲線，由系統的繪圖程序一格一格走（最高 120 幀），
   主執行緒或網頁在忙也不會掉格，照片和色塊也不可能一個快一個慢。 */
final class ABAICollageRatio {
    struct Plate { let photo: Int, part: Int, was: CGRect, crop: CGRect, place: CGRect }
    final class Node {
        let id: String, a: CGRect, b: CGRect, clip: Bool, color: CGColor?, img: Int?, plate: Int?, on: [Bool]?, kids: [Node], mask: [Node]
        init?(_ o: [String: Any], _ plates: inout [Plate], _ count: inout Int) {
            guard let id = o["id"] as? String, let a = Plan.rect(o["a"]), let b = Plan.rect(o["b"]) else { return nil }
            self.id = id; self.a = a; self.b = b; clip = o["clip"] as? Bool ?? false; count += 1
            if let c = o["color"] as? String { guard let v = Plan.color(c) else { return nil }; color = v } else { color = nil }
            img = (o["img"] as? NSNumber)?.intValue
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
    private var ways: [String: (a: CGRect, b: CGRect)] = [:]
    private var moves: [(CALayer, CAAnimation, String)] = []
    var left: Double { max(0, begin + plan.seconds - CACurrentMediaTime()) }
    /// 走了多少（已經過曲線）
    var progress: Double { ease(min(1, max(0, (CACurrentMediaTime() - begin) / plan.seconds))) }
    /// 專業測試：整張拼圖現在在畫面上的框
    var shownPage: [Double] { guard let l = root.sublayers?.first else { return [] }; let p = l.presentation() ?? l; return [p.position.x, p.position.y, p.bounds.width, p.bounds.height].map(Double.init) }

    init(plan: Plan, plates: [ABAICollageLayerView.RatioPlate], sheet: CGImage?, scale: CGFloat, from: ABAICollageRatio?) {
        self.plan = plan; count = plan.count
        curve = CAMediaTimingFunction(controlPoints: plan.curve[0], plan.curve[1], plan.curve[2], plan.curve[3])
        let e = CGFloat(from?.progress ?? 0)
        for n in plan.nodes { root.addSublayer(make(n, .zero, .zero, plates, sheet, scale, from, e)) }
    }
    static func mix(_ a: CGRect, _ b: CGRect, _ e: CGFloat) -> CGRect {
        CGRect(x: a.minX + (b.minX - a.minX) * e, y: a.minY + (b.minY - a.minY) * e, width: a.width + (b.width - a.width) * e, height: a.height + (b.height - a.height) * e)
    }
    private func make(_ n: Node, _ oa: CGPoint, _ ob: CGPoint, _ plates: [ABAICollageLayerView.RatioPlate], _ sheet: CGImage?, _ scale: CGFloat, _ from: ABAICollageRatio?, _ e: CGFloat) -> CALayer {
        var a = n.a, b = n.b
        if let w = from?.ways[n.id] { a = Self.mix(w.a, w.b, e) }
        ways[n.id] = (a, b)
        let l = CALayer(); l.anchorPoint = .zero; l.contentsScale = scale; l.isOpaque = false
        if let i = n.plate, i < plates.count {
            let c = plates[i].crop; func cut(_ r: CGRect) -> CGRect { CGRect(x: r.minX + c.minX * r.width, y: r.minY + c.minY * r.height, width: c.width * r.width, height: c.height * r.height) }
            a = cut(a); b = cut(b); l.contents = plates[i].image; l.contentsGravity = .resize
        } else if let i = n.img, i < plan.sprites.count, let s = sheet {
            let r = plan.sprites[i], w = CGFloat(s.width), h = CGFloat(s.height)
            l.contents = s; l.contentsGravity = .resize; l.contentsRect = CGRect(x: r.minX / w, y: r.minY / h, width: r.width / w, height: r.height / h)
        }
        if let c = n.color { l.backgroundColor = c }
        l.masksToBounds = n.clip
        l.position = CGPoint(x: b.minX - ob.x, y: b.minY - ob.y); l.bounds = CGRect(origin: .zero, size: b.size)
        let p0 = CGPoint(x: a.minX - oa.x, y: a.minY - oa.y)
        if abs(p0.x - l.position.x) > 0.0001 || abs(p0.y - l.position.y) > 0.0001 { move(l, "position", NSValue(cgPoint: p0), NSValue(cgPoint: l.position)) }
        if abs(a.width - b.width) > 0.0001 || abs(a.height - b.height) > 0.0001 { move(l, "bounds.size", NSValue(cgSize: a.size), NSValue(cgSize: b.size)) }
        if let on = n.on, on.count > 1, on.contains(false) {   // 半路才出現、消失的（紋理的邊、超出遮罩的圖案）
            let q = CAKeyframeAnimation(keyPath: "opacity"); q.calculationMode = .discrete
            q.values = on.map { $0 ? 1 : 0 }; q.keyTimes = (0...on.count).map { NSNumber(value: Swift.min(1, Double($0) / Double(on.count - 1))) }
            time(q); moves.append((l, q, "opacity")); l.opacity = on.last! ? 1 : 0
        }
        for k in n.kids { l.addSublayer(make(k, a.origin, b.origin, plates, sheet, scale, from, e)) }
        if !n.mask.isEmpty {   // 洞的形狀：每顆各自動，照片只從這些形狀露出來
            let m = CALayer(); m.anchorPoint = .zero; m.position = .zero; m.bounds = CGRect(origin: .zero, size: b.size)
            for k in n.mask { m.addSublayer(make(k, a.origin, b.origin, plates, sheet, scale, from, e)) }
            l.mask = m
        }
        return l
    }
    private func time(_ q: CAAnimation) {
        q.duration = plan.seconds; q.fillMode = .both; q.isRemovedOnCompletion = false
        q.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
    }
    private func move(_ l: CALayer, _ key: String, _ from: NSValue, _ to: NSValue) {
        let q = CABasicAnimation(keyPath: key); q.fromValue = from; q.toValue = to; q.timingFunction = curve; time(q); moves.append((l, q, key))
    }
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
