//
//  SwapThumbPlugin.swift
//  ABAI — 拼圖長按互換：跟著手指的小縮圖
//
//  網頁的畫面更新一秒最多 60 次，所以拿起、跟著手指、放開的動畫全部在原生做：
//  手指位置由原生自己讀（只看、不攔，網頁照常收到觸控），每一格由 CADisplayLink 算，ProMotion 螢幕上一秒 120 格。
//  網頁只在「拿起／底下是不是可以換的照片／放開」時講一聲。對應 utils/swapLift.ts
//

import Foundation
import Capacitor
import UIKit

/// 只看手指在哪裡：永遠不「辨識成功」、不擋別人，網頁的觸控完全不受影響
final class ABAIFingerWatch: UIGestureRecognizer {
    private(set) var finger: UITouch?
    private(set) var at = CGPoint.zero, movedAt: CFTimeInterval = 0
    var onMove: (() -> Void)?, onLift: (() -> Void)?
    override init(target: Any?, action: Selector?) {
        super.init(target: target, action: action)
        cancelsTouchesInView = false; delaysTouchesBegan = false; delaysTouchesEnded = false
    }
    override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
    override func shouldRequireFailure(of other: UIGestureRecognizer) -> Bool { false }
    override func shouldBeRequiredToFail(by other: UIGestureRecognizer) -> Bool { false }
    private var down = Set<UITouch>()
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        down.formUnion(touches)
        if finger == nil, let t = touches.first { finger = t; at = t.location(in: nil); movedAt = CACurrentMediaTime() }
    }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let f = finger, touches.contains(f) else { return }
        at = (event.predictedTouches(for: f)?.first ?? f).location(in: nil); movedAt = CACurrentMediaTime(); onMove?()
    }
    private func lift(_ touches: Set<UITouch>) {
        down.subtract(touches)
        if let f = finger, touches.contains(f) { at = f.location(in: nil); finger = nil; onLift?() }
        if down.isEmpty { state = .failed }
    }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) { lift(touches) }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { lift(touches) }
    override func reset() { finger = nil; down.removeAll() }
    /// 手指停住時回到真正的位置（預測點只在移動中有意義）
    func settledPoint(_ now: CFTimeInterval) -> CGPoint { if let f = finger, now - movedAt > 0.03 { return f.location(in: nil) }; return at }
}

/// 彈簧：response 越小越快，damping 小於 1 會輕輕超過再回來。每一格切成小步算，60 或 120 格結果一樣
struct ABAISpring {
    var value: CGFloat, velocity: CGFloat = 0, target: CGFloat
    init(_ v: CGFloat) { value = v; target = v }
    mutating func step(_ dt: CGFloat, response: CGFloat, damping: CGFloat) {
        let w = 2 * CGFloat.pi / response, n = max(1, Int((dt * 480).rounded(.up))), h = dt / CGFloat(n)
        for _ in 0..<n { velocity += (w * w * (target - value) - 2 * damping * w * velocity) * h; value += velocity * h }
    }
}

final class ABAISwapThumbView: UIView {
    enum End { case cancel, swap }
    private let picture = UIImageView()
    private var link: CADisplayLink?
    private var last: CFTimeInterval = 0
    private var scale = ABAISpring(0.5), alphaSpring = ABAISpring(0), tilt = ABAISpring(0)
    private var speed: CGFloat = 0, prevX: CGFloat?
    private var ending: (End, CFTimeInterval, CGFloat, CGFloat)?
    var point: () -> CGPoint = { .zero }
    var onGone: (() -> Void)?
    /// 測試用：畫了幾格、兩格之間最久隔多久、從哪時開始
    private(set) var ticks = 0, slowest: CFTimeInterval = 0, began: CFTimeInterval = 0, lasted: CFTimeInterval = 0, peak: CGFloat = 0
    /// 測試用：哪幾格慢了（拿起後第幾毫秒、隔了多久）
    private(set) var hitches: [[Double]] = []
    var over = false { didSet { scale.target = over ? 0.9 : 1; alphaSpring.target = over ? 0.8 : 1 } }

