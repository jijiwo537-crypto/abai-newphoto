import UIKit
import Capacitor

/* 貼在網頁按鈕位置上的一片片原生玻璃（構圖的 角度／翻轉／梯形）。
   內容（圖示＋字）整組放在正中間；圖示就是網頁按鈕原本那一個（照原樣畫成圖傳過來） */
final class ABAIOverChip: UIView {
    let id: String
    var onTap: ((String) -> Void)?
    private var on = false, turn: Double?
    private let glass: UIVisualEffectView, button = UIButton(type: .custom), row = UIStackView()
    private let icon = UIImageView(), label = UILabel()

    init(_ s: [String: Any], art: UIImage?, font: CGFloat, frame: CGRect) {
        id = s["id"] as? String ?? ""
        /* 底下的面板是全黑：玻璃壓深到只比它亮一點，看得出是一顆按鈕 */
        glass = ABAIGlass.view(radius: frame.height / 2, dark: true, darkAlpha: 0.20)
        super.init(frame: frame)
        glass.frame = bounds; glass.autoresizingMask = [.flexibleWidth, .flexibleHeight]; addSubview(glass)
        button.frame = glass.contentView.bounds; button.autoresizingMask = [.flexibleWidth, .flexibleHeight]; glass.contentView.addSubview(button)
        row.axis = .horizontal; row.alignment = .center; row.spacing = 6; row.isUserInteractionEnabled = false; button.addSubview(row)
        if let i = art { icon.image = i.withRenderingMode(.alwaysTemplate); icon.contentMode = .center; row.addArrangedSubview(icon) }
        if let t = s["title"] as? String { label.attributedText = NSAttributedString(string: t, attributes: [.font: UIFont.systemFont(ofSize: font, weight: .bold), .kern: font * 0.1]); row.addArrangedSubview(label) }
        button.accessibilityLabel = s["label"] as? String
        button.addAction(UIAction { [weak self] _ in guard let self else { return }; self.onTap?(self.id) }, for: .touchUpInside)
        set(s, frame: frame)
    }
    required init?(coder: NSCoder) { nil }

    func set(_ s: [String: Any], frame f: CGRect) {
        if frame != f { frame = f }
        let ink = UIColor(white: 1, alpha: CGFloat((s["ink"] as? NSNumber)?.doubleValue ?? 1)); icon.tintColor = ink; label.textColor = ink
        on = (s["on"] as? Bool) == true; button.accessibilityTraits = on ? [.button, .selected] : .button
        if let t = (s["turn"] as? NSNumber)?.doubleValue { spin(t, (s["turnMs"] as? NSNumber)?.doubleValue ?? 460) }
        setNeedsLayout()
    }
    /// 圖示轉正：跟網頁 .cam-rot 同一條曲線、同樣時間；從現在畫面上的角度接著轉
    private func spin(_ deg: Double, _ ms: Double) {
        guard deg != turn else { return }
        let first = turn == nil, l = icon.layer, now = (l.presentation() ?? l).value(forKeyPath: "transform.rotation.z") as? Double ?? 0, to = deg * .pi / 180
        turn = deg; icon.transform = CGAffineTransform(rotationAngle: to)
        guard !first, window != nil else { return }
        let a = CABasicAnimation(keyPath: "transform.rotation.z"); a.fromValue = now; a.toValue = to; a.duration = ms / 1000
        a.timingFunction = CAMediaTimingFunction(controlPoints: 0.25, 0.9, 0.3, 1); l.add(a, forKey: "turn")
    }
    override func layoutSubviews() {
        super.layoutSubviews(); glass.layer.cornerRadius = bounds.height / 2;
        /* 字的最後一個字後面多一份字距：算置中時扣掉 */
        let z = row.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize), trail = label.superview == nil ? 0 : label.font.pointSize * 0.05
        row.bounds = CGRect(origin: .zero, size: z); row.center = CGPoint(x: bounds.midX + trail, y: bounds.midY)
    }
    override func point(inside p: CGPoint, with event: UIEvent?) -> Bool { bounds.insetBy(dx: -3, dy: -max(3, (44 - bounds.height) / 2)).contains(p) }
    override func hitTest(_ p: CGPoint, with event: UIEvent?) -> UIView? { isUserInteractionEnabled && !isHidden && alpha > 0.01 && point(inside: p, with: event) ? button : nil }
    var report: [String: Any] {
        layoutIfNeeded(); let i = icon.superview == nil ? CGRect.zero : icon.convert(icon.bounds, to: self), c = row.convert(row.bounds, to: self)
        return ["id": id, "x": Double(frame.minX), "y": Double(frame.minY), "w": Double(frame.width), "h": Double(frame.height), "on": on,
                "turn": turn ?? 0, "iconW": Double(i.width), "iconH": Double(i.height), "offX": Double((icon.superview != nil && label.superview == nil ? i.midX : c.midX) - bounds.midX), "offY": Double(c.midY - bounds.midY), "liquid": ABAIGlass.isLiquid]
    }
}

/// 一組：全部的玻璃片，或一整條可以拖的（strip）
final class ABAIOverGroup {
    let ids: [String]
    var chips: [ABAIOverChip] = []
    var strip: UIView?
    init(ids: [String]) { self.ids = ids }
}

