//
//  NativePreviewPlugin.swift
//  ABAI — 原生預覽層（Metal＋Core Image，支援 HDR／EDR）
//
//  做法：在網頁「底下」放一個 Metal 畫面，網頁把照片那一塊變成透明，照片就由原生畫。
//  按鈕、滑桿還是網頁的；照片本身用 16 位元浮點、線性 P3 繪製，螢幕支援 EDR 時，
//  HDR 照片的亮部會真的比白色更亮（網頁做不到）。
//
//  網頁那邊的對應：utils/nativePreview.ts
//    show({ path, x, y, w, h, lut | cube+cubeSize, amount, hdr })
//    update({ ...同上任意幾項 })     改色彩表、強度、位置
//    hide()
//  座標是網頁的 CSS 像素（相對整個 WebView）。
//

import Foundation
import Capacitor
import CoreImage
import Metal
import MetalKit
import UIKit
import WebKit

final class ABAIMetalView: MTKView, MTKViewDelegate {
    private let commandQueue: MTLCommandQueue
    private let ciContext: CIContext
    var source: CIImage? { didSet { setNeedsDisplay() } }
    var cube: ABAIImageCore.Cube? { didSet { setNeedsDisplay() } }
    var amount: Double = 1 { didSet { setNeedsDisplay() } }
    /// 相機的色溫（套在濾鏡之前；5500 跟網頁觀景窗一樣有一點點暖）。nil＝不套（一般照片預覽）
    var kelvin: Double? = nil { didSet { if kelvin != oldValue { setNeedsDisplay() } } }
    /// 相機的即時特效（套在濾鏡之後）
    var fx = ABAICameraFx() { didSet { if fx != oldValue { setNeedsDisplay() } } }
    /// true＝填滿畫面（相機觀景窗），false＝照原比例完整放進來（編輯預覽）
    var fill = false
    /// 修圖原生預覽（12/7）：網頁每次送新設定帶一個編號；這一版真的上屏才回報（網頁收到才把畫布藏起來，不會露出空白）
    var seq = 0
    var onDrawn: ((Int) -> Void)?
    /// 日期戳記（nil＝不印）。印在看得到的那一塊的右下角，跟拍出來的照片同一個位置
    var dateText: String? = nil { didSet { if dateText != oldValue { setNeedsDisplay() } } }
    /// 小框構圖的倍率（1＝沒有框）：照片只會是中間 1/zoom 那一塊，日期印在那一塊的右下角
    var dateZoom: CGFloat = 1 { didSet { if dateZoom != oldValue { setNeedsDisplay() } } }
    /// 手機現在怎麼拿（逆時針轉幾個 90° 才是拍出來那張擺正的樣子）：日期要印在那張照片的長邊上
    var dateTurns: Int = 0 { didSet { if dateTurns != oldValue { setNeedsDisplay() } } }
    /// 最後畫上去的那一格（已經裁成看得到的範圍、套好濾鏡）：離開相機的過場要用它當定格畫面
    private(set) var lastFrame: CIImage?

    /// 把最後一格存成 JPEG（長邊 maxSide），回傳檔案位置
    func snapshotFile(maxSide: CGFloat) -> URL? {
        guard let img = lastFrame else { return nil }
        let e = img.extent
        guard e.width > 0, e.height > 0 else { return nil }
        let k = min(1, maxSide / max(e.width, e.height))
        let scaled = img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY)).transformed(by: CGAffineTransform(scaleX: k, y: k))
        guard let cg = ciContext.createCGImage(scaled, from: scaled.extent, format: .RGBA8, colorSpace: ABAIImageCore.sRGB),
              let data = UIImage(cgImage: cg).jpegData(compressionQuality: 0.88) else { return nil }
        let url = ABAIImageCore.newFileURL(ext: "jpg")
        do { try data.write(to: url) } catch { return nil }
        return url
    }

    /// 沒有 Metal 的裝置回 nil
    static func make(frame: CGRect) -> ABAIMetalView? {
        guard let device = MTLCreateSystemDefaultDevice(), let q = device.makeCommandQueue() else { return nil }
        return ABAIMetalView(frame: frame, device: device, queue: q)
    }

    private init(frame: CGRect, device: MTLDevice, queue q: MTLCommandQueue) {
        commandQueue = q
        ciContext = CIContext(mtlDevice: device, options: [
            .workingColorSpace: ABAIImageCore.linearP3,
            .workingFormat: CIFormat.RGBAh,
            .cacheIntermediates: false,
        ])
        super.init(frame: frame, device: device)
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
            // 不開高亮度（EDR）：預覽跟成品一樣是一般亮度，不會出現 HDR 那種超亮的亮部（使用者規定）
            if #available(iOS 16.0, *) { layer.wantsExtendedDynamicRangeContent = false }
            layer.isOpaque = false
        }
        isUserInteractionEnabled = false
    }

    required init(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { setNeedsDisplay() }

    func draw(in view: MTKView) {
        guard let src = source, let drawable = currentDrawable,
              let buffer = commandQueue.makeCommandBuffer() else { return }
        var img = src
        let ds = drawableSize
        guard ds.width > 0, ds.height > 0 else { return }
        /* 填滿畫面時，先裁成看得到的那一塊再處理：日期以「照片的範圍」為準，
           跟拍出來的那張（也是從中間裁成同一個比例）一樣大、一樣的位置；也少算看不到的部分 */
        if fill {
            let e0 = img.extent
            let want = ds.width / ds.height
            var r = e0
            if e0.width / e0.height > want { let w = e0.height * want; r = CGRect(x: e0.midX - w / 2, y: e0.minY, width: w, height: e0.height) }
            else { let h = e0.width / want; r = CGRect(x: e0.minX, y: e0.midY - h / 2, width: e0.width, height: h) }
            r = r.integral
            img = img.cropped(to: r).transformed(by: CGAffineTransform(translationX: -r.minX, y: -r.minY))
        }
        if let k = kelvin { img = ABAIImageCore.kelvin(img, k) }
        if let c = cube { img = ABAIImageCore.apply(cube: c, to: img, amount: amount) }
        if fx.isOn { img = fx.apply(to: img) }
        if let d = dateText, !d.isEmpty {
            let e = img.extent, z = max(1, dateZoom)
            img = ABAIDateStamp.stampDate(d, on: img, region: e.insetBy(dx: e.width * (1 - 1 / z) / 2, dy: e.height * (1 - 1 / z) / 2), uprightTurns: dateTurns)
        }
        lastFrame = img
        /* 照原比例縮進畫面、置中 */
        let e = img.extent
        guard e.width > 0, e.height > 0 else { return }
        let k = fill ? max(ds.width / e.width, ds.height / e.height) : min(ds.width / e.width, ds.height / e.height)
        img = img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
            .transformed(by: CGAffineTransform(scaleX: k, y: k))
        img = img.transformed(by: CGAffineTransform(translationX: (ds.width - e.width * k) / 2, y: (ds.height - e.height * k) / 2))
        let bg = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: CGRect(origin: .zero, size: ds))
        img = img.composited(over: bg)
        let dest = CIRenderDestination(width: Int(ds.width), height: Int(ds.height), pixelFormat: colorPixelFormat,
                                       commandBuffer: buffer, mtlTextureProvider: { drawable.texture })
        dest.colorSpace = ABAIImageCore.linearP3
        _ = try? ciContext.startTask(toRender: img, to: dest)
        let s = seq
        drawable.addPresentedHandler { [weak self] d in
            guard d.presentedTime > 0 else { return }
            DispatchQueue.main.async { self?.onDrawn?(s) }
        }
        buffer.present(drawable)
        buffer.commit()
    }
}

