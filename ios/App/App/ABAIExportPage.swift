import UIKit
import AVFoundation
import Capacitor

/* 匯出頁（跨頁拼圖按「儲存」）：整頁從下面滑上來。上面是每一頁的成品，下面選要匯出到哪裡。
   成品的計算、存檔都由網頁那邊做，這裡只負責畫面、手勢和回報按了什麼。 */
final class ABAIExportPage: ABAICrossMenuOverlay, UIScrollViewDelegate {
    var onEvent: (([String: Any]) -> Void)?
    private let count: Int, ratio: CGFloat
    private let safeTop: CGFloat
    private let pageBackground = UIView()
    private let strip = UIScrollView(), row = UIScrollView(), titleL = UILabel(), dots = UIPageControl()
    private let close = ABAIExportPage.round("chevron.left", 44, 17)
    private let continueGlass = ABAIGlass.view(radius: 28, interactive: true, dark: true, darkAlpha: 0.18)
    private let nextGlass = ABAIGlass.view(radius: 28, interactive: true, dark: true, darkAlpha: 0.18)
    private let continueButton = UIButton(type: .system), nextButton = UIButton(type: .system)
    private let quality = UIButton(type: .system), qualityGlass = ABAIGlass.view(radius: 22, interactive: true, dark: false)
    private var qualitySummary = ""
    private var dotImagePage = -1
    private var qualitySections: [[String: Any]] = []
    private weak var qualityPanel: ABAISettingsPanel?
    private var usesQualityBar = false
    private weak var qualityPresenter: UIViewController?
    private var qualityPopover: ABAIExportFormatPopover?
    private var qualityBar: UINavigationBar?
    private var qualityItem: UIBarButtonItem?
    private var shots: [Shot] = [], dests: [Dest] = [], page = 0, busy: String?, viewer: Viewer?, leaving = false, homePending = false

