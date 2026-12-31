import UIKit

/// 原生創意拼圖的面板（跟網頁 CollageTool 同樣的分頁、同樣的外觀數值）。
/// 按鈕的邏輯一律呼叫共用核心（utils/collageActions 等），不在這裡另寫一份。

/// 網頁的顏色（tailwind 值）
enum ABAIUI {
    static func hex(_ v: UInt32, _ a: CGFloat = 1) -> UIColor { UIColor(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: a) }
    static let panelBG = hex(0x000000)
    static let fieldBG = hex(0x111111), fieldBorder = hex(0x222222)
    static let label = hex(0x888888)
    static let iconOff = hex(0x333333), iconOffFull = hex(0x444444)
    static let tabOff = hex(0x555555)
    /// 網頁「text-[10px] font-bold uppercase tracking-widest」的小標
    static func sectionLabel(_ text: String) -> UILabel {
        let l = UILabel()
        l.attributedText = NSAttributedString(string: text, attributes: [.font: UIFont.systemFont(ofSize: 10, weight: .bold), .foregroundColor: label, .kern: 1.0])
        return l
    }
}

/// 排版圖示（網頁 LayoutIcon：20×20、1px 邊框、圓角 2；遮罩那一半選中時白色、沒選時 #333；選中放大 1.1 倍）
final class ABAILayoutIcon: UIView {
    let type: String
    var active = false { didSet { update() } }
    private let fill = UIView(), inner = UIView()
    init(type: String) {
        self.type = type
        super.init(frame: CGRect(x: 0, y: 0, width: 20, height: 20))
        isUserInteractionEnabled = false
        layer.cornerRadius = 2; layer.borderWidth = 1; clipsToBounds = true
        addSubview(fill); addSubview(inner)
        inner.backgroundColor = ABAIUI.fieldBG; inner.layer.cornerRadius = 1
        layer.shadowColor = UIColor.black.cgColor; layer.shadowOpacity = 0; layer.shadowRadius = 8; layer.shadowOffset = CGSize(width: 0, height: 6)
        update()
    }
    required init?(coder: NSCoder) { fatalError() }
    override var intrinsicContentSize: CGSize { CGSize(width: 20, height: 20) }
    override func layoutSubviews() {
        super.layoutSubviews()
        let b = bounds, pos = type.split(separator: "-").dropFirst().first.map(String.init) ?? ""
        inner.isHidden = pos != "around"; fill.isHidden = type == "image-full"
        switch pos {
        case "top": fill.frame = CGRect(x: 0, y: 0, width: b.width, height: b.height / 2)
        case "bottom": fill.frame = CGRect(x: 0, y: b.height / 2, width: b.width, height: b.height / 2)
        case "left": fill.frame = CGRect(x: 0, y: 0, width: b.width / 2, height: b.height)
        case "right": fill.frame = CGRect(x: b.width / 2, y: 0, width: b.width / 2, height: b.height)
        default: fill.frame = b
        }
        inner.frame = b.insetBy(dx: 4, dy: 4)
    }
    private func update() {
        let full = type == "image-full"
        layer.borderColor = (active ? UIColor.white : full ? ABAIUI.iconOffFull : ABAIUI.iconOff).cgColor
        fill.backgroundColor = active ? .white : ABAIUI.iconOff
        // 網頁 transition-all：放大、陰影帶 150ms 動畫
        UIView.animate(withDuration: 0.15) {
            self.transform = self.active ? CGAffineTransform(scaleX: 1.1, y: 1.1) : .identity
            self.layer.shadowOpacity = self.active ? 0.25 : 0
        }
    }
}

/// 「版面」分頁
final class ABAICollageSettingPanel: UIView {
    /// 排版按鈕順序跟網頁一樣
    static let layouts = ["image-full", "mask-right", "mask-left", "mask-bottom", "mask-top", "mask-around"]
    var onLayout: ((String) -> Void)?
    /// 佔比：開始拖（記一步復原）、拖動中（回傳新的文字）、放手
    var onOccupancyBegin: (() -> Void)?, onOccupancy: ((Double) -> String)?, onOccupancyEnd: (() -> Void)?
    private var icons: [ABAILayoutIcon] = []
    private let occBox = UIView(), occValue = UILabel(), occSlider = ABAIPremiumSlider()
    var onMaskColor: (() -> Void)?, onMaskUpload: (() -> Void)?, onMaskReset: (() -> Void)?, onReplace: (() -> Void)?
    private let replaceRow = UIView()
    private var customMask = false
    /// 比例（右上，網頁 data-photo-ratio-control）：按鈕依共用核心 ratioButtons
    var onRatio: ((String, String) -> Void)?
    private let ratioBox = UIView(), ratioGrid = UIStackView()
    private var ratioButtons: [UIButton] = []
    let texture = ABAITextureBox()
    private var textureCollapse: NSLayoutConstraint!
    private let maskRow = UIView(), maskLabel = UILabel(), maskSwatch = UIButton(type: .custom), maskUpload = UIButton(type: .custom)

