//
//  ABAICrossStage.swift
//  ABAI — 跨頁拼圖：整排頁面的原生畫面
//
//  兩指放大縮小整個預覽時，整排頁面（照片、佈局、文字、貼圖、影子）是同一個圖層、同一個變換，
//  由 CADisplayLink 每秒 120 格直接移動，任何兩樣東西都不可能各動各的。
//  網頁畫圖片時會把每張的邊各自取整到螢幕像素，縮放途中每張照片各自跳半格到一格，就是使用者看到的抖動。
//  網頁在底下照常跟著動；這一層只是蓋在上面，放手、網頁也停在同一個位置之後才收掉。對應 utils/crossStage.ts
//

import Foundation
import Capacitor
import UIKit
import WebKit
import Accelerate
import IOSurface

/// 一頁的圖：同一張縮成幾種大小，縮小顯示時挑最接近的那張（不會閃爍、不會糊）。
/// 放在 IOSurface 裡：畫面直接用這塊記憶體，換大小的那一格不用再複製上傳
final class ABAIStagePicture {
    let levels: [(density: CGFloat, surface: IOSurface)]
    let bytes: Int
    static func surface(_ w: Int, _ h: Int) -> IOSurface? {
        let s = IOSurface(properties: [.width: w, .height: h, .bytesPerElement: 4, .pixelFormat: kCVPixelFormatType_32BGRA])
        if let s = s, let space = CGColorSpace(name: CGColorSpace.sRGB)?.copyPropertyList() { IOSurfaceSetValue(s as IOSurfaceRef, "IOSurfaceColorSpace" as CFString, space) }
        return s
    }
    static func buffer(_ s: IOSurface) -> vImage_Buffer { vImage_Buffer(data: s.baseAddress, height: vImagePixelCount(s.height), width: vImagePixelCount(s.width), rowBytes: s.bytesPerRow) }
    /// data：RGBA 一列接一列（網頁畫布的原始像素）
    init?(rgba data: Data, w: Int, h: Int, width: CGFloat, screen: CGFloat, chain: Bool) {
        guard width > 0, w > 0, h > 0, data.count >= w * h * 4, let top = Self.surface(w, h) else { return nil }
        top.lock(options: [], seed: nil)
        var ok = false
        data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return }
            var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: base), height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4), dst = Self.buffer(top), map: [UInt8] = [2, 1, 0, 3]
            ok = vImagePermuteChannels_ARGB8888(&src, &dst, &map, vImage_Flags(kvImageNoFlags)) == kvImageNoError
        }
        guard ok else { top.unlock(options: [], seed: nil); return nil }
        var list: [(CGFloat, IOSurface)] = [(CGFloat(w) / width, top)], sum = top.allocationSize
        while chain, let last = list.last, last.0 / 1.4 > screen * 0.36 {
            let nw = max(1, Int((CGFloat(last.1.width) / 1.4).rounded())), nh = max(1, Int((CGFloat(last.1.height) / 1.4).rounded()))
            guard let next = Self.surface(nw, nh) else { break }
            next.lock(options: [], seed: nil)
            var src = Self.buffer(last.1), dst = Self.buffer(next)
            guard vImageScale_ARGB8888(&src, &dst, nil, vImage_Flags(kvImageHighQualityResampling)) == kvImageNoError else { next.unlock(options: [], seed: nil); break }
            list.append((CGFloat(nw) / width, next)); sum += next.allocationSize
        }
        for l in list { l.1.unlock(options: [], seed: nil) }
        levels = list.map { (density: $0.0, surface: $0.1) }; bytes = sum
    }
    func pick(_ need: CGFloat) -> Int { var i = 0; while i + 1 < levels.count, levels[i + 1].density >= need * 0.985 { i += 1 }; return i }
}

