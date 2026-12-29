import UIKit

/* 切換排版、上一步：切換的那一刻先蓋上一張跟螢幕上一模一樣的畫面，底下的新版面慢慢準備（換位置、補照片、換上層圖都看不到），
   準備好就直接露出新的。12/29 使用者：排版不要過渡動畫；比例的動畫改由網頁每一格真的重畫（CollageTool 的 ratioSmoothly），不再用新舊兩張疊著淡 */
final class ABAICollageMorph {
    private var box: UIView?
    private(set) var id = 0
    /// 蓋的是整個預覽區、在網頁上面（網頁自己畫整張的時候）
    private var whole = false
    /// 蓋著的是哪一塊（整張拼圖的框）
    private var covered: CGRect?
    var active: Bool { box != nil }
    /// 專業測試
    private(set) var holds = 0, turns = 0

    /// 這個畫面在螢幕上的樣子（帶著它自己的變形和裁切），放在 stage 座標裡
    private static func copy(_ v: UIView, in stage: CGRect) -> UIView? {
        guard let c = v.snapshotView(afterScreenUpdates: false) else { return nil }
        c.bounds = v.bounds; c.center = CGPoint(x: v.center.x - stage.minX, y: v.center.y - stage.minY); c.transform = v.transform
        if let m = v.layer.mask as? CAShapeLayer { let k = CAShapeLayer(); k.frame = m.frame; k.path = m.path; c.layer.mask = k }
        return c
    }
    /// 只留 r 這一塊（整張拼圖）的框；裡面放 c
    private static func crop(_ c: UIView, _ r: CGRect, _ stage: CGRect) -> UIView {
        let w = UIView(frame: r.offsetBy(dx: -stage.minX, dy: -stage.minY)); w.clipsToBounds = true
        c.center = CGPoint(x: c.center.x - w.frame.minX, y: c.center.y - w.frame.minY); w.addSubview(c)
        return w
    }

    /// 蓋住：畫面看起來完全沒變。已經蓋著的話，繼續蓋著同一張
    func hold(id: Int, stage: CGRect, rect: CGRect, color: UIColor, picture: UIView, web: UIView) -> Bool {
        guard stage.width > 1, stage.height > 1, rect.width > 1, rect.height > 1 else { return false }
        let copy: UIView; var area = rect
        if let b = box, !whole, b.superview != nil, let s = b.snapshotView(afterScreenUpdates: false) {
            s.frame = b.frame.offsetBy(dx: -stage.minX, dy: -stage.minY); copy = s; turns += 1; area = covered ?? rect
        } else {
            guard let c = Self.copy(picture, in: stage) else { return false }
            copy = c
        }
        let b = UIView(frame: stage); b.clipsToBounds = true; b.isUserInteractionEnabled = false; b.backgroundColor = color
        b.addSubview(Self.crop(copy, area, stage))
        CATransaction.begin(); CATransaction.setDisableActions(true)
        web.superview?.insertSubview(b, belowSubview: web); box?.removeFromSuperview()
        CATransaction.commit()
        box = b; covered = area; whole = false; self.id = id; holds += 1
        return true
    }

    /// 網頁自己畫整張（影片、混合模式…）：整個預覽區先停在現在的樣子，準備好就換
    func holdWhole(id: Int, stage: CGRect, web: UIView) -> Bool {
        guard let parent = web.superview, stage.width > 1, stage.height > 1,
              let s = parent.resizableSnapshotView(from: stage, afterScreenUpdates: false, withCapInsets: .zero) else { return false }
        s.frame = stage; s.isUserInteractionEnabled = false
        CATransaction.begin(); CATransaction.setDisableActions(true)
        parent.insertSubview(s, aboveSubview: web); box?.removeFromSuperview()
        CATransaction.commit()
        box = s; covered = nil; whole = true; self.id = id; holds += 1
        return true
    }

    func drop() {
        guard let b = box else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true); b.removeFromSuperview(); CATransaction.commit()
        box = nil; covered = nil; whole = false
    }
    /// 專業測試
    func stat() -> [String: Any] { ["active": active, "holds": holds, "turns": turns, "whole": whole] }
    func resetStat() { holds = 0; turns = 0 }
}