    init() {
        super.init(frame: .zero)
        let title = ABAIUI.sectionLabel("排版")
        let field = UIView()
        field.backgroundColor = ABAIUI.fieldBG; field.layer.borderColor = ABAIUI.fieldBorder.cgColor; field.layer.borderWidth = 1; field.layer.cornerRadius = 6
        let row = UIStackView(); row.axis = .horizontal; row.distribution = .equalSpacing; row.alignment = .center
        for t in Self.layouts {
            let b = UIButton(type: .custom)
            b.accessibilityLabel = t == "image-full" ? "滿版" : "遮罩排版 \(t)"
            let icon = ABAILayoutIcon(type: t); icons.append(icon)
            icon.translatesAutoresizingMaskIntoConstraints = false
            b.addSubview(icon)
            NSLayoutConstraint.activate([icon.widthAnchor.constraint(equalToConstant: 20), icon.heightAnchor.constraint(equalToConstant: 20),
                                         icon.centerXAnchor.constraint(equalTo: b.centerXAnchor), icon.centerYAnchor.constraint(equalTo: b.centerYAnchor),
                                         b.widthAnchor.constraint(equalToConstant: 28), b.heightAnchor.constraint(equalToConstant: 34)])
            b.addAction(UIAction { [weak self] _ in self?.onLayout?(t) }, for: .touchUpInside)
            row.addArrangedSubview(b)
        }
        // 佔比：小標＋右邊白色數值（網頁 data-creative-occupancy），下面一條滑桿（高 36、左右 4）
        let occTitle = ABAIUI.sectionLabel("佔比")
        occValue.font = UIFont.monospacedDigitSystemFont(ofSize: 10, weight: .bold); occValue.textColor = .white; occValue.textAlignment = .right
        occSlider.addAction(UIAction { [weak self] _ in self?.onOccupancyBegin?() }, for: .editingDidBegin)
        occSlider.addAction(UIAction { [weak self] _ in guard let self = self else { return }; self.occValue.text = self.onOccupancy?(self.occSlider.value.rounded()) ?? self.occValue.text }, for: .valueChanged)
        occSlider.addAction(UIAction { [weak self] _ in self?.onOccupancyEnd?() }, for: .editingDidEnd)
        // 遮罩顏色（滿版叫「遮罩顏色」，其他排版叫「自訂遮罩」，旁邊有「上傳」—— 上傳自訂遮罩圖之後做，先半透明不能按）
        maskRow.backgroundColor = ABAIUI.fieldBG; maskRow.layer.borderColor = ABAIUI.fieldBorder.cgColor; maskRow.layer.borderWidth = 1; maskRow.layer.cornerRadius = 6
        maskLabel.font = UIFont.systemFont(ofSize: 10, weight: .bold); maskLabel.textColor = ABAIUI.label
        maskSwatch.layer.cornerRadius = 4; maskSwatch.layer.borderWidth = 1; maskSwatch.layer.borderColor = UIColor.white.withAlphaComponent(0.1).cgColor
        maskSwatch.accessibilityLabel = "遮罩顏色"
        maskSwatch.addAction(UIAction { [weak self] _ in guard let self = self else { return }; if self.customMask { self.onMaskReset?() } else { self.onMaskColor?() } }, for: .touchUpInside)
        maskUpload.setAttributedTitle(NSAttributedString(string: "上傳", attributes: [.font: UIFont.systemFont(ofSize: 9, weight: .bold), .foregroundColor: UIColor.black, .kern: 0.5]), for: .normal)
        maskUpload.backgroundColor = .white; maskUpload.layer.cornerRadius = 4
        maskUpload.accessibilityLabel = "上傳遮罩圖片"
        maskUpload.addAction(UIAction { [weak self] _ in self?.onMaskUpload?() }, for: .touchUpInside)
        maskUpload.contentEdgeInsets = UIEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
        [maskLabel, maskSwatch, maskUpload].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; maskRow.addSubview($0) }
        // 比例：小標「比例」（網頁沒有 uppercase）＋高 36 的五格（底 #111、框 #222、內距 4、圓角 6、格距 4）
        let ratioTitle = UILabel()
        ratioTitle.attributedText = NSAttributedString(string: "比例", attributes: [.font: UIFont.systemFont(ofSize: 10, weight: .bold), .foregroundColor: ABAIUI.label, .kern: 1.0])
        ratioBox.backgroundColor = ABAIUI.fieldBG; ratioBox.layer.borderColor = ABAIUI.fieldBorder.cgColor; ratioBox.layer.borderWidth = 1; ratioBox.layer.cornerRadius = 6
        ratioGrid.axis = .horizontal; ratioGrid.spacing = 4; ratioGrid.distribution = .fillEqually
        ratioGrid.translatesAutoresizingMaskIntoConstraints = false; ratioBox.addSubview(ratioGrid)
        [ratioTitle, ratioBox].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        NSLayoutConstraint.activate([
            ratioTitle.topAnchor.constraint(equalTo: topAnchor), ratioTitle.leadingAnchor.constraint(equalTo: ratioBox.leadingAnchor),
            ratioBox.topAnchor.constraint(equalTo: ratioTitle.bottomAnchor, constant: 8), ratioBox.trailingAnchor.constraint(equalTo: trailingAnchor),
            ratioBox.widthAnchor.constraint(equalTo: widthAnchor, multiplier: 0.5, constant: -6), ratioBox.heightAnchor.constraint(equalToConstant: 36),
            ratioGrid.topAnchor.constraint(equalTo: ratioBox.topAnchor, constant: 4), ratioGrid.bottomAnchor.constraint(equalTo: ratioBox.bottomAnchor, constant: -4),
            ratioGrid.leadingAnchor.constraint(equalTo: ratioBox.leadingAnchor, constant: 4), ratioGrid.trailingAnchor.constraint(equalTo: ratioBox.trailingAnchor, constant: -4),
        ])
        // 更換圖片（左格，網頁 h-[47px]：小標＋白色「上傳」）
        replaceRow.backgroundColor = ABAIUI.fieldBG; replaceRow.layer.borderColor = ABAIUI.fieldBorder.cgColor; replaceRow.layer.borderWidth = 1; replaceRow.layer.cornerRadius = 6
        let replaceLabel = UILabel(); replaceLabel.text = "更換圖片"; replaceLabel.font = UIFont.systemFont(ofSize: 10, weight: .bold); replaceLabel.textColor = ABAIUI.label
        let replaceButton = UIButton(type: .custom)
        replaceButton.setAttributedTitle(NSAttributedString(string: "上傳", attributes: [.font: UIFont.systemFont(ofSize: 9, weight: .bold), .foregroundColor: UIColor.black, .kern: 0.5]), for: .normal)
        replaceButton.backgroundColor = .white; replaceButton.layer.cornerRadius = 4; replaceButton.contentEdgeInsets = UIEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
        replaceButton.accessibilityLabel = "更換圖片"
        replaceButton.addAction(UIAction { [weak self] _ in self?.onReplace?() }, for: .touchUpInside)
        [replaceLabel, replaceButton].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; replaceRow.addSubview($0) }
        NSLayoutConstraint.activate([
            replaceLabel.leadingAnchor.constraint(equalTo: replaceRow.leadingAnchor, constant: 10), replaceLabel.centerYAnchor.constraint(equalTo: replaceRow.centerYAnchor),
            replaceButton.trailingAnchor.constraint(equalTo: replaceRow.trailingAnchor, constant: -10), replaceButton.centerYAnchor.constraint(equalTo: replaceRow.centerYAnchor),
            replaceButton.heightAnchor.constraint(equalToConstant: 24),
        ])
        [title, field, occBox, maskRow, texture, replaceRow].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        textureCollapse = texture.heightAnchor.constraint(equalToConstant: 0)
        [occTitle, occValue, occSlider].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; occBox.addSubview($0) }
        row.translatesAutoresizingMaskIntoConstraints = false; field.addSubview(row)
        NSLayoutConstraint.activate([
            title.topAnchor.constraint(equalTo: topAnchor), title.leadingAnchor.constraint(equalTo: leadingAnchor),
            field.topAnchor.constraint(equalTo: title.bottomAnchor, constant: 8), field.leadingAnchor.constraint(equalTo: leadingAnchor),
            field.widthAnchor.constraint(equalTo: widthAnchor, multiplier: 0.5, constant: -6), field.heightAnchor.constraint(equalToConstant: 36),
            row.leadingAnchor.constraint(equalTo: field.leadingAnchor, constant: 6), row.trailingAnchor.constraint(equalTo: field.trailingAnchor, constant: -6),
            row.centerYAnchor.constraint(equalTo: field.centerYAnchor),
            // 網頁 space-y-4：區塊之間 16
            occBox.topAnchor.constraint(equalTo: field.bottomAnchor, constant: 16), occBox.leadingAnchor.constraint(equalTo: leadingAnchor),
            occBox.trailingAnchor.constraint(equalTo: trailingAnchor),
            // 網頁 !mt-3：12
            replaceRow.topAnchor.constraint(equalTo: occBox.bottomAnchor, constant: 12), replaceRow.leadingAnchor.constraint(equalTo: leadingAnchor),
            replaceRow.widthAnchor.constraint(equalTo: widthAnchor, multiplier: 0.5, constant: -6), replaceRow.heightAnchor.constraint(equalToConstant: 47),
            maskRow.topAnchor.constraint(equalTo: occBox.bottomAnchor, constant: 12), maskRow.trailingAnchor.constraint(equalTo: trailingAnchor),
            maskRow.widthAnchor.constraint(equalTo: widthAnchor, multiplier: 0.5, constant: -6), maskRow.heightAnchor.constraint(equalToConstant: 47),
            // 紋理整格在遮罩顏色下面（網頁 col-span-2 order-3）；藏起來時高度 0
            texture.topAnchor.constraint(equalTo: maskRow.bottomAnchor, constant: 12), texture.leadingAnchor.constraint(equalTo: leadingAnchor),
            texture.trailingAnchor.constraint(equalTo: trailingAnchor), texture.bottomAnchor.constraint(equalTo: bottomAnchor),
            maskLabel.leadingAnchor.constraint(equalTo: maskRow.leadingAnchor, constant: 10), maskLabel.centerYAnchor.constraint(equalTo: maskRow.centerYAnchor),
            maskSwatch.trailingAnchor.constraint(equalTo: maskRow.trailingAnchor, constant: -10), maskSwatch.centerYAnchor.constraint(equalTo: maskRow.centerYAnchor),
            maskSwatch.widthAnchor.constraint(equalToConstant: 28), maskSwatch.heightAnchor.constraint(equalToConstant: 24),
            maskUpload.trailingAnchor.constraint(equalTo: maskSwatch.leadingAnchor, constant: -6), maskUpload.centerYAnchor.constraint(equalTo: maskRow.centerYAnchor),
            maskUpload.heightAnchor.constraint(equalToConstant: 24),
            occTitle.topAnchor.constraint(equalTo: occBox.topAnchor), occTitle.leadingAnchor.constraint(equalTo: occBox.leadingAnchor),
            occValue.firstBaselineAnchor.constraint(equalTo: occTitle.firstBaselineAnchor), occValue.trailingAnchor.constraint(equalTo: occBox.trailingAnchor),
            occSlider.topAnchor.constraint(equalTo: occTitle.bottomAnchor, constant: 8 + 10), occSlider.heightAnchor.constraint(equalToConstant: 16),
            occSlider.leadingAnchor.constraint(equalTo: occBox.leadingAnchor, constant: 4), occSlider.trailingAnchor.constraint(equalTo: occBox.trailingAnchor, constant: -4),
            occSlider.bottomAnchor.constraint(equalTo: occBox.bottomAnchor, constant: -10),
        ])
    }
    required init?(coder: NSCoder) { fatalError() }
    /// 佔比：拖動中不從外面改（避免白點跳回去）；滿版時半透明、不能拖（網頁 opacity-35 pointer-events-none）
    /// buttons：共用核心 ratioButtons 的結果（label、portrait、landscape、active）
    func refreshRatio(_ buttons: [[String: Any]]) {
        if ratioButtons.count != buttons.count {
            ratioButtons.forEach { $0.removeFromSuperview() }; ratioButtons.removeAll()
            for b in buttons {
                let btn = UIButton(type: .custom); btn.layer.cornerRadius = 3
                let p = b["portrait"] as? String ?? "", l = b["landscape"] as? String ?? ""
                btn.addAction(UIAction { [weak self] _ in self?.onRatio?(p, l) }, for: .touchUpInside)
                ratioButtons.append(btn); ratioGrid.addArrangedSubview(btn)
            }
        }
        for (i, b) in buttons.enumerated() {
            let on = (b["active"] as? Bool) == true
            ratioButtons[i].backgroundColor = on ? .white : .clear
            ratioButtons[i].setAttributedTitle(NSAttributedString(string: b["label"] as? String ?? "", attributes: [
                .font: UIFont.monospacedDigitSystemFont(ofSize: 9, weight: .bold), .foregroundColor: on ? UIColor.black : ABAIUI.hex(0x777777)]), for: .normal)
        }
    }
    func refreshTexture(_ m: [String: Any]) {
        texture.apply(m)
        textureCollapse.isActive = texture.isHidden
    }
    func refreshMask(color: String, layout: String, custom: Bool = false) {
        // 有自訂遮罩圖：色塊換成「還原素色」（網頁 ReplayIcon）
        customMask = custom && layout != "image-full"
        maskSwatch.backgroundColor = customMask ? .clear : UIColor(hexString: color)
        maskSwatch.setImage(customMask ? UIImage(systemName: "arrow.counterclockwise", withConfiguration: UIImage.SymbolConfiguration(pointSize: 11, weight: .semibold)) : nil, for: .normal)
        maskSwatch.tintColor = .white
        maskSwatch.accessibilityLabel = customMask ? "還原素色" : "遮罩顏色"
        maskLabel.text = layout == "image-full" ? "遮罩顏色" : "自訂遮罩"
        maskUpload.isHidden = layout == "image-full"
    }
    func refreshOccupancy(value: Double, max: Double, label: String, disabled: Bool) {
        guard !occSlider.dragging else { return }
        occSlider.maximumValue = max; occSlider.value = value; occValue.text = label
        occBox.alpha = disabled ? 0.35 : 1; occBox.isUserInteractionEnabled = !disabled
    }
    func refresh(layout: String) { for i in icons { i.active = i.type == layout } }
}

