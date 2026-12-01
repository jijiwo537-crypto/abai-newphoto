import UIKit
import PhotosUI
import UniformTypeIdentifiers

/// 原生創意拼圖的畫面：拼圖（CALayer）＋選取框（獨立圖層，不跟拼圖重畫搶時間）＋手勢。
/// ‧ 拼圖由 ABAICollageDocument 在背景佇列畫好再換上（主執行緒不卡）
/// ‧ 雙指縮放／拖動畫面：手勢中只改圖層變換（不重畫），放手後依新的倍率重畫一次（清楚）
/// ‧ 點一下：放手的那一格就判定點到什麼（共用核心 pickSceneJSON），選取框立刻畫上
final class ABAICollageView: UIView, UIGestureRecognizerDelegate {
    let document: ABAICollageDocument
    var onPick: (([String: Any]) -> Void)?

    private let sceneLayer = CALayer()
    private let selection = CAShapeLayer()
    private let renderQueue = DispatchQueue(label: "abai.collage.render", qos: .userInitiated)
    /// 作品原始尺寸（scale 1 時畫出來的大小）
    private var sceneSize: CGSize = .zero
    private var rendering = false, renderAgain = false
    /// 畫面縮放（使用者兩指縮放）：1＝剛好放進畫面
    private var zoom: CGFloat = 1, pan: CGPoint = .zero
    private var gestureZoom: CGFloat = 1, gesturePan: CGPoint = .zero
    private var selected: [String: Any] = ["kind": "none"]

