import UIKit
import WebKit
import Capacitor

// 跨頁編輯與匯出各有一個 UIKit 選單。視窗上的覆層只在顯示期間持有控制器關係。
class ABAICrossMenuOverlay: UIView {
    private weak var host: UIViewController?
    private weak var owner: UIViewController?

    // Capacitor 的根控制器.view 是 web 本身。這一排跟 web 並排，才不會被手勢期間的原生照片蓋住。
    // 比照 ABAIPageMenuButton，等覆層進入視窗後才接上呈現選單的控制器。不可把已經屬於
    // 子控制器的根 view 直接加在 UIWindow 上，UIKit 會因控制器與 view 層級不同而中止。
    func mount(in root: UIView, parent: UIViewController) {
        owner = parent
        root.addSubview(self)
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil, host == nil, let owner else { return }
        let child = UIViewController()
        child.view = self
        owner.addChild(child)
        child.didMove(toParent: owner)
        host = child
    }

    override func willMove(toWindow newWindow: UIWindow?) {
        if newWindow !== window, let child = host {
            child.willMove(toParent: nil)
            child.removeFromParent()
            host = nil
        }
        super.willMove(toWindow: newWindow)
    }
}

/* 跨頁拼圖專用頂欄。三顆圖標及展開欄位共用同一個原生 UIGlassEffect 視圖。
   不交給系統 UIMenu 重新排版：這樣可精確限制欄位大小，回收過程圖標不會二次位移。 */
final class ABAICrossHeader: ABAICrossMenuOverlay {
    var onTap: ((String) -> Void)?
    private let backGlass = ABAIGlass.view(radius: 22, dark: true, darkAlpha: 0.16)
    private let saveGlass = ABAIGlass.view(radius: 22, dark: true, darkAlpha: 0.16)
    private let group = ABAIGlass.view(radius: 22, dark: true, darkAlpha: 0.16)
    private let dismissArea = UIControl()
    private let buttonRow = UIView(), menuRow = UIView()
    private let back = UIButton(type: .system), undo = UIButton(type: .system), redo = UIButton(type: .system)
    private let more = UIButton(type: .system), save = UIButton(type: .system), preview = UIButton(type: .system)
    private let align = UIButton(type: .system), separator = UIView()
    private let previewIcon = UIImageView(), alignIcon = UIImageView(), disclosure = UIImageView()
    private let alignYes = UIButton(type: .system), alignNo = UIButton(type: .system)
    private let yesMark = UIImageView(), noMark = UIImageView()
    private var alignOn = false, alignExpanded = false
    private var rows: [[String: Any]] = []
    private var full = false, shown = false, menuOpen = false
    private var previousWidth: CGFloat = 0
    private var generation = 0
    private var closedBox = CGRect.zero