/// 下方分頁列＋面板（網頁同樣五個分頁、同樣順序；還沒做好的分頁先灰掉，不會點了沒反應或閃退）
final class ABAICollageEditorPanel: UIView {
    static let tabs: [(id: String, title: String, symbol: String, ready: Bool)] = [
        ("setting", "版面", "crop", true), ("shape", "圖案", "star", true), ("add", "新增", "plus", false),
        ("objedit", "編輯", "slider.horizontal.3", false), ("motion", "動畫", "film", false)]
    let setting = ABAICollageSettingPanel()
    let pattern = ABAIPatternPanel()
    let picker = ABAIColorPicker(swatches: ABAIColorCoreJS.list("CREATIVE_MASK_COLORS"))
    private var tabButtons: [UIButton] = []
    private(set) var active = "setting"

    init() {
        super.init(frame: .zero)
        backgroundColor = ABAIUI.panelBG
        let bar = UIStackView(); bar.axis = .horizontal; bar.distribution = .fillEqually
        for t in Self.tabs {
            var c = UIButton.Configuration.plain()
            c.image = UIImage(systemName: t.symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .regular))
            c.title = t.title; c.imagePlacement = .top; c.imagePadding = 4
            c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = UIFont.systemFont(ofSize: 10, weight: .bold); return a }
            let b = UIButton(configuration: c)
            b.isEnabled = t.ready
            b.addAction(UIAction { [weak self] _ in self?.select(t.id) }, for: .touchUpInside)
            tabButtons.append(b); bar.addArrangedSubview(b)
        }
        picker.isHidden = true
        [setting, bar, picker, pattern].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        NSLayoutConstraint.activate([
            setting.topAnchor.constraint(equalTo: topAnchor, constant: 20), setting.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 20),
            setting.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -20),
            bar.topAnchor.constraint(equalTo: setting.bottomAnchor, constant: 20), bar.leadingAnchor.constraint(equalTo: leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: trailingAnchor), bar.heightAnchor.constraint(equalToConstant: 56),
            bar.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor),
            picker.topAnchor.constraint(equalTo: topAnchor, constant: 20), picker.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 20),
            picker.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -20),
            picker.bottomAnchor.constraint(lessThanOrEqualTo: bar.topAnchor, constant: -8),
            // 圖案分頁：左右貼齊（左邊那排直接貼邊，網頁 -ml-5），上下佔面板內容那一塊
            pattern.topAnchor.constraint(equalTo: topAnchor), pattern.leadingAnchor.constraint(equalTo: leadingAnchor),
            pattern.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -12), pattern.bottomAnchor.constraint(equalTo: bar.topAnchor),
        ])
        select("setting")
    }
    required init?(coder: NSCoder) { fatalError() }
    func select(_ id: String) {
        active = id
        for (i, t) in Self.tabs.enumerated() { tabButtons[i].tintColor = t.id == id ? .white : ABAIUI.tabOff }
        setting.isHidden = id != "setting" || !picker.isHidden
        pattern.isHidden = id != "shape" || !picker.isHidden
    }
    /// 取色：面板內容換成取色器（分頁列留著）；關掉回到原本的分頁
    func showPicker(_ color: String) { picker.setColor(color); picker.isHidden = false; setting.isHidden = true; pattern.isHidden = true }
    func hidePicker() { picker.isHidden = true; select(active) }
}