    static func round(_ symbol: String, _ d: CGFloat, _ size: CGFloat) -> (box: UIVisualEffectView, button: UIButton) {
        let g = ABAIGlass.view(radius: d / 2, interactive: true, dark: false), b = UIButton(type: .system)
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
            // 進度線的外緣要與 72pt 原生圓形玻璃相切：中心線半徑 = 36 - 線寬/2。
            // 舊的 33pt 留下 1.75pt 的玻璃邊框；不縮放或改變玻璃本身。
            ring.lineWidth = 2.5
            let ringRadius = min(glass.bounds.width, glass.bounds.height) / 2 - ring.lineWidth / 2
            ring.path = UIBezierPath(arcCenter: .zero, radius: ringRadius, startAngle: -.pi / 2, endAngle: .pi * 1.5, clockwise: true).cgPath
            ring.fillColor = nil; ring.strokeColor = UIColor.white.cgColor; ring.lineCap = .round; ring.position = CGPoint(x: glass.bounds.midX, y: glass.bounds.midY); ring.strokeEnd = 0; ring.isHidden = true
            glass.contentView.layer.addSublayer(ring)
        }
        required init?(coder: NSCoder) { nil }
        /// progress 小於 0＝不知道多久：一段弧線一直轉
        func set(_ s: String, progress: Double = -1) {
            if s != state {
                let check = id == "camera" ? Self.albumSelectionCheck() : UIImage(systemName: "checkmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 24, weight: .semibold))
                state = s; button.setImage(s == "done" ? check : art, for: .normal)
                ring.isHidden = s != "busy"; ring.removeAllAnimations(); CATransaction.begin(); CATransaction.setDisableActions(true); ring.strokeEnd = 0; CATransaction.commit()
            }
            guard s == "busy" else { return }
            if progress < 0 {
                ring.strokeEnd = 0.25
                if ring.animation(forKey: "turn") == nil { let a = CABasicAnimation(keyPath: "transform.rotation.z"); a.fromValue = 0; a.toValue = Double.pi * 2; a.duration = 0.9; a.repeatCount = .infinity; a.isRemovedOnCompletion = false; ring.add(a, forKey: "turn") }
            } else { ring.removeAnimation(forKey: "turn"); ring.strokeEnd = CGFloat(min(1, max(0.02, progress))) }
        }
        // NativeGallery.tsx / GalleryOverlay.tsx 相簿多選的原始 SVG：
        // viewBox 0 0 24 24，M4.6 12.9 l4.6 4.5 L19.6 6.8，圓端圓角寬 2.1。
        // 保留相簿原比例，34pt 畫布實際白色筆畫寬 24.225pt，與同行圖標相符。
        private static func albumSelectionCheck() -> UIImage {
            let side: CGFloat = 34
            return UIGraphicsImageRenderer(size: CGSize(width: side, height: side)).image { ctx in
                let c = ctx.cgContext
                c.scaleBy(x: side / 24, y: side / 24)
                c.setStrokeColor(UIColor.white.cgColor)
                c.setLineWidth(2.1); c.setLineCap(.round); c.setLineJoin(.round)
                c.move(to: CGPoint(x: 4.6, y: 12.9))
                c.addLine(to: CGPoint(x: 9.2, y: 17.4))
                c.addLine(to: CGPoint(x: 19.6, y: 6.8))
                c.strokePath()
            }.withRenderingMode(.alwaysTemplate)
        }
        static func icon(_ id: String) -> UIImage? {
            // 用 proof293 的實機筆畫測量校正：原相機 81×97px / 範本 96×96px，
            // 參考 Instagram 81×81px、Threads 73×81px。只微縮最高邊長約 6%，
            // 相機的墨量重心低於框中心 2.82pt，獨立補償，保留視覺重量。
            if id == "camera" || id == "template" {
                let isCamera = id == "camera"
                let glyph = UIImage(systemName: isCamera ? "square.and.arrow.down" : "link", withConfiguration: UIImage.SymbolConfiguration(pointSize: 24, weight: .medium))
                let side: CGFloat = isCamera ? 30.4 : 30.1
                guard let art = ABAIGlass.uniform(glyph, box: side) else { return glyph }
                let canvas: CGFloat = 38
                return UIGraphicsImageRenderer(size: CGSize(width: canvas, height: canvas)).image { _ in
                    let inset = (canvas - side) / 2
                    art.withTintColor(.white, renderingMode: .alwaysOriginal).draw(at: CGPoint(x: inset, y: inset - (isCamera ? 1.6 : 0)))
                }.withRenderingMode(.alwaysTemplate)
            }
            let logo = ["instagram": instagram, "threads": threads, "tiktok": tiktok][id]
            guard let d = logo else { return UIImage(systemName: ["camera": "square.and.arrow.down", "template": "link", "more": "ellipsis"][id] ?? "square.and.arrow.up", withConfiguration: UIImage.SymbolConfiguration(pointSize: 24, weight: .medium)) }
            let s: CGFloat = 27, p = ABAISVGPath.parse(d, transform: CGAffineTransform(scaleX: s / 24, y: s / 24))
            return UIGraphicsImageRenderer(size: CGSize(width: s, height: s)).image { c in c.cgContext.addPath(p); UIColor.white.setFill(); c.cgContext.fillPath(using: .evenOdd) }.withRenderingMode(.alwaysTemplate)
        }
        // TikTok (Simple Icons, 24×24); 白色 template 與同行品牌標誌一致。
        static let tiktok = "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"
        static let threads = "M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z"
        static let instagram = "M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"
    }

