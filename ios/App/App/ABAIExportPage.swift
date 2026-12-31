import UIKit
import AVFoundation
import Capacitor

/* 匯出頁（跨頁拼圖按「儲存」）：整頁從下面滑上來。上面是每一頁的成品，下面選要匯出到哪裡。
   成品的計算、存檔都由網頁那邊做，這裡只負責畫面、手勢和回報按了什麼。 */
final class ABAIExportPage: UIView, UIScrollViewDelegate {
    var onEvent: (([String: Any]) -> Void)?
    private let count: Int, ratio: CGFloat, safeTop: CGFloat
    private let strip = UIScrollView(), row = UIScrollView(), line = UIView(), titleL = UILabel(), pageL = UILabel()
    private let close = ABAIExportPage.round("xmark", 44, 17), expand = ABAIExportPage.round("arrow.up.left.and.arrow.down.right", 48, 16)
    private let quality = UIButton(type: .system), qualityGlass = ABAIGlass.view(radius: 17, interactive: true, dark: true)
    private var shots: [Shot] = [], dests: [Dest] = [], page = 0, busy: String?, viewer: Viewer?, leaving = false

    static func round(_ symbol: String, _ d: CGFloat, _ size: CGFloat) -> (box: UIVisualEffectView, button: UIButton) {
        let g = ABAIGlass.view(radius: d / 2, interactive: true, dark: true), b = UIButton(type: .system)
        g.bounds = CGRect(x: 0, y: 0, width: d, height: d); b.frame = g.bounds; b.tintColor = .white
        b.setImage(UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: size, weight: .medium)), for: .normal)
        g.contentView.addSubview(b); return (g, b)
    }

    /// 一頁成品：先放圖；匯出成影片之後換成會動的那一份
    final class Shot: UIView {
        let image = UIImageView(), spin = UIActivityIndicatorView(style: .medium)
        private var player: AVQueuePlayer?, looper: AVPlayerLooper?, film: AVPlayerLayer?
        init() {
            super.init(frame: .zero); backgroundColor = UIColor(white: 0.12, alpha: 1); clipsToBounds = true; layer.cornerRadius = 4; layer.cornerCurve = .continuous
            image.contentMode = .scaleAspectFit; addSubview(image); spin.color = .white; spin.startAnimating(); addSubview(spin)
        }
        required init?(coder: NSCoder) { nil }
        override func layoutSubviews() { super.layoutSubviews(); image.frame = bounds; spin.center = CGPoint(x: bounds.midX, y: bounds.midY); film?.frame = bounds }
        func set(_ i: UIImage) { spin.stopAnimating(); UIView.transition(with: image, duration: image.image == nil ? 0.18 : 0, options: .transitionCrossDissolve) { self.image.image = i } }
        func play(_ url: URL) {
            stop(); let q = AVQueuePlayer(), l = AVPlayerLayer(player: q); looper = AVPlayerLooper(player: q, templateItem: AVPlayerItem(url: url))
            l.videoGravity = .resizeAspect; l.frame = bounds; layer.addSublayer(l); player = q; film = l
        }
        func active(_ on: Bool) { on ? player?.play() : player?.pause() }
        func stop() { player?.pause(); looper?.disableLooping(); film?.removeFromSuperlayer(); player = nil; looper = nil; film = nil }
        var hasFilm: Bool { film != nil }
    }

    /// 下面一顆匯出選項：圓形玻璃＋名稱。做事時外圈是進度，做好變成打勾
    final class Dest: UIView {
        let id: String, button = UIButton(type: .system), label = UILabel()
        private let glass = ABAIGlass.view(radius: 36, interactive: true, dark: false), ring = CAShapeLayer(), art: UIImage?
        private(set) var state = "idle"
        init(id: String, title: String) {
            self.id = id; art = Dest.icon(id); super.init(frame: CGRect(x: 0, y: 0, width: 72, height: 102))
            glass.frame = CGRect(x: 0, y: 0, width: 72, height: 72); addSubview(glass)
            button.frame = glass.bounds; button.tintColor = .white; button.setImage(art, for: .normal); button.accessibilityLabel = title; glass.contentView.addSubview(button)
            label.text = title; label.font = .systemFont(ofSize: 13); label.textColor = .white; label.textAlignment = .center; label.adjustsFontSizeToFitWidth = true; label.minimumScaleFactor = 0.7
            label.frame = CGRect(x: -7, y: 81, width: 86, height: 18); addSubview(label)
            ring.path = UIBezierPath(arcCenter: .zero, radius: 33, startAngle: -.pi / 2, endAngle: .pi * 1.5, clockwise: true).cgPath
            ring.fillColor = nil; ring.strokeColor = UIColor.white.cgColor; ring.lineWidth = 2.5; ring.lineCap = .round; ring.position = CGPoint(x: 36, y: 36); ring.strokeEnd = 0; ring.isHidden = true
            glass.contentView.layer.addSublayer(ring)
        }
        required init?(coder: NSCoder) { nil }
        /// progress 小於 0＝不知道多久：一段弧線一直轉
        func set(_ s: String, progress: Double = -1) {
            if s != state {
                state = s; button.setImage(s == "done" ? UIImage(systemName: "checkmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 24, weight: .semibold)) : art, for: .normal)
                ring.isHidden = s != "busy"; ring.removeAllAnimations(); CATransaction.begin(); CATransaction.setDisableActions(true); ring.strokeEnd = 0; CATransaction.commit()
            }
            guard s == "busy" else { return }
            if progress < 0 {
                ring.strokeEnd = 0.25
                if ring.animation(forKey: "turn") == nil { let a = CABasicAnimation(keyPath: "transform.rotation.z"); a.fromValue = 0; a.toValue = Double.pi * 2; a.duration = 0.9; a.repeatCount = .infinity; a.isRemovedOnCompletion = false; ring.add(a, forKey: "turn") }
            } else { ring.removeAnimation(forKey: "turn"); ring.strokeEnd = CGFloat(min(1, max(0.02, progress))) }
        }
        static func icon(_ id: String) -> UIImage? {
            let logo = ["instagram": instagram, "threads": threads][id]
            guard let d = logo else { return UIImage(systemName: ["camera": "square.and.arrow.down", "template": "link", "more": "ellipsis"][id] ?? "square.and.arrow.up", withConfiguration: UIImage.SymbolConfiguration(pointSize: 24, weight: .medium)) }
            let s: CGFloat = 27, p = ABAISVGPath.parse(d, transform: CGAffineTransform(scaleX: s / 24, y: s / 24))
            return UIGraphicsImageRenderer(size: CGSize(width: s, height: s)).image { c in c.cgContext.addPath(p); UIColor.white.setFill(); c.cgContext.fillPath(using: .evenOdd) }.withRenderingMode(.alwaysTemplate)
        }
        static let threads = "M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z"
        static let instagram = "M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"
    }

    init(frame: CGRect, safeTop: CGFloat, count: Int, ratio: CGFloat, title: String, dests list: [[String: Any]]) {
        self.count = max(1, count); self.ratio = max(0.2, ratio); self.safeTop = safeTop
        super.init(frame: frame)
        overrideUserInterfaceStyle = .dark; backgroundColor = UIColor(red: 7 / 255, green: 7 / 255, blue: 7 / 255, alpha: 1); autoresizingMask = [.flexibleWidth, .flexibleHeight]
        titleL.text = title; titleL.font = .systemFont(ofSize: 16, weight: .semibold); titleL.textColor = .white; titleL.textAlignment = .center; addSubview(titleL)
        strip.showsHorizontalScrollIndicator = false; strip.decelerationRate = .fast; strip.clipsToBounds = false; strip.delegate = self; strip.contentInsetAdjustmentBehavior = .never; addSubview(strip)
        for _ in 0..<self.count { let s = Shot(); shots.append(s); strip.addSubview(s) }
        pageL.font = .monospacedDigitSystemFont(ofSize: 12, weight: .semibold); pageL.textColor = UIColor(white: 1, alpha: 0.45); pageL.textAlignment = .center; pageL.isHidden = self.count < 2; addSubview(pageL)
        addSubview(expand.box); expand.button.addAction(UIAction { [weak self] _ in self?.enlarge() }, for: .touchUpInside)
        quality.tintColor = .white; quality.showsMenuAsPrimaryAction = true; quality.semanticContentAttribute = .forceRightToLeft; quality.titleLabel?.font = .systemFont(ofSize: 14, weight: .semibold)
        quality.setImage(UIImage(systemName: "gearshape", withConfiguration: UIImage.SymbolConfiguration(pointSize: 12, weight: .medium)), for: .normal)
        qualityGlass.contentView.addSubview(quality); addSubview(qualityGlass)
        line.backgroundColor = UIColor(white: 1, alpha: 0.14); addSubview(line)
        row.showsHorizontalScrollIndicator = false; row.alwaysBounceHorizontal = true; row.clipsToBounds = false; row.contentInsetAdjustmentBehavior = .never; addSubview(row)
        for s in list { let d = Dest(id: s["id"] as? String ?? "", title: s["title"] as? String ?? ""); d.button.addAction(UIAction { [weak self, weak d] _ in if let d { self?.pick(d.id) } }, for: .touchUpInside); dests.append(d); row.addSubview(d) }
        addSubview(close.box); close.button.accessibilityIdentifier = "close"; close.button.addAction(UIAction { [weak self] _ in self?.leave() }, for: .touchUpInside)
    }
    required init?(coder: NSCoder) { nil }

    private var fit: CGSize { let w = bounds.width - 32, h = bounds.height - 191 - 30 - (safeTop + 66); return w / ratio <= h ? CGSize(width: w, height: w / ratio) : CGSize(width: h * ratio, height: h) }
    private let gap: CGFloat = 12
    /// 提示字放在預覽圖上緣裡面（跟相機的提示同一個位置），不要壓在圖的邊上
    var tipY: Double { layoutIfNeeded(); return Double(strip.frame.minY + 12 + 17) }
    override func layoutSubviews() {
        super.layoutSubviews(); guard viewer == nil else { return }
        let W = bounds.width, lineY = bounds.height - 191, top = safeTop + 66, f = fit, y = top + (lineY - 30 - top - f.height) / 2, x = (W - f.width) / 2
        titleL.frame = CGRect(x: 70, y: safeTop + 11, width: W - 140, height: 22); close.box.center = CGPoint(x: W - 16 - 22, y: safeTop + 22)
        strip.frame = CGRect(x: x, y: y, width: f.width, height: f.height); strip.contentSize = CGSize(width: CGFloat(count) * (f.width + gap) - gap, height: f.height)
        for (i, s) in shots.enumerated() { s.frame = CGRect(x: CGFloat(i) * (f.width + gap), y: 0, width: f.width, height: f.height) }
        let foot = y + f.height
        expand.box.center = CGPoint(x: x + 16 + 24, y: foot - 16 - 24)
        let q = ceil(quality.sizeThatFits(CGSize(width: 200, height: 34)).width) + 30; qualityGlass.frame = CGRect(x: x + f.width - 16 - q, y: foot - 16 - 34, width: q, height: 34); quality.frame = qualityGlass.bounds
        pageL.frame = CGRect(x: 0, y: foot + 7, width: W, height: 16); pageL.text = "\(page + 1) / \(count)"
        line.frame = CGRect(x: 0, y: lineY, width: W, height: 1 / max(1, traitCollection.displayScale))
        row.frame = CGRect(x: 0, y: lineY + 17, width: W, height: 104)
        for (i, d) in dests.enumerated() { d.frame.origin = CGPoint(x: 16 + CGFloat(i) * 88, y: 0) }
        row.contentSize = CGSize(width: 32 + CGFloat(dests.count) * 88 - 16, height: 104)
    }
    /* 手指在圖片外側（左右露出來的下一頁）也滑得動 */
    override func hitTest(_ p: CGPoint, with event: UIEvent?) -> UIView? {
        let v = super.hitTest(p, with: event)
        if v === self, count > 1, p.y > strip.frame.minY, p.y < strip.frame.maxY { return strip }
        return v
    }
    func scrollViewWillEndDragging(_ s: UIScrollView, withVelocity v: CGPoint, targetContentOffset t: UnsafeMutablePointer<CGPoint>) {
        guard s === strip else { return }; let step = fit.width + gap
        var n = (t.pointee.x / step).rounded(); if abs(v.x) > 0.2 { n = v.x > 0 ? floor(s.contentOffset.x / step) + 1 : ceil(s.contentOffset.x / step) - 1 }
        t.pointee.x = min(max(0, s.contentSize.width - s.bounds.width), max(0, n * step))
    }
    func scrollViewDidScroll(_ s: UIScrollView) {
        guard s === strip else { return }; let n = min(count - 1, max(0, Int((s.contentOffset.x / (fit.width + gap)).rounded())))
        if n != page { page = n; pageL.text = "\(n + 1) / \(count)"; playCurrent() }
    }
    private func playCurrent() { for (i, s) in shots.enumerated() { s.active(i == page && !leaving) } }

    func shot(_ i: Int, _ url: URL, video: Bool) {
        guard shots.indices.contains(i) else { return }
        if video { shots[i].play(url); playCurrent(); return }
        let px = max(bounds.width, bounds.height) * max(1, traitCollection.displayScale) * 1.2
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let src = CGImageSourceCreateWithURL(url as CFURL, nil), let c = CGImageSourceCreateThumbnailAtIndex(src, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: px, kCGImageSourceShouldCacheImmediately: true] as CFDictionary) else { return }
            DispatchQueue.main.async { self?.shots[i].set(UIImage(cgImage: c)) }
        }
    }
    func stopFilms() { shots.forEach { $0.stop() } }
    func options(_ label: String, _ sections: [[String: Any]]) {
        UIView.performWithoutAnimation { quality.setTitle(label + " ", for: .normal); quality.layoutIfNeeded() }
        let many = sections.count > 2
        quality.menu = UIMenu(children: sections.map { s in
            let key = s["key"] as? String ?? "", opts = (s["options"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
            let m = UIMenu(title: s["title"] as? String ?? "", options: many ? .singleSelection : [.displayInline, .singleSelection], children: opts.map { o in
                UIAction(title: o["label"] as? String ?? "", attributes: (o["enabled"] as? Bool) == false ? .disabled : [], state: (o["on"] as? Bool) == true ? .on : .off) { [weak self] _ in self?.onEvent?(["type": "option", "key": key, "value": o["value"] as? String ?? ""]) } })
            if many { m.subtitle = opts.first { ($0["on"] as? Bool) == true }?["label"] as? String }
            return m
        })
        setNeedsLayout(); layoutIfNeeded()
    }
    private func pick(_ id: String) { guard busy == nil, !leaving else { return }; onEvent?(["type": "pick", "id": id]) }
    /// state：busy（progress 0～1，-1＝不知道多久）、done、idle
    func work(_ id: String, _ state: String, _ progress: Double) {
        let was = busy; busy = state == "busy" ? id : nil
        for d in dests { if d.id == id { d.set(state, progress: progress) } else if state == "busy", d.state != "idle" { d.set("idle") } }
        guard was != busy else { return }
        UIView.animate(withDuration: 0.2, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) { for d in self.dests { d.label.alpha = self.busy == nil || d.id == id ? 1 : 0.35; d.button.alpha = self.busy == nil || d.id == id ? 1 : 0.35 } }
        quality.isEnabled = busy == nil
    }

    func enter() {
        layoutIfNeeded(); guard !UIAccessibility.isReduceMotionEnabled else { return }
        transform = CGAffineTransform(translationX: 0, y: bounds.height)
        UIView.animate(withDuration: 0.5, delay: 0, usingSpringWithDamping: 1, initialSpringVelocity: 0, options: [.allowUserInteraction]) { self.transform = .identity }
    }
    func leave() {
        guard !leaving else { return }; leaving = true; isUserInteractionEnabled = false; playCurrent(); onEvent?(["type": "close", "busy": busy != nil])
        let end = { self.stopFilms(); self.removeFromSuperview() }
        guard !UIAccessibility.isReduceMotionEnabled else { end(); return }
        UIView.animate(withDuration: 0.32, delay: 0, options: [.curveEaseIn, .beginFromCurrentState]) { self.transform = CGAffineTransform(translationX: 0, y: self.bounds.height) } completion: { _ in end() }
    }

    // MARK: 放大看
    /// 全螢幕看成品：從原本的位置放大出來，可以兩指縮放、左右換頁，點一下縮回去
    final class Viewer: UIView, UIScrollViewDelegate {
        let pages = UIScrollView(); private var zooms: [UIScrollView] = [], pics: [UIImageView] = []; var onClose: (() -> Void)?
        init(frame: CGRect, images: [UIImage?], at: Int) {
            super.init(frame: frame); backgroundColor = .black
            pages.frame = bounds; pages.isPagingEnabled = true; pages.showsHorizontalScrollIndicator = false; pages.contentInsetAdjustmentBehavior = .never; pages.contentSize = CGSize(width: bounds.width * CGFloat(images.count), height: bounds.height); addSubview(pages)
            for (i, im) in images.enumerated() {
                let z = UIScrollView(frame: CGRect(x: CGFloat(i) * bounds.width, y: 0, width: bounds.width, height: bounds.height)); z.maximumZoomScale = 4; z.delegate = self; z.contentInsetAdjustmentBehavior = .never; z.showsVerticalScrollIndicator = false; z.showsHorizontalScrollIndicator = false
                let v = UIImageView(image: im); v.contentMode = .scaleAspectFit; v.frame = z.bounds; z.addSubview(v); z.contentSize = z.bounds.size; pages.addSubview(z); zooms.append(z); pics.append(v)
            }
            pages.contentOffset.x = CGFloat(at) * bounds.width; addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tap)))
        }
        required init?(coder: NSCoder) { nil }
        func viewForZooming(in s: UIScrollView) -> UIView? { s.subviews.first }
        @objc private func tap() { onClose?() }
        var at: Int { Int((pages.contentOffset.x / max(1, bounds.width)).rounded()) }
        var shown: (UIImage?, CGRect) { let v = pics[at], r = v.convert(v.bounds, to: self); guard let s = v.image?.size, s.width > 0 else { return (nil, r) }; let k = min(r.width / s.width, r.height / s.height); return (v.image, CGRect(x: r.midX - s.width * k / 2, y: r.midY - s.height * k / 2, width: s.width * k, height: s.height * k)) }
    }
    private func fly(_ image: UIImage?, from a: CGRect, to b: CGRect, _ also: @escaping () -> Void, _ done: @escaping () -> Void) {
        let v = UIImageView(image: image); v.contentMode = .scaleAspectFill; v.clipsToBounds = true; v.frame = a; addSubview(v)
        UIView.animate(withDuration: 0.38, delay: 0, usingSpringWithDamping: 0.95, initialSpringVelocity: 0, options: []) { v.frame = b; also() } completion: { _ in done(); v.removeFromSuperview() }
    }
    private func enlarge() {
        guard viewer == nil, shots[page].image.image != nil else { return }
        let v = Viewer(frame: bounds, images: shots.map { $0.image.image }, at: page), spot = shots[page].convert(shots[page].bounds, to: self); viewer = v
        v.pages.isHidden = true; v.alpha = 0; addSubview(v); v.onClose = { [weak self] in self?.shrink() }; shots[page].isHidden = true; shots.forEach { $0.active(false) }
        fly(shots[page].image.image, from: spot, to: v.shown.1, { v.alpha = 1 }, { v.pages.isHidden = false; self.shots[self.page].isHidden = false })
    }
    private func shrink() {
        guard let v = viewer else { return }; let (im, from) = v.shown; v.isUserInteractionEnabled = false; page = v.at
        strip.contentOffset.x = CGFloat(page) * (fit.width + gap); let s = shots[page]; s.isHidden = true; v.pages.isHidden = true
        fly(im, from: from, to: s.convert(s.bounds, to: self), { v.alpha = 0 }, { s.isHidden = false; v.removeFromSuperview(); self.viewer = nil; self.setNeedsLayout(); self.playCurrent() })
    }
    #if DEBUG
    var report: [String: Any] {
        layoutIfNeeded(); func r(_ v: UIView) -> [Double] { let q = v.convert(v.bounds, to: self); return [q.minX, q.minY, q.width, q.height].map(Double.init) }
        return ["open": !leaving, "y": Double((layer.presentation() ?? layer).frame.minY), "page": page, "images": shots.map { $0.image.image != nil }, "films": shots.map(\.hasFilm), "strip": r(strip), "quality": r(qualityGlass), "label": quality.title(for: .normal) ?? "", "expand": r(expand.box), "close": r(close.box), "viewer": viewer != nil,
                "sections": (quality.menu?.children ?? []).map { ["title": $0.title, "kids": (($0 as? UIMenu)?.children ?? []).map { ["title": $0.title, "on": ($0 as? UIAction)?.state == .on] }] },
                "dests": dests.map { ["id": $0.id, "title": $0.label.text ?? "", "state": $0.state, "icon": $0.button.image(for: .normal) != nil, "box": r($0)] as [String: Any] }]
    }
    func press(_ id: String) { if id == "close" { leave() } else if id == "expand" { enlarge() } else if id == "shrink" { shrink() } else { pick(id) } }
    #endif
}