/// 全 App 滑桿的鈕：19×15 的白色膠囊。
/// 一般滑桿按著時一樣是實心白，只放大到 1.3 倍；
/// 兩個拼圖的「循環間隔」（clear）按著時變成 1.55 倍的液態玻璃（系統的折射材質，看得到底下的線彎曲）。
/// 動作照 iOS 27 系統滑桿逐格量出來的做：放大時衝過頭再彈回來；加速時橫向拉長、壓扁，停下來反過來縮窄長高、晃一下才穩住（那種果凍感）。
/// 系統那顆只認真的手指、不能借來用，所以彈性自己算，材質用公開的 UIGlassEffect。
final class ABAISliderKnob: UIView {
    /// 白點的大小：兩個拼圖的「循環間隔」是 19×15 的膠囊；其他全部是直徑 13.5 的正圓（面積跟以前 15.2×12 一樣大，跟 styles.css 的 --thumb-w 一樣）
    static let loop: CGFloat = 19, plain: CGFloat = 13.5
    /// 正圓的：按住、放手、拖動都只等比放大縮小，不拉長
    private var round = true
    private static let unit: CGFloat = 0.62, grown: CGFloat = 0.15
    private let face = UIView()
    private var link: CADisplayLink?, clock = 0.0, lastX: CGFloat?
    private var lift = 0.0, liftV = 0.0, stretch = 0.0, stretchV = 0.0, speed = 0.0, push = 0.0
    /// 放手、彈完、變回白色之後叫一次
    var onRest: (() -> Void)?
    #if DEBUG
    static var qa: [String: Double] = [:]
    static func qaReset() { qa = [:] }
    private func note() {
        for (k, v) in ["lift": lift, "wide": stretch, "narrow": -stretch] { Self.qa[k] = max(Self.qa[k] ?? 0, v) }
        Self.qa["frames", default: 0] += 1; Self.qa["alpha"] = min(Self.qa["alpha"] ?? 1, Double(face.alpha))
    }
    #endif
    init(width w: CGFloat = plain) {
        super.init(frame: .zero)
        isUserInteractionEnabled = false; size(w)
        face.backgroundColor = .white
        face.layer.shadowColor = UIColor.black.cgColor; face.layer.shadowOpacity = 0.22; face.layer.shadowRadius = 1; face.layer.shadowOffset = CGSize(width: 0, height: 0.5)
        addSubview(face)
    }
    required init?(coder: NSCoder) { fatalError() }
    deinit { link?.invalidate() }

    func size(_ w: CGFloat) {
        round = w < 17; let h = round ? w : w * 15 / 19; face.layer.cornerCurve = round ? .circular : .continuous; bounds = CGRect(x: 0, y: 0, width: w, height: h); face.frame = bounds; face.layer.cornerRadius = h / 2
    }
    var held = false { didSet { guard held != oldValue else { return }; start() } }
    var resting: Bool { link == nil }

    private final class Beat { weak var knob: ABAISliderKnob?; init(_ k: ABAISliderKnob) { knob = k }; @objc func tick(_ l: CADisplayLink) { if let k = knob { k.step() } else { l.invalidate() } } }
    private func start() {
        guard link == nil else { return }
        clock = CACurrentMediaTime(); lastX = nil; speed = 0; push = 0
        let l = CADisplayLink(target: Beat(self), selector: #selector(Beat.tick(_:)))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120); l.add(to: .main, forMode: .common); link = l
    }
    override func willMove(toWindow w: UIWindow?) { super.willMove(toWindow: w); if w == nil { settle() } }
    /// 馬上回到沒按的樣子
    private func settle() {
        link?.invalidate(); link = nil; lift = 0; liftV = 0; stretch = 0; stretchV = 0; speed = 0; push = 0; lastX = nil
        draw(); let done = onRest; onRest = nil; done?()
    }
    private func step() {
        let now = CACurrentMediaTime(), dt = min(1.0 / 30, max(0.001, now - clock)); clock = now
        let x = center.x, v = Double(abs(x - (lastX ?? x)) / Self.unit) / dt; lastX = x
        let n = max(1, Int((dt / 0.002).rounded())), h = dt / Double(n), goal = held ? Double(Self.grown) : 0
        let w = held ? 26.0 : 16.0, z = held ? 0.57 : 0.78
        for _ in 0..<n {
            liftV += (w * w * (goal - lift) - 2 * z * w * liftV) * h; lift += liftV * h
            speed += (v - speed) * (1 - exp(-h / 0.068))
            let p = 0.352 * speed / (speed + 1477)
            stretchV += 18.8 * (p - push) - (124.3 * stretch + 9.53 * stretchV) * h; push = p; stretch += stretchV * h
        }
        if round { stretch = 0; stretchV = 0 }
        stretch = min(0.2, max(-0.2, stretch))
        #if DEBUG
        note()
        #endif
        if !held, abs(lift) < 0.004, abs(liftV) < 0.05, abs(stretch) < 0.004, abs(stretchV) < 0.05 { settle() } else { draw() }
    }
    private func draw() {
        let k = 1 + lift
        transform = lift == 0 && stretch == 0 ? .identity : CGAffineTransform(scaleX: k * (1 + stretch), y: k * (1 - stretch))
    }
    /// 線從 x0 到 x1（鈕的邊剛好貼著線的兩頭）。t＝0…1
    func place(_ t: CGFloat, _ x0: CGFloat, _ x1: CGFloat, _ y: CGFloat) { center = CGPoint(x: x0 + bounds.width / 2 + t * max(0, x1 - x0 - bounds.width), y: y) }
    func fraction(_ x: CGFloat, _ x0: CGFloat, _ x1: CGFloat) -> Double { min(1, max(0, Double((x - x0 - bounds.width / 2) / max(1, x1 - x0 - bounds.width)))) }
}

/// 一般滑桿。線 2 點深灰、兩頭各留 7（跟以前同一條）。觸控範圍比外觀大，跟網頁 .slider-wrap 一樣好抓。拖動中每一格送 valueChanged，放手送 editingDidEnd
final class ABAIPremiumSlider: UIControl {
    var minimumValue: Double = 0, maximumValue: Double = 100
    var value: Double = 0 { didSet { setNeedsLayout() } }
    private let track = UIView(), thumb = ABAISliderKnob()
    private(set) var dragging = false { didSet { thumb.held = dragging } }
    override init(frame: CGRect) {
        super.init(frame: frame)
        track.backgroundColor = ABAIUI.iconOff; track.layer.cornerRadius = 1; track.isUserInteractionEnabled = false; addSubview(track)
        addSubview(thumb)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var intrinsicContentSize: CGSize { CGSize(width: UIView.noIntrinsicMetric, height: 16) }
    private func part(_ v: Double) -> CGFloat { CGFloat(min(1, max(0, (v - minimumValue) / max(1e-9, maximumValue - minimumValue)))) }
    override func layoutSubviews() {
        super.layoutSubviews()
        let b = bounds, x0: CGFloat = 7, x1 = max(x0, b.width - 7), h: CGFloat = 2, t = part(value)
        track.frame = CGRect(x: x0, y: b.midY - h / 2, width: x1 - x0, height: h)
        thumb.place(t, x0, x1, b.midY)
    }
    override func point(inside p: CGPoint, with e: UIEvent?) -> Bool { bounds.insetBy(dx: -7, dy: -14).contains(p) }
    private func valueAt(_ p: CGPoint) -> Double { minimumValue + thumb.fraction(p.x, 7, bounds.width - 7) * (maximumValue - minimumValue) }
    override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
        dragging = true; sendActions(for: .editingDidBegin)
        value = valueAt(touch.location(in: self)); sendActions(for: .valueChanged); return true
    }
    override func continueTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
        value = valueAt(touch.location(in: self)); sendActions(for: .valueChanged); return true
    }
    override func endTracking(_ touch: UITouch?, with event: UIEvent?) { dragging = false; sendActions(for: .editingDidEnd) }
    override func cancelTracking(with event: UIEvent?) { dragging = false; sendActions(for: .editingDidEnd) }
}