final class ABAICrossStageView: UIView {
    struct Plan {
        var seq = 0, ids: [String] = [], pw: CGFloat = 1, ph: CGFloat = 1, width: CGFloat = 1
        /// 頁面中心的高度（整段縮放固定不動）、預覽正中央對到的內容位置
        var cy: CGFloat = 0, anchorC: CGFloat = 0, anchorPx: CGFloat = 0
        var plus = false, base: CGFloat = 1, startDist: CGFloat = 1, min: CGFloat = 0.4, max: CGFloat = 3
        var seam: CGFloat = 1.3
        /// 空佈局的虛線（粗細永遠一個點）：x1 y1 x2 y2、一段多長
        var lines: [[CGFloat]] = []
        var controls: [String: (page: Int, dx: CGFloat, dy: CGFloat)] = [:]
    }
    struct Pose { var x: CGFloat, y: CGFloat, sx: CGFloat, sy: CGFloat }
    private let strip = CALayer()
    private var pageLayers: [CALayer] = [], seams: [CALayer] = [], shown: [Int] = []
    private var pictures: [ABAIStagePicture?] = []
    /// 放很大時才用的特寫：預覽正中央那一塊，比整頁的圖更密
    private let dashes = CALayer()
    private let closeUp = CALayer(); private var closeFrom: CGFloat = .infinity
    private(set) var plan = Plan(), z: CGFloat = 1
    var screenScale: CGFloat { window?.screen.scale ?? UIScreen.main.scale }

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false; clipsToBounds = true; isHidden = true
        strip.anchorPoint = .zero; layer.addSublayer(strip)
        closeUp.anchorPoint = .zero; closeUp.zPosition = 1; closeUp.isHidden = true; closeUp.contentsGravity = .resize; strip.addSublayer(closeUp)
        dashes.anchorPoint = .zero; dashes.zPosition = 2; strip.addSublayer(dashes)
    }
    required init?(coder: NSCoder) { nil }

    static func quiet(_ work: () -> Void) { CATransaction.begin(); CATransaction.setDisableActions(true); work(); CATransaction.commit() }

    func load(_ p: Plan, pictures pics: [ABAIStagePicture?], close: (picture: ABAIStagePicture, rect: CGRect, from: CGFloat)?, seamColor: UIColor, back: UIColor) {
        Self.quiet {
            closeUp.contents = close?.picture.levels[0].surface; closeUp.isHidden = true; closeFrom = close?.from ?? .infinity
            if let c = close { closeUp.bounds = CGRect(origin: .zero, size: c.rect.size); closeUp.position = c.rect.origin }
            plan = p; pictures = pics; z = p.base; layer.backgroundColor = back.cgColor
            while pageLayers.count > p.ids.count { pageLayers.removeLast().removeFromSuperlayer() }
            while pageLayers.count < p.ids.count {
                let l = CALayer(); l.anchorPoint = .zero; l.contentsGravity = .resize; l.minificationFilter = .linear; l.magnificationFilter = .linear
                l.allowsEdgeAntialiasing = true; strip.addSublayer(l); pageLayers.append(l)
            }
            shown = Array(repeating: -1, count: p.ids.count)
            for (i, l) in pageLayers.enumerated() { l.bounds = CGRect(x: 0, y: 0, width: p.pw, height: p.ph); l.position = CGPoint(x: CGFloat(i) * p.pw, y: 0); l.contents = nil; l.isHidden = pics[i] == nil }
            dashes.sublayers?.forEach { $0.removeFromSuperlayer() }
            for (dash, group) in Dictionary(grouping: p.lines.filter { $0.count == 5 }, by: { $0[4] }) {
                let l = CAShapeLayer(), path = CGMutablePath(); for v in group { path.move(to: CGPoint(x: v[0], y: v[1])); path.addLine(to: CGPoint(x: v[2], y: v[3])) }
                l.path = path; l.fillColor = nil; l.strokeColor = UIColor(white: 1, alpha: 0.1).cgColor; l.lineDashPattern = [NSNumber(value: Double(dash)), NSNumber(value: Double(dash))]; dashes.addSublayer(l)
            }
            while seams.count > max(0, p.ids.count - 1) { seams.removeLast().removeFromSuperlayer() }
            while seams.count < max(0, p.ids.count - 1) { let l = CALayer(); layer.addSublayer(l); seams.append(l) }
            for l in seams { l.backgroundColor = seamColor.cgColor }
        }
    }
    /// 跟網頁同一條式子（applyStripGeometry＋zoomFrame）：預覽正中央對到的內容固定不動，左右不超出可以捲動的範圍
    func pose(_ z: CGFloat) -> Pose {
        let p = plan, n = CGFloat(p.ids.count), m = max(16, (p.width - p.pw * z) / 2), extra: CGFloat = p.plus ? 52 : 0
        let total = m + n * p.pw * z + extra + max(0, m - extra), scroll = min(max(0, total - p.width), max(0, m + p.anchorC * z - p.anchorPx))
        return Pose(x: m - scroll, y: p.cy - p.ph * z / 2, sx: z, sy: z)
    }
    /// 停著的時候網頁把整排的四條邊對齊螢幕像素（applyStripPose）
    func resting(_ z: CGFloat) -> Pose {
        let q = pose(z), d = screenScale, on = { (v: CGFloat) in (v * d).rounded() / d }, w = CGFloat(plan.ids.count) * plan.pw
        return Pose(x: on(q.x), y: on(q.y), sx: max(1 / d, on(w * z)) / w, sy: max(1 / d, on(plan.ph * z)) / plan.ph)
    }
    /// settle：0＝連續位置、1＝停好的位置
    func apply(_ v: CGFloat, settle: CGFloat) {
        z = v
        var q = pose(v)
        if settle > 0 { let r = resting(v); q.x += (r.x - q.x) * settle; q.y += (r.y - q.y) * settle; q.sx += (r.sx - q.sx) * settle; q.sy += (r.sy - q.sy) * settle }
        let d = screenScale, w = (plan.seam * d).rounded() / d
        Self.quiet {
            strip.position = CGPoint(x: q.x, y: q.y); strip.transform = CATransform3DMakeScale(q.sx, q.sy, 1)
            for (i, l) in pageLayers.enumerated() {
                guard let pic = pictures[i] else { continue }
                let k = pic.pick(q.sx * d); if shown[i] != k { shown[i] = k; l.contents = pic.levels[k].surface }
            }
            dashes.sublayers?.forEach { ($0 as? CAShapeLayer)?.lineWidth = 1 / max(0.0001, q.sx) }
            let near = v < closeFrom; if closeUp.isHidden != near { closeUp.isHidden = near }
            for (i, l) in seams.enumerated() { l.frame = CGRect(x: q.x + CGFloat(i + 1) * plan.pw * q.sx - w / 2, y: q.y, width: w, height: plan.ph * q.sy) }
        }
    }
    func controlCentres() -> [String: CGPoint] {
        let q = pose(z), right = q.x + CGFloat(plan.ids.count) * plan.pw * z, bottom = q.y + plan.ph * z
        return plan.controls.mapValues { c in
            c.page < 0 ? CGPoint(x: frame.minX + right + c.dx, y: frame.minY + plan.cy + c.dy)
                : CGPoint(x: frame.minX + q.x + (CGFloat(c.page) + 0.5) * plan.pw * z + c.dx, y: frame.minY + bottom + c.dy)
        }
    }
}