@objc(NativePreviewPlugin)
public class NativePreviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativePreviewPlugin"
    public let jsName = "NativePreview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
    ]

    private var view: ABAIMetalView?
    private var loadedPath: String?
    private let loadQueue = DispatchQueue(label: "abai.preview.load", qos: .userInitiated)

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": MTLCreateSystemDefaultDevice() != nil])
    }

    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有 WebView"); return }
            if self.view == nil {
                guard let v = ABAIMetalView.make(frame: .zero) else { call.reject("這台裝置沒有 Metal"); return }
                parent.insertSubview(v, belowSubview: web)
                v.onDrawn = { [weak self] s in self?.notifyListeners("drawn", data: ["seq": s]) }
                self.view = v
            }
            NativePreviewPlugin.setWebTransparent(web, true)
            self.apply(call, web: web)
            call.resolve()
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, self.view != nil else { call.resolve(); return }
            self.apply(call, web: web)
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.view?.removeFromSuperview()
            self.view = nil
            self.loadedPath = nil
            if let web = self.bridge?.webView { NativePreviewPlugin.setWebTransparent(web, false) }
            call.resolve()
        }
    }

    /// WebView 變透明，底下的原生畫面才看得到。關掉時恢復成黑底（跟 capacitor.config 的 backgroundColor 一致）
    static func setWebTransparent(_ web: WKWebView, _ on: Bool) {
        web.isOpaque = !on
        web.backgroundColor = on ? .clear : .black
        web.scrollView.backgroundColor = on ? .clear : .black
    }

    private func apply(_ call: CAPPluginCall, web: WKWebView) {
        guard let v = view else { return }
        if let x = call.getDouble("x"), let y = call.getDouble("y"), let w = call.getDouble("w"), let h = call.getDouble("h") {
            v.frame = CGRect(x: web.frame.minX + x, y: web.frame.minY + y, width: w, height: h)
        }
        if let a = call.getDouble("amount") { v.amount = a }
        if let s = call.getInt("seq") { v.seq = s }
        if let b = call.getString("cube"), let n = call.getInt("cubeSize") {
            v.cube = ABAIImageCore.cube(base64: b, size: n)
        } else if let name = call.getString("lut") {
            v.cube = name.isEmpty ? nil : ABAIImageCore.bundledLut(name).flatMap { ABAIImageCore.cube(fromAtlas: $0) }
        }
        if let path = call.getString("path"), path != loadedPath, let url = ABAIImageCore.fileURL(from: path) {
            loadedPath = path
            /* 一律用照片的一般亮度那一張（不展開 HDR 增益圖，使用者規定），只解到畫面需要的大小（再多留一點縮放空間） */
            let need = Int(max(v.bounds.width, v.bounds.height) * UIScreen.main.scale * 1.5)
            loadQueue.async {
                var img: CIImage?
                if let cg = ABAIImageCore.downsample(url, maxPixel: max(1024, need)) { img = CIImage(cgImage: cg) }
                DispatchQueue.main.async { if self.loadedPath == path { self.view?.source = img } }
            }
        } else {
            v.setNeedsDisplay()
        }
    }
}