/// 跨頁拼圖動畫頁的「循環間隔」：線照系統滑桿縮到 0.62 的樣子（走過的地方變白），鈕是 19×15，按著只放大一點、一直是白的。
/// 跟系統滑桿一樣：從鈕上開始拖、不會跳值，拖到頭尾輕輕震一下
final class ABAILoopSlider: UIControl {
    var minimumValue: Double = 0, maximumValue: Double = 100
    var value: Double = 0 { didSet { if value != oldValue { setNeedsLayout() } } }
    private let track = UIView(), fill = UIView(), thumb = ABAISliderKnob(width: ABAISliderKnob.loop)
    private var from = (x: CGFloat(0), t: CGFloat(0)), tap: UIImpactFeedbackGenerator?
    private static let line: CGFloat = 11.0 / 3
    override init(frame: CGRect) {
        super.init(frame: frame)
        track.backgroundColor = UIColor(white: 1, alpha: 0.2); fill.backgroundColor = .white
        for v in [track, fill] { v.layer.cornerRadius = Self.line / 2; v.isUserInteractionEnabled = false; addSubview(v) }
        addSubview(thumb)
        isAccessibilityElement = true; accessibilityTraits = .adjustable
    }
    required init?(coder: NSCoder) { fatalError() }
    #if DEBUG
    func qaHold(_ t: Double, _ done: @escaping ([String: Any]) -> Void) {
        let old = value; thumb.held = true; var i = 0
        Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { [weak self] m in
            guard let self = self else { m.invalidate(); return }; i += 1
            if i <= 24 { self.value = old + (self.minimumValue + t * (self.maximumValue - self.minimumValue) - old) * Double(i) / 24; self.layoutIfNeeded(); return }
            guard i > 60 else { return }; m.invalidate()
            let o: [String: Any] = ["found": true, "fill": self.fill.frame.maxX, "knob": self.thumb.center.x, "line": self.track.frame.height, "w": self.thumb.bounds.width]
            self.thumb.held = false; self.value = old; done(o)
        }
    }
    #endif
    private var part: CGFloat { CGFloat(min(1, max(0, (value - minimumValue) / max(1e-9, maximumValue - minimumValue)))) }
    override func layoutSubviews() {
        super.layoutSubviews()
        let y = bounds.midY - Self.line / 2
        track.frame = CGRect(x: 0, y: y, width: bounds.width, height: Self.line)
        thumb.place(part, 0, bounds.width, bounds.midY)
        fill.frame = CGRect(x: 0, y: y, width: thumb.center.x, height: Self.line)
    }
    override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
        let x = touch.location(in: self).x
        guard abs(x - thumb.center.x) <= 26 else { return false }
        from = (x, part); tap = UIImpactFeedbackGenerator(style: .light); tap?.prepare(); thumb.held = true; return true
    }
    override func continueTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
        let was = part, t = min(1, max(0, from.t + (touch.location(in: self).x - from.x) / max(1, bounds.width - thumb.bounds.width)))
        guard t != was else { return true }
        value = minimumValue + Double(t) * (maximumValue - minimumValue)
        if t == 0 || t == 1 { tap?.impactOccurred(); tap?.prepare() }
        sendActions(for: .valueChanged); return true
    }
    private func finish() { thumb.held = false; tap = nil; sendActions(for: .editingDidEnd) }
    override func endTracking(_ touch: UITouch?, with event: UIEvent?) { finish() }
    override func cancelTracking(with event: UIEvent?) { finish() }
    private func nudge(_ d: Double) { value = min(maximumValue, max(minimumValue, value + d * (maximumValue - minimumValue) / 10)); sendActions(for: .valueChanged); sendActions(for: .editingDidEnd) }
    override func accessibilityIncrement() { nudge(1) }
    override func accessibilityDecrement() { nudge(-1) }
}

/// 網頁的分段選擇（底 #0a0a0a、框 #222、內距 2、圓角 4；按鈕高 24、10px 粗體；選中底 #333 白字，其他 #555）
final class ABAISegmented: UIView {
    var onSelect: ((String) -> Void)?
    private let stack = UIStackView()
    private var items: [(id: String, button: UIButton)] = []
    init(fill: Bool) {
        super.init(frame: .zero)
        backgroundColor = ABAIUI.hex(0x0A0A0A); layer.borderColor = ABAIUI.fieldBorder.cgColor; layer.borderWidth = 1; layer.cornerRadius = 4
        stack.axis = .horizontal; stack.distribution = fill ? .fillEqually : .fill
        stack.translatesAutoresizingMaskIntoConstraints = false; addSubview(stack)
        NSLayoutConstraint.activate([stack.topAnchor.constraint(equalTo: topAnchor, constant: 2), stack.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -2),
                                     stack.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 2), stack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -2),
                                     stack.heightAnchor.constraint(equalToConstant: 24)])
    }
    required init?(coder: NSCoder) { fatalError() }
    func set(_ options: [(id: String, label: String)], active: String) {
        if items.map({ $0.id }) != options.map({ $0.id }) {
            items.forEach { $0.button.removeFromSuperview() }; items.removeAll()
            for o in options {
                let b = UIButton(type: .custom); b.layer.cornerRadius = 2
                b.contentEdgeInsets = UIEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
                b.addAction(UIAction { [weak self] _ in self?.onSelect?(o.id) }, for: .touchUpInside)
                items.append((o.id, b)); stack.addArrangedSubview(b)
            }
        }
        for (i, o) in options.enumerated() {
            let on = o.id == active, b = items[i].button
            b.setAttributedTitle(NSAttributedString(string: o.label, attributes: [.font: UIFont.systemFont(ofSize: 10, weight: .bold), .foregroundColor: on ? UIColor.white : ABAIUI.tabOff]), for: .normal)
            b.backgroundColor = on ? ABAIUI.iconOff : .clear
        }
    }
}

/// 網頁 CompactSlider：小標＋右邊白色數值，下面一條 premium 滑桿
final class ABAICompactSlider: UIView {
    let key: String
    let slider = ABAIPremiumSlider()
    private let valueLabel = UILabel()
    var onBegin: (() -> Void)?, onChange: ((Double) -> Void)?, onEnd: (() -> Void)?
    init(key: String, label: String) {
        self.key = key
        super.init(frame: .zero)
        let t = ABAIUI.sectionLabel(label)
        valueLabel.font = UIFont.monospacedDigitSystemFont(ofSize: 10, weight: .bold); valueLabel.textColor = .white; valueLabel.textAlignment = .right
        slider.addAction(UIAction { [weak self] _ in self?.onBegin?() }, for: .editingDidBegin)
        slider.addAction(UIAction { [weak self] _ in guard let self = self else { return }; self.valueLabel.text = "\(Int(self.slider.value.rounded()))"; self.onChange?(self.slider.value) }, for: .valueChanged)
        slider.addAction(UIAction { [weak self] _ in self?.onEnd?() }, for: .editingDidEnd)
        [t, valueLabel, slider].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        NSLayoutConstraint.activate([
            t.topAnchor.constraint(equalTo: topAnchor), t.leadingAnchor.constraint(equalTo: leadingAnchor),
            valueLabel.firstBaselineAnchor.constraint(equalTo: t.firstBaselineAnchor), valueLabel.trailingAnchor.constraint(equalTo: trailingAnchor),
            slider.topAnchor.constraint(equalTo: t.bottomAnchor, constant: 8), slider.heightAnchor.constraint(equalToConstant: 16),
            slider.leadingAnchor.constraint(equalTo: leadingAnchor), slider.trailingAnchor.constraint(equalTo: trailingAnchor),
            slider.bottomAnchor.constraint(equalTo: bottomAnchor),
        ])
    }
    required init?(coder: NSCoder) { fatalError() }
    func set(value: Double, min: Double, max: Double) {
        guard !slider.dragging else { return }
        slider.minimumValue = min; slider.maximumValue = max; slider.value = value; valueLabel.text = "\(Int(value.rounded()))"
    }
}