/// 選中的物件：畫面拆成「下面、物件、上面」，手指一動就只移動物件那一層（規則與手勢在 ABAIObjectLift，跟創意拼圖同一套）
final class ABAICrossLiftView: UIView {
    let lift = ABAIObjectLift()
    private let below = CALayer(), host = CALayer()
    private var seams: [CALayer] = []
    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false; clipsToBounds = true; isHidden = true
        below.contentsGravity = .resize; layer.addSublayer(below); layer.addSublayer(host); lift.attach(to: host)
        lift.guideColor = UIColor(red: 0x3b / 255, green: 0x82 / 255, blue: 0xf6 / 255, alpha: 1)
    }
    required init?(coder: NSCoder) { nil }
    /// strip：整排頁面在這個畫面裡的位置；region：下面、上面那兩張圖蓋住的範圍（以整排左上角為準）
    func arrange(strip: CGRect, region: CGRect, below pic: ABAIStagePicture, seams xs: [CGFloat], seamWidth: CGFloat, seamColor: UIColor, back: UIColor) {
        ABAICrossStageView.quiet {
            layer.backgroundColor = back.cgColor; host.frame = strip
            below.contents = pic.levels[0].surface; below.frame = region.offsetBy(dx: strip.minX, dy: strip.minY)
            while seams.count > xs.count { seams.removeLast().removeFromSuperlayer() }
            while seams.count < xs.count { let l = CALayer(); layer.addSublayer(l); seams.append(l) }
            for (l, x) in zip(seams, xs) { l.backgroundColor = seamColor.cgColor; l.frame = CGRect(x: strip.minX + x - seamWidth / 2, y: strip.minY, width: seamWidth, height: strip.height) }
            lift.aboveBox = region
        }
    }
}

