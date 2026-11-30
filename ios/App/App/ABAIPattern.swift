import Foundation
import CoreGraphics

/// 紋理（點點／星星／愛心／條紋／格紋）：utils/pattern.ts 逐行移植，畫在 ABAICanvas2D 上。
/// 遮罩、頁面背景、圖形、文字、符號都用這一份（跟網頁一樣）。
enum ABAIPattern {
    static let REF_W = 1000.0
    static let STRIPE_A = "#A8C3E6", STRIPE_B = "#FFFFFF"
    static let STRIPE_N_DEFAULT = 13, STRIPE_N_DRAW_MAX = 60

    static func gingAngleUi(_ dir: String?) -> Double {
        guard let d = dir, d.first == "g", let v = Double(d.dropFirst()), v.isFinite else { return 0 }
        return max(0, min(100, v))
    }
    static func stripeDirArg(_ tex: String?, _ dir: String?) -> String {
        tex == "gingham" ? "g\(formatJS(gingAngleUi(dir)))" : dir == "h" ? "h" : "v"
    }
    /// JavaScript 數字轉字串（整數不帶小數點）
    static func formatJS(_ v: Double) -> String { v == v.rounded() && abs(v) < 1e15 ? String(Int(v)) : String(v) }

    static func spacedTextureRadius(_ radius: Double, _ pitch: Double, _ unit: Double, _ width: Double, _ height: Double, _ kind: String) -> Double {
        if !(radius > 0 && pitch > 0 && unit > 0) { return 0 }
        let available = min(pitch, width, height)
        let growth = 1 + max(0, min(1, (available / unit - 40) / 100))
        let extent = kind == "star" ? 1.38 : kind == "heart" ? 1.22 : 1
        return min(radius * growth, available * 0.48 / extent)
    }

    static func patternGlyphPath(_ c: ABAICanvas2D, _ kind: String, _ cx: Double, _ cy: Double, _ r: Double, _ squash: Double = 50) {
        if squash != 50 {
            let v = max(20, min(80, squash))
            c.save(); c.translate(cx, cy); c.scale(v > 50 ? 1 - (v - 50) * 0.018 : 1, v < 50 ? 0.1 + v * 0.018 : 1)
            patternGlyphPath(c, kind, 0, 0, r); c.restore(); return
        }
        if kind == "star" {
            let R = r * 1.38
            for k in 0..<10 {
                let rad = k % 2 == 0 ? R : R * 0.45, a = -Double.pi / 2 + Double(k) * Double.pi / 5
                if k == 0 { c.moveTo(cx + cos(a) * rad, cy + sin(a) * rad) } else { c.lineTo(cx + cos(a) * rad, cy + sin(a) * rad) }
            }
            c.closePath()
        } else if kind == "heart" {
            let s = r * 1.22
            c.moveTo(cx, cy + s * 0.85)
            c.bezierCurveTo(cx - s * 1.5, cy - s * 0.2, cx - s * 0.55, cy - s * 1.15, cx, cy - s * 0.4)
            c.bezierCurveTo(cx + s * 0.55, cy - s * 1.15, cx + s * 1.5, cy - s * 0.2, cx, cy + s * 0.85)
            c.closePath()
        } else {
            c.moveTo(cx + r, cy); c.arc(cx, cy, r, 0, Double.pi * 2)
        }
    }
    static func patternGlyph(_ c: ABAICanvas2D, _ kind: String, _ cx: Double, _ cy: Double, _ r: Double, _ squash: Double = 50) {
        c.beginPath(); patternGlyphPath(c, kind, cx, cy, r, squash); c.fill()
    }