/// 遮罩紋理那一格（網頁 data-creative-texture）：上排「紋理」＋種類＋顏色；下排滑桿／方向。內容照共用核心 textureModel
final class ABAITextureBox: UIView {
    var onType: ((String) -> Void)?, onColor: ((String, String) -> Void)?, onDirection: ((String) -> Void)?
    var onSliderBegin: (() -> Void)?, onSlider: ((String, Double) -> Void)?, onSliderEnd: (() -> Void)?
    private let kinds = ABAISegmented(fill: false), colorRow = UIStackView(), lower = UIView(), grid = UIStackView()
    private var structure = ""
    private var sliders: [ABAICompactSlider] = []
    private let dirs = ABAISegmented(fill: true)
    private var lowerHeight: NSLayoutConstraint!

    init() {
        super.init(frame: .zero)
        backgroundColor = ABAIUI.fieldBG; layer.borderColor = ABAIUI.fieldBorder.cgColor; layer.borderWidth = 1; layer.cornerRadius = 6; clipsToBounds = true
        let title = UILabel(); title.text = "紋理"; title.font = UIFont.systemFont(ofSize: 10, weight: .bold); title.textColor = ABAIUI.label
        let scroll = UIScrollView(); scroll.showsHorizontalScrollIndicator = false
        kinds.onSelect = { [weak self] in self?.onType?($0) }
        dirs.onSelect = { [weak self] in self?.onDirection?($0) }
        colorRow.axis = .horizontal; colorRow.spacing = 4
        let top = UIView()
        [title, scroll, colorRow].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; top.addSubview($0) }
        kinds.translatesAutoresizingMaskIntoConstraints = false; scroll.addSubview(kinds)
        let sep = UIView(); sep.backgroundColor = ABAIUI.hex(0x1C1C1C)
        grid.axis = .vertical; grid.spacing = 16
        [sep, grid].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; lower.addSubview($0) }
        [top, lower].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        lowerHeight = lower.heightAnchor.constraint(equalToConstant: 0)
        NSLayoutConstraint.activate([
            top.topAnchor.constraint(equalTo: topAnchor), top.leadingAnchor.constraint(equalTo: leadingAnchor), top.trailingAnchor.constraint(equalTo: trailingAnchor),
            top.heightAnchor.constraint(equalToConstant: 47),
            title.leadingAnchor.constraint(equalTo: top.leadingAnchor, constant: 12), title.centerYAnchor.constraint(equalTo: top.centerYAnchor),
            colorRow.trailingAnchor.constraint(equalTo: top.trailingAnchor, constant: -12), colorRow.centerYAnchor.constraint(equalTo: top.centerYAnchor),
            scroll.leadingAnchor.constraint(equalTo: title.trailingAnchor, constant: 8), scroll.trailingAnchor.constraint(equalTo: colorRow.leadingAnchor, constant: -8),
            scroll.centerYAnchor.constraint(equalTo: top.centerYAnchor), scroll.heightAnchor.constraint(equalToConstant: 30),
            kinds.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor), kinds.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            kinds.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor), kinds.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
            kinds.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor),
            lower.topAnchor.constraint(equalTo: top.bottomAnchor), lower.leadingAnchor.constraint(equalTo: leadingAnchor), lower.trailingAnchor.constraint(equalTo: trailingAnchor),
            lower.bottomAnchor.constraint(equalTo: bottomAnchor),
            sep.topAnchor.constraint(equalTo: lower.topAnchor), sep.leadingAnchor.constraint(equalTo: lower.leadingAnchor), sep.trailingAnchor.constraint(equalTo: lower.trailingAnchor),
            sep.heightAnchor.constraint(equalToConstant: 1),
            // 網頁 px-3 pt-2 pb-3
            grid.topAnchor.constraint(equalTo: sep.bottomAnchor, constant: 8), grid.leadingAnchor.constraint(equalTo: lower.leadingAnchor, constant: 12),
            grid.trailingAnchor.constraint(equalTo: lower.trailingAnchor, constant: -12), grid.bottomAnchor.constraint(equalTo: lower.bottomAnchor, constant: -12),
        ])
    }
    required init?(coder: NSCoder) { fatalError() }

    /// model：共用核心 textureModel 的結果
    func apply(_ m: [String: Any]) {
        isHidden = (m["hidden"] as? Bool) ?? false
        let type = m["type"] as? String ?? "none"
        let opts = (m["options"] as? [[String: Any]] ?? []).map { (id: $0["id"] as? String ?? "", label: $0["label"] as? String ?? "") }
        kinds.set(opts, active: type)
        // 顏色格常駐（條紋類兩塊 24×24、其他一塊 32×24；圓角 4、框 白 10%）
        let colors = m["colors"] as? [[String: Any]] ?? []
        colorRow.arrangedSubviews.forEach { $0.removeFromSuperview() }
        for c in colors {
            let key = c["key"] as? String ?? "", hex = c["color"] as? String ?? "#FFFFFF"
            let b = UIButton(type: .custom); b.backgroundColor = UIColor(hexString: hex); b.layer.cornerRadius = 4
            b.layer.borderWidth = 1; b.layer.borderColor = UIColor.white.withAlphaComponent(0.1).cgColor
            b.accessibilityLabel = c["title"] as? String
            b.widthAnchor.constraint(equalToConstant: colors.count > 1 ? 24 : 32).isActive = true; b.heightAnchor.constraint(equalToConstant: 24).isActive = true
            b.addAction(UIAction { [weak self] _ in self?.onColor?(key, hex) }, for: .touchUpInside)
            colorRow.addArrangedSubview(b)
        }
        // 下排：結構變了才重排（拖動中不重建，白點不會跳）
        let sl = m["sliders"] as? [[String: Any]] ?? []
        let dirList = m["directions"] as? [[String: Any]]
        let sig = sl.map { $0["key"] as? String ?? "" }.joined(separator: ",") + (dirList == nil ? "" : "|dir")
        if sig != structure {
            structure = sig
            grid.arrangedSubviews.forEach { $0.removeFromSuperview() }; sliders.removeAll()
            var row: UIStackView?
            func addHalf(_ v: UIView) {
                if row == nil || row!.arrangedSubviews.count == 2 {
                    let r = UIStackView(); r.axis = .horizontal; r.spacing = 28; r.distribution = .fillEqually; r.alignment = .bottom
                    grid.addArrangedSubview(r); row = r
                }
                row!.addArrangedSubview(v)
            }
            for s in sl {
                let k = s["key"] as? String ?? ""
                let c = ABAICompactSlider(key: k, label: s["label"] as? String ?? "")
                c.onBegin = { [weak self] in self?.onSliderBegin?() }
                c.onChange = { [weak self] v in self?.onSlider?(k, v) }
                c.onEnd = { [weak self] in self?.onSliderEnd?() }
                sliders.append(c)
                if (s["full"] as? Bool) == true { row = nil; grid.addArrangedSubview(c) } else { addHalf(c) }
            }
            if dirList != nil {
                let box = UIView(), t = ABAIUI.sectionLabel("方向")
                [t, dirs].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; box.addSubview($0) }
                NSLayoutConstraint.activate([t.topAnchor.constraint(equalTo: box.topAnchor), t.leadingAnchor.constraint(equalTo: box.leadingAnchor),
                                             dirs.topAnchor.constraint(equalTo: t.bottomAnchor, constant: 8), dirs.leadingAnchor.constraint(equalTo: box.leadingAnchor),
                                             dirs.trailingAnchor.constraint(equalTo: box.trailingAnchor), dirs.bottomAnchor.constraint(equalTo: box.bottomAnchor)])
                addHalf(box)
            }
            lowerHeight.isActive = sl.isEmpty && dirList == nil
            lower.isHidden = sl.isEmpty && dirList == nil
        }
        for (i, s) in sl.enumerated() where i < sliders.count {
            sliders[i].set(value: (s["value"] as? NSNumber)?.doubleValue ?? 0, min: (s["min"] as? NSNumber)?.doubleValue ?? 0, max: (s["max"] as? NSNumber)?.doubleValue ?? 100)
        }
        if let d = dirList {
            dirs.set(d.map { (id: $0["id"] as? String ?? "", label: $0["label"] as? String ?? "") }, active: d.first { ($0["active"] as? Bool) == true }?["id"] as? String ?? "")
        }
    }
}

