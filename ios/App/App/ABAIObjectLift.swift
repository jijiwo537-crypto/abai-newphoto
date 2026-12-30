import UIKit
import Metal

/// 拼圖裡選中的那個物件：自己一個原生圖層。
/// 畫面分三層（物件下面、物件本身、物件上面）都掛在上層圖那個圖層底下，疊起來跟整張一模一樣。
/// 手指一動只改中間那層的位置、大小、角度，不重畫、不經過網頁；對齊、吸附、震動、對齊線也都在這裡，
/// 放手才把結果告訴網頁寫進作品。規則在 ABAIObjectGesture。
final class ABAIObjectLift {
    /// 物件與吸附的資料，單位都是作品座標
    struct Config {
        var id = "", cw = 1.0, ch = 1.0
        var cx = 0.0, cy = 0.0, w = 1.0, h = 1.0, rot = 0.0
        /// 看得到的範圍佔外框的比例（左、上、右、下）
        var ink = [0.0, 0.0, 1.0, 1.0]
        var lines = ABAIObjectGesture.Lines(cw: 1, ch: 1, xs: [], ys: [], seamXs: [], seamYs: [], midXs: [], midYs: [])
        /// 其他物件：中心 x、y，外框的左、右、上、下（同中心時縮放可以對齊它的邊）
        var mates: [[Double]] = []
        /// 縮放時邊緣還可以對齊的其他線（跨頁拼圖每一頁的左右兩邊）
        var scaleXs: [Double] = []
        /// 手指移動超過多少作品單位才算開始拖
        var slop = 3.0
        var snap = true, kMin = 0.15, kMax = 8.0
        /// 縮放時樣子不是等比變大的（空心圖形線條粗細固定…）：縮放途中要一直換上照目前大小重畫的圖
        var redraw = false
        /// 這次手勢是拉四個角或四邊的把手
        var grip: ABAIObjectGesture.Grip?
        /// 佈局格子裡的照片：在格子裡移動、縮放，外形是格子，照片永遠蓋滿它
        var cell: Cell?
    }
    /// x、y 格子中心；w、h 照片一定要蓋滿的範圍；pw、ph 現在這個倍率下照片多大（照格子自己的方向）；rot 佈局的角度。看得到的形狀是 cellMask
    struct Cell { var x = 0.0, y = 0.0, w = 1.0, h = 1.0, pw = 1.0, ph = 1.0, rot = 0.0 }
    /// 一張圖、它在整張拼圖裡的範圍（0～1），還有畫它的那一刻物件的中心、角度、已經放大幾倍
    struct Picture { let image: CGImage; let at: CGRect; var center = CGPoint.zero; var rot = 0.0; var k = 1.0; /** 畫它的時候已經被擠壓成幾倍寬、幾倍高 */ var sx = 1.0; var sy = 1.0; /** 會透出底下的東西時，合成用的同一張圖 */ var tex: MTLTexture? }
    enum Mode { case idle, waiting, drag, pinch, corner, side, done }

    private weak var host: CALayer?
    private let clip = CALayer(), object = CALayer(), above = CALayer(), guideBox = CALayer()
    private var guideLayers: [CAShapeLayer] = []
    private(set) var cfg = Config()
    /// 途中重畫的那張，用跟停下來時同一種方法縮成螢幕像素（按著跟放手才會一樣清楚）；第幾次換圖
    private var liveFit: (image: CGImage, frame: CGRect)?, turnNo = 0
    private var plain: Picture?, big: Picture?, live: Picture?, aboveFull: CGImage?, aboveFit: CGImage?
    /// 1 倍時用的那張：先平均縮成剛好等於螢幕像素（跟上層圖同一種縮法）
    private var fit: (image: CGImage, frame: CGRect)?
    /// 從換上 plain 那一刻起累積放大幾倍
    private var grown = 1.0, sx = 1.0, sy = 1.0
    /// 上一次請網頁重畫時的大小、還在等的那一次、第幾次
    private var asked = 1.0, askedX = 1.0, askedY = 1.0, askedRot = 0.0, waiting = false, askedAt = 0.0
    private(set) var redraws = 0, stale = 0.0

