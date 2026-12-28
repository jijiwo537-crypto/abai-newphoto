import Foundation
import CoreGraphics
/* 變形過渡的算式（ABAICollageMorph.swift 的 ABAIMorphPath）：
   sed -n '/^struct ABAIMorphPath/,/^}/p' ios/App/App/ABAICollageMorph.swift 前面加 import Foundation，跟這支一起編 */
var bad = 0
func check(_ ok: Bool, _ s: String) { if !ok { bad += 1; print("✗", s) } }
func close(_ a: CGFloat, _ b: CGFloat, _ t: CGFloat = 1e-6) -> Bool { abs(a - b) < t }
/// 照片區在螢幕上的範圍（畫面被 place 移動、縮放之後）
func photoOn(_ p: ABAIMorphPath, _ e: CGFloat, new: Bool) -> CGRect {
    let q = p.place(e, new: new), r = new ? p.to : p.from, f = new ? p.photoTo : p.photoFrom
    return CGRect(x: q.center.x + q.scale * (f.minX - r.midX), y: q.center.y + q.scale * (f.minY - r.midY), width: f.width * q.scale, height: f.height * q.scale)
}
for _ in 0..<2000 {
    func n(_ a: Double, _ b: Double) -> CGFloat { CGFloat(Double.random(in: a...b)) }
    let w = n(80, 300), asp = n(0.5, 2), w2 = n(80, 300)
    let pf = CGRect(x: n(0, 100), y: n(0, 200), width: w, height: w * asp), pt = CGRect(x: n(0, 100), y: n(0, 200), width: w2, height: w2 * asp)
    let p = ABAIMorphPath(from: pf.insetBy(dx: -n(0, 80), dy: -n(0, 80)), to: pt.insetBy(dx: -n(0, 80), dy: -n(0, 80)), photoFrom: pf, photoTo: pt, scaleFrom: w, scaleTo: w2)
    let a = p.place(0, new: false), b = p.place(1, new: true)
    check(close(a.scale, 1) && close(a.center.x, p.from.midX) && close(a.center.y, p.from.midY), "起點要跟舊畫面一樣")
    check(close(b.scale, 1) && close(b.center.x, p.to.midX) && close(b.center.y, p.to.midY), "終點要跟新畫面一樣")
    var last = p.rect(0)
    for i in 0...50 {
        let e = ABAIMorphPath.ease(Double(i) / 50), o = photoOn(p, e, new: false), q = photoOn(p, e, new: true), r = p.rect(e)
        check(close(o.minX, q.minX, 1e-4) && close(o.minY, q.minY, 1e-4) && close(o.width, q.width, 1e-4), "同一張照片在新舊畫面裡要疊在一起")
        check(abs(r.minX - last.minX) < 60, "框不能跳"); last = r
    }
}
check(ABAIMorphPath.fade(0) == 1 && ABAIMorphPath.fade(1) == 0 && ABAIMorphPath.ease(0) == 0 && ABAIMorphPath.ease(1) == 1, "頭尾")
var e0: CGFloat = 0; for i in 1...200 { let e = ABAIMorphPath.ease(Double(i) / 200); check(e >= e0, "只往前走"); e0 = e }
print(bad == 0 ? "✓ 變形過渡算式全過" : "✗ \(bad) 個不對"); exit(bad == 0 ? 0 : 1)
