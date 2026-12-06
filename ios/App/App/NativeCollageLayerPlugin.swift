//
//  NativeCollageLayerPlugin.swift
//  ABAI — 拼圖的原生照片層（12/6 總計畫 P3 第一段）
//
//  做法跟 NativePreviewPlugin 一樣：Metal 畫面放在 WebView「底下」，網頁把照片格子挖成透明，
//  照片本身由 Core Image 直接從原圖畫到螢幕解析度（放大、捏合、拖動每一格都是最清楚的，不用網頁的替身）。
//  背景、邊框、貼圖、文字還是網頁畫、疊在上面。
//
//  網頁那邊：utils/nativeCollageLayer.ts
//    show()                        建立 Metal 畫面、WebView 變透明
//    update({ cells: [{ path, l, t, r, b, ix, iy, iw, ih }] })
//        每一格：l/t/r/b ＝格子在畫面上的範圍；ix/iy/iw/ih ＝整張照片（原圖整張）在畫面上的位置。單位都是 WebView 的 CSS 點。
//    hide()
//  第一段：沒有任何調整的照片。第二段：單張照片的濾鏡＋調節（cells[].cube ＝色表的鍵；update 的 cubes 送色表本身，
//  33³ Float32 RGBA、紅色變化最快，跟網頁照片同一份 bakePhotoFxLut）。特效、構圖、無縫的格子網頁照舊自己畫。
//  色彩：線性 P3、16 位元浮點，不開 EDR（使用者規定一律一般亮度）。
//

import Foundation
import Capacitor
import CoreImage
import Metal
import MetalKit
import UIKit
import WebKit

final class ABAICollageLayerView: MTKView, MTKViewDelegate {
    struct Cell { let path: String; let rect: CGRect; let place: CGRect; var cube: String? = nil }
    /// 單張照片的濾鏡＋調節（網頁烤好的 33³ 色表，鍵 → 色表）。P3 第二段
    var cubes: [String: ABAIImageCore.Cube] = [:]
    private let commandQueue: MTLCommandQueue
    private let ciContext: CIContext
    var cells: [Cell] = [] { didSet { setNeedsDisplay() } }
    /// 網頁挖透明的那幾層原本的底色（外層先畫）：照片底下先補回來，畫面其他地方的顏色不會變
    var backs: [(rect: CGRect, color: CIColor)] = [] { didSet { setNeedsDisplay() } }
    /// 每張照片解好的版本（照片路徑 → 解到多大、影像）。只在需要更清楚時才重解
    private var decoded: [String: (side: Int, image: CIImage)] = [:]
    private var pending: Set<String> = []
    private let loadQueue = DispatchQueue(label: "abai.collagelayer.load", qos: .userInitiated)
    /// 畫好一格就回報（網頁等到原生真的畫出來才把格子挖空，不會閃一下黑）
    var onDrawn: ((Int) -> Void)?
    var generation = 0

    static func make() -> ABAICollageLayerView? {
        guard let device = MTLCreateSystemDefaultDevice(), let q = device.makeCommandQueue() else { return nil }
        return ABAICollageLayerView(device: device, queue: q)
    }

    private init(device: MTLDevice, queue q: MTLCommandQueue) {
        commandQueue = q
        ciContext = CIContext(mtlDevice: device, options: [
            .workingColorSpace: ABAIImageCore.linearP3,
            .workingFormat: CIFormat.RGBAh,
            .cacheIntermediates: false,
        ])
        super.init(frame: .zero, device: device)
        delegate = self
        isPaused = true
        enableSetNeedsDisplay = true
        framebufferOnly = false
        isOpaque = false
        backgroundColor = .clear
        clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        colorPixelFormat = .rgba16Float
        if let layer = layer as? CAMetalLayer {
            layer.colorspace = ABAIImageCore.linearP3
            if #available(iOS 16.0, *) { layer.wantsExtendedDynamicRangeContent = false }   // 不開 EDR
            layer.isOpaque = false
        }
        isUserInteractionEnabled = false
    }