    /// 現在整張拼圖放大幾倍
    var zoom: () -> CGFloat = { 1 }
    /// 結果：mode＝drag／pinch／tap
    /// 手指全部離開（一根一根放開時，最後一根離開也會叫；網頁靠這個知道手勢真的結束了）
    var onIdle: (() -> Void)?
    var onEnd: ((_ mode: String, _ cx: Double, _ cy: Double, _ k: Double, _ rot: Double) -> Void)?
    var onSnap: (() -> Void)?
    /// 這次手勢真的動了（超過防誤觸的距離）
    var onMoved: (() -> Void)?
    var guideColor = UIColor.white
    /// 跨頁拼圖的分割線在哪裡（宿主圖層的座標）、多粗：對齊線不能疊在上面
    var seams: [CGFloat] = [], seamWidth: CGFloat = 0
    /// 跟 utils/seamGuide.ts 同一條算式
    static func guidePlace(_ at: CGFloat, seams: [CGFloat], center: CGFloat, seam: CGFloat, line: CGFloat, gap: CGFloat, near: CGFloat) -> CGFloat {
        guard let s = seams.first(where: { abs($0 - at) <= near }) else { return at }
        return s + (center > s + near ? 1 : -1) * (seam / 2 + gap + line / 2)
    }
    /// 上面那層只蓋一部分時的範圍（宿主圖層的座標）；nil＝整張
    var aboveBox: CGRect? { didSet { if let r = aboveBox { above.frame = r } } }
    /// 請網頁照目前的大小重畫物件：k＝從這次縮放開始算的倍率、grown＝換回來時要標的倍率
    var onRedraw: ((_ k: Double, _ grown: Double, _ rot: Double) -> Void)?
    /// 正在擠壓：現在的中心、寬高、擠壓倍率（請網頁照這個樣子重畫）
    var stretch: [String: Double]? { mode == .side ? ["cx": cfg.cx, "cy": cfg.cy, "w": cfg.w, "h": cfg.h, "sx": sx, "sy": sy] : nil }

    private(set) var mode = Mode.idle
    var active: Bool { mode != .idle }
    var attached: Bool { clip.superlayer != nil }
    private var points: [CGPoint] = [], starts: [CGPoint] = []
    private var from = Config(), d0 = 1.0, a0 = 0.0, k = 1.0, moved = false
    private var held: ABAIObjectGesture.Held?, guides: [ABAIObjectGesture.Guide] = [], speed = ABAIObjectGesture.Speed()
    private var link: CADisplayLink?
    private(set) var snaps = 0

    init() {
        let still: [String: CAAction] = ["contents": NSNull(), "position": NSNull(), "bounds": NSNull(), "transform": NSNull(), "hidden": NSNull(), "frame": NSNull(), "path": NSNull(), "sublayers": NSNull(), "anchorPoint": NSNull(), "lineWidth": NSNull(), "opacity": NSNull()]
        for l in [clip, object, above, guideBox] { l.actions = still; l.contentsGravity = .resize }
        object.minificationFilter = .trilinear; object.allowsEdgeAntialiasing = false
        clip.masksToBounds = true; clip.addSublayer(object)
    }

    /// 這次要跟底下一起合成（玻璃、馬賽克、混合模式）：整疊改由它畫，原本那幾個系統圖層先收起來
    private(set) var mix: ABAIMixLayer?
    private var due = false
    /// 上一格是直接上屏的（loose）；手指剛按下、還沒動時先直接上屏幾格（warm）：
    /// 切換上屏方式那一刻系統要等 10～27 毫秒才給畫布（12/30 實機），等到動了才切就會卡一格
    private var loose = false, warm = 0
    /// 上一次畫的時候物件的樣子；一樣就不用重畫（手指按著不動時每格都會走到這裡）
    private var posed: [Double] = []
    func blend(_ m: ABAIMixLayer?) {
        if m !== mix { posed = []; loose = false; warm = link == nil ? 0 : 3; mix?.close(); mix = m; if let l = m?.metal { clip.insertSublayer(l, at: 0) } }
        CATransaction.begin(); CATransaction.setDisableActions(true); object.isHidden = m != nil; above.isHidden = m != nil; CATransaction.commit()
    }
    /// 有改變才畫；手指在動時由每格的時鐘畫，一格最多一次
    private func paint(_ still: Bool) {
        guard let m = mix, let h = host, let p = plain, cfg.cw > 0 else { return }
        /* 手勢途中一直是直接上屏；放手（stop）才改成跟系統畫面同一次更新，換手不會差一格 */
        if !due { guard still ? loose : warm > 0 else { m.rested(); return } }
        loose = !still
        /* 畫布還沒到：留著，下一格畫那時最新的位置 */
        let drew = render(m, h, p, still); due = !drew
        if !still, drew, warm > 0 { warm -= 1 }
    }
    private func render(_ m: ABAIMixLayer, _ h: CALayer, _ p: Picture, _ still: Bool) -> Bool {
        let u = h.bounds.width / CGFloat(cfg.cw)
        if m.isGlass { return m.draw(nil, corners: [], pose: .init(cx: cfg.cx * u, cy: cfg.cy * u, w: cfg.w * u, h: cfg.h * u, rot: cfg.rot), still: still) }
        let (pic, _, frame, home, move, turn) = spot(p, h.bounds, fitted: false)
        let c = [CGPoint(x: frame.minX, y: frame.minY), CGPoint(x: frame.maxX, y: frame.minY), CGPoint(x: frame.minX, y: frame.maxY), CGPoint(x: frame.maxX, y: frame.maxY)].map { q -> CGPoint in let r = CGPoint(x: q.x - home.x, y: q.y - home.y).applying(turn); return CGPoint(x: r.x + home.x + move.x, y: r.y + home.y + move.y) }
        return m.draw(pic.tex, corners: c, pose: .init(cx: 0, cy: 0, w: 1, h: 1, rot: 0), still: still)
    }