    init(frame: CGRect, safeTop: CGFloat, count: Int, ratio: CGFloat, title: String, words: [String: String] = [:], dests list: [[String: Any]]) {
        self.count = max(1, count); self.ratio = max(0.2, ratio); self.safeTop = safeTop
        super.init(frame: frame)
        overrideUserInterfaceStyle = .dark
        // 全頁唯一的不透明底色。編輯器的原生底部玻璃可能在非同步更新後重新插入 root，
        // 所以匯出頁固定在編輯器上方；頁面內的成品、滑動列與控制項全部在底色上方。
        backgroundColor = .clear; isOpaque = false; layer.zPosition = 10000; clipsToBounds = true
        pageBackground.frame = bounds; pageBackground.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        pageBackground.backgroundColor = .black; pageBackground.isOpaque = true; pageBackground.isUserInteractionEnabled = false
        insertSubview(pageBackground, at: 0)
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
        titleL.text = title; titleL.font = .systemFont(ofSize: 16, weight: .semibold); titleL.textColor = .white; titleL.textAlignment = .center; addSubview(titleL)
        strip.showsHorizontalScrollIndicator = false; strip.decelerationRate = .fast; strip.clipsToBounds = false; strip.delegate = self; strip.contentInsetAdjustmentBehavior = .never; addSubview(strip)
        for _ in 0..<self.count { let s = Shot(); shots.append(s); strip.addSubview(s) }
        // 整張圖保留給成品。點圖沿用原來的檢視器，滑動換頁不觸發放大。
        strip.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tappedShot(_:))))
        dots.numberOfPages = self.count
        dots.hidesForSinglePage = true
        dots.isHidden = self.count < 2
        dots.backgroundStyle = .minimal
        dots.preferredCurrentPageIndicatorImage = Self.dotArt(diameter: Self.dotDiameter(distance: 0))
        updateDots(for: 0)
        dots.addTarget(self, action: #selector(changePage), for: .valueChanged)
        addSubview(dots)
        quality.tintColor = .white
        quality.backgroundColor = .clear; quality.layer.cornerRadius = 22; quality.clipsToBounds = true
        quality.addAction(UIAction { [weak self] _ in self?.toggleQuality() }, for: .touchUpInside)
        let gear = ABAIGlass.uniform(UIImage(systemName: "gearshape", withConfiguration: UIImage.SymbolConfiguration(pointSize: 20, weight: .medium)), box: 20)
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            // Apple WWDC25: popover 從實際放在 bar 的 UIBarButtonItem 形變，
            // UIView 當 sourceItem 在此裝置只顯示傳統帶箭頭 popover。
            let bar = ABAIExportFormatBar()
            bar.overrideUserInterfaceStyle = .dark
            bar.tintColor = .white
            bar.isTranslucent = true
            bar.prefersLargeTitles = false
            let appearance = UINavigationBarAppearance()
            appearance.configureWithTransparentBackground()
            appearance.backgroundColor = .clear
            appearance.shadowColor = .clear
            bar.standardAppearance = appearance
            bar.compactAppearance = appearance
            bar.scrollEdgeAppearance = appearance
            bar.compactScrollEdgeAppearance = appearance
            let item = UIBarButtonItem(image: UIImage(systemName: "gearshape", withConfiguration: UIImage.SymbolConfiguration(pointSize: 20, weight: .medium)), primaryAction: UIAction { [weak self] _ in self?.toggleQuality() })
            item.tintColor = .white
            item.accessibilityIdentifier = "export-quality"
            item.accessibilityLabel = "匯出品質"
            let navItem = UINavigationItem(title: "")
            navItem.rightBarButtonItem = item
            bar.setItems([navItem], animated: false)
            qualityBar = bar; qualityItem = item
            usesQualityBar = true
            qualityGlass.isHidden = true
            addSubview(qualityGlass)
            addSubview(bar)
        }
        #endif
        if !usesQualityBar {
            quality.setImage(gear, for: .normal)
            qualityGlass.contentView.addSubview(quality); addSubview(qualityGlass)
        }
        quality.accessibilityIdentifier = "export-quality"
        row.showsHorizontalScrollIndicator = false; row.alwaysBounceHorizontal = true; row.clipsToBounds = false; row.contentInsetAdjustmentBehavior = .never; addSubview(row)
        for s in list { let d = Dest(id: s["id"] as? String ?? "", title: s["title"] as? String ?? ""); d.button.addAction(UIAction { [weak self, weak d] _ in if let d { self?.pick(d.id) } }, for: .touchUpInside); dests.append(d); row.addSubview(d) }
        addSubview(close.box)
        close.button.setImage(ABAICrossHeader.chevron(), for: .normal)
        close.button.accessibilityIdentifier = "home"; close.button.accessibilityLabel = words["home"] ?? "返回主頁"
        close.button.addAction(UIAction { [weak self] _ in self?.requestHome() }, for: .touchUpInside)
        configureTransparentScrolls()
        for (glass, button, text) in [(continueGlass, continueButton, words["edit"] ?? "繼續編輯"), (nextGlass, nextButton, words["next"] ?? "拼下一組")] {
            addSubview(glass); glass.contentView.addSubview(button)
            button.setTitle(text, for: .normal); button.setTitleColor(.white, for: .normal)
            button.setTitleColor(UIColor.white.withAlphaComponent(0.35), for: .disabled)
            button.titleLabel?.font = .systemFont(ofSize: 14, weight: .bold)
        }
        continueButton.addAction(UIAction { [weak self] _ in self?.leave() }, for: .touchUpInside)
        nextButton.addAction(UIAction { [weak self] _ in guard let self, self.busy == nil else { return }; self.leave(next: true) }, for: .touchUpInside)
    }
    required init?(coder: NSCoder) { nil }

    private func configureTransparentScrolls() {
        for scroll in [strip, row] {
            scroll.backgroundColor = .clear; scroll.isOpaque = false
            // 禁止上下 bounce，透明玻璃列不能被 UIScrollView 自己的裁切矩形截去邊緣。
            scroll.alwaysBounceVertical = false; scroll.isDirectionalLockEnabled = true; scroll.clipsToBounds = false
            if #available(iOS 26.0, *) {
                scroll.topEdgeEffect.isHidden = true; scroll.bottomEdgeEffect.isHidden = true
                scroll.leftEdgeEffect.isHidden = true; scroll.rightEdgeEffect.isHidden = true
            }
        }
    }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        configureTransparentScrolls()
    }

    // 舊成品頁的比例與留白：最大 80% 螢幕寬、52% 螢幕高，不變更實際匯出尺寸。
    private var actionTop: CGFloat { bounds.height - max(24, safeAreaInsets.bottom) - 56 - 12 - 104 - 12 }
    private var fit: CGSize {
        let w = max(1, min(bounds.width * 0.8, bounds.width - 48))
        let h = max(1, min(bounds.height * 0.52, actionTop - 30 - (safeTop + 56) - 20))
        return w / ratio <= h ? CGSize(width: w, height: w / ratio) : CGSize(width: h * ratio, height: h)
    }
    // 用同尺寸透明畫布保留 UIPageControl 的原生間距、輔助使用及觸控區，
    // 只縮小實際圓形筆畫；離當前頁越遠，圓點逐級縮小。
    private static func dotDiameter(distance: Int) -> CGFloat {
        switch distance { case 0: return 6.5; case 1: return 6.25; case 2: return 6.0; case 3: return 5.85; default: return 5.7 }
    }
    private static func dotArt(diameter: CGFloat) -> UIImage {
        let size: CGFloat = 7
        let f = CGRect(x: (size - diameter) / 2, y: (size - diameter) / 2, width: diameter, height: diameter)
        return UIGraphicsImageRenderer(size: CGSize(width: size, height: size)).image { _ in
            UIColor.white.setFill(); UIBezierPath(ovalIn: f).fill()
        }.withRenderingMode(.alwaysTemplate)
    }
    private func updateDots(for index: Int) {
        // 不限制頁數：保持原生 UIPageControl 的完整頁碼、間距與點選。
        if dots.numberOfPages != count { dots.numberOfPages = count }
        if dots.currentPage != index { dots.currentPage = index }
        dots.accessibilityValue = "\(index + 1) / \(count)"
        guard dotImagePage != index else { return }
        dotImagePage = index
        for i in 0..<count {
            dots.setIndicatorImage(Self.dotArt(diameter: Self.dotDiameter(distance: abs(i - index))), forPage: i)
        }
    }
    private let gap: CGFloat = 8
    /// 提示字放在預覽圖上緣裡面（跟相機的提示同一個位置），不要壓在圖的邊上
    var tipY: Double { layoutIfNeeded(); return Double(strip.frame.minY + 12 + 17) }
    override func layoutSubviews() {
        super.layoutSubviews(); configureTransparentScrolls(); guard viewer == nil else { return }
        let W = bounds.width, top = safeTop + 56, f = fit
        // 讓成品底邊接近頁碼及目的地列；短比例的成品仍維持接近螢幕中心。
        // 單頁與多頁保留相同的預覽幾何，不因隱藏頁碼而下移。
        let low = actionTop - 34 - f.height
        let centered = bounds.midY + 36 - f.height / 2
        let y = max(top + 8, min(low, centered)), x = (W - f.width) / 2
        // 與編輯頁同款返回在左，設定只留一顆右上玻璃圖標。
        close.box.center = CGPoint(x: 38, y: safeTop + 22)
        qualityGlass.frame = CGRect(x: W - 60, y: safeTop, width: 44, height: 44)
        quality.frame = qualityGlass.bounds
        qualityBar?.frame = CGRect(x: 0, y: safeTop, width: W - 16, height: 44)
        titleL.adjustsFontSizeToFitWidth = true
        titleL.frame = CGRect(x: 68, y: safeTop + 11, width: max(0, W - 136), height: 22)
        strip.frame = CGRect(x: x, y: y, width: f.width, height: f.height); strip.contentSize = CGSize(width: CGFloat(count) * (f.width + gap) - gap, height: f.height)
        for (i, s) in shots.enumerated() { s.frame = CGRect(x: CGFloat(i) * (f.width + gap), y: 0, width: f.width, height: f.height) }
        let foot = y + f.height
        dots.frame = CGRect(x: 16, y: foot + 3, width: W - 32, height: 24)
        updateDots(for: page)
        // 原本的白色「已存到相簿」在這個底部區塊；改為指定的圓形匯出選項，不顯示成功或自動儲存。
        row.frame = CGRect(x: 0, y: actionTop, width: W, height: 104)
        // 只由最外面的螢幕邊界裁切；不讓捲動列在玻璃的上緣或兩側另外蓋上一塊遮罩。
        row.clipsToBounds = false
        for (i, d) in dests.enumerated() { d.frame.origin = CGPoint(x: 31 + CGFloat(i) * 88, y: 0) }
        row.contentSize = CGSize(width: 31 + CGFloat(dests.count) * 88 + 15, height: 104)
        let buttonW = (W - 48 - 16) / 2, footerY = actionTop + 104 + 12
        continueGlass.frame = CGRect(x: 24, y: footerY, width: nextGlass.isHidden ? W - 48 : buttonW, height: 56)
        nextGlass.frame = CGRect(x: 24 + buttonW + 16, y: footerY, width: buttonW, height: 56)
        continueButton.frame = continueGlass.bounds; nextButton.frame = nextGlass.bounds
    }
    @objc private func tappedShot(_ tap: UITapGestureRecognizer) {
        guard tap.state == .ended, shots[page].frame.contains(tap.location(in: strip)) else { return }
        enlarge()
    }
    @objc private func changePage() {
        let offset = CGFloat(dots.currentPage) * (fit.width + gap)
        strip.setContentOffset(CGPoint(x: offset, y: 0), animated: !UIAccessibility.isReduceMotionEnabled)
    }
    /* 手指在圖片外側（左右露出來的下一頁）也滑得動 */
    override func hitTest(_ p: CGPoint, with event: UIEvent?) -> UIView? {
        if homePending && bounds.contains(p) { return self }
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
        if n != page { page = n; updateDots(for: n); playCurrent() }
    }
    private func playCurrent() { for (i, s) in shots.enumerated() { s.active(i == page && !leaving) } }

    func shot(_ i: Int, _ url: URL, video: Bool) {
        guard shots.indices.contains(i) else { return }
        if video { shots[i].play(url); playCurrent(); return }
        let px = max(bounds.width, bounds.height) * max(1, traitCollection.displayScale) * 1.2
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let src = CGImageSourceCreateWithURL(url as CFURL, nil), let c = CGImageSourceCreateThumbnailAtIndex(src, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: px, kCGImageSourceShouldCacheImmediately: true] as CFDictionary) else { return }
            DispatchQueue.main.async { [weak self] in
                guard let self, self.shots.indices.contains(i), !self.leaving else { return }
                self.shots[i].set(UIImage(cgImage: c))
            }
        }
    }
    func stopFilms() { shots.forEach { $0.stop() } }
    func options(_ label: String, _ sections: [[String: Any]]) {
        qualityBar?.isHidden = sections.isEmpty; qualityGlass.isHidden = qualityBar != nil || sections.isEmpty
        qualitySummary = label; qualitySections = sections
        quality.accessibilityLabel = "匯出品質：" + label
        qualityItem?.accessibilityLabel = quality.accessibilityLabel
    }
    func prepareQualityMenu(parent: UIViewController) { qualityPresenter = parent }
    private func dismissQuality() {
        if let pop = qualityPopover { pop.close(); return }
        qualityPanel?.dismiss()
    }
    private func toggleQuality() {
        if let pop = qualityPopover { pop.toggle(); return }
        if qualityPanel != nil { dismissQuality(); return }
        guard busy == nil, !leaving, !homePending, viewer == nil, !qualitySections.isEmpty else { return }
        // 直接重用舊版完整的原生液態玻璃設定面板，而非讓 UIButton 的 UIMenu 改變圓形齒輪。
        let items: [[String: Any]] = qualitySections.map { section in
            let opts = (section["options"] as? [[String: Any]]) ?? []
            return ["id": section["key"] as? String ?? "", "type": "choice",
                    "title": section["title"] as? String ?? "", "options": opts,
                    "value": opts.first(where: { $0["on"] as? Bool == true })?["value"] as? String ?? ""]
        }
        let anchor = qualityGlass.frame
        let place = CGRect(x: 16, y: anchor.maxY + 8, width: bounds.width - 32, height: 1)
        let panel = ABAISettingsPanel(frame: bounds, items: items, anchor: anchor, bounds: bounds, dark: true, place: place, exportMorph: true)
        panel.onChange = { [weak self] id, value in
            self?.dests.filter { $0.state == "done" }.forEach { $0.set("idle") }
            self?.onEvent?(["type": "option", "key": id, "value": value])
        }
        panel.onClose = { [weak self, weak panel] in
            if self?.qualityPanel === panel { self?.qualityPanel = nil }
        }
        if usesQualityBar {
            // iOS 26: preserve the accepted native source-item morph. Never substitute
            // the custom overlay during a presentation/dismissal transition.
            guard let source = qualityItem, let presenter = qualityPresenter,
                  presenter.presentedViewController == nil, presenter.viewIfLoaded?.window != nil,
                  let rows = panel.exportRowsForGlass() else { return }
            let height = items.reduce(CGFloat(16)) { $0 + (($1["type"] as? String) == "choice" ? 76 : 46) }
            let pop = ABAIExportFormatPopover(content: rows, retainedPanel: panel, size: CGSize(width: bounds.width - 32, height: height))
            pop.onDismiss = { [weak self, weak pop] in
                guard let self, let pop, self.qualityPopover === pop else { return }
                self.qualityPopover = nil
                guard pop.reopen else { return }
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.window != nil, self.qualityPopover == nil else { return }
                    self.toggleQuality()
                }
            }
            panel.onExternalDismiss = { [weak pop] in pop?.close() }
            pop.modalPresentationStyle = .popover
            guard let presentation = pop.popoverPresentationController else { return }
            presentation.delegate = pop
            presentation.sourceItem = source
            // ABAIExportFormatBar only accepts touches in its gear region.
            if let bar = qualityBar { presentation.passthroughViews = [bar] }
            presentation.permittedArrowDirections = []
            presentation.popoverLayoutMargins = UIEdgeInsets(top: 58, left: 16, bottom: 8, right: 16)
            qualityPopover = pop
            presenter.present(pop, animated: true)
            return
        }
        addSubview(panel); qualityPanel = panel; panel.present()
    }
    private func pick(_ id: String) { guard busy == nil, !leaving else { return }; onEvent?(["type": "pick", "id": id]) }
    /// state：busy（progress 0～1，-1＝不知道多久）、done、idle
    func work(_ id: String, _ state: String, _ progress: Double) {
        let was = busy; busy = state == "busy" ? id : nil
        for d in dests { if d.id == id { d.set(state, progress: progress) } else if state == "busy", d.state != "idle" { d.set("idle") } }
        guard was != busy else { return }
        UIView.animate(withDuration: 0.2, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) { for d in self.dests { d.label.alpha = self.busy == nil || d.id == id ? 1 : 0.35; d.button.alpha = self.busy == nil || d.id == id ? 1 : 0.35 } }
        qualityItem?.isEnabled = busy == nil
        quality.isEnabled = busy == nil; nextButton.isEnabled = busy == nil; close.button.isEnabled = busy == nil
    }

    func enter() {
        layoutIfNeeded(); guard !UIAccessibility.isReduceMotionEnabled else { return }
        transform = CGAffineTransform(translationX: 0, y: bounds.height)
        UIView.animate(withDuration: 0.5, delay: 0, usingSpringWithDamping: 1, initialSpringVelocity: 0, options: [.allowUserInteraction]) { self.transform = .identity }
    }
    func requestHome() {
        guard !leaving, !homePending, busy == nil else { return }
        homePending = true
        onEvent?(["type": "home"])
    }
    func resumeHome() { homePending = false }
    func finishHome() {
        // 主頁已準備好才收掉匯出覆層，不會先露出跨頁編輯畫面。
        guard homePending, !leaving else { return }
        leaving = true; isUserInteractionEnabled = false
        stopFilms(); onEvent?(["type": "close", "busy": false]); removeFromSuperview()
    }
    func leave(next: Bool = false) {
        guard !leaving, !next || busy == nil else { return }; leaving = true; isUserInteractionEnabled = false; playCurrent(); onEvent?(["type": "close", "busy": busy != nil, "next": next])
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
        var at: Int { min(pics.count - 1, max(0, Int((pages.contentOffset.x / max(1, bounds.width)).rounded()))) }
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
        return ["open": !leaving, "backgroundPinned": layer.zPosition == 10000 && subviews.first === pageBackground && pageBackground.backgroundColor == .black && backgroundColor == .clear && row.backgroundColor == .clear && strip.backgroundColor == .clear && !row.clipsToBounds && !strip.clipsToBounds, "y": Double((layer.presentation() ?? layer).frame.minY), "page": page, "images": shots.map { $0.image.image != nil }, "films": shots.map(\.hasFilm), "strip": r(strip), "quality": r(qualityGlass), "qualityVisible": qualityPanel?.superview === self || qualityPopover?.viewIfLoaded?.window != nil, "qualityRetained": qualityPopover != nil || qualityPanel != nil, "pageGap": gap, "label": qualitySummary, "qualityTitle": quality.title(for: .normal) ?? "", "dots": r(dots), "dotCount": dots.numberOfPages, "dotPage": dots.currentPage, "totalPages": count, "dotDiameters": (0..<dots.numberOfPages).map { Self.dotDiameter(distance: abs($0 - page)) }, "dotsHidden": dots.isHidden, "title": r(titleL), "close": r(close.box), "viewer": viewer != nil,
                "footer": [r(continueGlass), r(nextGlass)], "footerTitles": [continueButton.title(for: .normal) ?? "", nextButton.title(for: .normal) ?? ""],
                "sections": qualitySections.map { s in ["title": s["title"] as? String ?? "", "kids": ((s["options"] as? [[String: Any]]) ?? []).map { ["title": $0["label"] as? String ?? "", "on": $0["on"] as? Bool ?? false] }] },
                "dests": dests.map { ["id": $0.id, "title": $0.label.text ?? "", "state": $0.state, "icon": $0.button.image(for: .normal) != nil, "box": r($0)] as [String: Any] }]
    }
    func press(_ id: String) {
        switch id {
        case "close", "continue": leave()
        case "home": requestHome()
        case "next": leave(next: true)
        case "expand": enlarge()
        case "shrink": shrink()
        case "nextDot": updateDots(for: min(page + 1, count - 1)); dots.sendActions(for: .valueChanged)
        case "quality": toggleQuality()
        case "dismissQuality": dismissQuality()
        default: pick(id)
        }
    }
    #endif
}