    required init(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { setNeedsDisplay() }

    /// 放掉所有解好的照片（記憶體警告、關掉時）
    func purge() { decoded.removeAll() }

    /// 這張照片要解到多大（長邊像素）：畫面上整張照片的長邊 × 螢幕倍率，往上取到 512 的倍數（捏合時不用每格重解）
    private func wantedSide(_ c: Cell) -> Int {
        let s = max(c.place.width, c.place.height) * contentScaleFactor
        return max(512, Int((s / 512).rounded(.up)) * 512)
    }

    private func ensureDecoded(_ c: Cell) {
        let want = wantedSide(c)
        if let d = decoded[c.path], d.side >= want || d.side >= Int(max(d.image.extent.width, d.image.extent.height)) + 1 { return }
        if pending.contains(c.path) { return }
        guard let url = ABAIImageCore.fileURL(from: c.path) else { return }
        pending.insert(c.path)
        let path = c.path
        loadQueue.async { [weak self] in
            let cg = ABAIImageCore.downsample(url, maxPixel: want)
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.pending.remove(path)
                if let cg = cg { self.decoded[path] = (want, CIImage(cgImage: cg)); self.setNeedsDisplay() }
            }
        }
    }

    func draw(in view: MTKView) {
        let ds = drawableSize
        guard ds.width > 0, ds.height > 0, let drawable = currentDrawable, let buffer = commandQueue.makeCommandBuffer() else { return }
        let k = contentScaleFactor
        var out = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: CGRect(origin: .zero, size: ds))
        for bk in backs {
            let r = CGRect(x: bk.rect.minX * k, y: ds.height - bk.rect.maxY * k, width: bk.rect.width * k, height: bk.rect.height * k)
            out = CIImage(color: bk.color).cropped(to: r).composited(over: out)
        }
        var ready = true
        for c in cells {
            ensureDecoded(c)
            guard let d = decoded[c.path] else { ready = false; continue }
            let e = d.image.extent
            guard e.width > 0, e.height > 0, c.place.width > 0, c.place.height > 0 else { continue }
            /* 照片整張縮放到它在畫面上的位置（點 → 像素，y 軸翻成 Core Image 的由下往上） */
            let sx = c.place.width * k / e.width, sy = c.place.height * k / e.height
            let px = c.place.minX * k, py = ds.height - c.place.maxY * k
            /* 有濾鏡／調節：在照片本身（縮放前）套色表，跟網頁一樣在 sRGB 上查表 */
            var src = d.image
            if let key = c.cube {
                guard let cube = cubes[key] else { ready = false; continue }   // 色表還沒到：這格先不算畫好（網頁不會挖空）
                src = ABAIImageCore.apply(cube: cube, to: src)
            }
            let img = src
                .transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
                .samplingLinear()
                .transformed(by: CGAffineTransform(scaleX: sx, y: sy))
                .transformed(by: CGAffineTransform(translationX: px, y: py))
            /* 格子範圍對齊到像素格（跟網頁 scenePixelEdge 一樣，共用的邊只歸一格） */
            let l = (c.rect.minX * k).rounded(), r = (c.rect.maxX * k).rounded()
            let t = (c.rect.minY * k).rounded(), b = (c.rect.maxY * k).rounded()
            let clip = CGRect(x: l, y: ds.height - b, width: r - l, height: b - t)
            guard clip.width > 0, clip.height > 0 else { continue }
            out = img.clampedToExtent().cropped(to: clip).composited(over: out)
        }
        let dest = CIRenderDestination(width: Int(ds.width), height: Int(ds.height), pixelFormat: colorPixelFormat,
                                       commandBuffer: buffer, mtlTextureProvider: { drawable.texture })
        dest.colorSpace = ABAIImageCore.linearP3
        _ = try? ciContext.startTask(toRender: out, to: dest)
        let gen = generation
        if ready { buffer.addScheduledHandler { [weak self] _ in DispatchQueue.main.async { self?.onDrawn?(gen) } } }
        buffer.present(drawable)
        buffer.commit()
    }
}

