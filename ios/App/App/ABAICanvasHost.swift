import Foundation
import JavaScriptCore
import CoreGraphics

/// 共用核心（JavaScriptCore）裡的畫布 → 原生 ABAICanvas2D。JS 那一邊是 scripts/native-core/canvas-shim.js：
/// 網頁的繪圖程式原封不動執行，每個畫布指令經由 __nc(op, id, args) 到這裡當場畫。
/// 只在 ABAICore 的佇列上被呼叫（JSContext 不是執行緒安全的），所以這裡不用鎖。
final class ABAICanvasHost {
    private var canvases: [Int: ABAICanvas2D] = [:]
    private var sizes: [Int: (Int, Int)] = [:]
    private var images: [Int: CGImage] = [:]
    private var grads: [Int: ABAICanvas2D.Gradient] = [:]
    private var pats: [Int: ABAICanvas2D.Pattern] = [:]
    private var next = 1
    private weak var context: JSContext?
    /// 一次畫面最多同時存在的畫布像素（防止 JS 一直開新畫布把記憶體吃光；超過就拒絕配置，那張畫布畫不出東西但不會閃退）
    var maxPixels = 120_000_000
    private(set) var livePixels = 0
    /// 目前還沒釋放的畫布數（診斷用）
    var liveCanvases: Int { sizes.count }
    /// 畫布佔的像素超過這個量就請 JS 回收一次（JS 不知道原生點陣有多大，不會自己回收）。ABAICore 設定實際動作
    var onPressure: (() -> Void)?
    private var pressureAt = 48_000_000
    /// 診斷用：累計呼叫次數與最後一個指令（看門狗執行緒讀，可能不同步，只看大概）
    static var calls = 0
    static var lastOp = ""

    func install(in ctx: JSContext) {
        context = ctx
        let fn: @convention(block) (String, Int, JSValue) -> Any? = { [weak self] op, id, args in
            self?.handle(op, id, args)
        }
        ctx.setObject(fn, forKeyedSubscript: "__nc" as NSString)
    }

    /// 原生交給 JS 用的圖片（照片、貼圖）：回傳 id，JS 裡用 new ABAINativeImage(id, w, h)
    func addImage(_ img: CGImage) -> Int { let i = next; next += 1; images[i] = img; return i }
    func removeImage(_ id: Int) { images[id] = nil }
    func canvas(_ id: Int) -> ABAICanvas2D? { canvases[id] }

    private func alloc(_ id: Int, _ w: Int, _ h: Int) {
        if let old = sizes[id] { livePixels -= old.0 * old.1 }
        canvases[id] = nil; sizes[id] = (w, h)
        guard w > 0, h > 0, w <= 16384, h <= 16384, livePixels + w * h <= maxPixels else { return }
        canvases[id] = ABAICanvas2D(width: w, height: h)
        if canvases[id] != nil { livePixels += w * h }
        if livePixels > pressureAt { pressureAt = livePixels + 24_000_000; onPressure?() }
        else if livePixels < pressureAt - 48_000_000 { pressureAt = max(48_000_000, livePixels + 24_000_000) }
    }

    private func num(_ v: JSValue?) -> CGFloat { CGFloat(v?.toDouble() ?? 0) }
    private func handle(_ op: String, _ id: Int, _ args: JSValue) -> Any? {
        Self.calls += 1; Self.lastOp = op == "call" || op == "set" ? op + ":" + (args.atIndex(0).toString() ?? "") : op
        // 'call' 的參數可能含整塊像素（putImageData）：不在這裡整串轉成陣列（那樣一張圖要轉幾十萬個數字，非常慢）
        let a: [Any] = op == "call" ? [args.atIndex(0).toString() ?? ""] : (args.toArray() ?? [])
        func d(_ i: Int) -> CGFloat { i < a.count ? CGFloat((a[i] as? NSNumber)?.doubleValue ?? 0) : 0 }
        func s(_ i: Int) -> String { i < a.count ? (a[i] as? String ?? "\(a[i])") : "" }
        switch op {
        case "new":
            let i = next; next += 1; alloc(i, Int(d(0)), Int(d(1))); return i
        case "resize": alloc(id, Int(d(0)), Int(d(1))); return nil
        case "free": if let o = sizes[id] { livePixels -= o.0 * o.1 }; canvases[id] = nil; sizes[id] = nil; return nil
        case "color": return ABAICanvas2D.cssColor(s(0)).map(Self.serialize)
        case "grad":
            let g = s(0) == "radial" ? ABAICanvas2D.Gradient(radial: d(1), d(2), d(3), d(4), d(5), d(6)) : ABAICanvas2D.Gradient(linear: d(1), d(2), d(3), d(4))
            let i = next; next += 1; grads[i] = g; return i
        case "stop": grads[id]?.addColorStop(d(0), s(1)); return nil
        case "pattern":
            guard let img = source(s(0)) else { return nil }
            let i = next; next += 1; pats[i] = ABAICanvas2D.Pattern(img, s(1)); return i
        default: break
        }
        guard let cv = canvases[id] else {
            // 0 尺寸或配置失敗的畫布：量字還是要回答（版面計算會用到），其他指令忽略
            if op == "call", s(0) == "measureText" { return measure(ABAICanvas2D(width: 1, height: 1), args) }
            if op == "call", s(0) == "getImageData" { let r = args.atIndex(1).toArray() as? [NSNumber] ?? []; return typedArray(count: r.count == 4 ? max(0, r[2].intValue * r[3].intValue * 4) : 0) }
            if op == "set" { return true }
            return nil
        }
        switch op {
        case "set": return set(cv, s(0), a.count > 1 ? a[1] : nil)
        case "style":
            if s(1) == "g", let g = grads[Int(d(2))] { s(0) == "fillStyle" ? cv.setFill(.gradient(g)) : cv.setStroke(.gradient(g)) }
            if s(1) == "p", let p = pats[Int(d(2))] { s(0) == "fillStyle" ? cv.setFill(.pattern(p)) : cv.setStroke(.pattern(p)) }
            return nil
        case "call": return call(cv, args)
        default: return nil
        }
    }

