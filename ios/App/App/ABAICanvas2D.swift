import Foundation
import CoreGraphics
import CoreText

/// Canvas 2D 相容層（CoreGraphics）：方法名稱、參數、座標系（原點左上、y 往下）跟網頁的 CanvasRenderingContext2D 一樣，
/// 網頁的繪圖程式（拼圖場景、紋理、圖案、文字…）移植過來可以逐行對照。像素是 RGBA8、預乘、sRGB（跟網頁畫布一樣）。
/// 只做 App 用得到的部分；用到新的再補。
final class ABAICanvas2D {
    let width: Int, height: Int
    /// 目前畫進去的 CGContext（算陰影時會暫時換成暫存點陣）
    private(set) var ctx: CGContext
    private(set) var data: UnsafeMutableRawPointer

    // 狀態（save／restore 一起存）
    /// 填色／描邊樣式：純色、漸層、圖樣（跟網頁 fillStyle 可以給 CanvasGradient／CanvasPattern 一樣）
    enum Style { case color(CGColor); case gradient(Gradient); case pattern(Pattern) }
    final class Gradient {
        let radial: Bool; let p: [CGFloat]; var stops: [(CGFloat, CGColor)] = []
        init(linear x0: CGFloat, _ y0: CGFloat, _ x1: CGFloat, _ y1: CGFloat) { radial = false; p = [x0, y0, x1, y1] }
        init(radial x0: CGFloat, _ y0: CGFloat, _ r0: CGFloat, _ x1: CGFloat, _ y1: CGFloat, _ r1: CGFloat) { radial = true; p = [x0, y0, r0, x1, y1, r1] }
        func addColorStop(_ o: CGFloat, _ css: String) { if let c = ABAICanvas2D.cssColor(css) { stops.append((max(0, min(1, o)), c)) } }
        var cg: CGGradient? {
            guard !stops.isEmpty, let cs = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
            // 網頁：同一位置可以有兩個色標（硬邊），照加入順序排
            let st = stops.enumerated().sorted { $0.element.0 != $1.element.0 ? $0.element.0 < $1.element.0 : $0.offset < $1.offset }.map { $0.element }
            return CGGradient(colorsSpace: cs, colors: st.map { $0.1 } as CFArray, locations: st.map { $0.0 })
        }
    }
    final class Pattern { let image: CGImage; let repeatX: Bool; let repeatY: Bool
        init(_ i: CGImage, _ rep: String) { image = i; repeatX = rep == "repeat" || rep == "repeat-x" || rep.isEmpty; repeatY = rep == "repeat" || rep == "repeat-y" || rep.isEmpty } }
    struct State {
        var fill: Style; var stroke: Style; var alpha: CGFloat; var op: String; var lineWidth: CGFloat; var lineCap: CGLineCap; var lineJoin: CGLineJoin; var dash: [CGFloat]
        var transform: CGAffineTransform = .identity
        var miterLimit: CGFloat = 10; var dashOffset: CGFloat = 0
        var shadowColor: CGColor = CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 0); var shadowBlur: CGFloat = 0; var shadowX: CGFloat = 0; var shadowY: CGFloat = 0
        var font = "10px sans-serif"; var textAlign = "start"; var textBaseline = "alphabetic"; var letterSpacing: CGFloat = 0
        var smoothing = true; var smoothingQuality = "low"; var filter = "none"
    }
    private var state = State(fill: .color(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)), stroke: .color(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)), alpha: 1, op: "source-over", lineWidth: 1, lineCap: .butt, lineJoin: .miter, dash: [])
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
    var fillStyle: String { get { "" } set { if let c = ABAICanvas2D.cssColor(newValue) { state.fill = .color(c) } } }
    var strokeStyle: String { get { "" } set { if let c = ABAICanvas2D.cssColor(newValue) { state.stroke = .color(c) } } }
    func setFill(_ st: Style) { state.fill = st }
    func setStroke(_ st: Style) { state.stroke = st }
    var miterLimit: CGFloat { get { state.miterLimit } set { if newValue > 0 { state.miterLimit = newValue } } }
    var lineDashOffset: CGFloat { get { state.dashOffset } set { state.dashOffset = newValue } }
    var shadowColor: String { get { "" } set { if let c = ABAICanvas2D.cssColor(newValue) { state.shadowColor = c } } }
    var shadowBlur: CGFloat { get { state.shadowBlur } set { if newValue >= 0 { state.shadowBlur = newValue } } }
    var shadowOffsetX: CGFloat { get { state.shadowX } set { state.shadowX = newValue } }
    var shadowOffsetY: CGFloat { get { state.shadowY } set { state.shadowY = newValue } }
    var font: String { get { state.font } set { if ABAIFont.parse(newValue) != nil { state.font = newValue } } }
    var textAlign: String { get { state.textAlign } set { state.textAlign = newValue } }
    var textBaseline: String { get { state.textBaseline } set { state.textBaseline = newValue } }
    /// 網頁 letterSpacing 是字串（"3px"）；這裡存像素
    var letterSpacing: CGFloat { get { state.letterSpacing } set { state.letterSpacing = newValue } }
    var imageSmoothingEnabled: Bool { get { state.smoothing } set { state.smoothing = newValue } }
    var imageSmoothingQuality: String { get { state.smoothingQuality } set { state.smoothingQuality = newValue } }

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
        case "source-out": return .sourceOut
        case "destination-atop": return .destinationAtop
        case "color-dodge": return .colorDodge
        case "color-burn": return .colorBurn
        case "hard-light": return .hardLight
        case "soft-light": return .softLight
        case "difference": return .difference
        case "exclusion": return .exclusion
        case "hue": return .hue
        case "saturation": return .saturation
        case "color": return .color
        case "luminosity": return .luminosity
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
    private var hasShadow: Bool { state.shadowColor.alpha > 0 && (state.shadowBlur > 0 || state.shadowX != 0 || state.shadowY != 0) }
    /// 畫一筆：透明度、合成模式、陰影。deviceBounds＝這一筆在畫布像素上的範圍（給陰影用）。
    /// 陰影照 HTML 畫布規格自己算（高斯 σ＝shadowBlur÷2，不受變換影響）：CoreGraphics 內建的陰影模糊比規格窄（實測 σ≈0.464×blur，
    /// WebKit 是 0.5×blur），而且圖形畫在畫布外面時連影子都不畫 —— 網頁的發光字就是「字畫在外面、影子位移回來」，原生會整個不見
    private func paint(_ deviceBounds: CGRect? = nil, _ body: () -> Void) {
        let manual = hasShadow && deviceBounds != nil
        if manual, let b = deviceBounds { drawShadow(b, body) }
        ctx.saveGState(); ctx.setAlpha(state.alpha); ctx.setBlendMode(blend())
        if hasShadow && !manual {
            // 範圍不明的少數情況：用 CoreGraphics 的陰影，模糊量換算成規格（0.5÷0.464）
            ctx.setShadow(offset: CGSize(width: state.shadowX, height: -state.shadowY), blur: state.shadowBlur * 1.078, color: state.shadowColor)
        }
        // 網頁的 copy／source-in／destination-in 等會清掉畫的範圍以外的地方：CoreGraphics 只影響畫到的範圍，用透明圖層補
        if Self.unbounded.contains(state.op) {
            ctx.beginTransparencyLayer(auxiliaryInfo: nil); ctx.setBlendMode(.normal); body(); ctx.endTransparencyLayer()
        } else { body() }
        ctx.restoreGState()
    }
    /// 陰影：圖形先畫進暫存點陣（不管在不在畫布裡），透明度做高斯模糊（三次方框，σ＝blur÷2），用陰影顏色上色，位移後疊到畫布上
    private func drawShadow(_ dev: CGRect, _ body: () -> Void) {
        guard dev.width.isFinite, dev.height.isFinite, !dev.isNull, !dev.isEmpty else { return }
        let sigma = max(0, state.shadowBlur / 2), pad = ceil(sigma * 3) + 2
        let canvasRect = CGRect(x: 0, y: 0, width: width, height: height)
        let dst = dev.offsetBy(dx: state.shadowX, dy: state.shadowY).insetBy(dx: -pad, dy: -pad).intersection(canvasRect).integral
        guard !dst.isNull, dst.width >= 1, dst.height >= 1, dst.width * dst.height <= 40_000_000 else { return }
        let src = dst.offsetBy(dx: -state.shadowX, dy: -state.shadowY)
        let W = Int(dst.width), H = Int(dst.height)
        guard let cs = CGColorSpace(name: CGColorSpace.sRGB),
              let off = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
              let raw = off.data else { return }
        off.interpolationQuality = .high; off.setShouldAntialias(true)
        off.translateBy(x: 0, y: CGFloat(H)); off.scaleBy(x: 1, y: -1); off.translateBy(x: -src.minX, y: -src.minY)
        let main = ctx
        ctx = off
        off.saveGState(); body(); off.restoreGState()
        ctx = main
        // 透明度做模糊
        let px = raw.assumingMemoryBound(to: UInt8.self)
        var a = [Float](repeating: 0, count: W * H)
        for i in 0..<(W * H) { a[i] = Float(px[i * 4 + 3]) / 255 }
        if sigma > 0.1 { Self.gaussianBlur(&a, W, H, sigma) }
        // 用陰影顏色上色（預乘）
        let c = state.shadowColor.converted(to: cs, intent: .defaultIntent, options: nil)?.components ?? [0, 0, 0, 1]
        let cr = c.count > 0 ? c[0] : 0, cg = c.count > 1 ? c[1] : 0, cb = c.count > 2 ? c[2] : 0, ca = c.count > 3 ? c[3] : 1
        for i in 0..<(W * H) {
            let al = max(0, min(1, CGFloat(a[i]) * ca))
            px[i * 4] = UInt8((cr * al * 255).rounded()); px[i * 4 + 1] = UInt8((cg * al * 255).rounded())
            px[i * 4 + 2] = UInt8((cb * al * 255).rounded()); px[i * 4 + 3] = UInt8((al * 255).rounded())
        }
        guard let img = off.makeImage() else { return }
        ctx.saveGState(); ctx.setAlpha(state.alpha); ctx.setBlendMode(blend())
        drawFlipped(img, dst)
        ctx.restoreGState()
    }
    /// 高斯模糊（三次方框模糊近似，W3C／常用做法；跟大小無關的速度）
    static func gaussianBlur(_ a: inout [Float], _ w: Int, _ h: Int, _ sigma: CGFloat) {
        // 三個方框的寬度（讓總變異數＝σ²）
        let n = 3.0, s = Double(sigma)
        let wIdeal = (12 * s * s / n + 1).squareRoot()
        var wl = Int(wIdeal.rounded(.down)); if wl % 2 == 0 { wl -= 1 }
        let wu = wl + 2
        let mIdeal = (12 * s * s - n * Double(wl * wl) - 4 * n * Double(wl) - 3 * n) / (-4 * Double(wl) - 4)
        let m = Int(mIdeal.rounded())
        var tmp = [Float](repeating: 0, count: a.count)
        for i in 0..<3 {
            let r = ((i < m ? wl : wu) - 1) / 2
            if r < 1 { continue }
            boxH(&a, &tmp, w, h, r); boxV(&tmp, &a, w, h, r)
        }
    }
    private static func boxH(_ src: inout [Float], _ dst: inout [Float], _ w: Int, _ h: Int, _ r: Int) {
        let inv = 1 / Float(2 * r + 1)
        for y in 0..<h {
            let row = y * w
            var acc: Float = 0
            for x in -r...r { let xx = min(max(x, -1), w); acc += (xx >= 0 && xx < w) ? src[row + xx] : 0 }
            for x in 0..<w {
                dst[row + x] = acc * inv
                let add = x + r + 1, sub = x - r
                if add < w { acc += src[row + add] }
                if sub >= 0 { acc -= src[row + sub] }
            }
        }
    }
    private static func boxV(_ src: inout [Float], _ dst: inout [Float], _ w: Int, _ h: Int, _ r: Int) {
        let inv = 1 / Float(2 * r + 1)
        for x in 0..<w {
            var acc: Float = 0
            for y in -r...r where y >= 0 && y < h { acc += src[y * w + x] }
            for y in 0..<h {
                dst[y * w + x] = acc * inv
                let add = y + r + 1, sub = y - r
                if add < h { acc += src[add * w + x] }
                if sub >= 0 { acc -= src[sub * w + x] }
            }
        }
    }
    private static let unbounded: Set<String> = ["copy", "source-in", "destination-in", "source-out", "destination-atop"]
    /// 用目前的樣式把「已經放進 ctx 的路徑」填滿／描邊；漸層、圖樣先裁切再鋪
    private func paintStyle(_ st: Style, clipRule: CGPathFillRule, setPath: () -> Void, strokeMode: Bool) {
        switch st {
        case .color(let c):
            setPath()
            if strokeMode { ctx.setStrokeColor(c); ctx.strokePath() } else { ctx.setFillColor(c); ctx.fillPath(using: clipRule) }
        case .gradient(let g):
            guard let cg = g.cg else { return }
            if hasShadow { ctx.beginTransparencyLayer(auxiliaryInfo: nil); ctx.setShadow(offset: .zero, blur: 0, color: nil) }
            ctx.saveGState(); setPath()
            if strokeMode { ctx.replacePathWithStrokedPath() }
            ctx.clip(using: strokeMode ? .winding : clipRule)
            ctx.concatenate(transform)
            if g.radial { ctx.drawRadialGradient(cg, startCenter: CGPoint(x: g.p[0], y: g.p[1]), startRadius: g.p[2], endCenter: CGPoint(x: g.p[3], y: g.p[4]), endRadius: g.p[5], options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]) }
            else { ctx.drawLinearGradient(cg, start: CGPoint(x: g.p[0], y: g.p[1]), end: CGPoint(x: g.p[2], y: g.p[3]), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]) }
            ctx.restoreGState()
            if hasShadow { ctx.endTransparencyLayer() }
        case .pattern(let pt):
            ctx.saveGState(); setPath()
            if strokeMode { ctx.replacePathWithStrokedPath() }
            ctx.clip(using: strokeMode ? .winding : clipRule)
            ctx.concatenate(transform)
            let w = CGFloat(pt.image.width), h = CGFloat(pt.image.height)
            let box = ctx.boundingBoxOfClipPath
            let x0 = pt.repeatX ? (box.minX / w).rounded(.down) : 0, x1 = pt.repeatX ? (box.maxX / w).rounded(.up) : 1
            let y0 = pt.repeatY ? (box.minY / h).rounded(.down) : 0, y1 = pt.repeatY ? (box.maxY / h).rounded(.up) : 1
            ctx.interpolationQuality = state.smoothing ? .high : .none
            if (x1 - x0) * (y1 - y0) < 40000 {
                var y = y0
                while y < y1 { var x = x0; while x < x1 { drawFlipped(pt.image, CGRect(x: x * w, y: y * h, width: w, height: h)); x += 1 }; y += 1 }
            }
            ctx.restoreGState()
        }
    }
    /// 我們的座標 y 往下；CoreGraphics 畫圖時把 y 翻正
    private func drawFlipped(_ img: CGImage, _ r: CGRect) {
        ctx.saveGState(); ctx.translateBy(x: 0, y: r.minY + r.maxY); ctx.scaleBy(x: 1, y: -1); ctx.draw(img, in: r); ctx.restoreGState()
    }
    private func applyLine() {
        let k = sqrt(abs(transform.a * transform.d - transform.b * transform.c))
        ctx.setLineCap(state.lineCap); ctx.setLineJoin(state.lineJoin); ctx.setMiterLimit(state.miterLimit)
        ctx.setLineWidth(state.lineWidth * k); ctx.setLineDash(phase: state.dashOffset * k, lengths: state.dash.map { $0 * k })
    }
    func fill(_ rule: String = "nonzero") {
        let p = path
        paint(p.boundingBoxOfPath) { paintStyle(state.fill, clipRule: rule == "evenodd" ? .evenOdd : .winding, setPath: { ctx.addPath(p) }, strokeMode: false) }
    }
    func stroke() {
        let p = path
        // 線寬要跟著目前的變換縮放（網頁是在變換後的座標裡描），路徑已經是畫布像素了：用變換的平均縮放
        paint(strokeBounds(p)) { applyLine(); paintStyle(state.stroke, clipRule: .winding, setPath: { ctx.addPath(p) }, strokeMode: true) }
    }
    private func strokeBounds(_ p: CGPath) -> CGRect {
        let k = sqrt(abs(transform.a * transform.d - transform.b * transform.c))
        let e = state.lineWidth * k * max(1, state.miterLimit) / 2 + 2
        return p.boundingBoxOfPath.insetBy(dx: -e, dy: -e)
    }
    /// 網頁的 ctx.fill(new Path2D(d))：路徑是 canvas 座標，套上目前的變換
    func fill(_ p: CGPath, _ rule: String = "nonzero") {
        var t = transform
        guard let tp = p.copy(using: &t) else { return }
        paint(tp.boundingBoxOfPath) { paintStyle(state.fill, clipRule: rule == "evenodd" ? .evenOdd : .winding, setPath: { ctx.addPath(tp) }, strokeMode: false) }
    }
    func stroke(_ p: CGPath) {
        var t = transform
        guard let tp = p.copy(using: &t) else { return }
        paint(strokeBounds(tp)) { applyLine(); paintStyle(state.stroke, clipRule: .winding, setPath: { ctx.addPath(tp) }, strokeMode: true) }
    }
    func clip(_ p: CGPath, _ rule: String = "nonzero") {
        var t = transform
        guard let tp = p.copy(using: &t) else { return }
        ctx.addPath(tp); ctx.clip(using: rule == "evenodd" ? .evenOdd : .winding)
    }
    func strokeRect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) { let p = path; beginPath(); rect(x, y, w, h); stroke(); path = p }
    /// 目前路徑（畫布像素座標；Path2D 包裝用）
    var currentPath: CGPath { path }
    func roundRect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) {
        let rr = max(0, min(r, min(abs(w), abs(h)) / 2))
        path.addPath(CGPath(roundedRect: CGRect(x: x, y: y, width: w, height: h).standardized, cornerWidth: rr, cornerHeight: rr, transform: nil), transform: transform)
    }
    /// arcTo：在使用者座標算好切線圓弧，再整段套上目前的變換接到路徑後面
    func arcTo(_ x1: CGFloat, _ y1: CGFloat, _ x2: CGFloat, _ y2: CGFloat, _ r: CGFloat) {
        if path.isEmpty { path.move(to: CGPoint(x: x1, y: y1), transform: transform); return }
        let local = CGMutablePath()
        local.move(to: path.currentPoint.applying(transform.inverted()))
        local.addArc(tangent1End: CGPoint(x: x1, y: y1), tangent2End: CGPoint(x: x2, y: y2), radius: r)
        let t = transform
        local.applyWithBlock { e in
            let pt = e.pointee.points
            switch e.pointee.type {
            case .addLineToPoint: path.addLine(to: pt[0], transform: t)
            case .addQuadCurveToPoint: path.addQuadCurve(to: pt[1], control: pt[0], transform: t)
            case .addCurveToPoint: path.addCurve(to: pt[2], control1: pt[0], control2: pt[1], transform: t)
            default: break
            }
        }
    }

    // MARK: 文字（CoreText：跟 iOS 上的網頁畫布同一套字型引擎）
    /// CoreGraphics 畫字的選項（字型平滑、次像素定位／量化）：nil＝CoreGraphics 預設。比對測試用來找出跟 WebKit 一致的那一組
    static var textSmoothing: Bool? = nil, textSubpixelPositioning: Bool? = nil, textSubpixelQuantize: Bool? = nil
    private func applyTextOptions() {
        if let v = Self.textSmoothing { ctx.setAllowsFontSmoothing(true); ctx.setShouldSmoothFonts(v) }
        if let v = Self.textSubpixelPositioning { ctx.setAllowsFontSubpixelPositioning(true); ctx.setShouldSubpixelPositionFonts(v) }
        if let v = Self.textSubpixelQuantize { ctx.setAllowsFontSubpixelQuantization(true); ctx.setShouldSubpixelQuantizeFonts(v) }
    }
    /// 排好的一行字：CTLine、主字型、哪些段落要合成粗體（那段字型本身沒有粗體時，跟 WebKit 一樣往右 1 單位再畫一次）
    private struct TextLine { let line: CTLine; let font: ABAIFont; let fakeBoldRuns: [CTRun]
        /// WebKit 合成粗體的位移：字級÷36（實測 44px 時每字多 1.22，跟網頁寬度完全吻合）
        var boldOffset: CGFloat { font.size / 36 } }
    private func textLine(_ text: String) -> TextLine? {
        guard let f = ABAIFont.parse(state.font) else { return nil }
        let full = NSRange(location: 0, length: (text as NSString).length)
        func make(_ fake: [NSRange]) -> CTLine {
            let attr = NSMutableAttributedString(string: text, attributes: [
                NSAttributedString.Key(kCTFontAttributeName as String): f.ctFont,
                NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true,
            ])
            // 逐字選字型（跟 WebKit 一樣：每個字連同疊加記號整串找第一個都有字形的字型），再交給 CoreText 排版
            var loc = 0
            for ch in text {
                let len = String(ch).utf16.count
                let chosen = f.font(for: String(ch))
                attr.addAttribute(NSAttributedString.Key(kCTFontAttributeName as String), value: chosen, range: NSRange(location: loc, length: len))
                loc += len
            }
            if state.letterSpacing != 0 { attr.addAttribute(NSAttributedString.Key(kCTKernAttributeName as String), value: state.letterSpacing, range: full) }
            // WebKit 合成粗體時，那個字型的每個字前進寬度多「字級÷36」
            for r in fake { attr.addAttribute(NSAttributedString.Key(kCTKernAttributeName as String), value: state.letterSpacing + f.size / 36, range: r) }
            return wordShaped(attr)
        }
        var line = make([])
        guard f.wantsBold else { return TextLine(line: line, font: f, fakeBoldRuns: []) }
        // 要粗體：逐段看實際用到的字型（主字型或備用字型）有沒有粗體
        var fake: [NSRange] = []
        for run in (CTLineGetGlyphRuns(line) as? [CTRun]) ?? [] where f.needsFakeBold(runFont(run)) {
            let r = CTRunGetStringRange(run); fake.append(NSRange(location: r.location, length: r.length))
        }
        if fake.isEmpty { return TextLine(line: line, font: f, fakeBoldRuns: []) }
        line = make(fake)
        let runs = ((CTLineGetGlyphRuns(line) as? [CTRun]) ?? []).filter { f.needsFakeBold(runFont($0)) }
        return TextLine(line: line, font: f, fakeBoldRuns: runs)
    }
    /// WebKit 以空白切段各自排版（空白前後不做字距調整）：CoreText 整行排會跨空白調字距，
    /// 這裡把每段的起點校正到「各段分開排版、寬度相加」的位置（差多少就加在前一個字的字距上）。
    /// 每段的寬度用字形實際前進量加總（段最後一個字後面的字距也算進去）
    private func wordShaped(_ attr: NSMutableAttributedString) -> CTLine {
        let line = CTLineCreateWithAttributedString(attr)
        let ns = attr.string as NSString, n = ns.length
        guard n > 1, ns.range(of: " ").location != NSNotFound else { return line }
        // 只校正純拉丁字母的字（實測：Playfair「Hello world」網頁逐字排版；符號、組合記號、其他文字網頁整串排，原本就對得上）
        guard attr.string.unicodeScalars.allSatisfy({ $0.value <= 0x024F }) else { return line }
        var starts: [Int] = [0]
        for i in 1..<n where ns.character(at: i) == 32 || ns.character(at: i - 1) == 32 { starts.append(i) }
        guard starts.count > 1 else { return line }
        let key = NSAttributedString.Key(kCTKernAttributeName as String)
        /// 一段的寬度：這段單獨排版後每個字形實際的前進量加總（字距調整、letterSpacing、合成粗體的位移都已經算在裡面）
        func segWidth(_ r: NSRange) -> CGFloat {
            let seg = CTLineCreateWithAttributedString(attr.attributedSubstring(from: r) as CFAttributedString)
            var w: CGFloat = 0
            for run in (CTLineGetGlyphRuns(seg) as? [CTRun]) ?? [] {
                let n = CTRunGetGlyphCount(run); guard n > 0 else { continue }
                var adv = [CGSize](repeating: .zero, count: n)
                CTRunGetAdvances(run, CFRange(location: 0, length: 0), &adv)
                for a in adv { w += a.width }
            }
            return w
        }
        // 整行裡每個字的起點：實際排出來的字形位置（字串位置 → x）
        var glyphX: [Int: CGFloat] = [:]
        for run in (CTLineGetGlyphRuns(line) as? [CTRun]) ?? [] {
            let n = CTRunGetGlyphCount(run); guard n > 0 else { continue }
            var pos = [CGPoint](repeating: .zero, count: n), idx = [CFIndex](repeating: 0, count: n)
            CTRunGetPositions(run, CFRange(location: 0, length: 0), &pos); CTRunGetStringIndices(run, CFRange(location: 0, length: 0), &idx)
            for i in 0..<n where glyphX[idx[i]] == nil { glyphX[idx[i]] = pos[i].x }
        }
        var fontSize: CGFloat = 16
        if let v = attr.attribute(NSAttributedString.Key(kCTFontAttributeName as String), at: 0, effectiveRange: nil), CFGetTypeID(v as CFTypeRef) == CTFontGetTypeID() { fontSize = CTFontGetSize(v as! CTFont) }
        let maxFix = fontSize * 0.25
        var expected: CGFloat = 0, prevDelta: CGFloat = 0, changed = false
        for (k, st) in starts.enumerated() {
            let end = k + 1 < starts.count ? starts[k + 1] : n
            if k > 0, let x = glyphX[st] {
                let delta = expected - x
                let d = delta - prevDelta
                // 安全上限：跨空白的字距調整一定很小；算出來太大代表量錯了，整行照 CoreText 原本的排法（不會把字擠扁）
                if abs(d) > maxFix { return line }
                if abs(d) > 0.001 {
                    let cur = (attr.attribute(key, at: st - 1, effectiveRange: nil) as? NSNumber).map { CGFloat($0.doubleValue) } ?? 0
                    attr.addAttribute(key, value: cur + d, range: NSRange(location: st - 1, length: 1))
                    changed = true
                }
                prevDelta = delta
            }
            expected += segWidth(NSRange(location: st, length: end - st))
        }
        return changed ? CTLineCreateWithAttributedString(attr) : line
    }
    private func runFont(_ run: CTRun) -> CTFont? {
        let attrs = CTRunGetAttributes(run) as NSDictionary
        guard let v = attrs[kCTFontAttributeName as String] else { return nil }
        return (v as! CTFont)
    }
    /// 整行字（含合成粗體的那幾段）的字形外框，文字座標（y 往上）
    private func glyphPath(_ t: TextLine) -> CGPath {
        let path = CGMutablePath()
        func add(_ run: CTRun, dx: CGFloat) {
            guard let font = runFont(run) else { return }
            let n = CTRunGetGlyphCount(run); if n == 0 { return }
            var glyphs = [CGGlyph](repeating: 0, count: n), pos = [CGPoint](repeating: .zero, count: n)
            CTRunGetGlyphs(run, CFRange(location: 0, length: 0), &glyphs); CTRunGetPositions(run, CFRange(location: 0, length: 0), &pos)
            for i in 0..<n {
                var m = (t.font.fakeItalic ? ABAIFont.obliqueMatrix : .identity).concatenating(CGAffineTransform(translationX: pos[i].x + dx, y: pos[i].y))
                if let g = CTFontCreatePathForGlyph(font, glyphs[i], &m) { path.addPath(g) }
            }
        }
        for run in (CTLineGetGlyphRuns(t.line) as? [CTRun]) ?? [] { add(run, dx: 0) }
        for run in t.fakeBoldRuns { add(run, dx: t.boldOffset) }
        return path
    }
    struct TextMetrics { var width: CGFloat; var left: CGFloat; var right: CGFloat; var ascent: CGFloat; var descent: CGFloat; var fontAscent: CGFloat; var fontDescent: CGFloat }
    /// 基準線位移：照 WebKit（iOS 網頁畫布）的做法 —— 字型上緣／下緣先四捨五入成整數像素，
    /// middle ＝ (上緣＋下緣)÷2（整數除法）－下緣；hanging 跟 top 一樣是上緣（實測 WebKit 就是這樣）
    private func baselineShift(_ f: ABAIFont) -> CGFloat {
        let a = f.intAscent, d = f.intDescent
        switch state.textBaseline {
        case "top", "hanging": return CGFloat(a)
        case "middle": return CGFloat((a + d) / 2 - d)
        case "bottom", "ideographic": return CGFloat(-d)
        default: return 0
        }
    }
    private func alignShift(_ w: CGFloat) -> CGFloat {
        switch state.textAlign { case "center": return -w / 2; case "right", "end": return -w; default: return 0 }
    }
    func measureText(_ text: String) -> TextMetrics {
        guard let t = textLine(text) else { return TextMetrics(width: 0, left: 0, right: 0, ascent: 0, descent: 0, fontAscent: 0, fontDescent: 0) }
        let line = t.line, f = t.font
        let w = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
        let gb = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
        let ax = alignShift(w), by = baselineShift(f)
        return TextMetrics(width: w, left: -(gb.minX + ax), right: gb.maxX + ax, ascent: gb.maxY - by, descent: -gb.minY + by, fontAscent: CGFloat(f.intAscent) - by, fontDescent: CGFloat(f.intDescent) + by)
    }
    private func drawText(_ text: String, _ x: CGFloat, _ y: CGFloat, _ maxWidth: CGFloat?, stroke: Bool) {
        guard let t = textLine(text) else { return }
        let line = t.line, f = t.font
        let w = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
        let sx: CGFloat = (maxWidth.map { $0 > 0 && w > $0 ? $0 / w : 1 }) ?? 1
        let ox = alignShift(w * sx), oy = baselineShift(f)
        let style = stroke ? state.stroke : state.fill
        // 字在畫布像素上的範圍（給陰影用）：字形外框 → 文字座標 → 畫布
        let glyphRect = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds).insetBy(dx: -(stroke ? state.lineWidth : 0) - 2, dy: -(stroke ? state.lineWidth : 0) - 2)
        let toDevice = CGAffineTransform(scaleX: sx, y: -1).concatenating(CGAffineTransform(translationX: x + ox, y: y + oy)).concatenating(transform)
        paint(glyphRect.applying(toDevice)) {
            ctx.saveGState()
            ctx.concatenate(transform)
            ctx.translateBy(x: x + ox, y: y + oy); ctx.scaleBy(x: sx, y: -1)
            ctx.textMatrix = f.fakeItalic ? ABAIFont.obliqueMatrix : .identity; ctx.textPosition = .zero
            applyTextOptions()
            if stroke { ctx.setLineWidth(state.lineWidth); ctx.setLineJoin(state.lineJoin); ctx.setLineCap(state.lineCap); ctx.setMiterLimit(state.miterLimit) }
            switch style {
            case .color(let c):
                if stroke { ctx.setStrokeColor(c); ctx.setTextDrawingMode(.stroke) } else { ctx.setFillColor(c); ctx.setTextDrawingMode(.fill) }
                CTLineDraw(line, ctx)
                for run in t.fakeBoldRuns { ctx.textPosition = CGPoint(x: t.boldOffset, y: 0); CTRunDraw(run, ctx, CFRange(location: 0, length: 0)) }
            default:
                // 漸層／圖樣字：先用字形當裁切，再用一般的填色流程鋪（座標回到網頁的使用者座標）
                if hasShadow { ctx.beginTransparencyLayer(auxiliaryInfo: nil) }
                // 字形外框當裁切範圍（描邊字：外框描出來的範圍）
                ctx.addPath(glyphPath(t))
                if stroke { ctx.replacePathWithStrokedPath() }
                ctx.clip()
                ctx.scaleBy(x: 1 / sx, y: -1); ctx.translateBy(x: -(x + ox), y: -(y + oy))   // 回到網頁的使用者座標
                paintStyleNoShadow(style)
                if hasShadow { ctx.endTransparencyLayer() }
            }
            ctx.restoreGState()
        }
    }
    private func paintStyleNoShadow(_ st: Style) {
        // 已經在使用者座標（ctx 已 concatenate 變換）：漸層直接鋪
        switch st {
        case .gradient(let g):
            guard let cg = g.cg else { return }
            if g.radial { ctx.drawRadialGradient(cg, startCenter: CGPoint(x: g.p[0], y: g.p[1]), startRadius: g.p[2], endCenter: CGPoint(x: g.p[3], y: g.p[4]), endRadius: g.p[5], options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]) }
            else { ctx.drawLinearGradient(cg, start: CGPoint(x: g.p[0], y: g.p[1]), end: CGPoint(x: g.p[2], y: g.p[3]), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]) }
        case .pattern(let pt):
            let w = CGFloat(pt.image.width), h = CGFloat(pt.image.height), box = ctx.boundingBoxOfClipPath
            var y = (box.minY / h).rounded(.down)
            while y < (box.maxY / h).rounded(.up) { var x = (box.minX / w).rounded(.down); while x < (box.maxX / w).rounded(.up) { drawFlipped(pt.image, CGRect(x: x * w, y: y * h, width: w, height: h)); x += 1 }; y += 1 }
        case .color(let c): ctx.setFillColor(c); ctx.fill(ctx.boundingBoxOfClipPath)
        }
    }
    func fillText(_ text: String, _ x: CGFloat, _ y: CGFloat, _ maxWidth: CGFloat? = nil) { drawText(text, x, y, maxWidth, stroke: false) }
    func strokeText(_ text: String, _ x: CGFloat, _ y: CGFloat, _ maxWidth: CGFloat? = nil) { drawText(text, x, y, maxWidth, stroke: true) }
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
    func resetTransform() { transform = .identity }
    /// ctx.reset()／重設畫布寬高：清空像素、狀態回到預設
    func reset() {
        while !stack.isEmpty { restore() }
        state = State(fill: .color(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)), stroke: .color(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)), alpha: 1, op: "source-over", lineWidth: 1, lineCap: .butt, lineJoin: .miter, dash: [])
        transform = .identity; path = CGMutablePath()
        memset(data, 0, width * height * 4)
    }
    /// isPointInPath：點是畫布像素座標（不受變換影響）；Path2D 先套目前的變換
    func isPointInPath(_ p: CGPath?, _ x: CGFloat, _ y: CGFloat, _ rule: String) -> Bool {
        var t = transform
        let target: CGPath = p.flatMap { $0.copy(using: &t) } ?? path
        return target.contains(CGPoint(x: x, y: y), using: rule == "evenodd" ? .evenOdd : .winding)
    }
    func clearRect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) {
        let p = CGMutablePath(); p.addRect(CGRect(x: x, y: y, width: w, height: h), transform: transform)
        ctx.saveGState(); ctx.setBlendMode(.clear); ctx.addPath(p); ctx.fillPath(); ctx.restoreGState()
    }
    /// drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)
    func drawImage(_ img: CGImage, _ sx: CGFloat, _ sy: CGFloat, _ sw: CGFloat, _ sh: CGFloat, _ dx: CGFloat, _ dy: CGFloat, _ dw: CGFloat, _ dh: CGFloat) {
        guard sw > 0, sh > 0 else { return }
        paint(CGRect(x: dx, y: dy, width: dw, height: dh).applying(transform)) {
            // 目標矩形在目前變換下畫；整張圖依來源矩形對到目標矩形，再用目標矩形裁切
            let kx = dw / sw, ky = dh / sh
            ctx.interpolationQuality = state.smoothing ? (state.smoothingQuality == "low" ? .low : state.smoothingQuality == "medium" ? .medium : .high) : .none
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

    /// getImageData(x, y, w, h)：超出畫布的地方是透明
    func getImageData(_ x: Int, _ y: Int, _ w: Int, _ h: Int) -> [UInt8] {
        var out = [UInt8](repeating: 0, count: max(0, w * h * 4))
        let src = data.assumingMemoryBound(to: UInt8.self)
        for j in 0..<max(0, h) { let sy = y + j; if sy < 0 || sy >= height { continue }
            for i in 0..<max(0, w) { let sx = x + i; if sx < 0 || sx >= width { continue }
                let si = (sy * width + sx) * 4, di = (j * w + i) * 4, a = Int(src[si + 3]); out[di + 3] = UInt8(a)
                for c in 0..<3 { let v = Int(src[si + c]); out[di + c] = a == 0 ? 0 : a == 255 ? UInt8(v) : UInt8(min(255, (v * 255 + a / 2) / a)) }
            } }
        return out
    }
    /// putImageData：不受變換、透明度、合成模式影響，直接覆寫像素（輸入不預乘）
    func putImageData(_ px: [UInt8], _ w: Int, _ h: Int, _ x: Int, _ y: Int) {
        let dst = data.assumingMemoryBound(to: UInt8.self)
        for j in 0..<h { let dy = y + j; if dy < 0 || dy >= height { continue }
            for i in 0..<w { let dx = x + i; if dx < 0 || dx >= width { continue }
                let si = (j * w + i) * 4, di = (dy * width + dx) * 4; guard si + 3 < px.count else { continue }
                let a = Int(px[si + 3]); dst[di + 3] = UInt8(a)
                for c in 0..<3 { dst[di + c] = UInt8((Int(px[si + c]) * a + 127) / 255) }
            } }
    }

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