    // MARK: 圖層

    func attach(to layer: CALayer) {
        host = layer
        if clip.superlayer !== layer { for l in [clip, above, guideBox] { l.removeFromSuperlayer(); layer.addSublayer(l) } }
    }
    func detach() {
        stop(); mode = .idle; blend(nil)
        for l in [clip, above, guideBox] { l.removeFromSuperlayer() }
        object.contents = nil; above.contents = nil; cellMask = nil; plain = nil; big = nil; live = nil; liveFit = nil; turnNo += 1; waiting = false; fit = nil; aboveFull = nil; aboveFit = nil; cfg.id = ""
    }
    /// 一次換好：設定、物件的圖（有給才換）、上面那層（nil＝不動、.some(nil)＝沒有東西）
    func update(_ c: Config, object p: Picture?, above a: CGImage??) {
        cfg = c
        if var p = p { p.center = CGPoint(x: c.cx, y: c.cy); p.rot = c.rot; plain = p; big = nil; live = nil; liveFit = nil; turnNo += 1; waiting = false; fit = nil; grown = 1; sx = 1; sy = 1; asked = 1; askedX = 1; askedY = 1; askedRot = c.rot }
        if let a = a { aboveFull = a; aboveFit = nil }
        layout()
    }
    /// 放大、旋轉時用的清楚版（同一個物件、同一個樣子，只是畫得更細）
    func sharpen(_ p: Picture, id: String) { guard id == cfg.id, plain != nil else { return }; var q = p; q.center = CGPoint(x: cfg.cx, y: cfg.cy); q.rot = cfg.rot; q.k = grown; q.sx = sx; q.sy = sy; big = q; place() }
    /// 縮放途中重畫好的那張（中心照這次縮放開始時的，縮放時中心不動）
    func redrawn(_ p: Picture?, k: Double, rot: Double, id: String, stretch s: [String: Double]? = nil) {
        guard id == cfg.id, plain != nil, let p = p, k > 0 else { waiting = false; return }
        var q = p; q.center = CGPoint(x: from.cx, y: from.cy); q.rot = rot; q.k = k; q.sx = sx; q.sy = sy
        if let s = s, let x = s["cx"], let y = s["cy"] { q.center = CGPoint(x: x, y: y); q.sx = s["sx"] ?? sx; q.sy = s["sy"] ?? sy }
        let no = turnNo, put = { [weak self] (f: (CGImage, CGRect)?) in
            guard let self = self, self.turnNo == no else { return }
            self.waiting = false; self.live = q; self.liveFit = f.map { ($0.0, $0.1) }; self.redraws += 1; self.place()
            if self.mode == .pinch || self.gripping { self.askRedraw() }   // 重畫的這段時間又變了大小：再要一張，停住時一定是最後的樣子
        }
        guard mix == nil, let b = host?.bounds, zoom() < 1.05, Double(p.image.width) > Double(p.at.width * b.width * UIScreen.main.scale) * 1.1 else { put(nil); return }
        let s = UIScreen.main.scale
        DispatchQueue.global(qos: .userInteractive).async { let f = Self.screenFit(p, b, s); DispatchQueue.main.async { put(f) } }
    }