@objc(NativeCollageLayerPlugin)
public class NativeCollageLayerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeCollageLayerPlugin"
    public let jsName = "NativeCollageLayer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
    ]
    private var view: ABAICollageLayerView?
    private var memoryObserver: NSObjectProtocol?

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": MTLCreateSystemDefaultDevice() != nil]) }

    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有 WebView"); return }
            if self.view == nil {
                guard let v = ABAICollageLayerView.make() else { call.reject("這台裝置沒有 Metal"); return }
                v.frame = web.frame
                parent.insertSubview(v, belowSubview: web)
                v.onDrawn = { [weak self] gen in self?.notifyListeners("drawn", data: ["generation": gen]) }
                self.view = v
                self.memoryObserver = NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in
                    self?.view?.purge(); self?.view?.setNeedsDisplay()
                }
            }
            NativePreviewPlugin.setWebTransparent(web, true)
            call.resolve()
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        let raw = call.getArray("cells") as? [[String: Any]] ?? []
        let gen = call.getInt("generation") ?? 0
        let cells: [ABAICollageLayerView.Cell] = raw.compactMap { o in
            func d(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            guard let p = o["path"] as? String, let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"),
                  let ix = d("ix"), let iy = d("iy"), let iw = d("iw"), let ih = d("ih") else { return nil }
            return .init(path: p, rect: CGRect(x: l, y: t, width: r - l, height: b - t), place: CGRect(x: ix, y: iy, width: iw, height: ih), cube: o["cube"] as? String)
        }
        let newCubes: [(String, ABAIImageCore.Cube)] = (call.getArray("cubes") as? [[String: Any]] ?? []).compactMap { o in
            guard let k = o["key"] as? String, let n = (o["size"] as? NSNumber)?.intValue, let b = o["data"] as? String,
                  let cube = ABAIImageCore.cube(base64: b, size: n) else { return nil }
            return (k, cube)
        }
        let backs: [(CGRect, CIColor)]? = (call.getArray("backs") as? [[String: Any]])?.compactMap { o in
            func d(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            guard let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"), let cr = d("cr"), let cg = d("cg"), let cb = d("cb") else { return nil }
            let ca = min(1, max(0, d("ca") ?? 1))
            /* 網頁的 CSS 顏色是 sRGB（0～255）；半透明的照樣半透明疊（例如黑底上的白色 4%） */
            return (CGRect(x: l, y: t, width: r - l, height: b - t), CIColor(red: cr / 255, green: cg / 255, blue: cb / 255, alpha: ca, colorSpace: ABAIImageCore.sRGB) ?? CIColor(red: cr / 255, green: cg / 255, blue: cb / 255, alpha: ca))
        }
        DispatchQueue.main.async {
            guard let v = self.view else { call.resolve(); return }
            if let web = self.bridge?.webView, v.frame != web.frame { v.frame = web.frame }
            if let b = backs { v.backs = b.map { (rect: $0.0, color: $0.1) } }
            for (k, c) in newCubes { v.cubes[k] = c }
            if v.cubes.count > 32 {   // 用不到的舊色表清掉（只留這次格子用到的）
                let used = Set(cells.compactMap { $0.cube })
                v.cubes = v.cubes.filter { used.contains($0.key) }
            }
            v.generation = gen
            v.cells = cells
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.view?.purge()
            self.view?.removeFromSuperview()
            self.view = nil
            if let o = self.memoryObserver { NotificationCenter.default.removeObserver(o); self.memoryObserver = nil }
            if let web = self.bridge?.webView { NativePreviewPlugin.setWebTransparent(web, false) }
            call.resolve()
        }
    }
}