    init(document: ABAICollageDocument) {
        self.document = document
        super.init(frame: .zero)
        backgroundColor = .black
        clipsToBounds = true
        sceneLayer.contentsGravity = .resize
        sceneLayer.magnificationFilter = .linear
        layer.addSublayer(sceneLayer)
        selection.fillColor = nil
        selection.strokeColor = UIColor.white.cgColor
        selection.lineWidth = 1.5
        selection.shadowColor = UIColor.black.cgColor; selection.shadowOpacity = 0.35; selection.shadowRadius = 1.5; selection.shadowOffset = .zero
        layer.addSublayer(selection)
        let tap = UITapGestureRecognizer(target: self, action: #selector(onTap(_:)))
        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(onPinch(_:)))
        let drag = UIPanGestureRecognizer(target: self, action: #selector(onPan(_:)))
        drag.minimumNumberOfTouches = 2
        // 單指拖：拖選中的物件（沒選物件時不動作）
        let move = UIPanGestureRecognizer(target: self, action: #selector(onMove(_:)))
        move.maximumNumberOfTouches = 1
        addGestureRecognizer(move)
        [pinch, drag].forEach { $0.delegate = self }
        [tap, pinch, drag].forEach(addGestureRecognizer)
        // 用到的網頁字體下載好之後重畫一次（下載前先用系統字型畫，不會空白）
        document.core.ensureFonts(document.fontFamilies) { [weak self] in self?.documentChanged() }
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith o: UIGestureRecognizer) -> Bool { true }

    override func layoutSubviews() {
        super.layoutSubviews()
        applyFrame()
        if sceneLayer.contents == nil { requestRender() }
    }

    /// 作品放進畫面（置中、等比），再套上使用者的縮放與拖動
    private var fitRect: CGRect {
        guard sceneSize.width > 0, sceneSize.height > 0, bounds.width > 0 else { return bounds }
        let k = min(bounds.width / sceneSize.width, bounds.height / sceneSize.height)
        let w = sceneSize.width * k, h = sceneSize.height * k
        return CGRect(x: (bounds.width - w) / 2, y: (bounds.height - h) / 2, width: w, height: h)
    }
    private func applyFrame() {
        CATransaction.begin(); CATransaction.setDisableActions(true)
        let r = fitRect
        // 有變換的圖層不能設 frame（結果未定義）：用 bounds＋position
        sceneLayer.bounds = CGRect(origin: .zero, size: r.size)
        sceneLayer.position = CGPoint(x: r.midX, y: r.midY)
        let z = zoom * gestureZoom, p = CGPoint(x: pan.x + gesturePan.x, y: pan.y + gesturePan.y)
        let t = CATransform3DTranslate(CATransform3DMakeScale(z, z, 1), p.x / z, p.y / z, 0)
        sceneLayer.transform = t
        selection.frame = bounds
        selection.path = selectionPath()
        CATransaction.commit()
    }

    /// 重畫：背景佇列畫，主執行緒換上。畫的期間又要求重畫的話，畫完再補一次（不排一長串）
    func requestRender() {
        if rendering { renderAgain = true; return }
        rendering = true
        let screen = window?.screen.scale ?? UIScreen.main.scale
        let fitWidth = fitRect.width, z = zoom
        let size = sceneSize
        let snap = document.snapshot()   // 主執行緒拍快照：背景只讀這份，不跟編輯同時存取
        renderQueue.async { [weak self] in
            guard let self = self else { return }
            // 第一次還不知道作品大小：先用 1 倍畫，知道大小後再照螢幕像素畫
            let scale: Double = size.width > 0 ? Double(min(4, max(0.1, fitWidth * screen * z / size.width))) : 1
            let img = self.document.render(snap, scale: scale)
            DispatchQueue.main.async {
                self.rendering = false
                if let img = img {
                    // 作品尺寸每次都重新量（切換排版、比例後會變）：變了就照新尺寸的螢幕倍率再畫一次
                    let size = CGSize(width: Double(img.width) / scale, height: Double(img.height) / scale)
                    if abs(size.width - self.sceneSize.width) > 0.5 || abs(size.height - self.sceneSize.height) > 0.5 { self.sceneSize = size; self.renderAgain = true }
                    self.sceneLayer.contents = img
                    self.applyFrame()
                }
                if self.renderAgain { self.renderAgain = false; self.requestRender() }
            }
        }
    }

    /// 畫面座標 → 作品座標
    private func scenePoint(_ p: CGPoint) -> CGPoint? {
        guard sceneSize.width > 0 else { return nil }
        let local = sceneLayer.convert(p, from: layer)
        let b = sceneLayer.bounds
        guard b.width > 0, b.height > 0 else { return nil }
        return CGPoint(x: local.x / b.width * sceneSize.width, y: local.y / b.height * sceneSize.height)
    }
    /// 作品座標 → 畫面座標
    private func viewPoint(_ p: CGPoint) -> CGPoint {
        let b = sceneLayer.bounds
        let local = CGPoint(x: p.x / max(1, sceneSize.width) * b.width, y: p.y / max(1, sceneSize.height) * b.height)
        return layer.convert(local, from: sceneLayer)
    }

    private func selectionPath() -> CGPath? {
        guard (selected["kind"] as? String) == "object", let id = selected["id"] as? String, let f = document.objectFrame(id: id) else { return nil }
        let c = CGPoint(x: f.rect.midX, y: f.rect.midY), a = f.rot * .pi / 180
        let ca = cos(a), sa = sin(a)
        let hw = f.rect.width / 2, hh = f.rect.height / 2
        let local: [CGPoint] = [CGPoint(x: -hw, y: -hh), CGPoint(x: hw, y: -hh), CGPoint(x: hw, y: hh), CGPoint(x: -hw, y: hh)]
        var corners: [CGPoint] = []
        for q in local {
            let x: CGFloat = c.x + q.x * ca - q.y * sa
            let y: CGFloat = c.y + q.x * sa + q.y * ca
            corners.append(viewPoint(CGPoint(x: x, y: y)))
        }
        let p = CGMutablePath(); p.addLines(between: corners); p.closeSubpath()
        return p
    }

    @objc private func onTap(_ g: UITapGestureRecognizer) {
        guard g.state == .ended, let p = scenePoint(g.location(in: self)) else { return }
        // 判定很快（純計算），直接在這一格做完：選取框在放手的那一格出現
        selected = document.pick(x: Double(p.x), y: Double(p.y))
        applyFrame()
        onPick?(selected)
    }
    @objc private func onPinch(_ g: UIPinchGestureRecognizer) {
        switch g.state {
        case .changed: gestureZoom = g.scale; applyFrame()
        case .ended, .cancelled:
            zoom = max(1, min(6, zoom * gestureZoom)); gestureZoom = 1
            if zoom == 1 { pan = .zero }
            applyFrame(); requestRender()   // 放手後照新的倍率畫清楚
        default: break
        }
    }
    @objc private func onPan(_ g: UIPanGestureRecognizer) {
        switch g.state {
        case .changed: gesturePan = g.translation(in: self); applyFrame()
        case .ended, .cancelled:
            pan = CGPoint(x: pan.x + gesturePan.x, y: pan.y + gesturePan.y); gesturePan = .zero
            applyFrame()
        default: break
        }
    }

    private var moveStart: (id: String, origin: CGPoint, finger: CGPoint)?
    @objc private func onMove(_ g: UIPanGestureRecognizer) {
        switch g.state {
        case .began:
            guard (selected["kind"] as? String) == "object", let id = selected["id"] as? String,
                  let o = document.objectOrigin(id: id), let f = scenePoint(g.location(in: self)) else { moveStart = nil; return }
            document.checkpoint()   // 拖之前記一步：復原回到拖之前
            moveStart = (id, o, f)
        case .changed:
            guard let m = moveStart, let f = scenePoint(g.location(in: self)) else { return }
            document.updateObject(id: m.id, ["x": m.origin.x + f.x - m.finger.x, "y": m.origin.y + f.y - m.finger.y])
            applyFrame()        // 選取框跟著手指（這一格就到位）
            requestRender()     // 拼圖背景重畫，畫的期間的要求會合併成一次
        case .ended, .cancelled:
            moveStart = nil; requestRender()
        default: break
        }
    }
    func undo() { if document.undo() { applyFrame(); requestRender() } }
    func redo() { if document.redo() { applyFrame(); requestRender() } }

    /// 作品內容改了（狀態或照片）：重畫
    func documentChanged() { requestRender() }
}

/// 原生創意拼圖畫面：上方關閉／復原／重做，中間拼圖，下方分頁面板（QA 從網頁開啟原生拼圖比對用）
final class ABAICollageViewController: UIViewController, PHPickerViewControllerDelegate {
    let collage: ABAICollageView
    private let panel = ABAICollageEditorPanel()
    private let undoButton = UIButton(type: .system), redoButton = UIButton(type: .system)
    private var pickerEdited = false, pickerTarget = "mask"
    /// 一次性的修改：記一步復原、改、重畫、更新面板
    /// 打開取色器（預設色票，跟網頁發光／連線一樣）
    private func openPicker(target: String, hex: String) {
        pickerEdited = false; pickerTarget = target
        panel.picker.setSwatches(ABAIColorCoreJS.list("DEFAULT_COLORS"))
        panel.showPicker(hex)
    }
    private func edit(_ f: (ABAICollageDocument) -> Void) { collage.document.checkpoint(); f(collage.document); collage.documentChanged(); refresh() }
    init(document: ABAICollageDocument) { collage = ABAICollageView(document: document); super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let close = UIButton(type: .system)
        close.setTitle("關閉", for: .normal); close.tintColor = .white
        close.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
        undoButton.setImage(UIImage(systemName: "arrow.uturn.backward"), for: .normal)
        redoButton.setImage(UIImage(systemName: "arrow.uturn.forward"), for: .normal)
        undoButton.addAction(UIAction { [weak self] _ in self?.collage.undo(); self?.refresh() }, for: .touchUpInside)
        redoButton.addAction(UIAction { [weak self] _ in self?.collage.redo(); self?.refresh() }, for: .touchUpInside)
        panel.setting.onLayout = { [weak self] t in
            guard let self = self else { return }
            if self.collage.document.switchLayout(to: t) { self.collage.documentChanged() }
            self.refresh()
        }
        // 佔比：開始拖記一步復原；拖動中每一格改作品並要求重畫（畫的期間的要求會合併）；放手更新按鈕狀態
        panel.setting.onOccupancyBegin = { [weak self] in self?.collage.document.checkpoint() }
        panel.setting.onOccupancy = { [weak self] v in
            guard let self = self else { return "" }
            let label = self.collage.document.setOccupancy(slider: v)
            self.collage.documentChanged()
            return label
        }
        panel.setting.onOccupancyEnd = { [weak self] in self?.refresh() }
        // 遮罩顏色：打開取色器；第一次改顏色時記一步復原（整段取色算一步，跟網頁一樣），關掉時更新按鈕
        panel.setting.onMaskColor = { [weak self] in
            guard let self = self else { return }
            self.pickerEdited = false; self.pickerTarget = "mask"
            self.panel.picker.setSwatches(ABAIColorCoreJS.list("CREATIVE_MASK_COLORS"))
            self.panel.showPicker(self.collage.document.maskColor)
        }
        panel.picker.onChange = { [weak self] c in
            guard let self = self else { return }
            if !self.pickerEdited { self.collage.document.checkpoint(); self.pickerEdited = true }
            switch self.pickerTarget {
            case "mask": self.collage.document.setMaskColor(c)
            case "holeGlowColor", "linkColor": self.collage.document.setPatternColor(self.pickerTarget, c)
            default: self.collage.document.setTextureColor(self.pickerTarget, c)
            }
            self.collage.documentChanged()
        }
        // 紋理：種類、顏色（預設色票，跟網頁一樣）、方向一按就記一步；滑桿開始拖時記一步
        let tex = panel.setting.texture
        tex.onType = { [weak self] t in self?.edit { $0.selectTexture(t) } }
        tex.onDirection = { [weak self] d in self?.edit { $0.setStripeDir(d) } }
        tex.onColor = { [weak self] key, hex in
            guard let self = self else { return }
            self.pickerEdited = false; self.pickerTarget = key
            self.panel.picker.setSwatches(ABAIColorCoreJS.list("DEFAULT_COLORS"))
            self.panel.showPicker(hex)
        }
        tex.onSliderBegin = { [weak self] in self?.collage.document.checkpoint() }
        tex.onSlider = { [weak self] key, v in
            guard let self = self else { return }
            self.collage.document.textureSlider(key, v); self.collage.documentChanged()
        }
        tex.onSliderEnd = { [weak self] in self?.refresh() }
        panel.picker.onClose = { [weak self] in self?.panel.hidePicker(); self?.refresh() }
        panel.setting.onRatio = { [weak self] p, l in
            guard let self = self else { return }
            if self.collage.document.tapRatio(portrait: p, landscape: l) { self.collage.documentChanged() }
            self.refresh()
        }
        // 自訂遮罩：系統照片選擇器（不用相簿權限）→ 複製到 App 的資料夾 → 照 EXIF 轉正、限制解析度讀進來
        panel.setting.onMaskUpload = { [weak self] in self?.pickPhoto(for: .mask) }
        panel.setting.onReplace = { [weak self] in self?.pickPhoto(for: .base) }
        panel.setting.onMaskReset = { [weak self] in self?.collage.document.clearCustomMask(); self?.collage.documentChanged(); self?.refresh() }
        // 圖案分頁：選圖案、文字、滑桿（開始拖記一步）、發光／連線顏色（預設色票，跟網頁一樣）、連線種類
        let pat = panel.pattern
        pat.onPick = { [weak self] id in self?.edit { $0.pickPattern(id) } }
        pat.onText = { [weak self] t in self?.collage.document.setCustomText(t); self?.collage.documentChanged() }
        pat.onSliderBegin = { [weak self] in self?.collage.document.checkpoint() }
        pat.onSlider = { [weak self] k, v in self?.collage.document.setPatternSlider(k, v); self?.collage.documentChanged() }
        pat.onSliderEnd = { [weak self] in self?.refresh() }
        pat.onLinkMode = { [weak self] m in self?.edit { $0.setLinkMode(m) } }
        pat.onGlowColor = { [weak self] hex in self?.openPicker(target: "holeGlowColor", hex: hex) }
        pat.onLinkColor = { [weak self] hex in self?.openPicker(target: "linkColor", hex: hex) }
        [collage, close, undoButton, redoButton, panel].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; view.addSubview($0) }
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            close.topAnchor.constraint(equalTo: g.topAnchor, constant: 6), close.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            redoButton.centerYAnchor.constraint(equalTo: close.centerYAnchor), redoButton.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
            undoButton.centerYAnchor.constraint(equalTo: close.centerYAnchor), undoButton.trailingAnchor.constraint(equalTo: redoButton.leadingAnchor, constant: -20),
            collage.leadingAnchor.constraint(equalTo: view.leadingAnchor), collage.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            collage.topAnchor.constraint(equalTo: g.topAnchor, constant: 44), collage.bottomAnchor.constraint(equalTo: panel.topAnchor),
            panel.leadingAnchor.constraint(equalTo: view.leadingAnchor), panel.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            panel.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        refresh()
    }
    private func refresh() {
        undoButton.isEnabled = collage.document.canUndo; redoButton.isEnabled = collage.document.canRedo
        undoButton.tintColor = undoButton.isEnabled ? .white : ABAIUI.tabOff; redoButton.tintColor = redoButton.isEnabled ? .white : ABAIUI.tabOff
        panel.setting.refresh(layout: collage.document.layout)
        panel.setting.refreshMask(color: collage.document.maskColor, layout: collage.document.layout, custom: collage.document.hasCustomMask)
        panel.setting.refreshTexture(collage.document.textureModel())
        panel.setting.refreshRatio(collage.document.ratioButtons())
        panel.pattern.apply(collage.document.patternModel())
        let o = collage.document.occupancy()
        panel.setting.refreshOccupancy(value: o.value, max: o.max, label: o.label, disabled: o.disabled)
    }
    private enum PickTarget { case mask, base }
    private var pickTarget: PickTarget = .mask
    private func pickPhoto(for t: PickTarget) {
        pickTarget = t
        var cfg = PHPickerConfiguration(); cfg.filter = .images; cfg.selectionLimit = 1
        let p = PHPickerViewController(configuration: cfg); p.delegate = self
        present(p, animated: true)
    }
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let item = results.first?.itemProvider, item.hasItemConformingToTypeIdentifier(UTType.image.identifier) else { return }
        let target = pickTarget
        item.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { [weak self] url, _ in
            // 暫存檔只在這個區塊裡有效：先複製出來，再到背景讀
            guard let url = url, let kept = ABAICollageDocument.persistPhoto(url) else { return }
            DispatchQueue.global(qos: .userInitiated).async {
                guard let r = QAPlugin.loadCollagePhoto(kept.path) else { return }
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    switch target {
                    case .mask: self.collage.document.setCustomMask(path: kept.path, image: r.img)
                    case .base: self.collage.document.replaceBase(path: kept.path, image: r.img, width: r.w, height: r.h)
                    }
                    self.collage.documentChanged(); self.refresh()
                }
            }
        }
    }
    @objc private func closeTapped() { dismiss(animated: true) }
}