    /// 上層圖那個圖層換了位置或大小、放大倍率變了
    func layout() {
        guard let h = host, attached else { return }
        let b = h.bounds
        CATransaction.begin(); CATransaction.setDisableActions(true)
        for l in [clip, above, guideBox] { let want = l === above ? aboveBox ?? b : b; if l.frame != want { l.frame = want; fit = nil; aboveFit = nil } }
        if let full = aboveFull {
            if aboveBox == nil, zoom() < 1.05 { if aboveFit == nil { aboveFit = ABAICollageLayerView.screenSized(full, b) ?? full }; above.contents = aboveFit } else { above.contents = full }
        } else { above.contents = nil }
        maskCell(b); place()
        CATransaction.commit()
    }
    /// 格子的形狀（間距、圓角、無縫的羽化都在裡面，跟網頁畫佈局同一支算出來的）；範圍跟 aboveBox 一樣
    var cellMask: CGImage? { didSet { maskLayer.contents = cellMask } }
    private let maskLayer = CALayer()
    private func maskCell(_ b: CGRect) {
        guard cfg.cell != nil, cellMask != nil, mix == nil else { if clip.mask != nil { clip.mask = nil }; return }
        maskLayer.actions = guideBox.actions; maskLayer.contentsGravity = .resize; maskLayer.frame = aboveBox ?? b; if clip.mask !== maskLayer { clip.mask = maskLayer }
    }
    /// 格子裡的照片：位移照格子的方向，永遠蓋滿格子
    private func cellCentre(_ c: Cell, dx: Double, dy: Double, k q: Double) -> (Double, Double) {
        let a = c.rot * .pi / 180, s = sin(a), o = cos(a), x0 = from.cx - c.x + dx, y0 = from.cy - c.y + dy
        let mx = max(0, (c.pw * q - c.w) / 2), my = max(0, (c.ph * q - c.h) / 2), lx = min(mx, max(-mx, x0 * o + y0 * s)), ly = min(my, max(-my, -x0 * s + y0 * o))
        return (c.x + lx * o - ly * s, c.y + lx * s + ly * o)
    }
    private static func screenFit(_ p: Picture, _ b: CGRect, _ s: CGFloat) -> (CGImage, CGRect)? {
        let r = CGRect(x: p.at.minX * b.width * s, y: p.at.minY * b.height * s, width: p.at.width * b.width * s, height: p.at.height * b.height * s), q = r.integral
        guard q.width > 0, q.height > 0, q.width <= 4096, q.height <= 4096,
              let c = CGContext(data: nil, width: Int(q.width), height: Int(q.height), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        c.interpolationQuality = .medium
        c.draw(p.image, in: CGRect(x: r.minX - q.minX, y: q.maxY - r.maxY, width: r.width, height: r.height))
        return c.makeImage().map { ($0, CGRect(x: q.minX / s, y: q.minY / s, width: q.width / s, height: q.height / s)) }
    }
    /// 物件現在該用哪張圖、擺在哪：圖、像素、原本的範圍、畫它那一刻的中心、移動多少、縮放旋轉
    private func spot(_ p: Picture, _ b: CGRect, fitted: Bool) -> (Picture, CGImage, CGRect, CGPoint, CGPoint, CGAffineTransform) {
        let u = b.width / CGFloat(cfg.cw), z = max(0.01, zoom())
        let same = abs(grown - p.k) < 1e-4 && abs(cfg.rot - p.rot) < 1e-3 && abs(sx - p.sx) + abs(sy - p.sy) < 1e-4
        var pic = p; if !same, let g = live ?? big { pic = g }
        var image = pic.image; let size = grown / pic.k, wide = size * sx / pic.sx, tall = size * sy / pic.sy
        if gripping || mode == .pinch, cfg.redraw || mode == .side, moved { stale = max(stale, abs(log(wide)), abs(log(tall))) }
        var frame = CGRect(x: pic.at.minX * b.width, y: pic.at.minY * b.height, width: pic.at.width * b.width, height: pic.at.height * b.height)
        if fitted, same, z < 1.05 {
            if fit == nil, let f = Self.screenFit(p, b, UIScreen.main.scale) { fit = (f.0, f.1) }
            if let f = fit { image = f.image; frame = f.frame }
        } else if fitted, !same, live != nil, z < 1.05, let f = liveFit { image = f.image; frame = f.frame }
        /* 圖是照「畫圖那一刻的中心」擺的；只有移動時對齊整數個螢幕像素，跟停下來時一樣銳利 */
        let home = CGPoint(x: pic.center.x * u, y: pic.center.y * u)
        var dx = CGFloat(cfg.cx) * u - home.x, dy = CGFloat(cfg.cy) * u - home.y
        if same { let s = UIScreen.main.scale * z; dx = (dx * s).rounded() / s; dy = (dy * s).rounded() / s }
        /* 圖裡已經帶著畫它那時的角度：先轉正、照物件自己的寬高方向放大，再轉到現在的角度 */
        return (pic, image, frame, home, CGPoint(x: dx, y: dy), same ? .identity : CGAffineTransform(rotationAngle: CGFloat(cfg.rot * .pi / 180)).scaledBy(x: CGFloat(wide), y: CGFloat(tall)).rotated(by: CGFloat(-pic.rot * .pi / 180)))
    }
    /// 物件那層照現在的位置、大小、角度擺好
    private func place() {
        guard let h = host, attached, let p = plain, cfg.cw > 0 else { return }
        if mix != nil {
            let now: [Double] = [cfg.cx, cfg.cy, cfg.w, cfg.h, cfg.rot, grown, sx, sy, Double(turnNo), Double(redraws), big == nil ? 0 : 1, Double(h.bounds.width), Double(h.bounds.height)]
            if now != posed { posed = now; due = true }
            if link == nil { paint(true) }
            return
        }
        let (_, image, frame, home, move, turn) = spot(p, h.bounds, fitted: true)
        guard frame.width > 0, frame.height > 0 else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        if object.contents == nil || (object.contents as AnyObject) !== image { object.contents = image }
        object.bounds = CGRect(origin: .zero, size: frame.size)
        object.anchorPoint = CGPoint(x: (home.x - frame.minX) / frame.width, y: (home.y - frame.minY) / frame.height)
        object.position = CGPoint(x: home.x + move.x, y: home.y + move.y)
        object.setAffineTransform(turn)
        CATransaction.commit()
    }
    /// 大小變了就請網頁重畫；一次只等一張，回來了才請下一張（最久等 0.4 秒，避免漏了一次就停住）
    private func askRedraw() {
        guard mix?.isGlass != true, moved, mode == .side || cfg.redraw && (mode == .pinch || mode == .corner), abs(log(grown / asked)) > 0.004 || abs(cfg.rot - askedRot) > 0.5 || abs(log(sx / askedX)) + abs(log(sy / askedY)) > 0.004 else { return }
        let now = CACurrentMediaTime(); if waiting, now - askedAt < 0.4 { return }
        waiting = true; askedAt = now; asked = grown; askedX = sx; askedY = sy; askedRot = cfg.rot; onRedraw?(k, grown, cfg.rot)
    }

    // MARK: 手指

    private var unitsPerPoint: Double { guard let h = host, h.bounds.width > 0 else { return 1 }; return cfg.cw / Double(h.bounds.width * max(0.01, zoom())) }
    /// 網頁確認這次是在動選中的物件 → 從手指按下的地方接手
    func grab(grip: ABAIObjectGesture.Grip?, starts s: [CGPoint], now p: [CGPoint]) -> Bool { cfg.grip = grip; let ok = grab(starts: s, now: p); if !ok { cfg.grip = nil }; return ok }
    func grab(starts s: [CGPoint], now p: [CGPoint]) -> Bool {
        guard attached, plain != nil, !p.isEmpty, p.count <= 2, s.count == p.count else { return false }
        speed.reset(); held = nil; mode = .waiting; redraws = 0; stale = 0; waiting = false
        begin(p.count == 2 ? p : s, p); return true
    }
    private func begin(_ s: [CGPoint], _ p: [CGPoint]) {
        points = p; starts = s; from = cfg; moved = false; k = 1; held = nil
        if let g = cfg.grip { mode = g.side == nil ? .corner : .side; points = [p[0]]; starts = [s[0]] } else if p.count >= 2 { mode = .pinch; d0 = max(1, dist(s)); a0 = angle(s) } else { mode = .drag }
        if link == nil {
            let l = CADisplayLink(target: Ticker { [weak self] l in self?.took("算位置") { self?.step(l) }; self?.took("重畫") { self?.paint(false) } }, selector: #selector(Ticker.tick(_:)))
            l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
            l.add(to: .main, forMode: .common); link = l; warm = 3
        }
        apply()
    }
    private func dist(_ p: [CGPoint]) -> Double { Double(hypot(p[0].x - p[1].x, p[0].y - p[1].y)) }
    private func angle(_ p: [CGPoint]) -> Double { Double(atan2(p[1].y - p[0].y, p[1].x - p[0].x)) * 180 / .pi }
    /// 手指數目變了。p＝還按著的手指（照放上來的順序）
    func fingers(_ p: [CGPoint]) {
        switch mode {
        case .idle, .waiting: return
        case .corner where p.count > touching, .side where p.count > touching: touching = p.count   // 多放一根手指不影響正在拉的把手
        case .drag where p.count == 2: finish(); begin(p, p)          // 第二根手指放上來：先記下拖到哪裡，再開始縮放
        case .drag, .pinch, .corner, .side, .done:
            if mode != .done { finish() }
            if p.isEmpty { stop(); mode = .idle; onIdle?() } else { mode = .done }   // 剩下那根手指不接著拖
        }
    }
    func move(_ p: [CGPoint]) {
        if gripping, let q = p.first { points = [q]; apply(); return }
        guard mode == .drag || mode == .pinch, p.count == points.count else { return }
        points = p; apply()
    }
    /// 正在拉把手；touching＝這時候按著幾根手指
    private var gripping: Bool { mode == .corner || mode == .side }
    private var touching = 1
    /// 專業測試：自動走的時候，哪一步佔住主執行緒最久（毫秒）
    private var spent: [String: Double] = [:]
    /// 主執行緒每一輪忙多久：commit＝把畫面交給系統；其餘＝我們自己的程式、網頁引擎的事。只在自動走的時候裝
    private var eyes: [CFRunLoopObserver] = [], woke = 0.0, handing = 0.0
    /// 主執行緒忙超過 6 毫秒的每一輪：離現身幾毫秒開始、每一段多久（醒來／處理事件／收尾）
    private var busy: [String] = [], marks: [(String, Double)] = [], shownAt = 0.0
    private func mark(_ s: String) { if drive != nil { marks.append((s, CACurrentMediaTime())) } }
    private func watch(_ on: Bool) {
        eyes.forEach { CFRunLoopRemoveObserver(CFRunLoopGetMain(), $0, .commonModes) }; eyes = []; woke = 0; handing = 0
        guard on else { return }
        busy = []; marks = []; shownAt = 0
        let keep = { [weak self] (k: String, v: Double) in guard let s = self else { return }; s.spent[k] = max(s.spent[k] ?? 0, v * 1000) }
        let add = { [weak self] (a: CFRunLoopActivity, order: CFIndex, f: @escaping () -> Void) in
            guard let o = CFRunLoopObserverCreateWithHandler(nil, a.rawValue, true, order, { _, _ in f() }) else { return }
            CFRunLoopAddObserver(CFRunLoopGetMain(), o, .commonModes); self?.eyes.append(o)
        }
        add(.afterWaiting, -.max) { [weak self] in self?.woke = CACurrentMediaTime(); self?.marks = []; self?.mark("醒") }
        add(.beforeTimers, 0) { [weak self] in self?.mark("計時") }
        add(.beforeSources, 0) { [weak self] in self?.mark("事件") }
        add(.beforeWaiting, -.max) { [weak self] in self?.mark("收尾") }
        /* 系統交畫面的那一步排在 2000000：前後各看一次時間 */
        add(.beforeWaiting, 1_999_000) { [weak self] in guard let s = self else { return }; let t = CACurrentMediaTime(); if s.woke > 0 { keep("交畫面前", t - s.woke) }; s.handing = t }
        add(.beforeWaiting, 2_001_000) { [weak self] in guard let s = self, s.handing > 0 else { return }; keep("交畫面", CACurrentMediaTime() - s.handing)
            let end = CACurrentMediaTime()
            if s.woke > 0, end - s.woke > 0.006, s.busy.count < 12 {
                var parts: [String] = []
                for (i, m) in s.marks.enumerated() { let t = ((i + 1 < s.marks.count ? s.marks[i + 1].1 : end) - m.1) * 1000; if t > 0.5 { parts.append(m.0 + String(format: "%.1f", t)) } }
                s.busy.append(String(format: "%.0f:", s.shownAt > 0 ? (s.woke - s.shownAt) * 1000 : -999) + parts.joined(separator: "+"))
            }
            s.handing = 0; s.woke = 0 }
    }
    private func took(_ what: String, _ run: () -> Void) {
        guard drive != nil else { run(); return }
        let t0 = CACurrentMediaTime(); if what == "現身" { shownAt = t0; mix?.reveal() }
        mark(what); run(); mark(what + "後"); spent[what] = max(spent[what] ?? 0, (CACurrentMediaTime() - t0) * 1000)
    }
    private func apply() {
        speed.add(CACurrentMediaTime() * 1000, points)
        let u = unitsPerPoint
        if mode == .drag {
            let dx = Double(points[0].x - starts[0].x) * u, dy = Double(points[0].y - starts[0].y) * u
            if !moved { if hypot(dx, dy) <= cfg.slop { return }; moved = true; took("現身") { onMoved?() } }
            var cx = from.cx + dx, cy = from.cy + dy, lit: [ABAIObjectGesture.Guide] = []
            if let c = cfg.cell { (cx, cy) = cellCentre(c, dx: dx, dy: dy, k: 1) } else if cfg.snap, !speed.fast {
                let r = ABAIObjectGesture.move(cfg.lines, cx: cx, cy: cy, ext: extent(from.w, from.h, from.rot), reach: max(0.75, u * 4), held: held)
                cx = r.x; cy = r.y; held = r.held; lit = r.guides
            } else { held = nil }
            cfg.cx = cx; cfg.cy = cy; show(lit)
        } else if gripping, let g = cfg.grip {
            let dx = Double(points[0].x - starts[0].x) * u, dy = Double(points[0].y - starts[0].y) * u, x = g.fx + dx, y = g.fy + dy, snap = cfg.snap && !speed.fast
            if !moved { if hypot(dx, dy) <= u * 0.5 { return }; moved = true; took("現身") { onMoved?() } }
            if mode == .corner {
                let r = ABAIObjectGesture.corner(g, x: x, y: y, snap: snap); grown *= r.k / k; k = r.k
                cfg.w = from.w * k; cfg.h = from.h * k; cfg.cx = g.px + (from.cx - g.px) * k; cfg.cy = g.py + (from.cy - g.py) * k; show(r.guides)
            } else {
                let r = ABAIObjectGesture.side(g, x: x, y: y, snap: snap); sx *= r.w / max(1e-6, cfg.w); sy *= r.h / max(1e-6, cfg.h)
                cfg.w = r.w; cfg.h = r.h; cfg.cx = r.cx; cfg.cy = r.cy; show(r.guides)
            }
            askRedraw()
        } else if mode == .pinch, points.count >= 2 {
            let d = max(1, dist(points)), turn = angle(points) - a0
            if !moved { if abs(d - d0) < 2, abs((turn + 540).truncatingRemainder(dividingBy: 360) - 180) < 2 { return }; moved = true; took("現身") { onMoved?() } }
            let lo = from.kMin, hi = max(from.kMin, from.kMax)
            var q = min(hi, max(lo, d / d0)), lit: [ABAIObjectGesture.Guide] = []
            let rot = cfg.cell == nil ? ABAIObjectGesture.rotation(base: from.rot, travel: turn).rotation : from.rot
            if let c = cfg.cell { (cfg.cx, cfg.cy) = cellCentre(c, dx: 0, dy: 0, k: q) } else if cfg.snap, !speed.fast {
                var xs = [0, cfg.cw] + cfg.scaleXs, ys = [0, cfg.ch]; let near = max(0.35, u * 0.75)
                for m in cfg.mates where m.count == 6 && abs(m[0] - from.cx) <= near && abs(m[1] - from.cy) <= near { xs += [m[0] + m[2], m[0] + m[3]]; ys += [m[1] + m[4], m[1] + m[5]] }
                let r = ABAIObjectGesture.scale(q, cx: from.cx, cy: from.cy, ext: extent(from.w, from.h, rot), xs: xs, ys: ys, perPoint: u)
                q = min(hi, max(lo, r.k)); lit = r.guides
            }
            grown *= q / k; k = q
            cfg.w = from.w * q; cfg.h = from.h * q; cfg.rot = rot; show(lit); askRedraw()
        }
        place()
    }
    private func extent(_ w: Double, _ h: Double, _ rot: Double) -> ABAIObjectGesture.Extent {
        let r = rot * .pi / 180, c = cos(r), s = sin(r)
        var e = ABAIObjectGesture.Extent(l: .infinity, r: -.infinity, t: .infinity, b: -.infinity)
        for fx in [cfg.ink[0], cfg.ink[2]] { for fy in [cfg.ink[1], cfg.ink[3]] {
            let x = (fx - 0.5) * w, y = (fy - 0.5) * h, X = x * c - y * s, Y = x * s + y * c
            e.l = min(e.l, X); e.r = max(e.r, X); e.t = min(e.t, Y); e.b = max(e.b, Y)
        } }
        return e
    }
    private func finish() {
        let how = !moved ? "tap" : mode == .drag ? "drag" : "\(mode)", r = k
        cfg.kMin = from.kMin / r; cfg.kMax = max(cfg.kMin, from.kMax / r)
        show([]); place(); moved = false; k = 1
        cfg.grip = nil; touching = 1; cfg.cell?.pw *= r; cfg.cell?.ph *= r
        onEnd?(how, cfg.cx, cfg.cy, r, cfg.rot)
    }
    /// 中途被收走（換成網頁顯示、圖層要關）：停在現在的位置
    func cancel() { guard active else { return }; if mode == .drag || mode == .pinch || gripping { finish() }; stop(); mode = .idle; onIdle?() }
    private func stop() { watch(false); link?.invalidate(); link = nil; paint(true); show([]); if let d = drive { drive = nil; d.done(["ok": false, "why": "途中被收走", "ticks": d.gaps.count, "ms": d.ms, "slowest": 0, "off": d.off, "steps": d.steps]) } }

    // MARK: 對齊線

    private func show(_ g: [ABAIObjectGesture.Guide]) {
        if g.count > guides.count { snaps += 1; took("震動") { onSnap?() } }
        guard g != guides || !g.isEmpty else { return }
        guides = g
        guard let h = host, cfg.cw > 0, cfg.ch > 0 else { return }
        let b = h.bounds, z = max(0.01, zoom()), half = 0.8 / z
        CATransaction.begin(); CATransaction.setDisableActions(true)
        while guideLayers.count < g.count {
            let l = CAShapeLayer(); l.strokeColor = guideColor.cgColor; l.fillColor = nil; l.actions = guideBox.actions
            guideBox.addSublayer(l); guideLayers.append(l)
        }
        for (i, l) in guideLayers.enumerated() {
            guard i < g.count else { if l.path != nil { l.path = nil; l.removeAllAnimations() }; continue }
            let v = g[i].vertical, len = v ? b.width : b.height, raw = CGFloat(g[i].at / (v ? cfg.cw : cfg.ch)) * len
            let beside = v ? Self.guidePlace(raw, seams: seams, center: CGFloat(cfg.cx / cfg.cw) * len, seam: seamWidth, line: half * 2, gap: 1 / UIScreen.main.scale / z, near: 0.75 * len / CGFloat(cfg.cw)) : raw
            let at = min(len - half, max(half, beside))
            let p = CGMutablePath()
            p.move(to: v ? CGPoint(x: at, y: 0) : CGPoint(x: 0, y: at)); p.addLine(to: v ? CGPoint(x: at, y: b.height) : CGPoint(x: b.width, y: at))
            l.frame = b; l.lineWidth = 1.6 / z; l.lineDashPattern = [NSNumber(value: Double(6 / z)), NSNumber(value: Double(5 / z))]; l.path = p
            if l.animation(forKey: "march") == nil, !UIAccessibility.isReduceMotionEnabled {
                let a = CABasicAnimation(keyPath: "lineDashPhase"); a.fromValue = 0; a.toValue = -11 / z; a.duration = 0.6; a.repeatCount = .infinity
                a.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120); l.add(a, forKey: "march")
            }
        }
        CATransaction.commit()
    }

    // MARK: 每一格

    private final class Ticker { let f: (CADisplayLink) -> Void; init(_ f: @escaping (CADisplayLink) -> Void) { self.f = f }; @objc func tick(_ l: CADisplayLink) { f(l) } }
    /// 專業測試：自動走的手指。每一格照時間算出位置，走完停住
    struct Drive { var from: [CGPoint]; var to: [CGPoint]; var ms: Double; var began = 0.0; var done: ([String: Any]) -> Void; var last = 0.0; var gaps: [Double] = []; var off = 0.0; var steps = 0; var shown = CGPoint(x: -1e9, y: 0) }
    var drive: Drive?
    private func step(_ l: CADisplayLink) {
        if var d = drive {
            let now = l.timestamp * 1000; if d.began == 0 { d.began = now; mix?.slow = (0, 0, 0); mix?.screen = (0, 0, 0); mix?.delays = []; spent = [:]; watch(true) } else { d.gaps.append(now - d.last); if now - d.last > 20 { spent["慢格晚叫"] = max(spent["慢格晚叫"] ?? 0, CACurrentMediaTime() * 1000 - now) } }; d.last = now
            let t = min(1, (now - d.began) / d.ms), e = t * t * (3 - 2 * t)
            let p = zip(d.from, d.to).map { CGPoint(x: $0.x + ($1.x - $0.x) * CGFloat(e), y: $0.y + ($1.y - $0.y) * CGFloat(e)) }
            drive = d; move(p)
            if let q = mix == nil ? object.presentation()?.position : CGPoint(x: cfg.cx, y: cfg.cy), hypot(q.x - d.shown.x, q.y - d.shown.y) > 0.01 { d.shown = q; d.steps += 1 }
            if mode == .drag, moved, guides.isEmpty { let u = unitsPerPoint; d.off = max(d.off, hypot(cfg.cx - from.cx - Double(p[0].x - starts[0].x) * u, cfg.cy - from.cy - Double(p[0].y - starts[0].y) * u) / u) }
            if t >= 1 {
                drive = nil; watch(false); let g = d.gaps.sorted(), sum = g.reduce(0, +)
                let w = mix?.slow; d.done(["screenGap": mix?.screen.gap ?? 0, "late": mix?.screen.late ?? 0, "firstShown": mix?.screen.first ?? 0, "busy": busy, "delay": (mix?.delays.sorted()).flatMap { $0.isEmpty ? nil : $0[$0.count / 2] } ?? 0, "spent": spent, "wait": w?.wait ?? 0, "draw": w?.draw ?? 0, "turns": w?.turns ?? 0, "slowAt": d.gaps.firstIndex(of: g.last ?? 0) ?? -1, "ticks": g.count, "ms": sum, "slowest": g.last ?? 0, "p95": g.isEmpty ? 0 : g[Int(Double(g.count - 1) * 0.95)], "off": d.off, "steps": d.steps, "maxHz": UIScreen.main.maximumFramesPerSecond, "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled])
            } else { drive = d }
            return
        }
        /* 手指停住也要繼續看：慢下來才吸附 */
        if mode == .drag || mode == .pinch || gripping { apply() }
    }
    /// 專業測試：現在的狀態
    var stat: [String: Any] {
        ["id": cfg.id, "attached": attached, "mode": "\(mode)", "cw": cfg.cw, "ch": cfg.ch, "cx": cfg.cx, "cy": cfg.cy, "w": cfg.w, "h": cfg.h, "rot": cfg.rot, "grown": grown, "guides": guides.count, "snaps": snaps, "mix": mix.map { ["glass": $0.isGlass, "frames": $0.frames, "missed": $0.missed] as [String: Any] } ?? NSNull(), "fast": speed.fast, "big": big != nil, "box": [object.frame.minX, object.frame.minY, object.frame.width, object.frame.height].map { Double($0) }, "pic": [Double(object.bounds.width), Double(object.bounds.height)], "kMin": cfg.kMin, "kMax": cfg.kMax, "redraws": redraws, "stale": stale, "above": aboveFull != nil,
         "px": plain.map { "\($0.image.width)x\($0.image.height)" } ?? "", "bigPx": big.map { "\($0.image.width)x\($0.image.height)" } ?? ""]
    }
}
