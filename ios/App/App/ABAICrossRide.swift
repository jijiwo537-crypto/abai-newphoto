import UIKit

/* 跨頁拼圖切換頁面比例、直式橫式（12/29 使用者：比例動畫要純原生）。
   先蓋上一張跟螢幕上一模一樣的畫面，網頁在底下直接換到新比例；備好後換成一件一件的圖層（ABAICollageRatio），
   頁面、每張照片、佈局的每一格、文字、分割線、頁面下方的按鈕都在同一個交易裡交給系統，同一個開始時間、同一條曲線，最高 120 幀。
   網頁在忙也不會掉格。走完、網頁也畫好才收掉。對應 utils/crossRatio.ts */
final class ABAICrossRide {
    private var box: UIView?, ride: ABAICollageRatio?, moved: [CALayer] = []
    private(set) var id = 0, holds = 0, rides = 0, turns = 0, rescued = 0
    var active: Bool { box != nil }
    var left: Double { ride?.left ?? 0 }

    private func lay(_ b: UIView, _ web: UIView) {
        guard let parent = web.superview else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true); parent.insertSubview(b, aboveSubview: web); CATransaction.commit()   // 在網頁上面、頁面按鈕下面
    }
    private func shell(_ r: CGRect, _ back: UIColor, _ web: UIView) -> UIView {
        let b = UIView(frame: web.convert(r, to: web.superview)); b.clipsToBounds = true; b.isUserInteractionEnabled = false; b.backgroundColor = back; return b
    }
    /// 途中又按別的比例：不用蓋，讓現在的動畫繼續走，新的備好再從那一刻的位置接
    func hold(id: Int, box r: CGRect, back: UIColor, web: UIView, controls: [String: CGPoint]) -> Bool {
        guard r.width > 1, r.height > 1, web.superview != nil else { return false }
        if box != nil, ride != nil { self.id = id; watch(); return true }
        guard let s = web.resizableSnapshotView(from: r, afterScreenUpdates: false, withCapInsets: .zero) else { return false }
        let b = shell(r, back, web); s.frame = b.bounds; b.addSubview(s); lay(b, web); box?.removeFromSuperview()
        box = b; self.id = id; holds += 1; NativeGlassPlugin.pinCrossControls(controls.mapValues { CGPoint(x: b.frame.minX + $0.x, y: b.frame.minY + $0.y) }); watch(); return true
    }
    func go(box r: CGRect, back: UIColor, plan: ABAICollageRatio.Plan, sheet: ABAICollageRatio.Sheet?, web: UIView, controls: [String: (CGPoint, CGPoint)]) -> Double {
        let next = ABAICollageRatio(plan: plan, plates: [], sheet: sheet, scale: UIScreen.main.scale, from: ride), b = shell(r, back, web), old = box, at = { (p: CGPoint) in CGPoint(x: b.frame.minX + p.x, y: b.frame.minY + p.y) }
        if ride != nil { turns += 1 }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        b.layer.addSublayer(next.root); lay(b, web)
        /* 按鈕：從現在畫面上的位置走到新位置 */
        let was = NativeGlassPlugin.crossControlLayers().mapValues { ($0, ($0.presentation() ?? $0).position) }
        moved.forEach { $0.removeAnimation(forKey: "ratio.position") }; moved = []
        NativeGlassPlugin.pinCrossControls(controls.mapValues { at($0.1) })
        for (id, w) in was where controls[id] != nil { next.along(w.0, from: w.1); moved.append(w.0) }
        next.start(); old?.removeFromSuperview()
        CATransaction.commit()
        box = b; ride = next; rides += 1; watch(); return next.left
    }
    func drop() {
        guard let b = box else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true); b.removeFromSuperview(); moved.forEach { $0.removeAnimation(forKey: "ratio.position") }; CATransaction.commit()
        box = nil; ride = nil; moved = []; NativeGlassPlugin.pinCrossControls(nil)
    }
    /// 保險：網頁一直沒來收就自己收（寧可早一點露出真正的畫面，也不能留一張不會動的圖）。測試會看 rescued，一定要是 0
    private var watching = 0
    private func watch() {
        watching += 1; let n = watching
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in guard let self = self, n == self.watching, self.active else { return }; self.drop(); self.rescued += 1; CAPLogRide("ABAI 換比例那一層沒人收，自己收掉") }
    }
    /// 專業測試
    func stat(reset: Bool) -> [String: Any] {
        var o: [String: Any] = ["active": active, "riding": ride != nil, "holds": holds, "rides": rides, "turns": turns, "rescued": rescued, "layers": ride?.count ?? 0, "at": ride?.progress ?? 0, "left": left * 1000]
        /* 圖層剛放上去、系統還沒畫第一格時讀不到「螢幕上的位置」：以前拿終點充數，看起來像先跳到終點再退回起點（12/30）。
           畫面本身不會：動畫跟圖層在同一個交易裡、開始前停在起點（fillMode both）。讀不到就不報，另外記次數 */
        if let l = ride?.root.sublayers?.dropFirst().first, l.presentation() == nil { o["blind"] = true }
        if let l = ride?.root.sublayers?.dropFirst().first, let b = box, let p = l.presentation() { o["strip"] = [p.position.x + b.frame.minX, p.position.y + b.frame.minY, p.bounds.width, p.bounds.height].map(Double.init) }
        o["buttons"] = NativeGlassPlugin.crossControlLayers().mapValues { l -> [Double] in let p = (l.presentation() ?? l).position; return [Double(p.x), Double(p.y)] }
        if reset { holds = 0; rides = 0; turns = 0; rescued = 0 }
        return o
    }
}
private func CAPLogRide(_ s: String) { NSLog("%@", s) }