@objc(CrossStagePlugin)
public class CrossStagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CrossStagePlugin"
    public let jsName = "ABAICrossStage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "page", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaFingers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lift", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "grab", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drive", returnType: CAPPluginReturnPromise),
    ]
    private var touches: NativeCollageLayerPlugin.TouchTap?
    private var order: [ObjectIdentifier] = [], points: [ObjectIdentifier: CGPoint] = [:], starts: [ObjectIdentifier: CGPoint] = [:]
    private var fake: [CGPoint]?
    private var pictures: [String: ABAIStagePicture] = [:]
    private var close: (picture: ABAIStagePicture, rect: CGRect, from: CGFloat)?
    private var stage: ABAICrossStageView?
    private var link: CADisplayLink?, last: CFTimeInterval = 0
    private enum Phase { case off, fingers, settling(CFTimeInterval, CGFloat, CGFloat, CFTimeInterval), waiting }
    private var phase = Phase.off
    private var beganAt: CFTimeInterval = 0, ticks = 0, slowest: CFTimeInterval = 0, hitches: [[Double]] = [], lasted: CFTimeInterval = 0, drawn: [[Double]] = []

    public override func load() {
        NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.stop(); self?.liftView?.lift.cancel(); self?.liftView?.isHidden = true }
        NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self else { return }
            if case .off = self.phase { self.pictures = [:]; self.close = nil; self.stage?.removeFromSuperview(); self.stage = nil; self.closeLift(); self.notifyListeners("dropped", data: [:]) }
        }
    }
    private final class Relay { weak var p: CrossStagePlugin?; init(_ p: CrossStagePlugin) { self.p = p }
        @objc func tick(_ l: CADisplayLink) { if let p { p.tick(l) } else { l.invalidate() } } }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }
    /// 跨頁拼圖開著時才看手指（只看、不攔，網頁照常收到觸控）
    @objc func watch(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView else { call.resolve(); return }
            if on, self.touches == nil {
                let r = NativeCollageLayerPlugin.TouchTap(target: nil, action: nil)
                r.onTouches = { [weak self, weak web] phase, set in
                    guard let self = self, let web = web else { return }
                    for t in set { let id = ObjectIdentifier(t)
                        if phase == 2 { self.points[id] = nil; self.order.removeAll { $0 == id } } else { if self.points[id] == nil { self.order.append(id); self.starts[id] = t.location(in: web) }; self.points[id] = t.location(in: web) } }
                    self.feedLift(phase != 1)
                }
                r.onReset = { [weak self] in self?.points = [:]; self?.starts = [:]; self?.order = []; self?.feedLift(true) }
                web.addGestureRecognizer(r); self.touches = r
            } else if !on {
                self.stop(); if let r = self.touches { web.removeGestureRecognizer(r) }
                self.touches = nil; self.points = [:]; self.order = []; self.pictures = [:]; self.close = nil; self.stage?.removeFromSuperview(); self.stage = nil; self.closeLift()
            }
            call.resolve()
        }
    }
    /// id 是頁面編號；'close'＝預覽正中央的特寫（x、y、h＝在整排裡的位置，from＝放到幾倍以上才用）
    @objc func page(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let path = call.getString("path"), let w = call.getDouble("w"), let pw = call.getInt("pw"), let ph = call.getInt("ph") else { call.reject("缺參數"); return }
        let screen = UIScreen.main.scale, close = id == "close"
        let rect = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: w, height: call.getDouble("h") ?? 0), from = CGFloat(call.getDouble("from") ?? 2)
        DispatchQueue.global(qos: .userInitiated).async {
            let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path), t0 = CACurrentMediaTime()
            let pic = (try? Data(contentsOf: url, options: .alwaysMapped)).flatMap { ABAIStagePicture(rgba: $0, w: pw, h: ph, width: CGFloat(w), screen: screen, chain: !close) }
            try? FileManager.default.removeItem(at: url)
            let ms = (CACurrentMediaTime() - t0) * 1000
            DispatchQueue.main.async {
                if self.touches != nil, let pic = pic { if close { self.close = (pic, rect, from) } else { self.pictures[id] = pic } }
                call.resolve(["ok": pic != nil, "ms": ms, "mb": Double(pic?.bytes ?? 0) / 1_048_576])
            }
        }
    }
    @objc func keep(_ call: CAPPluginCall) {
        let ids = Set((call.getArray("ids") ?? []).compactMap { $0 as? String })
        DispatchQueue.main.async { self.pictures = self.pictures.filter { ids.contains($0.key) }; call.resolve() }
    }
    private var fingers: [CGPoint] { fake ?? order.compactMap { points[$0] } }

    @objc func begin(_ call: CAPPluginCall) {
        let n = { (k: String) in CGFloat(call.getDouble(k) ?? 0) }
        var p = ABAICrossStageView.Plan()
        p.seq = call.getInt("seq") ?? 0; p.ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        p.pw = n("pw"); p.ph = n("ph"); p.width = n("w"); p.cy = n("cy") - n("t"); p.anchorC = n("anchorC"); p.anchorPx = n("anchorPx")
        p.plus = call.getBool("plus") ?? false; p.base = n("base"); p.startDist = n("startDist"); p.min = n("min"); p.max = n("max"); p.seam = n("seam")
        for (id, v) in call.getObject("controls") ?? [:] { if let a = v as? [NSNumber], a.count == 3 { p.controls[id] = (page: a[0].intValue, dx: CGFloat(a[1].doubleValue), dy: CGFloat(a[2].doubleValue)) } }
        p.lines = (call.getArray("lines") ?? []).compactMap { ($0 as? [NSNumber])?.map { CGFloat($0.doubleValue) } }
        let need = (call.getArray("need") ?? []).compactMap { $0 as? String }, box = CGRect(x: n("l"), y: n("t"), width: n("w"), height: n("h"))
        let seam = UIColor(hexString: call.getString("seamColor") ?? "#2C2C2C"), back = UIColor(hexString: call.getString("back") ?? "#070707")
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview, p.pw > 0, p.ph > 0, p.base > 0, p.startDist > 0, box.width > 0, box.height > 0 else { call.resolve(["ok": false, "why": "參數"]); return }
            guard self.fingers.count >= 2 else { call.resolve(["ok": false, "why": "手指已經放開"]); return }
            guard need.allSatisfy({ self.pictures[$0] != nil }), self.close != nil else { call.resolve(["ok": false, "why": "還沒有圖"]); return }
            let v = self.stage ?? ABAICrossStageView(frame: .zero); self.stage = v
            if v.superview !== parent { parent.insertSubview(v, aboveSubview: web) }
            v.frame = web.convert(box, to: parent)
            v.load(p, pictures: p.ids.map { self.pictures[$0] }, close: self.close, seamColor: seam, back: back)
            self.phase = .fingers; self.beganAt = CACurrentMediaTime(); self.ticks = 0; self.slowest = 0; self.hitches = []; self.last = 0; self.drawn = []; self.lasted = 0
            self.step(CACurrentMediaTime(), 1); v.isHidden = false
            if self.link == nil {
                let l = CADisplayLink(target: Relay(self), selector: #selector(Relay.tick(_:)))
                l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120); l.add(to: .main, forMode: .common); self.link = l
            }
            call.resolve(["ok": true])
        }
    }
    static func rubber(_ raw: CGFloat, _ lo: CGFloat, _ hi: CGFloat) -> CGFloat { raw < lo ? lo * pow(raw / lo, 0.35) : raw > hi ? hi * pow(raw / hi, 0.35) : raw }

    /// follow：這一格往手指的位置走多少（1＝直接到）
    private func step(_ now: CFTimeInterval, _ follow: CGFloat) {
        guard let v = stage else { return }
        let p = v.plan
        switch phase {
        case .off, .waiting: return
        case .fingers:
            let f = fingers
            if f.count >= 2 {
                let want = Self.rubber(p.base * max(1, hypot(f[0].x - f[1].x, f[0].y - f[1].y)) / p.startDist, p.min, p.max)
                /* 剛接手的 0.1 秒：從網頁停好的位置（對齊螢幕像素）平順過渡到連續的位置，第一格不會跳半個像素 */
                v.apply(v.z + (want - v.z) * follow, settle: CGFloat(max(0, 1 - (now - beganAt) / 0.1)))
            } else {
                let to = min(p.max, max(p.min, v.z)); phase = .settling(now, v.z, to, abs(to - v.z) < 1e-4 ? 0.09 : 0.32); step(now, follow); return
            }
        case let .settling(t0, from, to, dur):
            let u = min(1, max(0, (now - t0) / dur)), e = CGFloat(1 - pow(1 - u, 3))
            v.apply(from + (to - from) * e, settle: e)
            if u >= 1 { phase = .waiting; lasted = now - beganAt; notifyListeners("end", data: ["seq": p.seq, "z": Double(to)]) }
        }
        NativeGlassPlugin.pinCrossControls(v.controlCentres())
    }
    private func tick(_ l: CADisplayLink) {
        let now = l.targetTimestamp, dt = last > 0 ? min(0.05, now - last) : l.duration
        if last > 0 { slowest = max(slowest, now - last); if now - last > 0.013, hitches.count < 80 { hitches.append([(now - beganAt) * 1000, (now - last) * 1000]) } }; last = now; ticks += 1
        let s0 = CACurrentMediaTime(); step(now, 1 - pow(0.28, CGFloat(dt * 60)))
        if let v = stage, drawn.count < 2400 { drawn.append([now, Double(v.z), (CACurrentMediaTime() - s0) * 1000]) }
        if case .waiting = phase { link?.invalidate(); link = nil }
    }
    private func stop() {
        link?.invalidate(); link = nil; phase = .off; stage?.isHidden = true; NativeGlassPlugin.pinCrossControls(nil)
    }
    /// 網頁也停在同一個位置、畫好了：收掉
    @objc func finish(_ call: CAPPluginCall) {
        let seq = call.getInt("seq") ?? 0
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.034) {
            if let v = self.stage, v.plan.seq == seq { if case .waiting = self.phase { self.stop() } else if call.getBool("force") == true { self.stop() } }
            call.resolve()
        }
    }
    @objc func stats(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var o: [String: Any] = ["ticks": self.ticks, "slowest": self.slowest * 1000, "ms": self.lasted * 1000, "maxHz": UIScreen.main.maximumFramesPerSecond, "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
                                    "showing": self.stage?.isHidden == false, "pages": self.pictures.count, "mb": Double(self.pictures.values.reduce(self.close?.picture.bytes ?? 0) { $0 + $1.bytes }) / 1_048_576, "hitches": self.hitches, "work": (self.drawn.map { $0[2] }.max() ?? 0)]
            if let v = self.liftView { o["lift"] = ["shown": !v.isHidden, "active": v.lift.active, "gen": self.liftReady, "cx": v.lift.cfg.cx, "cy": v.lift.cfg.cy, "w": v.lift.cfg.w, "rot": v.lift.cfg.rot, "snaps": v.lift.snaps] }
            if let v = self.stage { let q = v.pose(v.z); o["pose"] = ["x": Double(v.frame.minX + q.x), "y": Double(v.frame.minY + q.y), "z": Double(v.z)] }
            call.resolve(o)
        }
    }
    /// 測試用：假裝有兩根手指（真的手指網頁送不出來）
    @objc func qaFingers(_ call: CAPPluginCall) {
        let pts = (call.getArray("pts") ?? []).compactMap { $0 as? [NSNumber] }.map { CGPoint(x: $0[0].doubleValue, y: $0[1].doubleValue) }, off = call.getBool("off") ?? false
        DispatchQueue.main.async { let n = self.fake?.count ?? 0; self.fake = off ? nil : pts; self.feedLift(off || pts.count != n); call.resolve() }
    }

    // MARK: 選中的物件

    private var liftView: ABAICrossLiftView?, liftSeq = 0, liftReady = 0
    private lazy var snapTap = UIImpactFeedbackGenerator(style: .light)
    private func feedLift(_ changed: Bool) {
        guard let l = liftView?.lift, l.active, l.drive == nil else { return }
        if changed { l.fingers(fingers) } else { l.move(fingers) }
    }
    private func closeLift() { liftView?.lift.detach(); liftView?.removeFromSuperview(); liftView = nil; liftReady = 0 }
    /// 網頁畫布的原始像素（沒有預乘）→ 可以疊在別的東西上的圖
    private static func overlayImage(_ o: JSObject?) -> CGImage? {
        guard let o = o, let path = o["path"] as? String, let w = (o["pw"] as? NSNumber)?.intValue, let h = (o["ph"] as? NSNumber)?.intValue, w > 0, h > 0 else { return nil }
        let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
        defer { try? FileManager.default.removeItem(at: url) }
        guard let data = try? Data(contentsOf: url, options: .alwaysMapped), data.count >= w * h * 4,
              let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue), let out = c.data else { return nil }
        let ok: Bool = data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return false }
            var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: base), height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4)
            var dst = vImage_Buffer(data: out, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: c.bytesPerRow), map: [UInt8] = [2, 1, 0, 3]
            guard vImagePermuteChannels_ARGB8888(&src, &dst, &map, vImage_Flags(kvImageNoFlags)) == kvImageNoError else { return false }
            var same = dst; return vImagePremultiplyData_RGBA8888(&dst, &same, vImage_Flags(kvImageNoFlags)) == kvImageNoError
        }
        return ok ? c.makeImage() : nil
    }
    private static func rect(_ a: Any?) -> CGRect { let v = (a as? [NSNumber])?.map { CGFloat($0.doubleValue) } ?? []; return v.count == 4 ? CGRect(x: v[0], y: v[1], width: v[2], height: v[3]) : .zero }
    private static func nums(_ a: Any?) -> [Double] { (a as? [NSNumber])?.map { $0.doubleValue } ?? [] }
    private func config(_ o: JSObject, _ old: ABAIObjectLift.Config) -> ABAIObjectLift.Config {
        var c = old; let n = { (k: String, d: Double) in (o[k] as? NSNumber)?.doubleValue ?? d }
        c.id = o["id"] as? String ?? old.id; c.cw = n("cw", old.cw); c.ch = n("ch", old.ch); c.cx = n("cx", old.cx); c.cy = n("cy", old.cy); c.w = n("w", old.w); c.h = n("h", old.h); c.rot = n("rot", old.rot)
        c.kMin = n("kMin", 0.15); c.kMax = n("kMax", 8); c.slop = n("slop", 3); c.snap = (o["snap"] as? Bool) ?? true
        let ink = Self.nums(o["ink"]); if ink.count == 4 { c.ink = ink }
        c.lines = .init(cw: c.cw, ch: c.ch, xs: Self.nums(o["xs"]), ys: Self.nums(o["ys"]), seamXs: Self.nums(o["seamXs"]), seamYs: [], midXs: Self.nums(o["midXs"]), midYs: Self.nums(o["midYs"]))
        c.scaleXs = c.lines.seamXs; c.mates = []
        return c
    }
    /// 停手時先準備好三層。gen：第幾次準備（grab 時要對得上）
    @objc func lift(_ call: CAPPluginCall) {
        guard let gen = call.getInt("gen"), let cfg = call.getObject("config"), let low = call.getObject("below"), let obj = call.getObject("object") else { DispatchQueue.main.async { self.liftReady = 0; call.resolve(["ok": false]) }; return }
        let top = call.getObject("above"), big = call.getObject("big"), box = Self.rect(call.getArray("box")), strip = Self.rect(call.getArray("strip")), region = Self.rect(call.getArray("region"))
        let seams = Self.nums(call.getArray("seams")).map { CGFloat($0) }, seamWidth = CGFloat(call.getDouble("seam") ?? 1.3), seamColor = UIColor(hexString: call.getString("seamColor") ?? "#2C2C2C"), back = UIColor(hexString: call.getString("back") ?? "#070707")
        DispatchQueue.global(qos: .userInitiated).async {
            let t0 = CACurrentMediaTime(), url = URL(fileURLWithPath: ((low["path"] as? String) ?? "").replacingOccurrences(of: "file://", with: ""))
            let pic = (try? Data(contentsOf: url, options: .alwaysMapped)).flatMap { ABAIStagePicture(rgba: $0, w: (low["pw"] as? NSNumber)?.intValue ?? 0, h: (low["ph"] as? NSNumber)?.intValue ?? 0, width: region.width, screen: 1, chain: false) }
            try? FileManager.default.removeItem(at: url)
            let o = Self.overlayImage(obj), a = Self.overlayImage(top), b = Self.overlayImage(big), ms = (CACurrentMediaTime() - t0) * 1000
            DispatchQueue.main.async {
                guard self.touches != nil, let web = self.bridge?.webView, let parent = web.superview, let pic = pic, let o = o, top == nil || a != nil else { self.liftReady = 0; call.resolve(["ok": false, "why": "圖讀不到"]); return }
                if let v = self.liftView, v.lift.active || !v.isHidden { call.resolve(["ok": false, "why": "正在動"]); return }
                let v = self.liftView ?? self.makeLiftView(); self.liftView = v
                if v.superview !== parent { parent.insertSubview(v, aboveSubview: web) }
                v.frame = web.convert(box, to: parent); v.arrange(strip: strip, region: region, below: pic, seams: seams, seamWidth: seamWidth, seamColor: seamColor, back: back)
                let c = self.config(cfg, .init())
                v.lift.update(c, object: .init(image: o, at: Self.rect(obj["at"])), above: .some(a)); if let b = b { v.lift.sharpen(.init(image: b, at: Self.rect(big?["at"])), id: c.id) }
                self.liftReady = gen; let px = { (i: CGImage?) in Double((i?.bytesPerRow ?? 0) * (i?.height ?? 0)) }
                call.resolve(["ok": true, "ms": ms, "mb": (Double(pic.bytes) + px(o) + px(a) + px(b)) / 1_048_576])
            }
        }
    }
    private func makeLiftView() -> ABAICrossLiftView {
        let v = ABAICrossLiftView(frame: .zero), l = v.lift
        l.onSnap = { [weak self] in self?.snapTap.impactOccurred(intensity: 0.7); self?.snapTap.prepare() }
        l.onMoved = { [weak self, weak v] in guard let self = self, let v = v else { return }; v.isHidden = false; self.notifyListeners("lifted", data: ["seq": self.liftSeq, "pinch": v.lift.mode == .pinch]) }
        l.onEnd = { [weak self] mode, cx, cy, k, rot in guard let self = self else { return }; self.notifyListeners("object", data: ["seq": self.liftSeq, "mode": mode, "cx": cx, "cy": cy, "k": k, "rot": rot, "fingers": self.fingers.count]) }
        return v
    }
    /// 手指按在選中的物件上：從現在起由原生移動它
    @objc func grab(_ call: CAPPluginCall) {
        let gen = call.getInt("gen") ?? 0, seq = call.getInt("seq") ?? 0, cfg = call.getObject("config") ?? [:]
        DispatchQueue.main.async {
            guard let v = self.liftView, gen > 0, gen == self.liftReady else { call.resolve(["ok": false, "why": "原生還沒有圖"]); return }
            let l = v.lift, now = self.fingers; if l.active || (!v.isHidden && l.cfg.id != cfg["id"] as? String) { call.resolve(["ok": false, "why": "上一次還沒收好"]); return }
            guard !now.isEmpty, now.count <= 2 else { call.resolve(["ok": false, "why": "手指已經放開"]); return }
            let c = self.config(cfg, l.cfg)
            guard abs(c.cx - l.cfg.cx) < 0.05, abs(c.cy - l.cfg.cy) < 0.05, abs(c.w - l.cfg.w) < 0.05, abs(c.rot - l.cfg.rot) < 0.05, c.id == l.cfg.id else { call.resolve(["ok": false, "why": "位置不同"]); return }
            l.update(c, object: nil, above: .none); self.liftSeq = seq; self.snapTap.prepare()
            call.resolve(["ok": l.grab(starts: self.fake ?? self.order.compactMap { self.starts[$0] ?? self.points[$0] }, now: now)])
        }
    }
    /// 網頁也畫在新位置了：收掉（又開始動了就不收）。force：長按互換等別的動作要接手
    @objc func drop(_ call: CAPPluginCall) {
        let seq = call.getInt("seq") ?? 0, force = call.getBool("force") ?? false
        DispatchQueue.main.asyncAfter(deadline: .now() + (force ? 0 : 0.034)) {
            if let v = self.liftView, force || seq == self.liftSeq { if force { v.lift.cancel() }; if !v.lift.active { v.isHidden = true } }
            call.resolve(["hidden": self.liftView?.isHidden ?? true])
        }
    }
    /// 測試用：自動走的手指，回傳每秒幾格、最久一格、跟手指差多少
    @objc func drive(_ call: CAPPluginCall) {
        let read = { (k: String) in (call.getArray(k) ?? []).compactMap { $0 as? [NSNumber] }.map { CGPoint(x: $0[0].doubleValue, y: $0[1].doubleValue) } }, a = read("from"), b = read("to"), ms = call.getDouble("ms") ?? 800
        DispatchQueue.main.async {
            guard let l = self.liftView?.lift, l.active, !a.isEmpty, a.count == b.count else { call.resolve(["ok": false, "why": "沒有接手"]); return }
            l.drive = .init(from: a, to: b, ms: ms, done: { call.resolve($0) })
        }
    }
}