    private func set(_ cv: ABAICanvas2D, _ k: String, _ v: Any?) -> Any? {
        let str = v as? String ?? "", n = CGFloat((v as? NSNumber)?.doubleValue ?? 0)
        switch k {
        case "fillStyle": cv.fillStyle = str
        case "strokeStyle": cv.strokeStyle = str
        case "globalAlpha": cv.globalAlpha = n
        case "globalCompositeOperation": cv.globalCompositeOperation = str
        case "lineWidth": cv.lineWidth = n
        case "lineCap": cv.lineCap = str
        case "lineJoin": cv.lineJoin = str
        case "miterLimit": cv.miterLimit = n
        case "lineDashOffset": cv.lineDashOffset = n
        case "shadowColor": cv.shadowColor = str
        case "shadowBlur": cv.shadowBlur = n
        case "shadowOffsetX": cv.shadowOffsetX = n
        case "shadowOffsetY": cv.shadowOffsetY = n
        case "font": guard ABAIFont.parse(str) != nil else { return false }; cv.font = str; return true
        case "textAlign": cv.textAlign = str
        case "textBaseline": cv.textBaseline = str
        case "letterSpacing": cv.letterSpacing = n
        case "imageSmoothingEnabled": cv.imageSmoothingEnabled = (v as? Bool) ?? (n != 0)
        case "imageSmoothingQuality": cv.imageSmoothingQuality = str
        default: break
        }
        return true
    }

    private func source(_ key: String) -> CGImage? {
        guard let i = Int(key.dropFirst()) else { return nil }
        return key.hasPrefix("c") ? canvases[i]?.makeImage() : images[i]
    }