extension NativeGlassPlugin {
    /// exportPage({ do: 'open' | 'shot' | 'options' | 'work' | 'close' | 'launch' | 'installed', … })
    @objc func exportPage(_ call: CAPPluginCall) {
        let what = call.getString("do") ?? "", list = { (k: String) in (call.getArray(k) ?? []).compactMap { $0 as? [String: Any] } }
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let root = web.superview else { call.reject("沒有畫面"); return }
            switch what {
            case "open":
                self.exportView?.removeFromSuperview()
                let p = ABAIExportPage(frame: root.bounds, safeTop: root.safeAreaInsets.top, count: call.getInt("count") ?? 1, ratio: CGFloat(call.getDouble("ratio") ?? 1), title: call.getString("title") ?? "", dests: list("dests"))
                p.onEvent = { [weak self, weak p] e in if e["type"] as? String == "close", self?.exportView === p { self?.exportView = nil }; self?.notifyListeners("exportPage", data: e) }
                p.options(call.getString("label") ?? "", list("sections")); root.addSubview(p); self.exportView = p; let y = p.tipY; p.enter(); call.resolve(["ok": true, "tipY": y]); return
            case "shot": if let u = ABAIImageCore.fileURL(from: call.getString("path") ?? "") { self.exportView?.shot(call.getInt("index") ?? 0, u, video: call.getBool("video") ?? false) }
            case "still": self.exportView?.stopFilms()
            case "options": self.exportView?.options(call.getString("label") ?? "", list("sections"))
            case "work": self.exportView?.work(call.getString("id") ?? "", call.getString("state") ?? "idle", call.getDouble("progress") ?? -1)
            case "close": self.exportView?.leave()
            case "installed": call.resolve(["ok": URL(string: (call.getString("scheme") ?? "") + "://").map { UIApplication.shared.canOpenURL($0) } ?? false]); return
            case "launch":
                /* 只開這一個：Instagram 的「從相簿新增貼文」，帶剛存好的那一張 */
                var c = URLComponents(string: "instagram://library")!; c.queryItems = [URLQueryItem(name: "LocalIdentifier", value: call.getString("asset") ?? "")]
                guard let u = c.url else { call.resolve(["ok": false]); return }
                UIApplication.shared.open(u, options: [:]) { call.resolve(["ok": $0]) }; return
            #if DEBUG
            case "read": call.resolve(self.exportView?.report ?? ["open": false]); return
            case "press": self.exportView?.press(call.getString("id") ?? "")
            case "choose": self.exportView?.onEvent?(["type": "option", "key": call.getString("key") ?? "", "value": call.getString("value") ?? ""])
            #endif
            default: break
            }
            call.resolve(["ok": true])
        }
    }
}
