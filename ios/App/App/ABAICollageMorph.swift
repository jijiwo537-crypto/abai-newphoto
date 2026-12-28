import UIKit

/* 12/28（使用者：創意拼圖切換比例、排版時圖片一直閃、硬切，要有流暢的過渡）：
   切換的那一刻先蓋上一張跟螢幕上一模一樣的畫面，底下的新版面慢慢準備（換位置、補照片、換上層圖都看不到），
   準備好才從舊的樣子連續變成新的樣子。整段位置一次算好交給系統動畫（120Hz），網頁和主執行緒再忙都不會掉格。
   變形時照片的位置、大小是連續的（舊照片走到新照片的位置），遮罩和圖案在這段時間交叉淡入 */

/// 變形的算式（純計算，單元比對用）
struct ABAIMorphPath {
    var from: CGRect, to: CGRect              // 整張拼圖的範圍
    var photoFrom: CGRect, photoTo: CGRect    // 照片區的範圍
    var scaleFrom: CGFloat, scaleTo: CGFloat  // 照片內容放大了多少（同一張照片，兩邊的比例就是該縮放多少）

    static func lerp(_ a: CGFloat, _ b: CGFloat, _ e: CGFloat) -> CGFloat { a + (b - a) * e }
    static func lerp(_ a: CGRect, _ b: CGRect, _ e: CGFloat) -> CGRect {
        CGRect(x: lerp(a.minX, b.minX, e), y: lerp(a.minY, b.minY, e), width: lerp(a.width, b.width, e), height: lerp(a.height, b.height, e))
    }
    /// cubic-bezier(0.32, 0.72, 0, 1)：一放手就動、到定位很柔
    static func ease(_ t: Double) -> CGFloat {
        if t <= 0 { return 0 }; if t >= 1 { return 1 }
        var lo = 0.0, hi = 1.0
        for _ in 0..<30 { let u = (lo + hi) / 2, x = 3 * (1 - u) * (1 - u) * u * 0.32 + u * u * u; if x < t { lo = u } else { hi = u } }
        let u = (lo + hi) / 2
        return CGFloat(3 * (1 - u) * (1 - u) * u * 0.72 + 3 * (1 - u) * u * u + u * u * u)
    }
    func rect(_ e: CGFloat) -> CGRect { Self.lerp(from, to, e) }
    func photo(_ e: CGFloat) -> CGRect { Self.lerp(photoFrom, photoTo, e) }
    func scale(_ e: CGFloat) -> CGFloat { scaleFrom * pow(scaleTo / scaleFrom, e) }
    /// 舊畫面（new＝false）或新畫面在這一刻的中心和縮放
    func place(_ e: CGFloat, new: Bool) -> (center: CGPoint, scale: CGFloat) {
        let r = new ? to : from, p = new ? photoTo : photoFrom, k = scale(e) / (new ? scaleTo : scaleFrom), c = photo(e)
        return (CGPoint(x: c.midX + k * (r.midX - p.midX), y: c.midY + k * (r.midY - p.midY)), k)
    }
    /// 舊畫面的不透明度（新畫面在底下一直是滿的，中間不會透出底色）
    static func fade(_ e: CGFloat) -> CGFloat { let u = min(1, max(0, (e - 0.12) / 0.7)); return 1 - u * u * (3 - 2 * u) }
}

final class ABAICollageMorph {
    private var box: UIView?, pics: UIView?, clip: CAShapeLayer?
    private var old: UIView?
    private var path: ABAIMorphPath?, begin: CFTimeInterval = 0, dur: CFTimeInterval = 0
    private var held: (rect: CGRect, photo: CGRect, scale: CGFloat)?
    private(set) var id = 0
    /// 只淡出（網頁自己畫整張的時候）
    private var whole = false
    var active: Bool { box != nil }
    /// 專業測試
    private(set) var runs = 0, holds = 0, turns = 0, turnJump = 0.0, midOff = 0.0