/// 「圖案」分頁（網頁 activeTab 'shape'）：左邊直排兩顆（圖案／參數），右邊內容；內容照共用核心 patternModel
final class ABAIPatternPanel: UIView, UITextFieldDelegate {
    var onPick: ((String) -> Void)?, onText: ((String) -> Void)?
    var onSliderBegin: (() -> Void)?, onSlider: ((String, Double) -> Void)?, onSliderEnd: (() -> Void)?
    var onGlowColor: ((String) -> Void)?, onLinkMode: ((String) -> Void)?, onLinkColor: ((String) -> Void)?
    private(set) var sub = "shape"
    private let shapeTab = UIButton(type: .custom), styleTab = UIButton(type: .custom)
    private let scroll = UIScrollView(), shapeView = UIView(), styleView = UIView()
    private let grid = UIStackView(), textField = UITextField()
    private var patternButtons: [(id: String, button: UIButton, icon: UIImageView)] = []
    private var sliders: [String: ABAICompactSlider] = [:]
    private let glowColor = UIButton(type: .custom), linkColor = UIButton(type: .custom), linkModes = ABAISegmented(fill: false)
    private var glowHex = "#FFFFFF", linkHex = "#FFFFFF"
    private var built = false

    /// 圖示：Mac 上用 WebKit 照網頁元件畫好的 PNG（PatternIcons/pat-<id>-on／off.png），跟網頁一模一樣
    static func icon(_ id: String, on: Bool) -> UIImage? {
        guard let url = Bundle.main.url(forResource: "pat-\(id)-\(on ? "on" : "off")", withExtension: "png", subdirectory: "PatternIcons"),
              let d = try? Data(contentsOf: url) else { return nil }
        return UIImage(data: d, scale: 3)
    }