    init(icons: [String: UIImage], words: [String: String]) {
        super.init(frame: .zero)
        overrideUserInterfaceStyle = .dark
        clipsToBounds = false
        func wire(_ b: UIButton, _ id: String, _ image: UIImage? = nil) {
            b.tintColor = .white; b.setImage(image, for: .normal)
            b.accessibilityLabel = words[id]
            b.addAction(UIAction { [weak self] _ in self?.activate(id) }, for: .touchUpInside)
        }
        wire(back, "back", Self.chevron()); wire(undo, "undo", icons["undo"]); wire(redo, "redo", icons["redo"])
        wire(more, "more", icons["more"]); wire(save, "save")
        save.setTitle(words["save"], for: .normal)
        save.setTitleColor(.white, for: .normal)
        save.setTitleColor(UIColor.white.withAlphaComponent(0.3), for: .disabled)
        save.titleLabel?.font = .systemFont(ofSize: 15, weight: .semibold)
        save.titleLabel?.adjustsFontSizeToFitWidth = true; save.titleLabel?.minimumScaleFactor = 0.8
        for b in [undo, redo] { b.adjustsImageWhenDisabled = false }
        dismissArea.addAction(UIAction { [weak self] _ in self?.setMenu(false) }, for: .touchUpInside)
        dismissArea.isHidden = true; dismissArea.isAccessibilityElement = false
        addSubview(dismissArea); addSubview(backGlass); addSubview(saveGlass); addSubview(group)
        backGlass.contentView.addSubview(back); saveGlass.contentView.addSubview(save)
        group.contentView.addSubview(buttonRow); group.contentView.addSubview(menuRow)
        [undo, redo, more].forEach { buttonRow.addSubview($0) }
        preview.contentHorizontalAlignment = .left
        preview.setTitleColor(.white, for: .normal)
        preview.titleLabel?.font = .systemFont(ofSize: 15, weight: .medium)
        preview.addAction(UIAction { [weak self] _ in self?.activate("menu-preview") }, for: .touchUpInside)
        align.contentHorizontalAlignment = .left
        align.setTitleColor(.white, for: .normal)
        align.titleLabel?.font = .systemFont(ofSize: 15, weight: .medium)
        align.addAction(UIAction { [weak self] _ in self?.toggleAlign() }, for: .touchUpInside)
        previewIcon.image = Self.previewEye()
        alignIcon.image = UIImage(systemName: "number", withConfiguration: UIImage.SymbolConfiguration(pointSize: 19, weight: .medium))
        disclosure.image = UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(pointSize: 12, weight: .semibold))
        for mark in [yesMark, noMark] { mark.image = UIImage(systemName: "checkmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold)) }
        for v in [previewIcon, alignIcon, disclosure, yesMark, noMark] { v.tintColor = .white; v.contentMode = .center; v.isUserInteractionEnabled = false }
        for (b, title, id) in [(alignYes, "開啟", "menu-snap-on"), (alignNo, "關閉", "menu-snap-off")] {
            b.setTitle(title, for: .normal); b.setTitleColor(.white, for: .normal)
            b.titleLabel?.font = .systemFont(ofSize: 15, weight: .regular)
            b.contentHorizontalAlignment = .left
            b.addAction(UIAction { [weak self] _ in self?.activate(id) }, for: .touchUpInside)
        }
        separator.backgroundColor = UIColor.white.withAlphaComponent(0.13)
        [preview, align, previewIcon, alignIcon, disclosure, separator, alignYes, alignNo, yesMark, noMark].forEach { menuRow.addSubview($0) }
        menuRow.alpha = 0; menuRow.isUserInteractionEnabled = false; menuRow.accessibilityElementsHidden = true
        group.isHidden = true; saveGlass.isHidden = true
    }
    required init?(coder: NSCoder) { nil }
    private var hasPreview: Bool { rows.contains { ($0["id"] as? String) == "menu-preview" } }
    private var menuBox: CGRect {
        let w = min(closedBox.width + 18, max(closedBox.width, closedBox.maxX - 72))
        return CGRect(x: closedBox.maxX - w, y: closedBox.minY, width: w, height: alignExpanded ? 144 : (hasPreview ? 96 : 48))
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        if let root = superview { dismissArea.frame = root.convert(root.bounds, to: self) }
        guard bounds.width > 0, previousWidth != bounds.width else { return }
        previousWidth = bounds.width
        let W = bounds.width, span = min(164, max(108, W - 162))
        backGlass.frame = CGRect(x: 16, y: 0, width: 44, height: 44)
        saveGlass.frame = CGRect(x: W - 78, y: 0, width: 62, height: 44)
        back.frame = backGlass.bounds; save.frame = saveGlass.bounds
        closedBox = CGRect(x: saveGlass.frame.minX - 12 - span, y: 0, width: span, height: 44)
        place(open: menuOpen)
    }
    private func place(open: Bool) {
        let f = open ? menuBox : closedBox
        group.frame = f
        group.layer.cornerRadius = open ? 26 : 22
        // 閉合時仍以原來的固定右端為基準；展開時只改玻璃範圍，不改三個 icon 的中心。
        buttonRow.frame = CGRect(x: f.width - closedBox.width, y: 0, width: closedBox.width, height: 44)
        let w = closedBox.width, c = w / 2, d = min(52, max(32, (w - 42) / 2))
        for (i, b) in [undo, redo, more].enumerated() {
            b.frame = CGRect(x: c + CGFloat(i - 1) * d - 22, y: 0, width: 44, height: 44)
        }
        let m = menuBox.width, h = menuBox.height
        menuRow.frame = CGRect(x: f.width - m, y: 0, width: m, height: h)
        // SCRL：圖示在左，對齊右箭頭；展開後是「開啟 / 關閉」，在當前選項左邊顯示勾。
        let labelX: CGFloat = 46
        for b in [align, preview, alignYes, alignNo] { b.titleLabel?.adjustsFontSizeToFitWidth = true; b.titleLabel?.minimumScaleFactor = 0.7; b.contentEdgeInsets = UIEdgeInsets(top: 0, left: labelX, bottom: 0, right: 10) }
        align.frame = CGRect(x: 0, y: 0, width: m, height: 48)
        alignIcon.frame = CGRect(x: 12, y: 0, width: 26, height: 48)
        disclosure.frame = CGRect(x: m - 32, y: 0, width: 22, height: 48)
        disclosure.image = UIImage(systemName: alignExpanded ? "chevron.down" : "chevron.right", withConfiguration: UIImage.SymbolConfiguration(pointSize: 12, weight: .semibold))
        separator.frame = CGRect(x: 14, y: 48, width: m - 28, height: 1 / max(1, traitCollection.displayScale))
        separator.isHidden = !hasPreview && !alignExpanded
        preview.frame = CGRect(x: 0, y: 48, width: m, height: 48)
        previewIcon.frame = CGRect(x: 12, y: 48, width: 26, height: 48)
        alignYes.frame = CGRect(x: 0, y: 48, width: m, height: 48)
        alignNo.frame = CGRect(x: 0, y: 96, width: m, height: 48)
        yesMark.frame = CGRect(x: 12, y: 48, width: 26, height: 48)
        noMark.frame = CGRect(x: 12, y: 96, width: 26, height: 48)
        preview.isHidden = !hasPreview || alignExpanded; previewIcon.isHidden = preview.isHidden
        alignYes.isHidden = !alignExpanded; alignNo.isHidden = !alignExpanded
        yesMark.isHidden = !alignExpanded || !alignOn; noMark.isHidden = !alignExpanded || alignOn
    }
    private func toggleAlign() {
        guard menuOpen else { return }; alignExpanded.toggle()
        let end = { self.place(open: true) }
        if UIAccessibility.isReduceMotionEnabled { end(); return }
        UIView.animate(withDuration: 0.30, delay: 0, usingSpringWithDamping: 0.84, initialSpringVelocity: 0.1,
                       options: [.beginFromCurrentState, .allowUserInteraction], animations: end)
    }
    private func activate(_ id: String) {
        if id == "more" { setMenu(!menuOpen); return }
        if menuOpen { setMenu(false) }
        // 預覽/對齊使用既有動作，立刻送出，完全不等待收合的 0.3 秒。
        onTap?(id)
    }
    private func setMenu(_ open: Bool, animated: Bool = true) {
        guard open != menuOpen, !open || (shown && full && !rows.isEmpty) else { return }
        menuOpen = open; generation += 1
        let token = generation
        if open { alignExpanded = false }
        dismissArea.isHidden = false
        buttonRow.isUserInteractionEnabled = !open; buttonRow.accessibilityElementsHidden = open
        menuRow.isUserInteractionEnabled = open; menuRow.accessibilityElementsHidden = !open
        let done: (Bool) -> Void = { [weak self] _ in
            guard let self, token == self.generation else { return }
            self.dismissArea.isHidden = !self.menuOpen
            self.buttonRow.isUserInteractionEnabled = !self.menuOpen
            if !open { self.alignExpanded = false; self.place(open: false) }
        }
        guard animated, window != nil, !UIAccessibility.isReduceMotionEnabled else {
            place(open: open); buttonRow.alpha = open ? 0 : 1; menuRow.alpha = open ? 1 : 0; done(true); return
        }
        // 依照實機 SCRL 變形節奏：膠囊往左下生長，文字先退後入，玻璃本身一路保留不換材質。
        UIView.animate(withDuration: open ? 0.36 : 0.30, delay: 0, usingSpringWithDamping: 0.83, initialSpringVelocity: 0.1,
                       options: [.beginFromCurrentState, .allowUserInteraction], animations: {
            self.place(open: open)
        }, completion: done)
        UIView.animate(withDuration: 0.13, delay: 0, options: [.curveEaseOut, .beginFromCurrentState, .allowUserInteraction]) {
            if open { self.buttonRow.alpha = 0 } else { self.menuRow.alpha = 0 }
        }
        UIView.animate(withDuration: 0.20, delay: open ? 0.06 : 0.04, options: [.curveEaseInOut, .beginFromCurrentState, .allowUserInteraction]) {
            if open { self.menuRow.alpha = 1 } else { self.buttonRow.alpha = 1 }
        }
    }
    // ABAI 自繪預覽符號：較柔和的上眼弧、略平的下眼弧與實心瞳孔；
    // 實際筆畫寬約 21 pt，介於先前兩版，維持與井號相近的視覺重量。
    private static func previewEye() -> UIImage {
        let size = CGSize(width: 24, height: 22)
        return UIGraphicsImageRenderer(size: size).image { _ in
            UIColor.white.setStroke(); UIColor.white.setFill()
            let eye = UIBezierPath()
            eye.move(to: CGPoint(x: 2.3, y: 11))
            eye.addCurve(to: CGPoint(x: 21.7, y: 11), controlPoint1: CGPoint(x: 7.1, y: 2.3), controlPoint2: CGPoint(x: 16.9, y: 2.3))
            eye.addCurve(to: CGPoint(x: 2.3, y: 11), controlPoint1: CGPoint(x: 16.7, y: 18.7), controlPoint2: CGPoint(x: 7.3, y: 18.7))
            eye.close(); eye.lineWidth = 1.7; eye.lineCapStyle = .round; eye.lineJoinStyle = .round; eye.stroke()
            UIBezierPath(ovalIn: CGRect(x: 8.2, y: 7, width: 7.6, height: 7.6)).fill()
        }.withRenderingMode(.alwaysTemplate)
    }

    static func chevron() -> UIImage {
        let p = UIBezierPath()
        p.move(to: CGPoint(x: 14, y: 19)); p.addLine(to: CGPoint(x: 6, y: 11)); p.addLine(to: CGPoint(x: 14, y: 3))
        p.lineWidth = 2; p.lineCapStyle = .round; p.lineJoinStyle = .round
        return UIGraphicsImageRenderer(size: CGSize(width: 22, height: 22)).image { _ in
            UIColor.white.setStroke(); p.stroke()
        }.withRenderingMode(.alwaysTemplate)
    }
    func apply(_ s: [String: Any]) {
        undo.isEnabled = s["undo"] as? Bool ?? false; redo.isEnabled = s["redo"] as? Bool ?? false; save.isEnabled = s["save"] as? Bool ?? false
        for b in [undo, redo] { b.alpha = b.isEnabled ? 1 : 0.3 }
        let newRows = (s["menu"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
        let oldHasPreview = hasPreview
        rows = newRows
        preview.setTitle(rows.first(where: { ($0["id"] as? String) == "menu-preview" })?["title"] as? String ?? "預覽", for: .normal)
        if let r = rows.first(where: { $0["children"] != nil }) {
            align.setTitle(r["title"] as? String ?? "對齊", for: .normal)
            let children = (r["children"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
            let on = children.first(where: { ($0["id"] as? String) == "menu-snap-on" })?["on"] as? Bool ?? false
            /* 字照網頁給的（已經是使用者的語言） */
            let word = { (id: String) in children.first(where: { ($0["id"] as? String) == id })?["title"] as? String }
            if let t = word("menu-snap-on") { alignYes.setTitle(t, for: .normal) }; if let t = word("menu-snap-off") { alignNo.setTitle(t, for: .normal) }
            alignOn = on; yesMark.isHidden = !alignExpanded || !on; noMark.isHidden = !alignExpanded || on; align.accessibilityValue = (on ? alignYes : alignNo).title(for: .normal)
        }
        if oldHasPreview != hasPreview { place(open: menuOpen) }
        let all = s["full"] as? Bool ?? true
        if all != full {
            if !all { setMenu(false, animated: false) }
            full = all; group.isHidden = !all; saveGlass.isHidden = !all
        }
    }
    func show(_ on: Bool, animated: Bool) {
        guard on != shown else { return }; shown = on; isUserInteractionEnabled = on
        if !on { setMenu(false, animated: false) }
        let away = CGAffineTransform(translationX: 0, y: -(frame.minY + 64))
        if on { isHidden = false; if animated, transform.isIdentity { transform = away } }
        let end = { self.transform = on ? .identity : away }, done = { if !self.shown { self.isHidden = true } }
        guard animated, window != nil, !UIAccessibility.isReduceMotionEnabled else { end(); done(); return }
        UIView.animate(withDuration: on ? 0.32 : 0.2, delay: 0, options: [on ? .curveEaseOut : .curveEaseIn, .beginFromCurrentState, .allowUserInteraction], animations: end) { _ in done() }
    }
    override func hitTest(_ p: CGPoint, with event: UIEvent?) -> UIView? {
        guard shown, !isHidden, isUserInteractionEnabled else { return nil }
        /* 收起來的 0.3 秒裡不擋：這時按畫面、按其他按鈕都直接有反應 */
        if menuOpen {
            if let hit = group.hitTest(convert(p, to: group), with: event) { return hit }
            return dismissArea
        }
        for box in [backGlass, group, saveGlass] where !box.isHidden {
            if let hit = box.hitTest(convert(p, to: box), with: event) { return hit }
        }
        return nil
    }
    #if DEBUG
    var report: [String: Any] {
        layoutIfNeeded()
        let names = ["back", "undo", "redo", "more", "save"], buttons = [back, undo, redo, more, save]
        var items: [String: Any] = [:]
        for (n, b) in zip(names, buttons) where n == "back" || full {
            if let web = superview {
                let r = b.convert(b.bounds, to: web)
                items[n] = ["x": r.minX, "y": r.minY, "w": r.width, "h": r.height, "on": b.isEnabled]
            }
        }
        return ["menuVisible": menuOpen, "alignExpanded": alignExpanded, "menuBounds": [menuBox.minX, menuBox.minY, menuBox.width, menuBox.height], "shown": shown && !isHidden, "liquid": ABAIGlass.isLiquid, "items": items,
                "midTouch": hitTest(CGPoint(x: (backGlass.frame.maxX + closedBox.minX) / 2, y: 22), with: nil) != nil,
                "backTouch": hitTest(CGPoint(x: backGlass.frame.midX, y: 22), with: nil) != nil,
                "menu": rows.map { r in ["title": r["title"] as? String ?? "", "kids": ((r["children"] as? [[String: Any]]) ?? []).map { ["title": $0["title"] as? String ?? "", "on": $0["on"] as? Bool ?? false] }] }]
    }
    func press(_ id: String) {
        if id == "menu-open" { setMenu(true) }
        else if id == "menu-align" { toggleAlign() }
        else if id == "menu-close" { setMenu(false) }
        else { activate(id) }
    }
    #endif
}

extension NativeGlassPlugin {
    /// header({ show, y, full, undo, redo, save, menu, words, icons, animated })
    @objc func header(_ call: CAPPluginCall) {
        let s = (call.options as? [String: Any]) ?? [:]
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let root = web.superview, let parent = self.bridge?.viewController else { call.resolve(["ok": false]); return }
            #if DEBUG
            if call.getBool("read") == true { call.resolve(self.crossHeader?.report ?? ["shown": false]); return }
            if let id = call.getString("press") { self.crossHeader?.press(id); call.resolve(["ok": true]); return }
            #endif
            guard ABAIGlass.isLiquid else { call.resolve(["ok": false]); return }
            if call.getBool("gone") == true { Self.topShade(web, hidden: false); self.crossHeader?.removeFromSuperview(); self.crossHeader = nil; call.resolve(["ok": true]); return }
            if self.crossHeader == nil {
                var icons: [String: UIImage] = [:]
                for (k, v) in s["icons"] as? [String: Any] ?? [:] { if let i = Self.webIcon(v, width: k == "more" ? 21.2 : 20.8) { icons[k] = i } }
                let h = ABAICrossHeader(icons: icons, words: s["words"] as? [String: String] ?? [:]); h.isHidden = true
                h.onTap = { [weak self] id in self?.notifyListeners("tap", data: ["group": "cross-header", "id": id]) }
                Self.topShade(web, hidden: true); h.mount(in: root, parent: parent); self.crossHeader = h   // 頁面按鈕、選取框都貼著網頁上面放，之後開的欄位、對話框加在最上面，所以這一排剛好在中間
            }
            guard let h = self.crossHeader else { return }
            let y = CGFloat(call.getDouble("y") ?? 47), f = web.convert(CGRect(x: 0, y: y, width: web.bounds.width, height: 56), to: root)
            let size = CGRect(origin: .zero, size: f.size), center = CGPoint(x: f.midX, y: f.midY)
            if h.bounds != size { h.bounds = size }
            if h.center != center { h.center = center }
            h.apply(s); h.layoutIfNeeded(); h.show(call.getBool("show") ?? true, animated: call.getBool("animated") ?? true)
            call.resolve(["ok": true])
        }
    }
    /// 系統會在網頁最上面（狀態列後面）自動加一層漸層；這一頁的預覽要一路看到螢幕最頂，先關掉，離開再打開
    static func topShade(_ web: WKWebView, hidden: Bool) {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { web.scrollView.topEdgeEffect.isHidden = hidden }
        #endif
    }
    static func webIcon(_ v: Any?, width: CGFloat) -> UIImage? {
        guard let o = v as? [String: Any], let d = (o["data"] as? String).flatMap({ Data(base64Encoded: $0) }), let c = UIImage(data: d)?.cgImage, let w = (o["w"] as? NSNumber)?.doubleValue, w > 2 else { return nil }
        // iconOf 已裁到可見筆畫，左右各留一點透明邊。直接用原始六倍像素，不重新取樣。
        let scale = CGFloat(c.width) / CGFloat(w) * (CGFloat(w) - 2) / width
        return UIImage(cgImage: c, scale: scale, orientation: .up).withRenderingMode(.alwaysTemplate)
    }
}