// 透明導覽列只提供右上這顆原生 UIBarButtonItem；不接管左上返回或中央標題。
private final class ABAIExportFormatBar: UINavigationBar {
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        super.point(inside: point, with: event) && point.x >= bounds.width - 76
    }
}

// iOS 原生 popover 可帶自訂互動內容；舊版的五個分段控制不必改成選單項目。
private final class ABAIExportFormatPopover: UIViewController, UIPopoverPresentationControllerDelegate {
    let rows: UIView
    let retainedPanel: ABAISettingsPanel
    var onDismiss: (() -> Void)?
    private var ready = false
    private var closeWhenReady = false
    private(set) var reopen = false
    private var closing = false
    private var finished = false
    init(content: UIView, retainedPanel: ABAISettingsPanel, size: CGSize) {
        rows = content; self.retainedPanel = retainedPanel
        super.init(nibName: nil, bundle: nil)
        preferredContentSize = size
        overrideUserInterfaceStyle = .dark
    }
    required init?(coder: NSCoder) { nil }
    override func viewDidLoad() {
        super.viewDidLoad()
        // 僅在原生 popover 內容區加深色調；UIKit 原生玻璃背景、形變與折射不替換。
        view.backgroundColor = UIColor(white: 0, alpha: 0.24); view.isOpaque = false
        rows.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(rows)
        NSLayoutConstraint.activate([
            rows.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            rows.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
            rows.topAnchor.constraint(equalTo: view.topAnchor, constant: 8),
            rows.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -8)
        ])
    }
    func adaptivePresentationStyle(for controller: UIPresentationController) -> UIModalPresentationStyle { .none }
    func adaptivePresentationStyle(for controller: UIPresentationController, traitCollection: UITraitCollection) -> UIModalPresentationStyle { .none }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        ready = true
        if closeWhenReady { DispatchQueue.main.async { [weak self] in
            if self?.closeWhenReady == true { self?.close() }
        } }
    }
    func toggle() {
        if closing || isBeingDismissed { reopen.toggle(); return }
        if !ready || isBeingPresented || closeWhenReady { closeWhenReady.toggle(); return }
        close()
    }
    func close() {
        guard !finished, !closing, !isBeingDismissed else { return }
        guard ready, !isBeingPresented else { closeWhenReady = true; return }
        closeWhenReady = false
        closing = true
        dismiss(animated: true) { [weak self] in self?.finishDismissal() }
    }
    private func finishDismissal() {
        guard !finished else { return }
        finished = true
        onDismiss?()
    }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        finishDismissal()
    }
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        guard isBeingDismissed || presentingViewController == nil else { return }
        if let coordinator = transitionCoordinator {
            coordinator.animate(alongsideTransition: nil) { [weak self] context in
                if !context.isCancelled { self?.finishDismissal() }
            }
        } else if presentingViewController == nil {
            finishDismissal()
        }
    }
}

