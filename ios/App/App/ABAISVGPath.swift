import Foundation
import CoreGraphics

/// SVG 路徑字串（d）→ CGPath。網頁的圖形、外框、愛心、對話框都是用 d 字串描述、交給 Path2D 畫（見 GridLayoutTool 的 shapePathD）；
/// 原生用同一串字畫出同一個形狀。支援 M L H V C S Q T A Z（大小寫＝絕對／相對），跟瀏覽器一樣的解析規則
/// （數字可以黏在一起、M 之後的座標是 L、弧線旗標可以不留空白）。
enum ABAISVGPath {
    static func parse(_ d: String, transform: CGAffineTransform = .identity) -> CGMutablePath {
        let path = CGMutablePath()
        var sc = Scanner(d)
        var cur = CGPoint.zero, start = CGPoint.zero, lastCtrl: CGPoint? = nil, lastQ: CGPoint? = nil
        var cmd: Character = " "
        func pt(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: x, y: y) }
        while true {
            sc.skipSeparators()
            guard let c = sc.peek() else { break }
            if c.isLetter { cmd = c; sc.advance() }
            else if cmd == " " { break }
            let rel = cmd.isLowercase, base = rel ? cur : .zero
            switch cmd.uppercased() {
            case "M":
                guard let x = sc.number(), let y = sc.number() else { return path }
                cur = pt(base.x + x, base.y + y); start = cur
                path.move(to: cur, transform: transform)
                cmd = rel ? "l" : "L"; lastCtrl = nil; lastQ = nil
            case "L":
                guard let x = sc.number(), let y = sc.number() else { return path }
                cur = pt(base.x + x, base.y + y); path.addLine(to: cur, transform: transform); lastCtrl = nil; lastQ = nil
            case "H":
                guard let x = sc.number() else { return path }
                cur = pt(rel ? cur.x + x : x, cur.y); path.addLine(to: cur, transform: transform); lastCtrl = nil; lastQ = nil
            case "V":
                guard let y = sc.number() else { return path }
                cur = pt(cur.x, rel ? cur.y + y : y); path.addLine(to: cur, transform: transform); lastCtrl = nil; lastQ = nil
            case "C":
                guard let x1 = sc.number(), let y1 = sc.number(), let x2 = sc.number(), let y2 = sc.number(), let x = sc.number(), let y = sc.number() else { return path }
                let c1 = pt(base.x + x1, base.y + y1), c2 = pt(base.x + x2, base.y + y2); cur = pt(base.x + x, base.y + y)
                path.addCurve(to: cur, control1: c1, control2: c2, transform: transform); lastCtrl = c2; lastQ = nil
            case "S":
                guard let x2 = sc.number(), let y2 = sc.number(), let x = sc.number(), let y = sc.number() else { return path }
                let c1 = lastCtrl.map { pt(2 * cur.x - $0.x, 2 * cur.y - $0.y) } ?? cur
                let c2 = pt(base.x + x2, base.y + y2); cur = pt(base.x + x, base.y + y)
                path.addCurve(to: cur, control1: c1, control2: c2, transform: transform); lastCtrl = c2; lastQ = nil
            case "Q":
                guard let x1 = sc.number(), let y1 = sc.number(), let x = sc.number(), let y = sc.number() else { return path }
                let c = pt(base.x + x1, base.y + y1); cur = pt(base.x + x, base.y + y)
                path.addQuadCurve(to: cur, control: c, transform: transform); lastQ = c; lastCtrl = nil
            case "T":
                guard let x = sc.number(), let y = sc.number() else { return path }
                let c = lastQ.map { pt(2 * cur.x - $0.x, 2 * cur.y - $0.y) } ?? cur
                cur = pt(base.x + x, base.y + y); path.addQuadCurve(to: cur, control: c, transform: transform); lastQ = c; lastCtrl = nil
            case "A":
                guard let rx = sc.number(), let ry = sc.number(), let rot = sc.number(), let large = sc.flag(), let sweep = sc.flag(), let x = sc.number(), let y = sc.number() else { return path }
                let end = pt(base.x + x, base.y + y)
                arc(path, from: cur, to: end, rx: abs(rx), ry: abs(ry), rotDeg: rot, large: large, sweep: sweep, transform: transform)
                cur = end; lastCtrl = nil; lastQ = nil
            case "Z":
                path.closeSubpath(); cur = start; lastCtrl = nil; lastQ = nil
                sc.skipSeparators()
                if let n = sc.peek(), !n.isLetter { cmd = " " }   // Z 之後不能接數字
            default: return path
            }
        }
        return path
    }

    /// SVG 端點參數的橢圓弧 → 中心參數，切成 ≤90° 的三次貝茲（SVG 規格 F.6）
    static func arc(_ path: CGMutablePath, from p0: CGPoint, to p1: CGPoint, rx rx0: Double, ry ry0: Double, rotDeg: Double, large: Bool, sweep: Bool, transform: CGAffineTransform) {
        if p0 == p1 { return }
        if rx0 == 0 || ry0 == 0 { path.addLine(to: p1, transform: transform); return }
        let phi = rotDeg * .pi / 180, cp = cos(phi), sp = sin(phi)
        let dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2
        let x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy
        var rx = rx0, ry = ry0
        let lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry)
        if lam > 1 { let s = lam.squareRoot(); rx *= s; ry *= s }
        let num = max(0, rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1), den = rx * rx * y1 * y1 + ry * ry * x1 * x1
        var co = den == 0 ? 0 : (num / den).squareRoot(); if large == sweep { co = -co }
        let cx1 = co * rx * y1 / ry, cy1 = -co * ry * x1 / rx
        let cx = cp * cx1 - sp * cy1 + (p0.x + p1.x) / 2, cy = sp * cx1 + cp * cy1 + (p0.y + p1.y) / 2
        func ang(_ ux: Double, _ uy: Double, _ vx: Double, _ vy: Double) -> Double { atan2(ux * vy - uy * vx, ux * vx + uy * vy) }
        let t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
        var dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
        if !sweep && dt > 0 { dt -= 2 * .pi } else if sweep && dt < 0 { dt += 2 * .pi }
        let segs = max(1, Int((abs(dt) / (.pi / 2)).rounded(.up))), step = dt / Double(segs)
        let k = 4.0 / 3 * tan(step / 4)
        func P(_ t: Double) -> CGPoint { CGPoint(x: cx + rx * cos(t) * cp - ry * sin(t) * sp, y: cy + rx * cos(t) * sp + ry * sin(t) * cp) }
        func D(_ t: Double) -> CGPoint { CGPoint(x: -rx * sin(t) * cp - ry * cos(t) * sp, y: -rx * sin(t) * sp + ry * cos(t) * cp) }
        var t = t1
        for _ in 0..<segs {
            let a = P(t), b = P(t + step), da = D(t), db = D(t + step)
            path.addCurve(to: b, control1: CGPoint(x: a.x + k * da.x, y: a.y + k * da.y), control2: CGPoint(x: b.x - k * db.x, y: b.y - k * db.y), transform: transform)
            t += step
        }
    }

    /// d 字串的讀取：數字（含 1e-3、.5.5、-1-2 這種黏在一起的）、旗標（0／1，可以不留空白）
    struct Scanner {
        let s: [UInt8]; var i = 0
        init(_ str: String) { s = Array(str.utf8) }
        func peek() -> Character? { i < s.count ? Character(UnicodeScalar(s[i])) : nil }
        mutating func advance() { i += 1 }
        mutating func skipSeparators() { while i < s.count, s[i] == 32 || s[i] == 44 || s[i] == 9 || s[i] == 10 || s[i] == 13 { i += 1 } }
        mutating func flag() -> Bool? {
            skipSeparators(); guard i < s.count, s[i] == 48 || s[i] == 49 else { return nil }
            let v = s[i] == 49; i += 1; return v
        }
        mutating func number() -> Double? {
            skipSeparators()
            let st = i
            if i < s.count, s[i] == 43 || s[i] == 45 { i += 1 }
            var digits = false, dot = false
            while i < s.count {
                let c = s[i]
                if c >= 48 && c <= 57 { digits = true; i += 1 }
                else if c == 46 && !dot { dot = true; i += 1 }
                else { break }
            }
            if digits, i < s.count, s[i] == 101 || s[i] == 69 {
                var j = i + 1; if j < s.count, s[j] == 43 || s[j] == 45 { j += 1 }
                if j < s.count, s[j] >= 48 && s[j] <= 57 { i = j; while i < s.count, s[i] >= 48 && s[i] <= 57 { i += 1 } }
            }
            guard digits else { i = st; return nil }
            return Double(String(decoding: s[st..<i], as: UTF8.self))
        }
    }
}