    /// Path2D 的指令（使用者座標）→ CGPath
    private func buildPath(_ ops: [Any], into p: CGMutablePath, _ t: CGAffineTransform = .identity) {
        for case let op as [Any] in ops {
            guard let k = op.first as? String else { continue }
            func n(_ i: Int) -> CGFloat { i < op.count ? CGFloat((op[i] as? NSNumber)?.doubleValue ?? 0) : 0 }
            switch k {
            case "M": p.move(to: CGPoint(x: n(1), y: n(2)), transform: t)
            case "L": if p.isEmpty { p.move(to: CGPoint(x: n(1), y: n(2)), transform: t) } else { p.addLine(to: CGPoint(x: n(1), y: n(2)), transform: t) }
            case "Z": if !p.isEmpty { p.closeSubpath() }
            case "Q": if p.isEmpty { p.move(to: CGPoint(x: n(1), y: n(2)), transform: t) }; p.addQuadCurve(to: CGPoint(x: n(3), y: n(4)), control: CGPoint(x: n(1), y: n(2)), transform: t)
            case "C": if p.isEmpty { p.move(to: CGPoint(x: n(1), y: n(2)), transform: t) }; p.addCurve(to: CGPoint(x: n(5), y: n(6)), control1: CGPoint(x: n(1), y: n(2)), control2: CGPoint(x: n(3), y: n(4)), transform: t)
            case "A": p.addArc(center: CGPoint(x: n(1), y: n(2)), radius: max(0, n(3)), startAngle: n(4), endAngle: n(5), clockwise: n(6) != 0, transform: t)
            case "E":
                let et = CGAffineTransform(translationX: n(1), y: n(2)).rotated(by: n(5)).scaledBy(x: n(3), y: n(4)).concatenating(t)
                p.addArc(center: .zero, radius: 1, startAngle: n(6), endAngle: n(7), clockwise: n(8) != 0, transform: et)
            case "R": p.addRect(CGRect(x: n(1), y: n(2), width: n(3), height: n(4)), transform: t); p.move(to: CGPoint(x: n(1), y: n(2)), transform: t)
            case "RR":
                let r = CGRect(x: n(1), y: n(2), width: n(3), height: n(4)).standardized, rr = max(0, min(n(5), min(r.width, r.height) / 2))
                p.addPath(CGPath(roundedRect: r, cornerWidth: rr, cornerHeight: rr, transform: nil), transform: t)
            case "AT": if p.isEmpty { p.move(to: CGPoint(x: n(1), y: n(2)), transform: t) } else { p.addArc(tangent1End: CGPoint(x: n(1), y: n(2)).applying(t), tangent2End: CGPoint(x: n(3), y: n(4)).applying(t), radius: n(5)) }
            case "D": if let d = op[1] as? String { p.addPath(ABAISVGPath.parse(d), transform: t) }
            case "P":
                var m = t
                if op.count > 2, let v = op[2] as? [NSNumber], v.count == 6 { m = CGAffineTransform(a: CGFloat(v[0].doubleValue), b: CGFloat(v[1].doubleValue), c: CGFloat(v[2].doubleValue), d: CGFloat(v[3].doubleValue), tx: CGFloat(v[4].doubleValue), ty: CGFloat(v[5].doubleValue)).concatenating(t) }
                if let sub = op[1] as? [Any] { buildPath(sub, into: p, m) }
            default: break
            }
        }
    }

