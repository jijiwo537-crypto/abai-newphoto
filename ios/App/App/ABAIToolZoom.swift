//
//  ABAIToolZoom.swift
//  美顏、仿色的照片縮放：手指期間由原生每秒 120 格畫（網頁最多 60 格）。
//  照片停著時先把那張畫布原封不動複製一份給原生；手指下來，網頁照舊用同一套公式自己縮放（utils/zoomDriver.ts），
//  原生同時收到同樣的手指、算出同樣的位置，畫在網頁「下面」；上屏之後網頁才把自己的照片藏起來露出它。
//  所以任何時候收掉原生，網頁都已經在對的位置，不會跳；按鈕、色票一直是網頁那份，不會被蓋住。
//
import UIKit
import Metal
import Capacitor

@objc(ToolZoomPlugin)
public class ToolZoomPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ToolZoomPlugin"
    public let jsName = "ABAIToolZoom"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "arm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "done", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "off", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "zoomTouch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "zoomStat", returnType: CAPPluginReturnPromise),
    ]
    private struct Cfg { var gen: Int, stage: CGRect, photo: CGRect, radius: CGFloat, back: SIMD4<Float>, two: Bool, blocks: [CGRect] }
    private var cfg: Cfg?
    private var tex: MTLTexture?
    private let zoom = ABAIPhotoZoom()
    private var view: ABAIZoomView?, backView: UIView?
    private var device: MTLDevice?, queue: MTLCommandQueue?
    private var shown = false, seq = 0, mine = false
    private var link: CADisplayLink?, last: CFTimeInterval = 0, drawn: ABAIPhotoZoom.Cam?
    private var rec: NativeCollageLayerPlugin.TouchTap?
    private var pts: [ObjectIdentifier: CGPoint] = [:], order: [ObjectIdentifier] = [], fed = 0
    private var stat: [String: Double] = [:]
    private var memory: NSObjectProtocol?
    private final class Tick { let f: (CADisplayLink) -> Void; init(_ f: @escaping (CADisplayLink) -> Void) { self.f = f }; @objc func tick(_ l: CADisplayLink) { f(l) } }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }

    private func cam(_ call: CAPPluginCall) -> ABAIPhotoZoom.Cam? {
        guard let c = call.getArray("cam") as? [Double], c.count == 3, c.allSatisfy({ $0.isFinite }), c[0] > 0 else { return nil }
        return .init(k: c[0], tx: c[1], ty: c[2])
    }
    private func rect(_ v: Any?) -> CGRect? {
        guard let a = v as? [Double], a.count == 4, a.allSatisfy({ $0.isFinite }), a[2] > 0, a[3] > 0 else { return nil }
        return CGRect(x: a[0], y: a[1], width: a[2], height: a[3])
    }
    /// 照片停好了：收下這張畫布的像素、照片 1 倍時在哪、現在的倍率。path 沒帶＝像素沒變，只更新位置
    @objc func arm(_ call: CAPPluginCall) {
        guard let stage = rect(call.getArray("stage")), let photo = rect(call.getArray("photo")), let gen = call.getInt("gen"), let start = cam(call) else { call.reject("缺參數"); return }
        let pw = call.getInt("pw") ?? 0, ph = call.getInt("ph") ?? 0, path = call.getString("path")
        let b = (call.getArray("back") as? [Double]) ?? [8, 8, 8], back = b.count == 3 ? SIMD4(Float(b[0] / 255), Float(b[1] / 255), Float(b[2] / 255), 1) : SIMD4<Float>(0, 0, 0, 1)
        let blocks = ((call.getArray("blocks") as? [[Double]]) ?? []).compactMap { rect($0) }
        let next = Cfg(gen: gen, stage: stage, photo: photo, radius: CGFloat(call.getDouble("radius") ?? 0), back: back, two: call.getBool("two") ?? false, blocks: blocks), top = call.getDouble("max") ?? 6
        DispatchQueue.main.async {
            if self.device == nil { self.device = MTLCreateSystemDefaultDevice(); self.queue = self.device?.makeCommandQueue() }
            guard let dev = self.device else { call.resolve(["ok": false]); return }
            DispatchQueue.global(qos: .userInitiated).async {
                var fresh: MTLTexture?
                if let path = path, let url = ABAIImageCore.fileURL(from: path) {
                    if pw > 0, ph > 0, pw * ph <= 6_000_000, let d = try? Data(contentsOf: url, options: .alwaysMapped), d.count == pw * ph * 4 {
                        let t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm_srgb, width: pw, height: ph, mipmapped: false); t.usage = .shaderRead; t.storageMode = .shared
                        fresh = dev.makeTexture(descriptor: t)
                        d.withUnsafeBytes { p in if let a = p.baseAddress { fresh?.replace(region: MTLRegionMake2D(0, 0, pw, ph), mipmapLevel: 0, withBytes: a, bytesPerRow: pw * 4) } }
                    }
                    try? FileManager.default.removeItem(at: url)
                }
                DispatchQueue.main.async {
                    /* 正在縮放：這時候不能換（網頁會等停好再送一次） */
                    guard self.link == nil, !self.shown, let web = self.bridge?.webView else { call.resolve(["ok": false, "why": "正在縮放"]); return }
                    if path != nil { self.tex = fresh }
                    guard self.tex != nil else { self.cfg = nil; call.resolve(["ok": false, "why": "沒有圖"]); return }
                    self.cfg = next; self.zoom.max = top
                    self.zoom.box = .init(w: Double(stage.width), h: Double(stage.height), pw: Double(photo.width), ph: Double(photo.height), ox: Double(photo.midX - stage.midX), oy: Double(photo.midY - stage.midY))
                    if !self.zoom.held { self.zoom.set(start) }
                    self.prepare(web)
                    call.resolve(["ok": true])
                }
            }
        }
    }
    private func prepare(_ web: WKWebView) {
        if web.isOpaque { NativePreviewPlugin.setWebTransparent(web, true); mine = true }
        if view == nil, let d = device, let q = queue { view = ABAIZoomView(device: d, queue: q); view?.space(CGColorSpace(name: CGColorSpace.sRGB)) }
        if memory == nil { memory = NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in guard let self = self, !self.shown else { return }; self.tex = nil; self.cfg = nil; self.notifyListeners("lost", data: [:]) } }
        guard rec == nil else { return }
        let r = NativeCollageLayerPlugin.TouchTap(target: nil, action: nil)
        r.onTouches = { [weak self, weak web] phase, touches in
            guard let self = self, let web = web else { return }
            for t in touches { self.finger(phase, ObjectIdentifier(t), t.location(in: web)) }
        }
        r.onReset = { [weak self] in guard let self = self, !self.pts.isEmpty else { return }; self.pts = [:]; self.order = []; self.feed() }
        web.addGestureRecognizer(r); rec = r
    }
    @objc func sync(_ call: CAPPluginCall) {
        let c = cam(call)
        DispatchQueue.main.async { if let c = c, self.link == nil, !self.zoom.held { self.zoom.set(c) }; call.resolve() }
    }

    // MARK: 手指（跟網頁收到的同一批；規則也跟網頁一樣：美顏只認兩指，按在按鈕上的不算）
    private func finger(_ phase: Int, _ id: ObjectIdentifier, _ p: CGPoint) {
        switch phase {
        case 0:
            guard let c = cfg, c.stage.contains(p), !c.blocks.contains(where: { $0.contains(p) }) else { return }
            pts[id] = p; order.append(id); feed()
        case 1:
            guard pts[id] != nil else { return }
            pts[id] = p; if fed > 0 { zoom.move(points(), CACurrentMediaTime()) }
        default:
            guard pts[id] != nil else { return }
            pts[id] = nil; order.removeAll { $0 == id }; feed()
        }
        if shown, zoom.busy { run() }
    }
    private func points() -> [ABAIPhotoZoom.Pt] {
        guard let c = cfg else { return [] }
        return order.compactMap { pts[$0] }.map { .init(x: Double($0.x - c.stage.midX), y: Double($0.y - c.stage.midY)) }
    }
    private func feed() {
        let p = points(), n = cfg?.two == true && p.count < 2 ? 0 : p.count
        if n == 0, fed == 0 { return }
        fed = n; zoom.fingers(n == 0 ? [] : p, CACurrentMediaTime())
    }

    // MARK: 畫
    private func run() {
        guard link == nil else { return }
        last = 0
        let l = CADisplayLink(target: Tick { [weak self] l in self?.tick(l) }, selector: #selector(Tick.tick(_:)))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
        l.add(to: .main, forMode: .common); link = l
    }
    private func draw(first: Bool) -> Bool {
        guard let z = view, let t = tex, let c = cfg, let web = bridge?.webView else { return false }
        let q = zoom.cam, k = CGFloat(q.k), p = c.photo, mx = c.stage.midX, my = c.stage.midY
        let r = CGRect(x: mx + CGFloat(q.tx) + k * (p.minX - mx) + web.frame.minX - z.frame.minX, y: my + CGFloat(q.ty) + k * (p.minY - my) + web.frame.minY - z.frame.minY, width: p.width * k, height: p.height * k)
        guard z.draw(t, photo: r, radius: c.radius * k, bg: c.back, first: first) else { return false }
        drawn = q; return true
    }
    /// 網頁開始動照片了：叫出原生那張。ok＝已經上屏，網頁可以把自己的照片藏起來
    @objc func begin(_ call: CAPPluginCall) {
        let gen = call.getInt("gen") ?? -1, n = call.getInt("seq") ?? 0
        DispatchQueue.main.async {
            let no = { (why: String) in self.stat["refused", default: 0] += 1; call.resolve(["ok": false, "why": why]) }
            guard let c = self.cfg, c.gen == gen, self.tex != nil, let v = self.view, let web = self.bridge?.webView, let parent = web.superview else { no("沒備好"); return }
            guard self.zoom.busy || self.zoom.held else { no("手指已經放開"); return }
            if web.isOpaque { NativePreviewPlugin.setWebTransparent(web, true); no("網頁不透明"); return }
            self.seq = n
            if !self.shown {
                let s = web.window?.screen.scale ?? UIScreen.main.scale, r = c.stage.offsetBy(dx: web.frame.minX, dy: web.frame.minY)
                CATransaction.begin(); CATransaction.setDisableActions(true)
                let b = self.backView ?? UIView(); self.backView = b; b.isUserInteractionEnabled = false; b.frame = web.frame
                b.backgroundColor = UIColor(red: CGFloat(c.back.x), green: CGFloat(c.back.y), blue: CGFloat(c.back.z), alpha: 1); b.isHidden = false
                parent.insertSubview(b, belowSubview: web); parent.insertSubview(v, belowSubview: web)
                v.contentScaleFactor = s; let x0 = (r.minX * s).rounded(.down) / s, y0 = (r.minY * s).rounded(.down) / s
                v.frame = CGRect(x: x0, y: y0, width: (r.maxX * s).rounded(.up) / s - x0, height: (r.maxY * s).rounded(.up) / s - y0); v.isHidden = false
                let ok = self.draw(first: true); if !ok { v.isHidden = true; b.isHidden = true }
                CATransaction.commit()
                guard ok else { no("畫不出來"); return }
                self.shown = true; self.stat["starts", default: 0] += 1
            }
            self.run(); call.resolve(["ok": true])
        }
    }
    private func tick(_ l: CADisplayLink) {
        let now = l.targetTimestamp, dt = last > 0 ? now - last : l.duration
        if last > 0 { stat["ticks", default: 0] += 1; stat["gapMax"] = Swift.max(stat["gapMax"] ?? 0, dt * 1000); if dt > 0.0125 { stat["late", default: 0] += 1 } }
        last = now
        if zoom.mode == .settle { _ = zoom.step(Swift.min(dt, 0.05)) }
        if drawn != zoom.cam { if draw(first: false) { stat["draws", default: 0] += 1 } else { stat["missed", default: 0] += 1 } }
        guard !zoom.busy, !zoom.held, drawn == zoom.cam else { return }
        link?.invalidate(); link = nil; stat["ends", default: 0] += 1
        notifyListeners("end", data: ["seq": seq, "k": zoom.cam.k, "tx": zoom.cam.tx, "ty": zoom.cam.ty])
    }
    /// 網頁自己的照片已經放回畫面上了：收掉原生這張。seq 不是最新的＝手指又下來了，不收
    @objc func done(_ call: CAPPluginCall) {
        let n = call.getInt("seq") ?? -1
        DispatchQueue.main.async { if n == self.seq, self.shown { self.stat["handBack", default: 0] += 1; self.hide() }; call.resolve() }
    }
    private func hide() {
        link?.invalidate(); link = nil; shown = false; drawn = nil
        CATransaction.begin(); CATransaction.setDisableActions(true); view?.isHidden = true; backView?.isHidden = true; CATransaction.commit()
    }
    /// 離開這一頁：全部放掉
    @objc func off(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.hide(); self.view?.removeFromSuperview(); self.view = nil; self.backView?.removeFromSuperview(); self.backView = nil
            self.tex = nil; self.cfg = nil; self.pts = [:]; self.order = []; self.fed = 0; self.zoom.fingers([], 0); self.zoom.set(.init(k: 1, tx: 0, ty: 0))
            if let r = self.rec { r.view?.removeGestureRecognizer(r); self.rec = nil }
            if let o = self.memory { NotificationCenter.default.removeObserver(o); self.memory = nil }
            /* 編輯頁的原生預覽還在用透明的網頁時不能關 */
            if self.mine, let web = self.bridge?.webView, !(web.superview?.subviews.contains { $0 is ABAIMetalView } ?? false) { NativePreviewPlugin.setWebTransparent(web, false) }
            self.mine = false; call.resolve()
        }
    }

    // MARK: 測試
    private static var keys: [Int: NSObject] = [:]
    @objc func zoomTouch(_ call: CAPPluginCall) {
        let ty = call.getString("type") ?? "", id = call.getInt("id") ?? 0, p = CGPoint(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0)
        DispatchQueue.main.async { let k = Self.keys[id] ?? NSObject(); Self.keys[id] = k; self.finger(ty == "down" ? 0 : ty == "move" ? 1 : 2, ObjectIdentifier(k), p); call.resolve() }
    }
    @objc func zoomStat(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var r: [String: Any] = self.stat; r["shown"] = self.shown; r["k"] = self.zoom.cam.k; r["tx"] = self.zoom.cam.tx; r["ty"] = self.zoom.cam.ty; r["mode"] = self.zoom.mode.rawValue; r["on"] = self.cfg != nil; r["mb"] = Double((self.tex?.allocatedSize ?? 0)) / 1_048_576
            if call.getBool("reset") ?? false { self.stat = [:] }
            call.resolve(r)
        }
    }
}
