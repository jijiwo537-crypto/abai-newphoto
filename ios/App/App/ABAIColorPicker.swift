import UIKit

/// 共用核心的顏色工具（跟網頁 utils/hsv、utils/swatch、utils/colorPalettes 同一份）
enum ABAIColorCoreJS {
    static func call(_ fn: String, _ args: [Any]) -> Any? {
        guard JSONSerialization.isValidJSONObject(args), let d = try? JSONSerialization.data(withJSONObject: args), let js = String(data: d, encoding: .utf8) else { return nil }
        let out: String?? = ABAICore.shared.run { ctx, _ in
            ctx.setObject(js, forKeyedSubscript: "__cargs" as NSString)
            return ctx.evaluateScript("(function(){ var f = ABAICore['\(fn)']; return typeof f === 'function' ? JSON.stringify([f.apply(null, JSON.parse(__cargs))]) : null })()")?.toString()
        }
        guard let s = out ?? nil, let data = s.data(using: .utf8), let arr = (try? JSONSerialization.jsonObject(with: data)) as? [Any] else { return nil }
        return arr.first
    }
    static func list(_ name: String) -> [String] {
        let out: String?? = ABAICore.shared.run { ctx, _ in ctx.evaluateScript("JSON.stringify(ABAICore['\(name)'] || [])")?.toString() }
        guard let s = out ?? nil, let d = s.data(using: .utf8) else { return [] }
        return (try? JSONSerialization.jsonObject(with: d)) as? [String] ?? []
    }
    static func hsvToHex(_ h: Double, _ s: Double, _ v: Double) -> String { call("hsvToHex", [h, s, v]) as? String ?? "#FFFFFF" }
    static func hexToHsv(_ hex: String) -> (h: Double, s: Double, v: Double) {
        let r = call("hexToHsv", [hex]) as? [String: Any]
        return ((r?["h"] as? NSNumber)?.doubleValue ?? 0, (r?["s"] as? NSNumber)?.doubleValue ?? 0, (r?["v"] as? NSNumber)?.doubleValue ?? 100)
    }
    static func isDark(_ hex: String) -> Bool { call("isDarkSwatch", [hex]) as? Bool ?? false }
}

