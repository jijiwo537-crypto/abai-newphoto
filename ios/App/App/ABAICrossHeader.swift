import UIKit
import WebKit
import Capacitor

/* 跨頁拼圖最上面那一排：系統自己的導覽列（iOS 26 起按鈕是液態玻璃，三個點打開時整條膠囊會「流」成選單、收起來再流回去）。
   材質、按下去的反應、選單的變形都是系統做的，這裡只給圖示、文字和狀態。
   導覽列本身透明、不擋手指：只有按鈕的位置接得到，中間空的地方照樣拖得到後面的預覽。 */
final class ABAICrossHeader: UIView {
    var onTap: ((String) -> Void)?
    private let bar = UINavigationBar(), nav = UINavigationItem()
    private var back: UIBarButtonItem!, undo: UIBarButtonItem!, redo: UIBarButtonItem!, more: UIBarButtonItem!, save: UIBarButtonItem!
    private var menuKey = "", full: Bool?, shown = false

    init(icons: [String: UIImage], words: [String: String]) {
        super.init(frame: .zero)
        overrideUserInterfaceStyle = .dark
        func make(_ id: String, _ image: UIImage?, title: String? = nil) -> UIBarButtonItem {
            let b = UIBarButtonItem(title: title, image: image, primaryAction: UIAction(title: title ?? "", image: image) { [weak self] _ in self?.onTap?(id) })
            b.accessibilityLabel = words[id]; b.tintColor = .white; return b
        }
        back = make("back", Self.chevron()); undo = make("undo", icons["undo"]); redo = make("redo", icons["redo"]); save = make("save", nil, title: words["save"])
        more = UIBarButtonItem(image: icons["more"], menu: UIMenu(children: [])); more.accessibilityLabel = words["more"]; more.tintColor = .white
        save.setTitleTextAttributes([.font: UIFont.systemFont(ofSize: 15, weight: .semibold)], for: .normal)
        #if compiler(>=6.2)
        /* 儲存自己一塊玻璃；復原、重做、三個點共用一條 */
        if #available(iOS 26.0, *) { save.sharesBackground = false }
        #endif
        let look = UINavigationBarAppearance(); look.configureWithTransparentBackground()
        bar.standardAppearance = look; bar.scrollEdgeAppearance = look; bar.compactAppearance = look
        nav.leftBarButtonItem = back; bar.items = [nav]; addSubview(bar)
    }
    required init?(coder: NSCoder) { nil }
    override func layoutSubviews() { super.layoutSubviews(); bar.frame = CGRect(x: 16, y: 0, width: bounds.width - 32, height: 44) }

    /// 返回：跟網頁上那一個同樣的線條（22 點、線寬 2）
    static func chevron() -> UIImage {
        let k: CGFloat = 22.0 / 24, p = UIBezierPath(); p.move(to: CGPoint(x: 15 * k, y: 18 * k)); p.addLine(to: CGPoint(x: 9 * k, y: 12 * k)); p.addLine(to: CGPoint(x: 15 * k, y: 6 * k))
        p.lineWidth = 2 * k; p.lineCapStyle = .round; p.lineJoinStyle = .round
        return UIGraphicsImageRenderer(size: CGSize(width: 22, height: 22)).image { _ in UIColor.white.setStroke(); p.stroke() }.withRenderingMode(.alwaysTemplate)
    }