extension NativeGlassPlugin {
    @objc func over(_ call: CAPPluginCall) {
        let group = call.getString("group") ?? "", items = (call.getArray("items") ?? []).compactMap { $0 as? [String: Any] }, isStrip = call.getBool("strip") ?? false, hold = call.getBool("hold") ?? false
        let font = CGFloat(call.getDouble("font") ?? 11), select = call.getString("select"), icons = call.getObject("icons") ?? [:]
        let b = (call.getArray("box") ?? []).compactMap { ($0 as? NSNumber).map { CGFloat($0.doubleValue) } }
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview, let host = self.bridge?.viewController, b.count == 4, !items.isEmpty, !group.isEmpty else { call.resolve(["ok": false, "why": "沒有畫面"]); return }
            func frame(_ s: [String: Any]) -> CGRect { func n(_ k: String) -> CGFloat { CGFloat((s[k] as? NSNumber)?.doubleValue ?? 0) }; return CGRect(x: n("x"), y: n("y"), width: max(1, n("w")), height: max(1, n("h"))) }
            func pic(_ k: String) -> UIImage? { guard let o = icons[k] as? [String: Any], let d = (o["data"] as? String).flatMap({ Data(base64Encoded: $0) }), let i = UIImage(data: d)?.cgImage, let w = (o["w"] as? NSNumber)?.doubleValue, w > 0 else { return nil }; return UIImage(cgImage: i, scale: CGFloat(i.width) / CGFloat(w), orientation: .up) }
            let ids = items.map { $0["id"] as? String ?? "" }
            /* 玻璃外框比兩端的按鈕多一圈：裡面那顆選中的才會剛好是原本按鈕的大小 */
            let bar = CGRect(x: b[0], y: b[1], width: b[2], height: b[3]).insetBy(dx: -3, dy: -3)
            if let g = self.overGroups[group], g.ids == ids, self.groups[group] != nil {
                for (c, s) in zip(g.chips, items) { c.set(s, frame: frame(s)) }
                if let v = g.strip { if v.frame != bar { v.frame = bar }; if #available(iOS 26.0, *), let select, !select.isEmpty { (v as? ABAIGlassStrip)?.select(select) }; if #available(iOS 26.0, *), !hold { (v as? ABAIGlassStrip)?.reveal() } }
                call.resolve(["ok": true]); return
            }
            let made = ABAIOverGroup(ids: ids), box = ABAIPassthroughView(frame: web.frame); box.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            let tap: (String) -> Void = { [weak self] id in self?.notifyListeners("tap", data: ["group": group, "id": id]) }
            if isStrip {
                /* 系統分頁列一定要掛在 host 自己的畫面裡（host.view 就是網頁那一層），掛在別層系統會直接當掉。跟主頁底部那條同一種掛法、同樣從 iOS 27 起 */
                guard #available(iOS 27.0, *), let hostView = host.viewIfLoaded, hostView === web || web.isDescendant(of: hostView) else { call.resolve(["ok": false, "why": "這個系統沒有"]); return }
                box.frame = web.convert(web.bounds, to: hostView)
                let v = ABAIGlassStrip(items: items.map { .init(id: $0["id"] as? String ?? "", title: $0["title"] as? String ?? "") }, selected: select ?? ids[0], frame: bar, fontSize: font, host: host)
                v.centered = call.getBool("center") ?? false; v.held = hold; v.onPick = tap; made.strip = v; box.addSubview(v)
                v.onFit = { ok in call.resolve(ok ? ["ok": true] : ["ok": false, "why": "量不出大小"]) }
            } else { for s in items { let c = ABAIOverChip(s, art: (s["icon"] as? String).flatMap { pic($0) }, font: font, frame: frame(s)); c.onTap = tap; made.chips.append(c); box.addSubview(c) } }
            self.groups[group]?.removeFromSuperview(); self.groups[group] = box; self.buttons[group] = [:]; self.overGroups[group] = made
            if isStrip, let hostView = host.viewIfLoaded { hostView.addSubview(box) } else { parent.insertSubview(box, aboveSubview: web) }
            if !isStrip { call.resolve(["ok": true]) }
        }
    }
    /// 測試用：每一片／整條現在在哪、內容置中差多少
    @objc func overReport(_ call: CAPPluginCall) {
        let group = call.getString("group") ?? "", pick = call.getString("tap")
        DispatchQueue.main.async {
            guard let g = self.overGroups[group], let box = self.groups[group], let web = self.bridge?.webView else { call.resolve(["shown": false]); return }
            var out: [String: Any] = ["shown": box.window != nil && !box.isHidden, "chips": g.chips.map(\.report)]
            if let v = g.strip { out["strip"] = [Double(v.frame.minX), Double(v.frame.minY), Double(v.frame.width), Double(v.frame.height)]; if #available(iOS 26.0, *), let s = v as? ABAIGlassStrip { out["report"] = s.report } }
            /* 手指按在某一點時，真的是哪個原生元件接到 */
            if let p = (call.getArray("at") ?? []) as? [NSNumber], p.count == 2 { let h = web.superview?.hitTest(CGPoint(x: p[0].doubleValue, y: p[1].doubleValue), with: nil); out["hit"] = h.map { "\(type(of: $0))" } ?? ""; out["mine"] = h.map { $0.isDescendant(of: box) } ?? false }
            if let pick { if let c = g.chips.first(where: { $0.id == pick }) { c.onTap?(pick) } else if #available(iOS 26.0, *), let s = g.strip as? ABAIGlassStrip { s.select(pick); s.onPick?(pick) } }
            call.resolve(out)
        }
    }
}