    init(image: UIImage, size: CGFloat) {
        super.init(frame: CGRect(x: 0, y: 0, width: size, height: size))
        isUserInteractionEnabled = false
        picture.image = image; picture.frame = bounds; picture.contentMode = .scaleAspectFill; picture.clipsToBounds = true
        picture.layer.cornerRadius = 8; picture.layer.cornerCurve = .continuous
        picture.layer.borderColor = UIColor.white.cgColor; picture.layer.borderWidth = 2
        /* 旋轉時邊緣要平滑 */
        picture.layer.allowsEdgeAntialiasing = true; layer.allowsEdgeAntialiasing = true
        layer.shadowColor = UIColor.black.cgColor; layer.shadowOpacity = 0.34; layer.shadowRadius = 9; layer.shadowOffset = CGSize(width: 0, height: 5)
        layer.shadowPath = UIBezierPath(roundedRect: bounds, cornerRadius: 8).cgPath
        addSubview(picture)
    }
    required init?(coder: NSCoder) { nil }

    func start() {
        over = false; began = CACurrentMediaTime(); center = point(); apply()
        let l = CADisplayLink(target: Relay(self), selector: #selector(Relay.tick(_:)))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
        l.add(to: .main, forMode: .common); link = l
    }
    func finish(_ how: End) { if ending == nil { ending = (how, CACurrentMediaTime(), scale.value, alphaSpring.value) } }
    func remove() { link?.invalidate(); link = nil; lasted = CACurrentMediaTime() - began; removeFromSuperview(); let f = onGone; onGone = nil; f?() }

    private func apply() {
        CATransaction.begin(); CATransaction.setDisableActions(true)
        alpha = max(0, min(1, alphaSpring.value))
        transform = CGAffineTransform(rotationAngle: tilt.value).scaledBy(x: max(0.01, scale.value), y: max(0.01, scale.value))
        CATransaction.commit()
    }
    fileprivate func tick(_ l: CADisplayLink) {
        let now = l.targetTimestamp, dt = last > 0 ? min(1.0 / 20, now - last) : l.duration
        if last > 0 { slowest = max(slowest, now - last); if now - last > 0.012, hitches.count < 60 { hitches.append([(CACurrentMediaTime() - began) * 1000, (now - last) * 1000]) } }; last = now; ticks += 1
        if let (how, t0, s0, a0) = ending {
            /* 放開：停在原地。換成功＝快速縮進照片裡；沒換＝慢一點點，縮小淡出 */
            let p = min(1, CGFloat((CACurrentMediaTime() - t0) / (how == .swap ? 0.09 : 0.14))), e = 1 - pow(1 - p, 3)
            scale.value = s0 + (s0 * (how == .swap ? 0.55 : 0.7) - s0) * e; alphaSpring.value = a0 * (1 - e); tilt.target = 0
            tilt.step(CGFloat(dt), response: 0.2, damping: 1); apply()
            if p >= 1 { remove() }
            return
        }
        let p = point()
        /* 左右移動時微微傾斜，停下來就回正；速度先濾過，手抖不會跟著晃 */
        if let x = prevX { speed += ((p.x - x) / CGFloat(max(dt, 1.0 / 240)) - speed) * min(1, CGFloat(dt) * 14) }; prevX = p.x
        tilt.target = max(-0.11, min(0.11, speed * 0.00018))
        scale.step(CGFloat(dt), response: 0.3, damping: 0.68); alphaSpring.step(CGFloat(dt), response: 0.16, damping: 1); tilt.step(CGFloat(dt), response: 0.32, damping: 0.8)
        peak = max(peak, scale.value)
        CATransaction.begin(); CATransaction.setDisableActions(true); center = p; CATransaction.commit(); apply()
    }
    /// CADisplayLink 會抓住 target 不放，隔一層才不會漏掉
    private final class Relay { weak var v: ABAISwapThumbView?; init(_ v: ABAISwapThumbView) { self.v = v }
        @objc func tick(_ l: CADisplayLink) { if let v { v.tick(l) } else { l.invalidate() } } }
}

@objc(SwapThumbPlugin)
public class SwapThumbPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SwapThumbPlugin"
    public let jsName = "ABAISwapThumb"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "move", returnType: CAPPluginReturnNone),
        CAPPluginMethod(name: "over", returnType: CAPPluginReturnNone),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "breathe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stats", returnType: CAPPluginReturnPromise),
    ]
    private var watcher: ABAIFingerWatch?
    private var thumb: ABAISwapThumbView?
    private var ready: (String, UIImage)?
    private var said = CGPoint.zero, tracked = false
    private var record: [String: Any] = [:]
    private var guardTimer: DispatchWorkItem?

    public override func load() {
        NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.thumb?.remove() }
    }
    private func screenPoint(_ call: CAPPluginCall) -> CGPoint? {
        guard let web = bridge?.webView, let x = call.getDouble("x"), let y = call.getDouble("y") else { return nil }
        return web.convert(CGPoint(x: x, y: y), to: nil)
    }

    /// 拼圖打開時先裝好（手指已經按著才裝就收不到了），關掉時拿掉
    /// 網頁端先問「在不在」才會用這個外掛（見 nativeBridge 的 nativePlugin）；沒有這個回應就會一直退回網頁畫
    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }
    @objc func watch(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? true
        DispatchQueue.main.async {
            if on, self.watcher == nil, let web = self.bridge?.webView { let w = ABAIFingerWatch(target: nil, action: nil); web.addGestureRecognizer(w); self.watcher = w }
            if !on { if let w = self.watcher { w.view?.removeGestureRecognizer(w) }; self.watcher = nil; self.thumb?.remove(); self.ready = nil }
            call.resolve()
        }
    }

    /// 手指按著、還沒拿起時先把縮圖解好，拿起那一刻才不會等
    @objc func prepare(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let s = call.getString("image") else { call.reject("缺資料"); return }
        DispatchQueue.global(qos: .userInteractive).async {
            guard let d = Data(base64Encoded: s), let raw = UIImage(data: d) else { call.reject("縮圖解不開"); return }
            let img = raw.preparingForDisplay() ?? raw
            DispatchQueue.main.async { self.ready = (id, img); call.resolve() }
        }
    }

    @objc func begin(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? "", size = CGFloat(call.getDouble("size") ?? 80)
        DispatchQueue.main.async {
            guard let win = self.bridge?.webView?.window, let p = self.screenPoint(call), let (key, img) = self.ready, key == id else { call.reject("縮圖還沒準備好"); return }
            self.thumb?.remove(); self.said = p; self.tracked = self.watcher?.finger != nil
            let v = ABAISwapThumbView(image: img, size: size)
            v.point = { [weak self] in guard let self else { return .zero }; if self.tracked, let w = self.watcher { return w.settledPoint(CACurrentMediaTime()) }; return self.said }
            self.watcher?.onLift = { [weak self] in
                /* 手指離開了網頁卻一直沒說放開（例如它剛好卡住）：最多等 0.7 秒就自己收掉，不會有縮圖留在畫面上 */
                guard let self, self.thumb != nil else { return }
                let w = DispatchWorkItem { [weak self] in self?.thumb?.finish(.cancel) }; self.guardTimer = w
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.7, execute: w)
            }
            v.onGone = { [weak self, weak v] in
                guard let self, let v else { return }
                self.record = ["ticks": v.ticks, "ms": v.lasted * 1000, "slowest": v.slowest * 1000, "peak": Double(v.peak), "tracked": self.tracked, "hitches": v.hitches, "work": MainGapProbe.shared.since(v.began), "maxHz": UIScreen.main.maximumFramesPerSecond]
                if self.thumb === v { self.thumb = nil }
            }
            win.addSubview(v); self.thumb = v; v.start()
            call.resolve(["tracked": self.tracked])
        }
    }
    @objc func move(_ call: CAPPluginCall) { DispatchQueue.main.async { if let p = self.screenPoint(call) { self.said = p } } }
    @objc func over(_ call: CAPPluginCall) { let on = call.getBool("on") ?? false; DispatchQueue.main.async { self.thumb?.over = on } }
    @objc func end(_ call: CAPPluginCall) {
        let swap = call.getBool("swap") ?? false
        DispatchQueue.main.async { self.guardTimer?.cancel(); self.guardTimer = nil; self.watcher?.onLift = nil; self.thumb?.finish(swap ? .swap : .cancel); call.resolve() }
    }
    /// 上一次拿起到收掉：畫了幾格、最久隔幾毫秒（測試用）
    @objc func stats(_ call: CAPPluginCall) { DispatchQueue.main.async { var o = self.record; o["showing"] = self.thumb != nil; o["lowPower"] = ProcessInfo.processInfo.isLowPowerModeEnabled; call.resolve(o) } }

    /// 換好的兩張照片一起輕輕「呼吸」一下：放大 2.2% 再收回。
    /// 用螢幕上已經畫好的那一塊當素材（不重畫照片），只在照片自己的範圍裡動，蓋在上面的文字、貼圖挖掉不動。
    /// quads：每張照片的四個角 [x1,y1,…,x4,y4]；holes：蓋在上面的東西；clip：預覽看得到的範圍
    @objc func breathe(_ call: CAPPluginCall) { breathe(call, tries: 24) }
    private func breathe(_ call: CAPPluginCall, tries: Int) {
        let quads = (call.getArray("quads") as? [[NSNumber]]) ?? [], holes = (call.getArray("holes") as? [[NSNumber]]) ?? [], c = (call.getArray("clip") as? [NSNumber]) ?? []
        DispatchQueue.main.async {
            /* 小縮圖還在收（最多 0.14 秒）：等它不見再拍，不然會把它一起拍進去 */
            if self.thumb != nil, tries > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 1.0 / 60) { self.breathe(call, tries: tries - 1) }; return }
            guard let web = self.bridge?.webView, let win = web.window, c.count == 4, !UIAccessibility.isReduceMotionEnabled else { call.resolve(["shown": 0]); return }
            func path(_ q: [NSNumber]) -> CGPath? {
                guard q.count == 8 else { return nil }
                let p = CGMutablePath(); for i in 0..<4 { let a = web.convert(CGPoint(x: q[i * 2].doubleValue, y: q[i * 2 + 1].doubleValue), to: win); if i == 0 { p.move(to: a) } else { p.addLine(to: a) } }; p.closeSubpath(); return p
            }
            let view = web.convert(CGRect(x: c[0].doubleValue, y: c[1].doubleValue, width: c[2].doubleValue, height: c[3].doubleValue), to: win), cut = holes.compactMap(path)
            var made: [UIView] = []
            for q in quads {
                guard var shape = path(q) else { continue }
                let whole = shape.boundingBoxOfPath, box = whole.intersection(view).integral
                guard box.width > 8, box.height > 8 else { continue }
                shape = shape.intersection(CGPath(rect: view, transform: nil)); for h in cut { shape = shape.subtracting(h) }
                guard let shot = win.resizableSnapshotView(from: box, afterScreenUpdates: false, withCapInsets: .zero) else { continue }
                let holder = UIView(frame: box); holder.isUserInteractionEnabled = false
                var t = CGAffineTransform(translationX: -box.minX, y: -box.minY)
                let mask = CAShapeLayer(); mask.path = shape.copy(using: &t); holder.layer.mask = mask
                shot.frame = holder.bounds
                /* 以照片自己的中心放大（照片有一部分在畫面外時也一樣） */
                let ax = (whole.midX - box.minX) / box.width, ay = (whole.midY - box.minY) / box.height
                shot.layer.anchorPoint = CGPoint(x: ax, y: ay); shot.layer.position = CGPoint(x: whole.midX - box.minX, y: whole.midY - box.minY)
                holder.addSubview(shot); made.append(holder)
            }
            guard !made.isEmpty else { call.resolve(["shown": 0]); return }
            CATransaction.begin()
            CATransaction.setCompletionBlock { made.forEach { $0.removeFromSuperview() }; call.resolve(["shown": made.count]) }
            for h in made {
                win.addSubview(h)
                let a = CAKeyframeAnimation(keyPath: "transform.scale")
                /* 快速鼓起、慢慢收回：sin 的上升接指數收尾，頭尾速度都是 0，不會有頓一下的感覺 */
                a.values = (0...36).map { i -> CGFloat in let x = Double(i) / 36; return 1 + 0.022 * CGFloat(pow(sin(Double.pi * pow(x, 0.62)), 2)) }
                a.duration = 0.32; a.calculationMode = .linear
                a.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
                h.subviews.first?.layer.add(a, forKey: "breathe")
            }
            CATransaction.commit()
        }
    }
}
