import UIKit

/* 12/31 使用者：仿色的「專業／快速」、液化的五種模式，要跟主頁底部那一排「同一種手感」：
   點一下滑過去、按住會浮起來變成會折射的玻璃、可以一路拖到別顆。
   所以直接用同一個系統元件（UITabBarController 的分頁列），不是自己做一個像的：按住、拖動、折射、彈回全部由系統決定。
   系統分頁列本來比較高，這裡量出它真正的玻璃外框，再整個等比縮到按鈕原來的大小和位置。
   量不到（以後的系統改了結構）就回報失敗，網頁原本的按鈕會照常出現，不會空著。 */
@available(iOS 26.0, *)
final class ABAIGlassStrip: UIView {
    struct Item: Equatable { let id: String; let title: String }
    let items: [Item]
    /// 使用者選了哪一顆（點目前那一顆也會通知：液化再點一次會把筆刷還原成那個模式的預設）
    var onPick: ((String) -> Void)?
    /// 大小對好了（true）或這台對不出來（false）
    var onFit: ((Bool) -> Void)?
    private let tabs: Tabs, scaler = UIView()
    private var fitted: CGSize = .zero, told = false
    private(set) var platter: CGRect = .zero, scale: CGFloat = 1
    private let fontSize: CGFloat
    /// 系統不讓玻璃再寬時（只有兩三顆），改成的大小：高度最多 34（跟液化那條一樣高），左邊對齊、上下置中
    private(set) var target: CGRect = .zero
    private(set) var probe: [String] = []
    /// 玻璃比原本那一排窄時放在正中間（點陣文字）；不然靠左（仿色）
    var centered = false
    /// 先在背後備好、還不要露出來（頁面還在進場、上面蓋著東西）
    var held = false
    private var fits = false
    /// 露出來：淡入，不要突然冒出來
    func reveal() {
        held = false; guard fits, alpha < 1 else { return }
        UIView.animate(withDuration: 0.24, delay: 0, options: [.curveEaseOut, .allowUserInteraction, .beginFromCurrentState]) { self.alpha = 1 }
    }

    init(items: [Item], selected: String, frame: CGRect, fontSize: CGFloat, host: UIViewController) {
        self.items = items; self.fontSize = fontSize
        tabs = Tabs(items: items, selected: selected)
        super.init(frame: frame)
        backgroundColor = .clear; clipsToBounds = false; alpha = 0
        host.addChild(tabs); scaler.addSubview(tabs.view); addSubview(scaler); tabs.didMove(toParent: host)
        tabs.pick = { [weak self] id in self?.onPick?(id) }
    }
    required init?(coder: NSCoder) { nil }
    deinit { let c = tabs; DispatchQueue.main.async { c.willMove(toParent: nil); c.viewIfLoaded?.removeFromSuperview(); c.removeFromParent() } }

    func select(_ id: String) { tabs.choose(id) }
    var selected: String { tabs.selectedTab?.identifier ?? "" }

    override func didMoveToWindow() { super.didMoveToWindow(); if window != nil { setNeedsLayout() } }
    override func layoutSubviews() {
        super.layoutSubviews()
        guard window != nil, bounds.width > 20, bounds.height > 12, fitted != bounds.size else { return }
        fitted = bounds.size; fit(); let ok = platter.width > 1
        /* 系統的分頁列有些細節下一輪才排好：再對一次，對好才露出來 */
        DispatchQueue.main.async { [weak self] in guard let self, self.window != nil else { return }; self.fit(); let good = ok && self.platter.width > 1; self.fits = good; if !good { self.alpha = 0 } else if !self.held { self.reveal() }; if !self.told { self.told = true; self.onFit?(good) } }
    }