    private func call(_ cv: ABAICanvas2D, _ args: JSValue) -> Any? {
        guard let m = args.atIndex(0).toString() else { return nil }
        let av = args.atIndex(1)
        // putImageData 的像素直接讀記憶體（見下面），不轉成陣列
        var a: [Any]
        if m == "putImageData" {
            func num(_ i: Int) -> NSNumber { av?.atIndex(i).toNumber() ?? 0 }
            a = [NSNumber(value: 0), num(1), num(2), num(3), num(4)]
        } else {
            a = av?.toArray() ?? []
        }
        func d(_ i: Int) -> CGFloat { i < a.count ? CGFloat((a[i] as? NSNumber)?.doubleValue ?? 0) : 0 }
        func s(_ i: Int) -> String { i < a.count ? (a[i] as? String ?? "") : "" }
        func path2D() -> CGPath? { guard let ops = a.first as? [Any] else { return nil }; let p = CGMutablePath(); buildPath(ops, into: p); return p }
        switch m {
        case "save": cv.save()
        case "restore": cv.restore()
        case "reset": cv.reset()
        case "setTransform": cv.setTransform(d(0), d(1), d(2), d(3), d(4), d(5))
        case "setLineDash": cv.setLineDash((a.first as? [NSNumber] ?? []).map { CGFloat($0.doubleValue) })
        case "beginPath": cv.beginPath()
        case "closePath": cv.closePath()
        case "moveTo": cv.moveTo(d(0), d(1))
        case "lineTo": cv.lineTo(d(0), d(1))
        case "quadraticCurveTo": cv.quadraticCurveTo(d(0), d(1), d(2), d(3))
        case "bezierCurveTo": cv.bezierCurveTo(d(0), d(1), d(2), d(3), d(4), d(5))
        case "arc": cv.arc(d(0), d(1), max(0, d(2)), d(3), d(4), d(5) != 0)
        case "arcTo": cv.arcTo(d(0), d(1), d(2), d(3), d(4))
        case "ellipse": cv.ellipse(d(0), d(1), d(2), d(3), d(4), d(5), d(6), d(7) != 0)
        case "rect": cv.rect(d(0), d(1), d(2), d(3))
        case "roundRect": cv.roundRect(d(0), d(1), d(2), d(3), d(4))
        case "fillRect": cv.fillRect(d(0), d(1), d(2), d(3))
        case "strokeRect": cv.strokeRect(d(0), d(1), d(2), d(3))
        case "clearRect": cv.clearRect(d(0), d(1), d(2), d(3))
        case "fill": if let p = path2D() { cv.fill(p, s(1)) } else { cv.fill(s(1)) }
        case "stroke": if let p = path2D() { cv.stroke(p) } else { cv.stroke() }
        case "clip": if let p = path2D() { cv.clip(p, s(1)) } else { cv.clip(s(1)) }
        case "isPointInPath":
            if let p = path2D() { return cv.isPointInPath(p, d(1), d(2), s(3)) }
            return cv.isPointInPath(nil, d(1), d(2), s(3))
        case "fillText": cv.fillText(s(0), d(1), d(2), d(3) >= 0 ? d(3) : nil)
        case "strokeText": cv.strokeText(s(0), d(1), d(2), d(3) >= 0 ? d(3) : nil)
        case "measureText": return measure(cv, args)
        case "drawImage":
            guard let img = source(s(0)), let r = a.count > 1 ? a[1] as? [NSNumber] : nil else { return nil }
            let v = r.map { CGFloat($0.doubleValue) }, iw = CGFloat(img.width), ih = CGFloat(img.height)
            if v.count == 2 { cv.drawImage(img, 0, 0, iw, ih, v[0], v[1], iw, ih) }
            else if v.count == 4 { cv.drawImage(img, 0, 0, iw, ih, v[0], v[1], v[2], v[3]) }
            else if v.count == 8 { cv.drawImage(img, v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7]) }
        case "getImageData":
            let w = Int(d(2)), h = Int(d(3))
            let px = cv.getImageData(Int(d(0)), Int(d(1)), w, h)
            return typedArray(px)
        case "putImageData":
            guard let ta = av?.atIndex(0), let ctx = context?.jsGlobalContextRef else { return nil }
            let w = Int(d(1)), h = Int(d(2))
            var ex: JSValueRef?
            guard let obj = JSValueToObject(ctx, ta.jsValueRef, &ex), let ptr = JSObjectGetTypedArrayBytesPtr(ctx, obj, &ex) else { return nil }
            let len = JSObjectGetTypedArrayByteLength(ctx, obj, &ex)
            let buf = [UInt8](UnsafeBufferPointer(start: ptr.assumingMemoryBound(to: UInt8.self), count: min(len, w * h * 4)))
            cv.putImageData(buf, w, h, Int(d(3)), Int(d(4)))
        default: break
        }
        return nil
    }

    private func measure(_ cv: ABAICanvas2D?, _ args: JSValue) -> Any? {
        guard let cv = cv else { return nil }
        let text = args.atIndex(1).atIndex(0).toString() ?? ""
        let m = cv.measureText(text)
        return ["width": m.width, "actualBoundingBoxLeft": m.left, "actualBoundingBoxRight": m.right,
                "actualBoundingBoxAscent": m.ascent, "actualBoundingBoxDescent": m.descent,
                "fontBoundingBoxAscent": m.fontAscent, "fontBoundingBoxDescent": m.fontDescent,
                "emHeightAscent": m.fontAscent, "emHeightDescent": m.fontDescent, "alphabeticBaseline": 0, "hangingBaseline": 0, "ideographicBaseline": 0]
    }

    /// 像素交給 JS：Uint8ClampedArray（直接借用這塊記憶體，JS 回收時才釋放，不複製第二次）
    private func typedArray(_ px: [UInt8]) -> Any? {
        guard let ctx = context?.jsGlobalContextRef else { return nil }
        let n = px.count
        let mem = UnsafeMutableRawPointer.allocate(byteCount: max(1, n), alignment: 16)
        px.withUnsafeBytes { if let b = $0.baseAddress { mem.copyMemory(from: b, byteCount: n) } }
        var ex: JSValueRef?
        guard let obj = JSObjectMakeTypedArrayWithBytesNoCopy(ctx, kJSTypedArrayTypeUint8ClampedArray, mem, n, { bytes, _ in bytes?.deallocate() }, nil, &ex) else { mem.deallocate(); return nil }
        return JSValue(jsValueRef: obj, in: context)
    }
    private func typedArray(count: Int) -> Any? { typedArray([UInt8](repeating: 0, count: count)) }

    /// 跟網頁讀回 fillStyle 一樣：不透明是 #rrggbb，半透明是 rgba(r, g, b, a)
    static func serialize(_ c: CGColor) -> String {
        let comps = c.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .defaultIntent, options: nil)?.components ?? [0, 0, 0, 1]
        let r = Int((comps[0] * 255).rounded()), g = Int((comps[1] * 255).rounded()), b = Int((comps[2] * 255).rounded()), al = comps.count > 3 ? comps[3] : 1
        if al >= 1 { return String(format: "#%02x%02x%02x", r, g, b) }
        var a = String(format: "%.3f", Double(al)); while a.hasSuffix("0") { a.removeLast() }; if a.hasSuffix(".") { a.removeLast() }
        if a.isEmpty || a == "" { a = "0" }
        return "rgba(\(r), \(g), \(b), \(a))"
    }
}