    func apply(_ s: [String: Any]) {
        undo.isEnabled = s["undo"] as? Bool ?? false; redo.isEnabled = s["redo"] as? Bool ?? false; save.isEnabled = s["save"] as? Bool ?? false
        let rows = (s["menu"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }, key = String(describing: rows)
        if key != menuKey { menuKey = key; more.menu = Self.menu(rows) { [weak self] in self?.onTap?($0) } }
        let all = s["full"] as? Bool ?? true
        if all != full { nav.setRightBarButtonItems(all ? [save, more, redo, undo] : [], animated: full != nil && window != nil); full = all }
    }
    static func menu(_ rows: [[String: Any]], pick: @escaping (String) -> Void) -> UIMenu {
        UIMenu(children: rows.map { r in
            let title = r["title"] as? String ?? "", kids = (r["children"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
            if !kids.isEmpty { return UIMenu(title: title, options: .singleSelection, children: menu(kids, pick: pick).children) }
            let id = r["id"] as? String ?? ""
            return UIAction(title: title, attributes: (r["enabled"] as? Bool) == false ? .disabled : [], state: (r["on"] as? Bool) == true ? .on : .off) { _ in pick(id) }
        })
    }
    /// 進出只用位移：玻璃一旦半透明，系統會換成另一種材質，看得出來
    func show(_ on: Bool, animated: Bool) {
        guard on != shown else { return }; shown = on; isUserInteractionEnabled = on
        let away = CGAffineTransform(translationX: 0, y: -(frame.minY + 64))
        if on { isHidden = false; if animated, transform.isIdentity { transform = away } }
        let end = { self.transform = on ? .identity : away }, done = { if !self.shown { self.isHidden = true } }
        guard animated, window != nil, !UIAccessibility.isReduceMotionEnabled else { end(); done(); return }
        UIView.animate(withDuration: on ? 0.32 : 0.2, delay: 0, options: [on ? .curveEaseOut : .curveEaseIn, .beginFromCurrentState, .allowUserInteraction], animations: end) { _ in done() }
    }
    private var items: [UIBarButtonItem] { [back] + (full == true ? [undo, redo, more, save] : []) }
    private func box(_ i: UIBarButtonItem) -> CGRect? { if #available(iOS 17.0, *) { return i.frame(in: self) }; return nil }
    override func hitTest(_ p: CGPoint, with event: UIEvent?) -> UIView? {
        guard let v = super.hitTest(p, with: event), v !== self, v !== bar else { return nil }
        let boxes = items.compactMap(box)
        return boxes.isEmpty || boxes.contains { $0.insetBy(dx: -10, dy: -10).contains(p) } ? v : nil
    }
    #if DEBUG
    var report: [String: Any] {
        layoutIfNeeded(); let names = ["back"] + (full == true ? ["undo", "redo", "more", "save"] : []), web = superview
        var at: [String: Any] = [:]; for (n, i) in zip(names, items) { if let r = box(i), let web { let q = convert(r, to: web); at[n] = ["x": q.minX, "y": q.minY, "w": q.width, "h": q.height, "on": i.isEnabled] } }
        func hit(_ x: CGFloat, _ y: CGFloat) -> Bool { hitTest(CGPoint(x: x, y: y), with: nil) != nil }
        return ["shown": shown && !isHidden, "liquid": ABAIGlass.isLiquid, "items": at, "midTouch": hit(((box(back)?.maxX ?? 0) + (full == true ? box(undo)?.minX ?? bounds.width : bounds.width)) / 2, 22), "backTouch": box(back).map { hit($0.midX, $0.midY) } ?? false,
                "menu": (more.menu?.children ?? []).map { m in ["title": m.title, "kids": ((m as? UIMenu)?.children ?? []).map { ["title": $0.title, "on": ($0 as? UIAction)?.state == .on] }] }]
    }
    private func controls(_ v: UIView) -> [UIControl] { v.subviews.flatMap { (($0 as? UIControl).map { [$0] } ?? []) + controls($0) } }
    /// 測試用：menu-open＝跟手指按三個點同一件事（系統自己打開選單）
    func press(_ id: String) {
        guard id == "menu-open" || id == "menu-close" else { onTap?(id); return }
        guard let r = box(more), let c = controls(bar).first(where: { $0.convert($0.bounds, to: self).contains(CGPoint(x: r.midX, y: r.midY)) && $0.contextMenuInteraction != nil }) else { return }
        if id == "menu-close" { c.contextMenuInteraction?.dismissMenu() } else if let i = c.contextMenuInteraction {
            /* 跟手指按下去走同一個系統入口（只有測試版編進來） */
            let s = NSSelectorFromString("_presentMenuAtLocation:"); guard i.responds(to: s), let m = class_getInstanceMethod(type(of: i), s) else { return }
            unsafeBitCast(method_getImplementation(m), to: (@convention(c) (AnyObject, Selector, CGPoint) -> Void).self)(i, s, CGPoint(x: c.bounds.midX, y: c.bounds.midY))
        }
    }
    #endif
}

extension NativeGlassPlugin {
    /// header({ show, y, full, undo, redo, save, menu, words, icons, animated })
    @objc func header(_ call: CAPPluginCall) {
        let s = (call.options as? [String: Any]) ?? [:]
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let root = web.superview else { call.resolve(["ok": false]); return }
            #if DEBUG
            if call.getBool("read") == true { call.resolve(self.crossHeader?.report ?? ["shown": false]); return }
            if let id = call.getString("press") { self.crossHeader?.press(id); call.resolve(["ok": true]); return }
            #endif
            guard ABAIGlass.isLiquid else { call.resolve(["ok": false]); return }
            if call.getBool("gone") == true { Self.topShade(web, hidden: false); self.crossHeader?.removeFromSuperview(); self.crossHeader = nil; call.resolve(["ok": true]); return }
            if self.crossHeader == nil {
                var icons: [String: UIImage] = [:]
                for (k, v) in s["icons"] as? [String: Any] ?? [:] { if let i = Self.webIcon(v) { icons[k] = i } }
                let h = ABAICrossHeader(icons: icons, words: s["words"] as? [String: String] ?? [:]); h.isHidden = true
                h.onTap = { [weak self] id in self?.notifyListeners("tap", data: ["group": "cross-header", "id": id]) }
                Self.topShade(web, hidden: true); root.addSubview(h); self.crossHeader = h   // 頁面按鈕、選取框都貼著網頁上面放，之後開的欄位、對話框加在最上面，所以這一排剛好在中間
            }
            guard let h = self.crossHeader else { return }
            let y = CGFloat(call.getDouble("y") ?? 47), f = web.convert(CGRect(x: 0, y: y, width: web.bounds.width, height: 56), to: root)
            h.bounds = CGRect(origin: .zero, size: f.size); h.center = CGPoint(x: f.midX, y: f.midY)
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
    static func webIcon(_ v: Any?) -> UIImage? {
        guard let o = v as? [String: Any], let d = (o["data"] as? String).flatMap({ Data(base64Encoded: $0) }), let c = UIImage(data: d)?.cgImage, let w = (o["w"] as? NSNumber)?.doubleValue, w > 0 else { return nil }
        return UIImage(cgImage: c, scale: CGFloat(c.width) / w, orientation: .up).withRenderingMode(.alwaysTemplate)
    }
}