    private func fit() {
        UIView.performWithoutAnimation {
            var s = scale == 1 ? bounds.height / 62 : scale, w = scaler.bounds.width > 10 ? scaler.bounds.width : bounds.width / s + 42
            var asked = false, capped = false; target = bounds
            for _ in 0..<9 {
                tabs.type(size: fontSize / s, scale: s)
                scaler.transform = .identity; scaler.bounds = CGRect(x: 0, y: 0, width: w, height: 140); tabs.view.frame = scaler.bounds
                tabs.view.setNeedsLayout(); tabs.view.layoutIfNeeded(); tabs.tabBar.layoutIfNeeded()
                guard let p = Self.glass(in: tabs.tabBar, marks: tabs.marks) else { platter = .zero; return }
                platter = tabs.tabBar.convert(p, to: scaler)
                if target.size == .zero || target.width > bounds.width { target = bounds }
                let next = target.height / platter.height, lack = target.width / next - platter.width
                /* 只有兩三顆時系統自己決定玻璃多寬，畫面再寬也不會撐開：先請系統把每顆放寬，還是不夠就照它的比例放 */
                if abs(next - s) < 0.02, lack > 0.5, scaler.bounds.width - platter.width > 60 {
                    if !asked { asked = true; tabs.widen(to: target.width / next / CGFloat(items.count)); probe.append("請系統放寬前 \(Int(platter.width))"); s = next; continue }
                    probe.append("放寬後 \(Int(platter.width))")
                    let h = min(34, bounds.width * platter.height / platter.width), tall = max(bounds.height, h), wideNow = platter.width * tall / platter.height
                    target = CGRect(x: centered ? (bounds.width - wideNow) / 2 : 0, y: (bounds.height - tall) / 2, width: wideNow, height: tall); s = tall / platter.height; if capped { break }; capped = true; continue
                }
                let wide = w + target.width / next - platter.width
                if abs(next - s) < 0.002 && abs(wide - w) < 0.5 { break }
                s = next; w = max(60, wide)
            }
            scale = s
            scaler.transform = CGAffineTransform(scaleX: s, y: s)
            scaler.center = CGPoint(x: target.midX - (platter.midX - scaler.bounds.midX) * s, y: target.midY - (platter.midY - scaler.bounds.midY) * s)
        }
    }
    /// 玻璃外框＝把所有字都包進去、比整條分頁列窄、最大的那一塊
    private static func glass(in bar: UITabBar, marks: [UIImage]) -> CGRect? {
        var words: CGRect = .null, boxes: [CGRect] = []
        func walk(_ v: UIView) { for c in v.subviews where !c.isHidden { let r = c.convert(c.bounds, to: bar); if let i = (c as? UIImageView)?.image, marks.contains(where: { $0.size == i.size }) { words = words.union(r) } else if r.height > 40, r.height < 90 { boxes.append(r) }; walk(c) } }
        walk(bar); guard !words.isNull else { return nil }
        return boxes.filter { $0.width < bar.bounds.width - 6 && $0.insetBy(dx: -1, dy: -1).contains(words) }.max { $0.width * $0.height < $1.width * $1.height }
    }
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool { bounds.insetBy(dx: -5, dy: -max(5, (44 - bounds.height) / 2)).contains(point) }
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard isUserInteractionEnabled, alpha > 0.01, self.point(inside: point, with: event) else { return nil }
        /* 上下多給一點好按：夾回玻璃裡面再問系統是哪一顆 */
        let p = CGPoint(x: min(bounds.maxX - 2, max(2, point.x)), y: min(bounds.maxY - 2, max(2, point.y)))
        return tabs.tabBar.hitTest(convert(p, to: tabs.tabBar), with: event)
    }
    /// 測試用：大小、位置對不對，還有系統分頁列裡面長什麼樣
    var report: [String: Any] {
        let p = scaler.convert(platter, to: self); var rows: [String] = []
        func walk(_ v: UIView, _ d: Int) { guard d < 7, rows.count < 60 else { return }; let r = v.convert(v.bounds, to: tabs.tabBar); rows.append("\(String(repeating: ".", count: d))\(type(of: v)) \(Int(r.minX)),\(Int(r.minY)) \(Int(r.width))x\(Int(r.height))\((v as? UILabel).map { "「\($0.text ?? "")」" } ?? "")"); v.subviews.forEach { walk($0, d + 1) } }
        walk(tabs.tabBar, 0)
        return ["selected": selected, "scale": Double(scale), "alpha": Double(alpha), "shownAlpha": Double(layer.presentation()?.opacity ?? layer.opacity), "dx": Double(p.minX - target.minX), "dy": Double(p.minY - target.minY), "dw": Double(p.width - target.width), "dh": Double(p.height - target.height), "gw": Double(p.width), "gh": Double(p.height), "probe": probe, "system": "\(type(of: tabs.tabBar))", "tree": rows]
    }

    private final class Tabs: UITabBarController, UITabBarControllerDelegate {
        var pick: ((String) -> Void)?
        private var size: CGFloat = 0
        private let names: [String]
        init(items: [Item], selected: String) {
            names = items.map(\.title)
            super.init(nibName: nil, bundle: nil)
            overrideUserInterfaceStyle = .dark; mode = .tabBar; tabBarMinimizeBehavior = .never; delegate = self
            tabs = items.map { item in UITab(title: "", image: nil, identifier: item.id) { _ in let c = UIViewController(); c.view.backgroundColor = .clear; c.view.isOpaque = false; return c } }
            choose(selected)
        }
        required init?(coder: NSCoder) { nil }
        override func viewDidLoad() { super.viewDidLoad(); view.backgroundColor = .clear; view.isOpaque = false; tabBar.tintColor = .white }
        func widen(to w: CGFloat) { tabBar.itemPositioning = .centered; tabBar.itemSpacing = 0; tabBar.itemWidth = w }
        func choose(_ id: String) { guard selectedTab?.identifier != id, let t = tab(forIdentifier: id) else { return }; selectedTab = t }
        func tabBarController(_ c: UITabBarController, shouldSelectTab tab: UITab) -> Bool { if tab.identifier == selectedTab?.identifier { pick?(tab.identifier) }; return true }
        func tabBarController(_ c: UITabBarController, didSelectTab tab: UITab, previousTab: UITab?) { if tab.identifier != previousTab?.identifier { pick?(tab.identifier) } }
        /// 字畫成圖放在圖示的位置：系統把「只有圖示」的分頁放在玻璃正中間；用標題的話字會停在圖示下面那一行，偏低。
        /// 圖的像素數剛好等於縮小後螢幕上的像素，字是一比一、不會糊
        private(set) var marks: [UIImage] = []
        func type(size: CGFloat, scale: CGFloat) {
            guard abs(size - self.size) > 0.05 else { return }; self.size = size
            let f = UIGraphicsImageRendererFormat(); f.opaque = false; f.scale = max(1, UIScreen.main.scale * scale); f.preferredRange = .standard
            let font = UIFont.systemFont(ofSize: size, weight: .bold)
            /* 照看得見的筆畫裁（上下用全部字共同的範圍，兩顆的字才會在同一條線上），四周留 1.5 點：不會切到字，也一定在正中間 */
            let inks = names.map { CTLineGetBoundsWithOptions(CTLineCreateWithAttributedString(NSAttributedString(string: $0, attributes: [.font: font])), .useGlyphPathBounds) }
            let top = inks.map(\.maxY).max() ?? size, low = inks.map(\.minY).min() ?? 0, air: CGFloat = 1.5
            func draw(_ t: String, _ c: UIColor) -> UIImage {
                let k = names.firstIndex(of: t) ?? 0, line = CTLineCreateWithAttributedString(NSAttributedString(string: t, attributes: [.font: font, .foregroundColor: c])), box = CGSize(width: inks[k].width + air * 2, height: top - low + air * 2)
                let i = UIGraphicsImageRenderer(size: box, format: f).image { x in
                    let g = x.cgContext; g.translateBy(x: 0, y: box.height); g.scaleBy(x: 1, y: -1); g.textMatrix = .identity; g.textPosition = CGPoint(x: air - inks[k].minX, y: air - low); CTLineDraw(line, g)
                }.withRenderingMode(.alwaysOriginal); i.accessibilityLabel = t; return i
            }
            marks = names.map { draw($0, UIColor(white: 1, alpha: 0.78)) }; let lit = names.map { draw($0, .white) }
            for (i, t) in tabs.enumerated() where i < marks.count { t.image = marks[i]; if #available(iOS 27.0, *) { t.selectedImage = lit[i] } }
        }
    }
}