extension NativeGlassPlugin {
    /// exportPage({ do: 'open' | 'shot' | 'options' | 'work' | 'close' | 'launch' | 'installed', … })
    @objc func exportPage(_ call: CAPPluginCall) {
        let what = call.getString("do") ?? "", list = { (k: String) in (call.getArray(k) ?? []).compactMap { $0 as? [String: Any] } }
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let root = web.superview else { call.reject("沒有畫面"); return }
            switch what {
            case "open":
                guard let parent = self.bridge?.viewController, self.exportView == nil else {
                    call.resolve(["ok": false]); return
                }
                let p = ABAIExportPage(frame: root.bounds, safeTop: root.safeAreaInsets.top, count: call.getInt("count") ?? 1, ratio: CGFloat(call.getDouble("ratio") ?? 1), title: call.getString("title") ?? "", words: (call.getObject("words") ?? [:]).compactMapValues { $0 as? String }, dests: list("dests"))
                p.prepareQualityMenu(parent: parent)
                p.onEvent = { [weak self, weak p] e in if e["type"] as? String == "close", self?.exportView === p { self?.exportView = nil }; self?.notifyListeners("exportPage", data: e) }
                p.options(call.getString("label") ?? "", list("sections"))
                p.mount(in: root, parent: parent)
                self.exportView = p
                p.enter()
                call.resolve(["ok": true, "tipY": p.tipY])
                return
            case "shot": if let u = ABAIImageCore.fileURL(from: call.getString("path") ?? "") { self.exportView?.shot(call.getInt("index") ?? 0, u, video: call.getBool("video") ?? false) }
            case "still": self.exportView?.stopFilms()
            case "options": self.exportView?.options(call.getString("label") ?? "", list("sections"))
            case "work": self.exportView?.work(call.getString("id") ?? "", call.getString("state") ?? "idle", call.getDouble("progress") ?? -1)
            case "close": self.exportView?.leave()
            case "finishHome": self.exportView?.finishHome()
            case "resumeHome": self.exportView?.resumeHome()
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
