import CoreGraphics
import Foundation

/// 原生畫的介面控制項（工具列圖示、滑桿）。只用 CoreGraphics，不碰 UIKit → Mac 上可以直接跟 WebKit 畫的逐像素比。
/// 形狀、顏色、位置全部來自網頁上那一排真正的按鈕（utils/nativeControls.ts 讀出來的），這裡不另外寫一份，兩邊不會各走各的。
enum ABAIControlArt {
    static func num(_ v: Any?) -> Double { (v as? NSNumber)?.doubleValue ?? 0 }
    static func color(_ v: Any?) -> CGColor? {
        guard let a = v as? [NSNumber], a.count >= 3 else { return nil }
        return CGColor(srgbRed: a[0].doubleValue / 255, green: a[1].doubleValue / 255, blue: a[2].doubleValue / 255, alpha: a.count > 3 ? a[3].doubleValue : 1)
    }
    /// 一個圖示裡的一筆（跟 SVG 同名的幾種）
    static func path(_ s: [String: Any]) -> CGPath? {
        switch s["k"] as? String {
        case "path": return (s["d"] as? String).map { ABAISVGPath.parse($0) }
        case "line":
            let p = CGMutablePath(); p.move(to: CGPoint(x: num(s["x1"]), y: num(s["y1"]))); p.addLine(to: CGPoint(x: num(s["x2"]), y: num(s["y2"]))); return p
        case "rect":
            let r = CGRect(x: num(s["x"]), y: num(s["y"]), width: num(s["width"]), height: num(s["height"]))
            let q = min(num(s["rx"]), r.width / 2, r.height / 2)
            return q > 0 ? CGPath(roundedRect: r, cornerWidth: q, cornerHeight: q, transform: nil) : CGPath(rect: r, transform: nil)
        case "circle":
            let r = num(s["r"]); return CGPath(ellipseIn: CGRect(x: num(s["cx"]) - r, y: num(s["cy"]) - r, width: 2 * r, height: 2 * r), transform: nil)
        case "polyline", "polygon":
            guard let v = (s["points"] as? [NSNumber])?.map({ $0.doubleValue }), v.count >= 4 else { return nil }
            let p = CGMutablePath(); p.move(to: CGPoint(x: v[0], y: v[1]))
            for i in stride(from: 2, to: v.count - 1, by: 2) { p.addLine(to: CGPoint(x: v[i], y: v[i + 1])) }
            if s["k"] as? String == "polygon" { p.closeSubpath() }
            return p
        default: return nil
        }
    }
    /// 圖示：整個圖示先合成一層再套透明度（跟網頁一樣，筆畫交叉的地方不會變深）
    /// ox、oy＝整塊的左上角在螢幕上的位置：WebKit 用螢幕位置對齊，要照同一個基準才不會差一個像素
    static func icon(_ it: [String: Any], tint: CGColor?, scale k: Double, ox: Double, oy: Double, in g: CGContext) {
        /* 12/24 逐個圖示實測：WebKit 把整個 SVG 對齊到「整數點」（不是實體像素），外框則對齊實體像素 */
        func snap(_ v: Double, _ o: Double) -> Double { (v + o).rounded() - (o * k).rounded() / k }
        guard let col = tint ?? color(it["color"]) else { return }
        let vb = max(1, num(it["vb"]))
        g.saveGState(); defer { g.restoreGState() }
        g.translateBy(x: snap(num(it["x"]), ox), y: snap(num(it["y"]), oy)); g.scaleBy(x: num(it["w"]) / vb, y: num(it["h"]) / vb)
        g.setLineWidth(num(it["sw"])); g.setLineCap(.round); g.setLineJoin(.round); g.setStrokeColor(col); g.setFillColor(col)
        for s in it["shapes"] as? [[String: Any]] ?? [] {
            guard let p = path(s) else { continue }
            if (s["fill"] as? NSNumber)?.boolValue == true { g.addPath(p); g.fillPath() }
            g.addPath(p); g.strokePath()
        }
    }
    /// 滑桿：t＝0…1。軌道兩端各縮半個白點，白點的行程＝框寬減一個白點
    /// scale＝螢幕倍率：WebKit 把白點和軌道對齊到實體像素才畫，這裡照做（不然白點邊緣會差半個像素）
    static func slider(_ s: [String: Any], at t: Double? = nil, scale k: Double, in g: CGContext) {
        func snap(_ r: CGRect) -> CGRect { let l = (r.minX * k).rounded() / k, u = (r.minY * k).rounded() / k; return CGRect(x: l, y: u, width: (r.maxX * k).rounded() / k - l, height: (r.maxY * k).rounded() / k - u) }
        let x = num(s["x"]), y = num(s["y"]), w = num(s["w"]), h = num(s["h"]), d = num(s["thumb"]), th = num(s["track"]), v = min(1, max(0, t ?? num(s["t"])))
        if let c = color(s["trackColor"]) { g.setFillColor(c); g.fill(snap(CGRect(x: x + d / 2, y: y + (h - th) / 2, width: w - d, height: th))) }
        if let c = color(s["thumbColor"]) { g.setFillColor(c); g.fillEllipse(in: snap(CGRect(x: x + v * (w - d), y: y + (h - d) / 2, width: d, height: d))) }
    }
    /// 整塊：底色 → 分隔線 → 圖示 → 滑桿。g 要先翻成「左上角是原點、往下是正」
    static func draw(_ spec: [String: Any], active: String? = nil, scale: Double, in g: CGContext) {
        if let c = color(spec["bg"]) { g.setFillColor(c); g.fill(CGRect(x: 0, y: 0, width: num(spec["w"]), height: num(spec["h"]))) }
        for l in spec["lines"] as? [[String: Any]] ?? [] {
            if let c = color(l["color"]) { g.setFillColor(c); g.fill(CGRect(x: num(l["x"]), y: num(l["y"]), width: num(l["w"]), height: num(l["h"]))) }
        }
        for it in spec["icons"] as? [[String: Any]] ?? [] {
            icon(it, tint: active.map { it["id"] as? String == $0 ? color(spec["on"]) : color(spec["off"]) } ?? nil, scale: scale, ox: num(spec["ox"]), oy: num(spec["oy"]), in: g)
        }
        for s in spec["sliders"] as? [[String: Any]] ?? [] { slider(s, scale: scale, in: g) }
    }
}
