import Foundation
import CoreGraphics

/// Canvas 2D 相容層（CoreGraphics）：方法名稱、參數、座標系（原點左上、y 往下）跟網頁的 CanvasRenderingContext2D 一樣，
/// 網頁的繪圖程式（拼圖場景、紋理、圖案、文字…）移植過來可以逐行對照。像素是 RGBA8、預乘、sRGB（跟網頁畫布一樣）。
/// 只做 App 用得到的部分；用到新的再補。
final class ABAICanvas2D {
    let width: Int, height: Int
    let ctx: CGContext
    private(set) var data: UnsafeMutableRawPointer

    // 狀態（save／restore 一起存）
    struct State { var fill: CGColor; var stroke: CGColor; var alpha: CGFloat; var op: String; var lineWidth: CGFloat; var lineCap: CGLineCap; var lineJoin: CGLineJoin; var dash: [CGFloat]; var transform: CGAffineTransform = .identity }
    private var state = State(fill: CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1), stroke: CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1), alpha: 1, op: "source-over", lineWidth: 1, lineCap: .butt, lineJoin: .miter, dash: [])
    private var stack: [State] = []
    private var path = CGMutablePath()
    /// 目前的變換（canvas 座標 → 畫布像素，原點左上）
    private var transform = CGAffineTransform.identity

    init?(width: Int, height: Int) {
        self.width = width; self.height = height
        guard let cs = CGColorSpace(name: CGColorSpace.sRGB),
              let c = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: cs,
                                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue), let d = c.data else { return nil }
        ctx = c; data = d
        ctx.interpolationQuality = .high
        ctx.setShouldAntialias(true)
        // CoreGraphics 原點在左下：整體翻過來，之後所有座標都跟網頁一樣（左上、y 往下）
        ctx.translateBy(x: 0, y: CGFloat(height)); ctx.scaleBy(x: 1, y: -1)
    }

    // MARK: 狀態
    /// 跟網頁一樣：變換、顏色、透明度、合成模式、線條設定、裁切都一起存、一起還原
    func save() { state.transform = transform; stack.append(state); ctx.saveGState() }
    func restore() { if let s = stack.popLast() { state = s; transform = s.transform; ctx.restoreGState() } }
    var globalAlpha: CGFloat { get { state.alpha } set { state.alpha = newValue } }
    var globalCompositeOperation: String { get { state.op } set { state.op = newValue } }
    var lineWidth: CGFloat { get { state.lineWidth } set { state.lineWidth = newValue } }
    var lineCap: String { get { state.lineCap == .round ? "round" : state.lineCap == .square ? "square" : "butt" }
        set { state.lineCap = newValue == "round" ? .round : newValue == "square" ? .square : .butt } }
    var lineJoin: String { get { state.lineJoin == .round ? "round" : state.lineJoin == .bevel ? "bevel" : "miter" }
        set { state.lineJoin = newValue == "round" ? .round : newValue == "bevel" ? .bevel : .miter } }
    func setLineDash(_ d: [CGFloat]) { state.dash = d }
    var fillStyle: String { get { "" } set { if let c = ABAICanvas2D.cssColor(newValue) { state.fill = c } } }
    var strokeStyle: String { get { "" } set { if let c = ABAICanvas2D.cssColor(newValue) { state.stroke = c } } }

    // MARK: 變換（跟網頁一樣後乘）
    func translate(_ x: CGFloat, _ y: CGFloat) { transform = CGAffineTransform(translationX: x, y: y).concatenating(transform) }
    func scale(_ x: CGFloat, _ y: CGFloat) { transform = CGAffineTransform(scaleX: x, y: y).concatenating(transform) }
    func rotate(_ a: CGFloat) { transform = CGAffineTransform(rotationAngle: a).concatenating(transform) }
    func setTransform(_ a: CGFloat, _ b: CGFloat, _ c: CGFloat, _ d: CGFloat, _ e: CGFloat, _ f: CGFloat) { transform = CGAffineTransform(a: a, b: b, c: c, d: d, tx: e, ty: f) }
    func getTransform() -> CGAffineTransform { transform }

    // MARK: 路徑（點在加進路徑時就套上目前的變換，跟網頁一樣）
    func beginPath() { path = CGMutablePath() }
    func moveTo(_ x: CGFloat, _ y: CGFloat) { path.move(to: CGPoint(x: x, y: y), transform: transform) }
    func lineTo(_ x: CGFloat, _ y: CGFloat) { path.addLine(to: CGPoint(x: x, y: y), transform: transform) }
    func bezierCurveTo(_ c1x: CGFloat, _ c1y: CGFloat, _ c2x: CGFloat, _ c2y: CGFloat, _ x: CGFloat, _ y: CGFloat) {
        path.addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: c1x, y: c1y), control2: CGPoint(x: c2x, y: c2y), transform: transform)
    }
    func quadraticCurveTo(_ cx: CGFloat, _ cy: CGFloat, _ x: CGFloat, _ y: CGFloat) { path.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: cx, y: cy), transform: transform) }
    func closePath() { path.closeSubpath() }
    func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) { path.addRect(CGRect(x: x, y: y, width: w, height: h), transform: transform) }
    /// 網頁的 arc：角度順時針（y 往下的座標系），counterclockwise＝逆時針
    func arc(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ a0: CGFloat, _ a1: CGFloat, _ counterclockwise: Bool = false) {
        path.addArc(center: CGPoint(x: x, y: y), radius: r, startAngle: a0, endAngle: a1, clockwise: counterclockwise, transform: transform)
    }
    func ellipse(_ x: CGFloat, _ y: CGFloat, _ rx: CGFloat, _ ry: CGFloat, _ rot: CGFloat, _ a0: CGFloat, _ a1: CGFloat, _ ccw: Bool = false) {
        let t = CGAffineTransform(translationX: x, y: y).rotated(by: rot).scaledBy(x: rx, y: ry).concatenating(transform)
        path.addArc(center: .zero, radius: 1, startAngle: a0, endAngle: a1, clockwise: ccw, transform: t)
    }

    private func blend() -> CGBlendMode {
        switch state.op {
        case "copy": return .copy
        case "destination-out": return .destinationOut
        case "destination-in": return .destinationIn
        case "source-in": return .sourceIn
        case "source-atop": return .sourceAtop
        case "destination-over": return .destinationOver
        case "multiply": return .multiply
        case "screen": return .screen
        case "overlay": return .overlay
        case "lighter": return .plusLighter
        case "darken": return .darken
        case "lighten": return .lighten
        case "xor": return .xor
        default: return .normal
        }
    }
    private func paint(_ body: () -> Void) {
        ctx.saveGState(); ctx.setAlpha(state.alpha); ctx.setBlendMode(blend()); body(); ctx.restoreGState()
    }
    func fill(_ rule: String = "nonzero") {
        paint { ctx.addPath(path); ctx.setFillColor(state.fill); ctx.fillPath(using: rule == "evenodd" ? .evenOdd : .winding) }
    }
    func stroke() {
        paint {
            ctx.addPath(path); ctx.setStrokeColor(state.stroke); ctx.setLineCap(state.lineCap); ctx.setLineJoin(state.lineJoin)
            // 線寬要跟著目前的變換縮放（網頁是在變換後的座標裡描），路徑已經是畫布像素了：用變換的平均縮放
            let k = sqrt(abs(transform.a * transform.d - transform.b * transform.c))
            ctx.setLineWidth(state.lineWidth * k); ctx.setLineDash(phase: 0, lengths: state.dash.map { $0 * k })
            ctx.strokePath()
        }
    }
    /// 網頁的 ctx.fill(new Path2D(d))：路徑是 canvas 座標，套上目前的變換
    func fill(_ p: CGPath, _ rule: String = "nonzero") {
        var t = transform
        guard let tp = p.copy(using: &t) else { return }
        paint { ctx.addPath(tp); ctx.setFillColor(state.fill); ctx.fillPath(using: rule == "evenodd" ? .evenOdd : .winding) }
    }
    /// 重播共用核心錄下的畫布指令（ABAICore.recordPath）：B 開新路徑、M L Q C A E R Z 加路徑、F 依當時的透明度填色
    func replay(_ ops: [[Any]]) {
        let base = globalAlpha
        func n(_ op: [Any], _ i: Int) -> CGFloat { CGFloat((op[i] as? NSNumber)?.doubleValue ?? 0) }
        for op in ops {
            guard let k = op.first as? String else { continue }
            switch k {
            case "B": beginPath()
            case "M": moveTo(n(op, 1), n(op, 2))
            case "L": lineTo(n(op, 1), n(op, 2))
            case "Q": quadraticCurveTo(n(op, 1), n(op, 2), n(op, 3), n(op, 4))
            case "C": bezierCurveTo(n(op, 1), n(op, 2), n(op, 3), n(op, 4), n(op, 5), n(op, 6))
            case "A": arc(n(op, 1), n(op, 2), n(op, 3), n(op, 4), n(op, 5), n(op, 6) != 0)
            case "E": ellipse(n(op, 1), n(op, 2), n(op, 3), n(op, 4), n(op, 5), n(op, 6), n(op, 7), n(op, 8) != 0)
            case "R": rect(n(op, 1), n(op, 2), n(op, 3), n(op, 4))
            case "Z": closePath()
            case "F": globalAlpha = base * n(op, 1); fill(op.count > 2 ? (op[2] as? String ?? "nonzero") : "nonzero"); globalAlpha = base
            default: break
            }
        }
    }
    func clip(_ rule: String = "nonzero") { ctx.addPath(path); ctx.clip(using: rule == "evenodd" ? .evenOdd : .winding) }
    func fillRect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) { let p = path; beginPath(); rect(x, y, w, h); fill(); path = p }
    func clearRect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) {
        let p = CGMutablePath(); p.addRect(CGRect(x: x, y: y, width: w, height: h), transform: transform)
        ctx.saveGState(); ctx.setBlendMode(.clear); ctx.addPath(p); ctx.fillPath(); ctx.restoreGState()
    }
    /// drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)
    func drawImage(_ img: CGImage, _ sx: CGFloat, _ sy: CGFloat, _ sw: CGFloat, _ sh: CGFloat, _ dx: CGFloat, _ dy: CGFloat, _ dw: CGFloat, _ dh: CGFloat) {
        guard sw > 0, sh > 0 else { return }
        paint {
            // 目標矩形在目前變換下畫；整張圖依來源矩形對到目標矩形，再用目標矩形裁切
            let kx = dw / sw, ky = dh / sh
            ctx.concatenate(transform)
            ctx.clip(to: CGRect(x: dx, y: dy, width: dw, height: dh))
            let full = CGRect(x: dx - sx * kx, y: dy - sy * ky, width: CGFloat(img.width) * kx, height: CGFloat(img.height) * ky)
            // CoreGraphics 畫圖時把 y 翻正（我們的座標是 y 往下）
            ctx.translateBy(x: 0, y: full.minY + full.maxY); ctx.scaleBy(x: 1, y: -1)
            ctx.draw(img, in: full)
        }
    }
    func drawImage(_ img: CGImage, _ dx: CGFloat, _ dy: CGFloat) { drawImage(img, 0, 0, CGFloat(img.width), CGFloat(img.height), dx, dy, CGFloat(img.width), CGFloat(img.height)) }
    func makeImage() -> CGImage? { ctx.makeImage() }

    /// 畫布的 RGBA8（不預乘，跟網頁 getImageData 一樣；第 0 列在上）
    func getImageData() -> [UInt8] {
        var out = [UInt8](repeating: 0, count: width * height * 4)
        let src = data.assumingMemoryBound(to: UInt8.self)
        for i in 0..<(width * height) {
            let a = Int(src[i * 4 + 3]); out[i * 4 + 3] = UInt8(a)
            for c in 0..<3 { let v = Int(src[i * 4 + c]); out[i * 4 + c] = a == 0 ? 0 : a == 255 ? UInt8(v) : UInt8(min(255, (v * 255 + a / 2) / a)) }
        }
        return out
    }

    /// CSS 顏色：#rgb、#rrggbb、#rrggbbaa、rgb()、rgba()、幾個常用名稱
    static func cssColor(_ s0: String) -> CGColor? {
        let s = s0.trimmingCharacters(in: .whitespaces).lowercased()
        func c(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1) -> CGColor { CGColor(srgbRed: r / 255, green: g / 255, blue: b / 255, alpha: a) }
        if s.hasPrefix("#") {
            let h = Array(s.dropFirst()), v = { (i: Int, n: Int) -> Double in Double(Int(String(h[i..<(i + n)]), radix: 16) ?? 0) }
            if h.count == 3 { return c(v(0, 1) * 17, v(1, 1) * 17, v(2, 1) * 17) }
            if h.count == 6 { return c(v(0, 2), v(2, 2), v(4, 2)) }
            if h.count == 8 { return c(v(0, 2), v(2, 2), v(4, 2), v(6, 2) / 255) }
            return nil
        }
        if s.hasPrefix("rgb") {
            let inside = s.drop(while: { $0 != "(" }).dropFirst().prefix(while: { $0 != ")" })
            let parts = inside.split(whereSeparator: { $0 == "," || $0 == " " || $0 == "/" }).compactMap { Double($0.replacingOccurrences(of: "%", with: "")) }
            guard parts.count >= 3 else { return nil }
            return c(parts[0], parts[1], parts[2], parts.count > 3 ? parts[3] : 1)
        }
        switch s { case "black": return c(0, 0, 0); case "white": return c(255, 255, 255); case "transparent": return c(0, 0, 0, 0); default: return nil }
    }
}