    private func now() -> CGFloat { dur > 0 ? ABAIMorphPath.ease((CACurrentMediaTime() - begin) / dur) : 0 }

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

    /// 蓋住：畫面看起來完全沒變。正在變形的話，從螢幕上這一刻的樣子接著
    func hold(id: Int, stage: CGRect, rect: CGRect, photo: CGRect, scale: CGFloat, color: UIColor, picture: UIView, web: UIView) -> Bool {
        guard stage.width > 1, stage.height > 1, rect.width > 1, rect.height > 1 else { return false }
        var from = (rect: rect, photo: photo, scale: scale)
        let copy: UIView
        if let b = box, !whole, b.superview != nil, let s = b.snapshotView(afterScreenUpdates: false) {
            if let p = path { let e = now(); from = (p.rect(e), p.photo(e), p.scale(e)); turns += 1 } else if let h = held { from = h }
            s.frame = b.frame.offsetBy(dx: -stage.minX, dy: -stage.minY); copy = s
        } else {
            guard let c = Self.copy(picture, in: stage) else { return false }
            copy = c
        }
        let b = UIView(frame: stage); b.clipsToBounds = true; b.isUserInteractionEnabled = false; b.backgroundColor = color
        let p = UIView(frame: b.bounds), m = CAShapeLayer(), w = Self.crop(copy, from.rect, stage)
        m.frame = b.bounds; m.path = UIBezierPath(rect: w.frame).cgPath; p.layer.mask = m
        p.addSubview(w); b.addSubview(p)
        CATransaction.begin(); CATransaction.setDisableActions(true)
        web.superview?.insertSubview(b, belowSubview: web); box?.removeFromSuperview()
        CATransaction.commit()
        box = b; pics = p; clip = m; old = w; path = nil; held = from; whole = false; self.id = id; holds += 1
        return true
    }

    /// 網頁自己畫整張（影片、混合模式…）：整個預覽區先停在現在的樣子，準備好再淡到新的
    func holdWhole(id: Int, stage: CGRect, web: UIView) -> Bool {
        guard let parent = web.superview, stage.width > 1, stage.height > 1,
              let s = parent.resizableSnapshotView(from: stage, afterScreenUpdates: false, withCapInsets: .zero) else { return false }
        s.frame = stage; s.isUserInteractionEnabled = false
        CATransaction.begin(); CATransaction.setDisableActions(true)
        parent.insertSubview(s, aboveSubview: web); box?.removeFromSuperview()
        CATransaction.commit()
        box = s; pics = nil; clip = nil; old = nil; path = nil; held = nil; whole = true; self.id = id; holds += 1
        return true
    }