    init() {
        super.init(frame: .zero)
        // 左邊直排：寬 44、右邊細線；選中白色、沒選中 #5a5a5a
        let strip = UIView(), line = UIView(), mid = UIView()
        line.backgroundColor = UIColor.white.withAlphaComponent(0.1); mid.backgroundColor = UIColor.white.withAlphaComponent(0.1)
        for (b, sym, id) in [(shapeTab, "star", "shape"), (styleTab, "slider.horizontal.3", "style")] {
            b.setImage(UIImage(systemName: sym, withConfiguration: UIImage.SymbolConfiguration(pointSize: 16)), for: .normal)
            b.accessibilityLabel = id == "shape" ? "圖案" : "參數"
            b.addAction(UIAction { [weak self] _ in self?.selectSub(id) }, for: .touchUpInside)
        }
        [shapeTab, styleTab, mid].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; strip.addSubview($0) }
        [strip, line, scroll].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        scroll.showsVerticalScrollIndicator = false
        [shapeView, styleView].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; scroll.addSubview($0) }
        NSLayoutConstraint.activate([
            strip.leadingAnchor.constraint(equalTo: leadingAnchor), strip.topAnchor.constraint(equalTo: topAnchor), strip.bottomAnchor.constraint(equalTo: bottomAnchor),
            strip.widthAnchor.constraint(equalToConstant: 44),
            shapeTab.topAnchor.constraint(equalTo: strip.topAnchor), shapeTab.leadingAnchor.constraint(equalTo: strip.leadingAnchor), shapeTab.trailingAnchor.constraint(equalTo: strip.trailingAnchor),
            mid.topAnchor.constraint(equalTo: shapeTab.bottomAnchor), mid.leadingAnchor.constraint(equalTo: strip.leadingAnchor), mid.trailingAnchor.constraint(equalTo: strip.trailingAnchor), mid.heightAnchor.constraint(equalToConstant: 1),
            styleTab.topAnchor.constraint(equalTo: mid.bottomAnchor), styleTab.leadingAnchor.constraint(equalTo: strip.leadingAnchor), styleTab.trailingAnchor.constraint(equalTo: strip.trailingAnchor),
            styleTab.bottomAnchor.constraint(equalTo: strip.bottomAnchor), styleTab.heightAnchor.constraint(equalTo: shapeTab.heightAnchor),
            line.leadingAnchor.constraint(equalTo: strip.trailingAnchor), line.topAnchor.constraint(equalTo: topAnchor), line.bottomAnchor.constraint(equalTo: bottomAnchor), line.widthAnchor.constraint(equalToConstant: 1),
            // 網頁 pl-3 pr-2 py-5
            scroll.leadingAnchor.constraint(equalTo: line.trailingAnchor, constant: 12), scroll.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8),
            scroll.topAnchor.constraint(equalTo: topAnchor), scroll.bottomAnchor.constraint(equalTo: bottomAnchor),
            shapeView.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 20), shapeView.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            shapeView.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor), shapeView.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
            styleView.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 20), styleView.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            styleView.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
        ])
        selectSub("shape")
    }
    required init?(coder: NSCoder) { fatalError() }

    private var contentBottom: NSLayoutConstraint?
    func selectSub(_ id: String) {
        sub = id
        shapeTab.tintColor = id == "shape" ? .white : ABAIUI.hex(0x5A5A5A); styleTab.tintColor = id == "style" ? .white : ABAIUI.hex(0x5A5A5A)
        shapeView.isHidden = id != "shape"; styleView.isHidden = id != "style"
        contentBottom?.isActive = false
        contentBottom = (id == "shape" ? shapeView : styleView).bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -20)
        contentBottom?.isActive = true
        scroll.setContentOffset(.zero, animated: false)
    }

    /// 第一次拿到內容時排版（圖案清單、滑桿清單來自共用核心）
    private func build(_ m: [String: Any]) {
        built = true
        // 圖案：一排 5 格、間距 8、高 44、圓角 8（網頁 grid-cols-5 gap-2 h-11 rounded-[8px]）
        let ids = m["patterns"] as? [String] ?? []
        grid.axis = .vertical; grid.spacing = 8
        var row: UIStackView?
        for id in ids {
            if row == nil || row!.arrangedSubviews.count == 5 {
                let r = UIStackView(); r.axis = .horizontal; r.spacing = 8; r.distribution = .fillEqually; grid.addArrangedSubview(r); row = r
            }
            let b = UIButton(type: .custom); b.layer.cornerRadius = 8; b.layer.borderWidth = 1; b.clipsToBounds = false
            b.accessibilityLabel = "圖案 \(id)"
            let iv = UIImageView(); iv.contentMode = .center; iv.translatesAutoresizingMaskIntoConstraints = false; iv.isUserInteractionEnabled = false
            b.addSubview(iv)
            NSLayoutConstraint.activate([iv.centerXAnchor.constraint(equalTo: b.centerXAnchor), iv.centerYAnchor.constraint(equalTo: b.centerYAnchor),
                                         iv.widthAnchor.constraint(equalToConstant: 44), iv.heightAnchor.constraint(equalToConstant: 44), b.heightAnchor.constraint(equalToConstant: 44)])
            b.addAction(UIAction { [weak self] _ in self?.onPick?(id) }, for: .touchUpInside)
            patternButtons.append((id, b, iv)); row!.addArrangedSubview(b)
        }
        // 補滿最後一排（等寬）
        while let r = row, r.arrangedSubviews.count < 5 { r.addArrangedSubview(UIView()) }
        // 自訂文字（選了「文字」才出現；網頁 maxLength 15、置中、#111 底）
        textField.backgroundColor = ABAIUI.fieldBG; textField.layer.cornerRadius = 8; textField.textAlignment = .center
        textField.font = UIFont.systemFont(ofSize: 14, weight: .bold); textField.textColor = .white
        textField.attributedPlaceholder = NSAttributedString(string: "輸入文字...", attributes: [.foregroundColor: ABAIUI.tabOff])
        textField.delegate = self; textField.returnKeyType = .done
        textField.addAction(UIAction { [weak self] _ in self?.onText?(self?.textField.text ?? "") }, for: .editingChanged)
        [grid, textField].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; shapeView.addSubview($0) }
        NSLayoutConstraint.activate([
            grid.topAnchor.constraint(equalTo: shapeView.topAnchor), grid.leadingAnchor.constraint(equalTo: shapeView.leadingAnchor), grid.trailingAnchor.constraint(equalTo: shapeView.trailingAnchor),
            textField.topAnchor.constraint(equalTo: grid.bottomAnchor, constant: 12), textField.leadingAnchor.constraint(equalTo: shapeView.leadingAnchor),
            textField.trailingAnchor.constraint(equalTo: shapeView.trailingAnchor), textField.heightAnchor.constraint(equalToConstant: 40),
            textField.bottomAnchor.constraint(equalTo: shapeView.bottomAnchor),
        ])
        // 參數：2×2 滑桿（左右 28、上下 24）＋發光＋連線
        let sl = m["sliders"] as? [[String: Any]] ?? []
        let rows = UIStackView(); rows.axis = .vertical; rows.spacing = 24
        var r2: UIStackView?
        for s in sl {
            let k = s["key"] as? String ?? ""
            let c = ABAICompactSlider(key: k, label: s["label"] as? String ?? "")
            c.onBegin = { [weak self] in self?.onSliderBegin?() }; c.onChange = { [weak self] v in self?.onSlider?(k, v) }; c.onEnd = { [weak self] in self?.onSliderEnd?() }
            sliders[k] = c
            if r2 == nil || r2!.arrangedSubviews.count == 2 { let r = UIStackView(); r.axis = .horizontal; r.spacing = 28; r.distribution = .fillEqually; rows.addArrangedSubview(r); r2 = r }
            r2!.addArrangedSubview(c)
        }
        let glow = ABAICompactSlider(key: "holeGlow", label: "發光")
        glow.onBegin = { [weak self] in self?.onSliderBegin?() }; glow.onChange = { [weak self] v in self?.onSlider?("holeGlow", v) }; glow.onEnd = { [weak self] in self?.onSliderEnd?() }
        sliders["holeGlow"] = glow
        for (b, title) in [(glowColor, "發光顏色"), (linkColor, "連線顏色")] {
            b.layer.cornerRadius = 4; b.layer.borderWidth = 1; b.layer.borderColor = UIColor.white.withAlphaComponent(0.1).cgColor; b.accessibilityLabel = title
            b.widthAnchor.constraint(equalToConstant: 32).isActive = true; b.heightAnchor.constraint(equalToConstant: 24).isActive = true
        }
        glowColor.addAction(UIAction { [weak self] _ in guard let self = self else { return }; self.onGlowColor?(self.glowHex) }, for: .touchUpInside)
        linkColor.addAction(UIAction { [weak self] _ in guard let self = self else { return }; self.onLinkColor?(self.linkHex) }, for: .touchUpInside)
        linkModes.onSelect = { [weak self] in self?.onLinkMode?($0) }
        let glowRow = UIStackView(arrangedSubviews: [glow, glowColor]); glowRow.axis = .horizontal; glowRow.spacing = 16; glowRow.alignment = .bottom
        let linkBox = UIView(); linkBox.backgroundColor = ABAIUI.fieldBG; linkBox.layer.borderColor = ABAIUI.fieldBorder.cgColor; linkBox.layer.borderWidth = 1; linkBox.layer.cornerRadius = 6
        let linkTitle = UILabel(); linkTitle.text = "連線"; linkTitle.font = UIFont.systemFont(ofSize: 10, weight: .bold); linkTitle.textColor = ABAIUI.label
        let linkRight = UIStackView(arrangedSubviews: [linkModes, linkColor]); linkRight.axis = .horizontal; linkRight.spacing = 8; linkRight.alignment = .center
        [linkTitle, linkRight].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; linkBox.addSubview($0) }
        [rows, glowRow, linkBox].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; styleView.addSubview($0) }
        NSLayoutConstraint.activate([
            rows.topAnchor.constraint(equalTo: styleView.topAnchor, constant: 4), rows.leadingAnchor.constraint(equalTo: styleView.leadingAnchor), rows.trailingAnchor.constraint(equalTo: styleView.trailingAnchor),
            glowRow.topAnchor.constraint(equalTo: rows.bottomAnchor, constant: 24), glowRow.leadingAnchor.constraint(equalTo: styleView.leadingAnchor), glowRow.trailingAnchor.constraint(equalTo: styleView.trailingAnchor),
            linkBox.topAnchor.constraint(equalTo: glowRow.bottomAnchor, constant: 24), linkBox.leadingAnchor.constraint(equalTo: styleView.leadingAnchor),
            linkBox.trailingAnchor.constraint(equalTo: styleView.trailingAnchor), linkBox.heightAnchor.constraint(equalToConstant: 47), linkBox.bottomAnchor.constraint(equalTo: styleView.bottomAnchor),
            linkTitle.leadingAnchor.constraint(equalTo: linkBox.leadingAnchor, constant: 12), linkTitle.centerYAnchor.constraint(equalTo: linkBox.centerYAnchor),
            linkRight.trailingAnchor.constraint(equalTo: linkBox.trailingAnchor, constant: -12), linkRight.centerYAnchor.constraint(equalTo: linkBox.centerYAnchor),
        ])
        selectSub(sub)
    }

    /// m：共用核心 patternModel 的結果
    func apply(_ m: [String: Any]) {
        if !built { build(m) }
        let type = m["type"] as? String ?? ""
        // 圖案按鈕：選中底 #222、白框、圖示白；沒選中框 #1a1a1a、圖示 #555
        for (id, b, iv) in patternButtons {
            let on = id == type
            b.backgroundColor = on ? ABAIUI.hex(0x222222) : .clear
            b.layer.borderColor = (on ? UIColor.white : ABAIUI.hex(0x1A1A1A)).cgColor
            b.layer.shadowColor = UIColor.white.cgColor; b.layer.shadowOpacity = on ? 0.1 : 0; b.layer.shadowRadius = 7.5; b.layer.shadowOffset = .zero
            iv.image = Self.icon(id, on: on)
        }
        textField.isHidden = (m["showText"] as? Bool) != true
        if !textField.isFirstResponder { textField.text = m["customText"] as? String }
        for s in m["sliders"] as? [[String: Any]] ?? [] {
            if let k = s["key"] as? String { sliders[k]?.set(value: (s["value"] as? NSNumber)?.doubleValue ?? 0, min: (s["min"] as? NSNumber)?.doubleValue ?? 0, max: (s["max"] as? NSNumber)?.doubleValue ?? 100) }
        }
        let glow = m["glow"] as? [String: Any] ?? [:], link = m["link"] as? [String: Any] ?? [:]
        sliders["holeGlow"]?.set(value: (glow["value"] as? NSNumber)?.doubleValue ?? 0, min: 0, max: 100)
        glowHex = glow["color"] as? String ?? "#FFFFFF"; glowColor.backgroundColor = UIColor(hexString: glowHex)
        linkHex = link["color"] as? String ?? "#FFFFFF"; linkColor.backgroundColor = UIColor(hexString: linkHex)
        let supported = (link["supported"] as? Bool) ?? true
        linkModes.set((link["modes"] as? [[String: Any]] ?? []).map { (id: $0["id"] as? String ?? "", label: $0["label"] as? String ?? "") }, active: link["mode"] as? String ?? "none")
        linkModes.isUserInteractionEnabled = supported; linkModes.alpha = supported ? 1 : 0.35
    }
    func textFieldShouldReturn(_ tf: UITextField) -> Bool { tf.resignFirstResponder(); return true }
}
