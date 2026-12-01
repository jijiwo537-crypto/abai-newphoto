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
    var onMaskColor: (() -> Void)?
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
        maskSwatch.addAction(UIAction { [weak self] _ in self?.onMaskColor?() }, for: .touchUpInside)
        maskUpload.setAttributedTitle(NSAttributedString(string: "上傳", attributes: [.font: UIFont.systemFont(ofSize: 9, weight: .bold), .foregroundColor: UIColor.black, .kern: 0.5]), for: .normal)
        maskUpload.backgroundColor = .white; maskUpload.layer.cornerRadius = 4; maskUpload.isEnabled = false; maskUpload.alpha = 0.35
        maskUpload.contentEdgeInsets = UIEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
        [maskLabel, maskSwatch, maskUpload].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; maskRow.addSubview($0) }
        [title, field, occBox, maskRow].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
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
            maskRow.topAnchor.constraint(equalTo: occBox.bottomAnchor, constant: 12), maskRow.leadingAnchor.constraint(equalTo: leadingAnchor),
            maskRow.widthAnchor.constraint(equalTo: widthAnchor, multiplier: 0.5, constant: -6), maskRow.heightAnchor.constraint(equalToConstant: 47),
            maskRow.bottomAnchor.constraint(equalTo: bottomAnchor),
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
    func refreshMask(color: String, layout: String) {
        maskSwatch.backgroundColor = UIColor(hexString: color)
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
        ("setting", "版面", "crop", true), ("shape", "圖案", "star", false), ("add", "新增", "plus", false),
        ("objedit", "編輯", "slider.horizontal.3", false), ("motion", "動畫", "film", false)]
    let setting = ABAICollageSettingPanel()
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
        [setting, bar, picker].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        NSLayoutConstraint.activate([
            setting.topAnchor.constraint(equalTo: topAnchor, constant: 20), setting.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 20),
            setting.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -20),
            bar.topAnchor.constraint(equalTo: setting.bottomAnchor, constant: 20), bar.leadingAnchor.constraint(equalTo: leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: trailingAnchor), bar.heightAnchor.constraint(equalToConstant: 56),
            bar.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor),
            picker.topAnchor.constraint(equalTo: topAnchor, constant: 20), picker.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 20),
            picker.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -20),
            picker.bottomAnchor.constraint(lessThanOrEqualTo: bar.topAnchor, constant: -8),
        ])
        select("setting")
    }
    required init?(coder: NSCoder) { fatalError() }
    func select(_ id: String) {
        active = id
        for (i, t) in Self.tabs.enumerated() { tabButtons[i].tintColor = t.id == id ? .white : ABAIUI.tabOff }
        setting.isHidden = id != "setting" || !picker.isHidden
    }
    /// 取色：面板內容換成取色器（分頁列留著）；關掉回到原本的分頁
    func showPicker(_ color: String) { picker.setColor(color); picker.isHidden = false; setting.isHidden = true }
    func hidePicker() { picker.isHidden = true; select(active) }
}

/// 網頁 .premium-slider：軌道 2px #333、白點 14px；白點的行程兩端各縮 7px（拉到底白點邊緣貼齊軌道兩端）。
/// 觸控範圍比外觀大（上下各多 14px），跟網頁 .slider-wrap 一樣好抓。拖動中每一格送 valueChanged，放手送 editingDidEnd
final class ABAIPremiumSlider: UIControl {
    var minimumValue: Double = 0, maximumValue: Double = 100
    var value: Double = 0 { didSet { setNeedsLayout() } }
    private let track = UIView(), thumb = UIView()
    private(set) var dragging = false
    override init(frame: CGRect) {
        super.init(frame: frame)
        track.backgroundColor = ABAIUI.iconOff; track.layer.cornerRadius = 1; track.isUserInteractionEnabled = false
        thumb.backgroundColor = .white; thumb.layer.cornerRadius = 7; thumb.isUserInteractionEnabled = false
        addSubview(track); addSubview(thumb)
    }
    required init?(coder: NSCoder) { fatalError() }
    override var intrinsicContentSize: CGSize { CGSize(width: UIView.noIntrinsicMetric, height: 16) }
    override func layoutSubviews() {
        super.layoutSubviews()
        let b = bounds
        track.frame = CGRect(x: 7, y: b.midY - 1, width: max(0, b.width - 14), height: 2)
        let span = max(1e-9, maximumValue - minimumValue), t = min(1, max(0, (value - minimumValue) / span))
        thumb.frame = CGRect(x: t * max(0, b.width - 14), y: b.midY - 7, width: 14, height: 14)
    }
    override func point(inside p: CGPoint, with e: UIEvent?) -> Bool { bounds.insetBy(dx: -7, dy: -14).contains(p) }
    private func valueAt(_ p: CGPoint) -> Double {
        let w = max(1, bounds.width - 14), t = min(1, max(0, (p.x - 7) / w))
        return minimumValue + t * (maximumValue - minimumValue)
    }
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