    func go(id: Int, to: CGRect, photo: CGRect, scale: CGFloat, dur d: CFTimeInterval, picture: UIView?, done: @escaping (String) -> Void) {
        guard id == self.id, let b = box else { done("gone"); return }
        if whole {
            runs += 1
            UIView.animate(withDuration: 0.24, delay: 0, options: [.curveEaseInOut, .allowUserInteraction], animations: { b.alpha = 0 }) { [weak self] _ in
                if self?.box === b { self?.drop() }
                done("")
            }
            return
        }
        guard let h = held, let p = pics, let m = clip, let w = old, let v = picture, to.width > 1, to.height > 1, scale > 0, h.scale > 0,
              let c1 = Self.copy(v, in: b.frame), let c2 = Self.copy(v, in: b.frame) else { drop(); done("noPicture"); return }
        let stage = b.frame, off = CGPoint(x: -stage.minX, y: -stage.minY)
        let run = ABAIMorphPath(from: h.rect, to: to, photoFrom: h.photo, photoTo: photo, scaleFrom: h.scale, scaleTo: scale)
        let fill = Self.crop(c1, to, stage), fresh = Self.crop(c2, to, stage)   // fill：新畫面撐滿整個框，墊在最底下，邊緣不會露出底色
        CATransaction.begin(); CATransaction.setDisableActions(true)
        p.insertSubview(fill, belowSubview: w); p.insertSubview(fresh, belowSubview: w)
        let n = max(2, Int((d * 120).rounded())), t0 = CACurrentMediaTime()
        var keys: [NSNumber] = [], clips: [CGPath] = [], fades: [NSNumber] = []
        var pos: [[NSValue]] = [[], [], []], sc: [[NSValue]] = [[], [], []]
        for i in 0...n {
            let t = Double(i) / Double(n), e = ABAIMorphPath.ease(t), r = run.rect(e), a = run.place(e, new: false), f = run.place(e, new: true)
            keys.append(NSNumber(value: t)); clips.append(UIBezierPath(rect: r.offsetBy(dx: off.x, dy: off.y)).cgPath); fades.append(NSNumber(value: Double(ABAIMorphPath.fade(e))))
            for (j, q) in [(a.center, CATransform3DMakeScale(a.scale, a.scale, 1)), (f.center, CATransform3DMakeScale(f.scale, f.scale, 1)),
                           (CGPoint(x: r.midX, y: r.midY), CATransform3DMakeScale(r.width / to.width, r.height / to.height, 1))].enumerated() {
                pos[j].append(NSValue(cgPoint: CGPoint(x: q.0.x + off.x, y: q.0.y + off.y))); sc[j].append(NSValue(caTransform3D: q.1))
            }
        }
        func add(_ l: CALayer, _ key: String, _ v: [Any], _ last: Any) {
            let k = CAKeyframeAnimation(keyPath: key); k.values = v; k.keyTimes = keys; k.calculationMode = .linear; k.duration = d
            k.beginTime = l.convertTime(t0, from: nil); k.fillMode = .both; k.isRemovedOnCompletion = false
            k.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
            l.setValue(last, forKeyPath: key); l.add(k, forKey: key)
        }
        for (j, l) in [w.layer, fresh.layer, fill.layer].enumerated() { add(l, "position", pos[j], pos[j][n]); add(l, "transform", sc[j], sc[j][n]) }
        add(w.layer, "opacity", fades, fades[n]); m.path = clips[n]; add(m, "path", clips, clips[n])
        CATransaction.commit()
        path = run; begin = t0; dur = d; runs += 1
        /* 專業測試：走到一半，螢幕上真正的位置跟算式差幾點 */
        DispatchQueue.main.asyncAfter(deadline: .now() + d / 2) { [weak self] in
            guard let self = self, self.id == id, self.box === b, let q = fresh.layer.presentation() else { return }
            let want = run.place(self.now(), new: true).center
            self.midOff = Swift.max(self.midOff, Double(Swift.max(abs(q.position.x - off.x - want.x), abs(q.position.y - off.y - want.y))))
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + d + 0.02) { [weak self] in
            guard let self = self, self.id == id, self.box === b else { done("next"); return }
            self.drop(); done("")
        }
    }
    func drop() {
        guard let b = box else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true); b.removeFromSuperview(); CATransaction.commit()
        box = nil; pics = nil; clip = nil; old = nil; path = nil; held = nil; whole = false; dur = 0
    }
    /// 專業測試：現在螢幕上的樣子（整張拼圖的框、舊畫面的不透明度）
    func stat() -> [String: Any] {
        var o: [String: Any] = ["active": active, "runs": runs, "holds": holds, "turns": turns, "midOff": midOff, "whole": whole]
        if let m = clip?.presentation(), let r = m.path?.boundingBox, let b = box { o["rect"] = [r.minX + b.frame.minX, r.minY + b.frame.minY, r.width, r.height].map { Double($0) } }
        if let w = old?.layer.presentation() { o["old"] = Double(w.opacity) }
        return o
    }
    func resetStat() { runs = 0; holds = 0; turns = 0; midOff = 0 }
}