extension UIColor {
    /// "#RRGGBB" → 顏色（格式不對回傳白色）
    convenience init(hexString: String) {
        var h = hexString.trimmingCharacters(in: .whitespaces); if h.hasPrefix("#") { h.removeFirst() }
        if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        let v = UInt32(h, radix: 16) ?? 0xFFFFFF
        self.init(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
    var hexString: String {
        var r: CGFloat = 1, g: CGFloat = 1, b: CGFloat = 1, a: CGFloat = 1
        getRed(&r, green: &g, blue: &b, alpha: &a)
        func c(_ x: CGFloat) -> Int { Int((min(1, max(0, x)) * 255).rounded()) }
        return String(format: "#%02X%02X%02X", c(r), c(g), c(b))
    }
}

/// 網頁 .designer-color-slider：軌道 6px 圓角 3（漸層），白點 14px 帶陰影 0 1px 4px rgba(0,0,0,.45)
final class ABAIColorSlider: UIControl {
    var minimumValue: Double = 0, maximumValue: Double = 100
    var value: Double = 0 { didSet { setNeedsLayout() } }
    let gradient = CAGradientLayer()
    private let thumb = UIView()
    override init(frame: CGRect) {
        super.init(frame: frame)
        gradient.startPoint = CGPoint(x: 0, y: 0.5); gradient.endPoint = CGPoint(x: 1, y: 0.5); gradient.cornerRadius = 3
        layer.addSublayer(gradient)
        thumb.backgroundColor = .white; thumb.layer.cornerRadius = 7; thumb.isUserInteractionEnabled = false
        thumb.layer.shadowColor = UIColor.black.cgColor; thumb.layer.shadowOpacity = 0.45; thumb.layer.shadowRadius = 2; thumb.layer.shadowOffset = CGSize(width: 0, height: 1)
        addSubview(thumb)
    }
    required init?(coder: NSCoder) { fatalError() }
    func setColors(_ hexes: [String]) {
        CATransaction.begin(); CATransaction.setDisableActions(true)
        gradient.colors = hexes.map { UIColor(hexString: $0).cgColor }
        CATransaction.commit()
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        gradient.frame = CGRect(x: 0, y: bounds.midY - 3, width: bounds.width, height: 6)
        CATransaction.commit()
        let t = min(1, max(0, (value - minimumValue) / max(1e-9, maximumValue - minimumValue)))
        thumb.frame = CGRect(x: t * max(0, bounds.width - 14), y: bounds.midY - 7, width: 14, height: 14)
    }
    override func point(inside p: CGPoint, with e: UIEvent?) -> Bool { bounds.insetBy(dx: -7, dy: -12).contains(p) }
    private func valueAt(_ p: CGPoint) -> Double {
        let t = min(1, max(0, (p.x - 7) / max(1, bounds.width - 14)))
        return minimumValue + t * (maximumValue - minimumValue)
    }
    override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool { value = valueAt(touch.location(in: self)); sendActions(for: .valueChanged); return true }
    override func continueTracking(_ touch: UITouch, with event: UIEvent?) -> Bool { value = valueAt(touch.location(in: self)); sendActions(for: .valueChanged); return true }
}

/// 網頁 ColorPickerEmbedded（創意拼圖的取色面板）：返回＋色號、色相、飽和度／明度、自訂色＋色票。
/// 拖動中每一格送一次顏色（網頁也是一格最多一次）
final class ABAIColorPicker: UIView, UITextFieldDelegate, UIColorPickerViewControllerDelegate {
    var onChange: ((String) -> Void)?
    var onClose: (() -> Void)?
    private var hsv: (h: Double, s: Double, v: Double) = (0, 0, 100)
    private(set) var color = "#FFFFFF"
    private let hexField = UITextField()
    private let hue = ABAIColorSlider(), sat = ABAIColorSlider(), val = ABAIColorSlider()
    private let hueValue = UILabel(), satValue = UILabel(), valValue = UILabel()
    private let swatchRow = UIStackView()
    private var swatches: [String] = []
    private var swatchButtons: [(String, UIButton)] = []

    init(swatches: [String]) {
        super.init(frame: .zero)
        self.swatches = swatches
        // 返回
        var bc = UIButton.Configuration.plain()
        bc.image = UIImage(systemName: "arrow.left", withConfiguration: UIImage.SymbolConfiguration(pointSize: 12, weight: .regular))
        bc.attributedTitle = AttributedString(NSAttributedString(string: "返回", attributes: [.font: UIFont.systemFont(ofSize: 10, weight: .bold), .kern: 1.0]))
        bc.imagePadding = 8; bc.contentInsets = .zero; bc.baseForegroundColor = ABAIUI.label
        let back = UIButton(configuration: bc)
        back.addAction(UIAction { [weak self] _ in self?.onClose?() }, for: .touchUpInside)
        // 色號（網頁 w-[86px] h-8、底 #1A1A1A、框 #333、圓角 7、等寬 12px）
        hexField.backgroundColor = ABAIUI.hex(0x1A1A1A); hexField.layer.borderColor = ABAIUI.hex(0x333333).cgColor; hexField.layer.borderWidth = 1; hexField.layer.cornerRadius = 7
        hexField.textColor = .white; hexField.font = UIFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        hexField.leftView = UIView(frame: CGRect(x: 0, y: 0, width: 8, height: 1)); hexField.leftViewMode = .always
        hexField.autocapitalizationType = .allCharacters; hexField.autocorrectionType = .no; hexField.delegate = self
        hexField.accessibilityLabel = "色號"
        hexField.addAction(UIAction { [weak self] _ in self?.hexEdited() }, for: .editingChanged)
        // 三根滑桿
        hue.maximumValue = 360; sat.maximumValue = 100; val.maximumValue = 100
        hue.setColors(["#FF0000", "#FFFF00", "#00FF00", "#00FFFF", "#0000FF", "#FF00FF", "#FF0000"])
        hue.addAction(UIAction { [weak self] _ in self?.slid() }, for: .valueChanged)
        sat.addAction(UIAction { [weak self] _ in self?.slid() }, for: .valueChanged)
        val.addAction(UIAction { [weak self] _ in self?.slid() }, for: .valueChanged)
        func block(_ title: String, _ value: UILabel, _ slider: ABAIColorSlider) -> UIView {
            let v = UIView()
            let t = UILabel(); t.text = title; t.font = UIFont.systemFont(ofSize: 9, weight: .bold); t.textColor = ABAIUI.hex(0x666666)
            value.font = UIFont.systemFont(ofSize: 9, weight: .bold); value.textColor = UIColor.white.withAlphaComponent(0.4); value.textAlignment = .right
            [t, value, slider].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; v.addSubview($0) }
            NSLayoutConstraint.activate([
                t.topAnchor.constraint(equalTo: v.topAnchor), t.leadingAnchor.constraint(equalTo: v.leadingAnchor),
                value.centerYAnchor.constraint(equalTo: t.centerYAnchor), value.trailingAnchor.constraint(equalTo: v.trailingAnchor),
                slider.topAnchor.constraint(equalTo: t.bottomAnchor, constant: 6), slider.heightAnchor.constraint(equalToConstant: 16),
                slider.leadingAnchor.constraint(equalTo: v.leadingAnchor), slider.trailingAnchor.constraint(equalTo: v.trailingAnchor),
                slider.bottomAnchor.constraint(equalTo: v.bottomAnchor),
            ])
            return v
        }
        let hueBlock = block("色相", hueValue, hue), satBlock = block("飽和度", satValue, sat), valBlock = block("明度", valValue, val)
        let sv = UIStackView(arrangedSubviews: [satBlock, valBlock]); sv.axis = .horizontal; sv.spacing = 28; sv.distribution = .fillEqually
        // 色票列：第一格自訂色（系統取色器），後面照順序
        let scroll = UIScrollView(); scroll.showsHorizontalScrollIndicator = false
        swatchRow.axis = .horizontal; swatchRow.spacing = 8; swatchRow.alignment = .center
        let custom = UIButton(type: .custom); custom.accessibilityLabel = "自訂顏色"
        let ring = CAGradientLayer(); ring.type = .conic; ring.startPoint = CGPoint(x: 0.5, y: 0.5); ring.endPoint = CGPoint(x: 0.5, y: 0)
        ring.colors = ["#FF4433", "#FFAA33", "#FFDD33", "#33DD66", "#33CCFF", "#6633FF", "#FF33AA", "#FF4433"].map { UIColor(hexString: $0).cgColor }
        ring.frame = CGRect(x: 0, y: 0, width: 32, height: 32); ring.cornerRadius = 16
        custom.layer.addSublayer(ring)
        let hole = UIView(frame: CGRect(x: 5, y: 5, width: 22, height: 22)); hole.backgroundColor = ABAIUI.hex(0x080808); hole.layer.cornerRadius = 11; hole.isUserInteractionEnabled = false
        let drop = UIImageView(image: UIImage(systemName: "eyedropper", withConfiguration: UIImage.SymbolConfiguration(pointSize: 11))); drop.tintColor = .white; drop.frame = hole.bounds; drop.contentMode = .center
        hole.addSubview(drop); custom.addSubview(hole)
        custom.addAction(UIAction { [weak self] _ in self?.openSystemPicker() }, for: .touchUpInside)
        custom.widthAnchor.constraint(equalToConstant: 32).isActive = true; custom.heightAnchor.constraint(equalToConstant: 32).isActive = true
        swatchRow.addArrangedSubview(custom)
        setSwatches(swatches)
        [back, hexField, hueBlock, sv, scroll].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        swatchRow.translatesAutoresizingMaskIntoConstraints = false; scroll.addSubview(swatchRow)
        NSLayoutConstraint.activate([
            back.topAnchor.constraint(equalTo: topAnchor), back.leadingAnchor.constraint(equalTo: leadingAnchor), back.centerYAnchor.constraint(equalTo: hexField.centerYAnchor),
            hexField.topAnchor.constraint(equalTo: topAnchor), hexField.trailingAnchor.constraint(equalTo: trailingAnchor),
            hexField.widthAnchor.constraint(equalToConstant: 86), hexField.heightAnchor.constraint(equalToConstant: 32),
            hueBlock.topAnchor.constraint(equalTo: hexField.bottomAnchor, constant: 12), hueBlock.leadingAnchor.constraint(equalTo: leadingAnchor), hueBlock.trailingAnchor.constraint(equalTo: trailingAnchor),
            sv.topAnchor.constraint(equalTo: hueBlock.bottomAnchor, constant: 12), sv.leadingAnchor.constraint(equalTo: leadingAnchor), sv.trailingAnchor.constraint(equalTo: trailingAnchor),
            scroll.topAnchor.constraint(equalTo: sv.bottomAnchor, constant: 20), scroll.leadingAnchor.constraint(equalTo: leadingAnchor), scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
            scroll.heightAnchor.constraint(equalToConstant: 36), scroll.bottomAnchor.constraint(equalTo: bottomAnchor),
            swatchRow.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor, constant: 2), swatchRow.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor, constant: -2),
            swatchRow.centerYAnchor.constraint(equalTo: scroll.frameLayoutGuide.centerYAnchor), swatchRow.heightAnchor.constraint(equalToConstant: 32),
        ])
    }
    required init?(coder: NSCoder) { fatalError() }

    /// 換一組色票（遮罩用遮罩色票、紋理／條紋用預設色票：跟網頁一樣）
    func setSwatches(_ list: [String]) {
        for (_, b) in swatchButtons { b.removeFromSuperview() }
        swatchButtons.removeAll(); swatches = list
        for c in list {
            let b = UIButton(type: .custom); b.backgroundColor = UIColor(hexString: c); b.layer.cornerRadius = 7; b.accessibilityLabel = c
            b.widthAnchor.constraint(equalToConstant: 32).isActive = true; b.heightAnchor.constraint(equalToConstant: 32).isActive = true
            b.addAction(UIAction { [weak self] _ in self?.preset(c) }, for: .touchUpInside)
            swatchButtons.append((c, b)); swatchRow.addArrangedSubview(b)
        }
    }
    /// 外面設定目前的顏色（打開面板時）
    func setColor(_ hex: String) {
        color = hex.uppercased(); hsv = ABAIColorCoreJS.hexToHsv(color); hexField.text = color
        sync()
    }
    private func sync() {
        hue.value = hsv.h; sat.value = hsv.s; val.value = hsv.v
        hueValue.text = "\(Int(hsv.h.rounded()))°"; satValue.text = "\(Int(hsv.s.rounded()))%"; valValue.text = "\(Int(hsv.v.rounded()))%"
        sat.setColors(["#808080", ABAIColorCoreJS.hsvToHex(hsv.h, 100, 100)])
        val.setColors(["#000000", ABAIColorCoreJS.hsvToHex(hsv.h, hsv.s, 100)])
        // 選中的色票：白色 2px 框；很暗的色票用白色細框；其他白色 20% 細框
        for (c, b) in swatchButtons {
            let on = c.uppercased() == color
            b.layer.borderWidth = on ? 2 : 1
            b.layer.borderColor = on || ABAIColorCoreJS.isDark(c) ? UIColor.white.cgColor : UIColor.white.withAlphaComponent(0.2).cgColor
        }
    }
    private func slid() {
        hsv = (hue.value, sat.value, val.value)
        color = ABAIColorCoreJS.hsvToHex(hsv.h, hsv.s, hsv.v); hexField.text = color
        sync(); onChange?(color)
    }
    private func preset(_ c: String) { setColor(c); onChange?(color) }
    private func hexEdited() {
        var v = (hexField.text ?? "").uppercased()
        if !v.isEmpty && !v.hasPrefix("#") { v = "#" + v }
        if v.count > 7 { v = String(v.prefix(7)) }
        hexField.text = v
        if v.range(of: "^#[0-9A-F]{6}$", options: .regularExpression) != nil { color = v; hsv = ABAIColorCoreJS.hexToHsv(v); sync(); onChange?(v) }
    }
    func textFieldShouldReturn(_ tf: UITextField) -> Bool { tf.resignFirstResponder(); return true }
    private func openSystemPicker() {
        let p = UIColorPickerViewController(); p.selectedColor = UIColor(hexString: color); p.supportsAlpha = false; p.delegate = self
        var r: UIResponder? = self; while let n = r?.next { if let vc = n as? UIViewController { vc.present(p, animated: true); break }; r = n }
    }
    func colorPickerViewControllerDidSelectColor(_ vc: UIColorPickerViewController) { preset(vc.selectedColor.hexString) }
}