    static func stripeBand(_ span: Double, _ count: Double) -> (band: Double, n: Int) {
        let n = max(1, min(STRIPE_N_DRAW_MAX, Int((count == 0 ? 0 : count + 0.5).rounded(.down))))
        return (span > 0 ? span / Double(n) : 0, n)
    }
    static func paintStripesRect(_ ctx: ABAICanvas2D, _ w: Double, _ h: Double, _ count: Double = 13, _ dir: String = "v", _ a: String = STRIPE_A, _ b: String = STRIPE_B) {
        if w <= 0 || h <= 0 { return }
        if dir.first == "g" { ctx.save(); paintGinghamAt(ctx, 0, 0, w, h, count, a, b, gingAngleUi(dir)); ctx.restore(); return }
        let span = dir == "h" ? h : w, (band, n) = stripeBand(span, count)
        ctx.save()
        ctx.fillStyle = a; ctx.fillRect(0, 0, w, h)
        ctx.fillStyle = b
        var i = 1
        while i < n { if dir == "h" { ctx.fillRect(0, Double(i) * band, w, band) } else { ctx.fillRect(Double(i) * band, 0, band, h) }; i += 2 }
        ctx.restore()
    }
    static func paintGinghamAt(_ ctx: ABAICanvas2D, _ x0: Double, _ y0: Double, _ w: Double, _ h: Double, _ count: Double = 13, _ a: String = STRIPE_A, _ b: String = STRIPE_B, _ angleUi: Double = 0) {
        let (band, n) = stripeBand(w, count)
        if !(band > 0) { return }
        ctx.save()
        ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip()
        ctx.fillStyle = b; ctx.fillRect(x0, y0, w, h)
        let deg = angleUi / 100 * 90, cx = x0 + w / 2, cy = y0 + h / 2
        var X0 = x0, Y0 = y0, W = w, H = h, nx = n, ny = max(1, Int((h / band + 0.5).rounded(.down)))
        let bw = band, bh = h / Double(ny)
        if deg > 0.01 {
            ctx.translate(cx, cy); ctx.rotate(deg * Double.pi / 180); ctx.translate(-cx, -cy)
            let D = hypot(w, h), k = Int(((D - w) / 2 / band / 2).rounded(.up)) * 2, m = Int(((D - h) / 2 / bh / 2).rounded(.up)) * 2
            nx = n + k * 2; ny = ny + m * 2
            X0 = x0 - Double(k) * bw; Y0 = y0 - Double(m) * bh; W = Double(nx) * bw; H = Double(ny) * bh
        }
        ctx.fillStyle = a
        let ga = ctx.globalAlpha
        ctx.globalAlpha = ga * 0.5
        var i = 1; while i < nx { ctx.fillRect(X0 + Double(i) * bw, Y0, bw, H); i += 2 }
        var j = 1; while j < ny { ctx.fillRect(X0, Y0 + Double(j) * bh, W, bh); j += 2 }
        ctx.globalAlpha = ga
        i = 1; while i < nx { j = 1; while j < ny { ctx.fillRect(X0 + Double(i) * bw, Y0 + Double(j) * bh, bw, bh); j += 2 }; i += 2 }
        ctx.restore()
    }

    struct Opts { var type: String; var color: String; var size: Double = 50; var gap: Double = 20; var squash: Double = 50
        var stripeN: Double? = nil; var stripeDir: String? = nil; var stripeA: String? = nil; var stripeB: String? = nil }
    static func isStripeLike(_ t: String) -> Bool { t == "stripe" || t == "gingham" }
    static func paintPattern(_ ctx: ABAICanvas2D, _ w: Double, _ h: Double, _ o: Opts) {
        if o.type == "none" || w <= 0 || h <= 0 { return }
        if isStripeLike(o.type) {
            paintStripesRect(ctx, w, h, o.stripeN ?? Double(STRIPE_N_DEFAULT), stripeDirArg(o.type, o.stripeDir), o.stripeA ?? STRIPE_A, o.stripeB ?? STRIPE_B); return
        }
        let s = w / REF_W
        let baseRadius = ((5 + o.size / 100 * 15) * s) / 2, dgap = (40 + o.gap) * s
        let r = spacedTextureRadius(baseRadius, dgap, s, w, h, o.type)
        if r <= 0.05 || dgap <= 0.5 { return }
        let dx = dgap, dy = dgap * 3.0.squareRoot() / 2
        let rangeX = Int((w / dx).rounded(.up)) + 2, rangeY = Int((h / dy).rounded(.up)) + 2, pad = r * 1.5
        ctx.save(); ctx.fillStyle = o.color.isEmpty ? "#FFFFFF" : o.color
        for j in -rangeY...rangeY {
            let py = h / 2 + Double(j) * dy
            if py + pad < 0 || py - pad > h { continue }
            let shiftX = abs(j) % 2 == 1 ? dx / 2 : 0
            for i in -rangeX...rangeX {
                let px = w / 2 + Double(i) * dx + shiftX
                if px + pad < 0 || px - pad > w { continue }
                patternGlyph(ctx, o.type, px, py, r, o.squash)
            }
        }
        ctx.restore()
    }
}
