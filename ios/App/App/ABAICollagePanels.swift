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
    private var icons: [ABAILayoutIcon] = []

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
        [title, field].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        row.translatesAutoresizingMaskIntoConstraints = false; field.addSubview(row)
        NSLayoutConstraint.activate([
            title.topAnchor.constraint(equalTo: topAnchor), title.leadingAnchor.constraint(equalTo: leadingAnchor),
            field.topAnchor.constraint(equalTo: title.bottomAnchor, constant: 8), field.leadingAnchor.constraint(equalTo: leadingAnchor),
            field.widthAnchor.constraint(equalTo: widthAnchor, multiplier: 0.5, constant: -6), field.heightAnchor.constraint(equalToConstant: 36),
            field.bottomAnchor.constraint(equalTo: bottomAnchor),
            row.leadingAnchor.constraint(equalTo: field.leadingAnchor, constant: 6), row.trailingAnchor.constraint(equalTo: field.trailingAnchor, constant: -6),
            row.centerYAnchor.constraint(equalTo: field.centerYAnchor),
        ])
    }
    required init?(coder: NSCoder) { fatalError() }
    func refresh(layout: String) { for i in icons { i.active = i.type == layout } }
}

/// 下方分頁列＋面板（網頁同樣五個分頁、同樣順序；還沒做好的分頁先灰掉，不會點了沒反應或閃退）
final class ABAICollageEditorPanel: UIView {
    static let tabs: [(id: String, title: String, symbol: String, ready: Bool)] = [
        ("setting", "版面", "crop", true), ("shape", "圖案", "star", false), ("add", "新增", "plus", false),
        ("objedit", "編輯", "slider.horizontal.3", false), ("motion", "動畫", "film", false)]
    let setting = ABAICollageSettingPanel()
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
        [setting, bar].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        NSLayoutConstraint.activate([
            setting.topAnchor.constraint(equalTo: topAnchor, constant: 20), setting.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 20),
            setting.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -20),
            bar.topAnchor.constraint(equalTo: setting.bottomAnchor, constant: 20), bar.leadingAnchor.constraint(equalTo: leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: trailingAnchor), bar.heightAnchor.constraint(equalToConstant: 56),
            bar.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor),
        ])
        select("setting")
    }
    required init?(coder: NSCoder) { fatalError() }
    func select(_ id: String) {
        active = id
        for (i, t) in Self.tabs.enumerated() { tabButtons[i].tintColor = t.id == id ? .white : ABAIUI.tabOff }
        setting.isHidden = id != "setting"
    }
}
