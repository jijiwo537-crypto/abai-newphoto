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
    /// 放大時只畫照片的這一塊（0～1，左上為原點；nil＝整張）。網頁算好「畫面上看得到的那一塊」送來
    /// 正在解更清楚的那一張：這段時間畫出來的不算「這一版上屏」（不然網頁會先藏起來、露出一下糊的）
    var loading = false
    var sub: CGRect? = nil { didSet { if sub != oldValue { setNeedsDisplay() } } }
    /// 12/21 第五輪（修圖預覽）：照片的轉向翻轉（構圖裡的 90 度轉、左右／上下翻轉）。位元：0～3＝順時針轉幾個 90 度、4＝左右翻、8＝上下翻。
    /// 跟網頁 compose 同一個順序：先翻轉、再轉，之後 sub（裁切＋看得到的那塊）以轉好的照片為準
    var orient = 0 { didSet { if orient != oldValue { setNeedsDisplay() } } }
    /// 12/21 第五輪（修圖預覽）：拉正角度、構圖縮放平移時整個構圖是一個仿射矩陣（網頁 geoAffine，y 朝下、原圖像素為單位）。
    /// 10 個數：矩陣 a b c d e f、原圖寬高、構圖後寬高。13 個數（梯形）：3×3 投影矩陣 9 個、原圖寬高、構圖後寬高。
    /// 有它就不看 orient；sub 以構圖後的照片為準
    var affine: [CGFloat]? = nil { didSet { if affine != oldValue { setNeedsDisplay() } } }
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
        if let a = affine, a.count == 10, !fill, a[6] > 0, a[7] > 0, a[8] > 0, a[9] > 0 {
            /* 解出來的照片可能比原圖小（k 倍）：y 朝上的解碼座標 → 原圖 y 朝下 → 套網頁同一個矩陣 → 構圖後 y 朝上、同樣 k 倍。
               邊緣先延伸（clamp）再轉，裁切框邊上不會有半透明的毛邊 */
            let e0 = img.extent, kx = e0.width / a[6], ky = e0.height / a[7]
            let t = CGAffineTransform(translationX: -e0.minX, y: -e0.minY)
                .concatenating(CGAffineTransform(scaleX: 1 / kx, y: -1 / ky))
                .concatenating(CGAffineTransform(translationX: 0, y: a[7]))
                .concatenating(CGAffineTransform(a: a[0], b: a[1], c: a[2], d: a[3], tx: a[4], ty: a[5]))
                .concatenating(CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: a[9]))
                .concatenating(CGAffineTransform(scaleX: kx, y: kx))
            img = img.clampedToExtent().transformed(by: t).cropped(to: CGRect(x: 0, y: 0, width: (a[8] * kx).rounded(), height: (a[9] * kx).rounded()))
        } else if let a = affine, a.count == 13, !fill, a[9] > 0, a[10] > 0, a[11] > 0, a[12] > 0, let f = CIFilter(name: "CIPerspectiveTransform") {
            /* 梯形：網頁 geoHomography 的 3×3 投影矩陣（列優先，原圖 y 朝下 → 構圖後 y 朝下，原圖像素為單位）。
               透視轉換是把「輸入圖範圍的四個角」搬到指定位置：先把邊緣往外延伸 2 像素（裁切框邊上不會有半透明毛邊），
               再用矩陣算出這個延伸後範圍四個角的位置（解碼座標 y 朝上、k 倍 ↔ 原圖 y 朝下） */
            let e0 = img.extent, kx = e0.width / a[9], ky = e0.height / a[10], oh = a[12]
            let base = img.transformed(by: CGAffineTransform(translationX: -e0.minX, y: -e0.minY))
            let r = CGRect(x: -2, y: -2, width: e0.width + 4, height: e0.height + 4)
            let P = { (x: CGFloat, y: CGFloat) -> CIVector in
                let sx = x / kx, sy = a[10] - y / ky, w = a[6] * sx + a[7] * sy + a[8]
                let X = (a[0] * sx + a[1] * sy + a[2]) / w, Y = (a[3] * sx + a[4] * sy + a[5]) / w
                return CIVector(x: X * kx, y: (oh - Y) * kx) }
            f.setValue(base.clampedToExtent().cropped(to: r), forKey: kCIInputImageKey)
            f.setValue(P(r.minX, r.maxY), forKey: "inputTopLeft"); f.setValue(P(r.maxX, r.maxY), forKey: "inputTopRight")
            f.setValue(P(r.maxX, r.minY), forKey: "inputBottomRight"); f.setValue(P(r.minX, r.minY), forKey: "inputBottomLeft")
            /* 輸出一定是完整的構圖框（從 0 開始）：萬一照片沒蓋滿（理論上自動蓋滿會蓋滿），後面算 sub、縮放才不會錯位 */
            let R = CGRect(x: 0, y: 0, width: (a[11] * kx).rounded(), height: (oh * kx).rounded())
            if let o = f.outputImage { img = o.cropped(to: R).composited(over: CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: R)) }
        } else if orient != 0, !fill {
            /* CIImage 是 y 朝上：畫面上順時針轉 q×90° ＝ 數學上轉 -q×90°；用整數的 cos/sin，轉完的範圍不會有小數誤差 */
            let q = orient & 3, e0 = img.extent
            let cq: CGFloat = [1, 0, -1, 0][q], sq: CGFloat = [0, 1, 0, -1][q]
            let t = CGAffineTransform(translationX: -e0.midX, y: -e0.midY)
                .concatenating(CGAffineTransform(scaleX: orient & 4 != 0 ? -1 : 1, y: orient & 8 != 0 ? -1 : 1))
                .concatenating(CGAffineTransform(a: cq, b: -sq, c: sq, d: cq, tx: 0, ty: 0))
            /* 先算好轉完的範圍、一次搬回原點：整個轉換係數都是整數，像素原封不動換位置（分兩次搬會有半像素重新取樣） */
            let e1 = e0.applying(t)
            img = img.transformed(by: t.concatenating(CGAffineTransform(translationX: -e1.minX, y: -e1.minY)))
        }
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
        if let s = sub, !fill {
            let e0 = img.extent
            let r = CGRect(x: e0.minX + s.minX * e0.width, y: e0.minY + (1 - s.maxY) * e0.height, width: s.width * e0.width, height: s.height * e0.height)
            img = img.cropped(to: r)
        }
        /* 照原比例縮進畫面、置中 */
        let e = img.extent
        guard e.width > 0, e.height > 0 else { return }
        let k = fill ? max(ds.width / e.width, ds.height / e.height) : min(ds.width / e.width, ds.height / e.height)
        img = img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
        /* 12/14 實機（nativeEditPreview）：縮小用 affine 是雙線性、縮超過一半會跳像素 → 邊緣小區塊跟網頁（高品質縮放）差 11～12。
           縮小時改用 Lanczos（有濾波），跟網頁一樣平順；放大仍用 affine */
        /* 12/14 實機量：Lanczos 比網頁銳利約 5%（色塊邊緣差 10）。網頁高品質縮放較柔和 → 改用 Mitchell 雙三次（B=C=1/3，不加銳） */
        if k < 0.999, let f = CIFilter(name: "CIBicubicScaleTransform") {
            f.setValue(img, forKey: kCIInputImageKey); f.setValue(k, forKey: kCIInputScaleKey); f.setValue(1.0, forKey: kCIInputAspectRatioKey)
            f.setValue(1.0 / 3, forKey: "inputB"); f.setValue(1.0 / 3, forKey: "inputC")
            img = (f.outputImage ?? img.transformed(by: CGAffineTransform(scaleX: k, y: k)))
            img = img.cropped(to: CGRect(x: 0, y: 0, width: e.width * k, height: e.height * k))
        } else { img = img.transformed(by: CGAffineTransform(scaleX: k, y: k)) }
        img = img.transformed(by: CGAffineTransform(translationX: (ds.width - e.width * k) / 2, y: (ds.height - e.height * k) / 2))
        let bg = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: CGRect(origin: .zero, size: ds))
        img = img.composited(over: bg)
        let dest = CIRenderDestination(width: Int(ds.width), height: Int(ds.height), pixelFormat: colorPixelFormat,
                                       commandBuffer: buffer, mtlTextureProvider: { drawable.texture })
        dest.colorSpace = ABAIImageCore.linearP3
        _ = try? ciContext.startTask(toRender: img, to: dest)
        let s = seq
        /* 上屏：GPU 做完後再等兩個畫面更新才回報（同 NativeCollageLayerPlugin） */
        if !loading { buffer.addCompletedHandler { [weak self] b in
            guard b.status != .error else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0 / 60) { self?.onDrawn?(s) }
        } }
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
    /// 12/21 修圖預覽：照片四周的底色（網頁那塊底色在原生接手時變透明，不鋪的話會露出視窗的純黑，跟網頁的 #080808 不一樣）
    private var bgView: UIView?
    private var loadedPath: String?
    private var loadedSide = 0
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
            self.applyBackdrop(call, web: web, parent: parent)
            self.apply(call, web: web)
            call.resolve()
        }
    }

    /// 12/21：bg＝照片四周那塊底色的範圍（網頁座標）＋ bgRGB；corner／corners＝照片圓角（點）與哪幾個角看得到（1 左上、2 右上、4 左下、8 右下）。
    /// 沒帶 bg 的呼叫（相機等其他用途）一律收掉底色、不加圓角，跟以前一樣
    private func applyBackdrop(_ call: CAPPluginCall, web: WKWebView, parent: UIView) {
        guard let v = view else { return }
        if let b = call.getArray("bg") as? [Double], b.count == 4, b[2] > 0, b[3] > 0 {
            let c = (call.getArray("bgRGB") as? [Double]) ?? [8, 8, 8]
            let bv = bgView ?? UIView(frame: .zero)
            bv.isUserInteractionEnabled = false
            if bv.superview !== parent || bgView == nil { bv.removeFromSuperview(); parent.insertSubview(bv, belowSubview: v) }
            bgView = bv
            bv.backgroundColor = UIColor(red: CGFloat(c.count > 0 ? c[0] : 8) / 255, green: CGFloat(c.count > 1 ? c[1] : 8) / 255, blue: CGFloat(c.count > 2 ? c[2] : 8) / 255, alpha: 1)
            bv.frame = CGRect(x: web.frame.minX + b[0], y: web.frame.minY + b[1], width: b[2], height: b[3])
        } else if let bv = bgView { bv.removeFromSuperview(); bgView = nil }
        let r = max(0, call.getDouble("corner") ?? 0), m = call.getInt("corners") ?? 0
        var mc: CACornerMask = []
        if m & 1 != 0 { mc.insert(.layerMinXMinYCorner) }
        if m & 2 != 0 { mc.insert(.layerMaxXMinYCorner) }
        if m & 4 != 0 { mc.insert(.layerMinXMaxYCorner) }
        if m & 8 != 0 { mc.insert(.layerMaxXMaxYCorner) }
        if r > 0.01, !mc.isEmpty { v.layer.cornerRadius = CGFloat(r); v.layer.maskedCorners = mc; v.layer.masksToBounds = true }
        else if v.layer.cornerRadius != 0 { v.layer.cornerRadius = 0; v.layer.masksToBounds = false }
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
            self.bgView?.removeFromSuperview(); self.bgView = nil
            self.loadedPath = nil; self.loadedSide = 0
            if let web = self.bridge?.webView { NativePreviewPlugin.setWebTransparent(web, false) }
            call.resolve()
        }
    }

    /// WebView 變透明，底下的原生畫面才看得到。關掉時恢復成黑底（跟 capacitor.config 的 backgroundColor 一致）
    /// 給專業測試：WebView 切換透明／不透明的次數（每切一次可能閃一格白）
    static var opaqueFlips = 0
    static func setWebTransparent(_ web: WKWebView, _ on: Bool) {
        /* 已經是這個狀態就不動（每切一次 isOpaque，WKWebView 那一格可能先畫出預設白底） */
        if web.isOpaque == !on, web.superview?.backgroundColor == .black { return }
        if web.isOpaque != !on { opaqueFlips += 1 }   // 只算真的切換透明度（只補底色不算）
        web.isOpaque = !on
        web.backgroundColor = on ? .clear : .black
        web.scrollView.backgroundColor = on ? .clear : .black
        /* 12/8：網頁透明時，沒被原生畫面蓋到的地方（狀態列那一條、邊緣）會露出後面那層的底色；
           iOS 預設是白色 → 連點濾鏡時原生層一開一關，App 頂部白色閃爍。後面那層和整個視窗一律黑色 */
        web.superview?.backgroundColor = .black
        web.window?.backgroundColor = .black
    }

    private func apply(_ call: CAPPluginCall, web: WKWebView) {
        guard let v = view else { return }
        if let x = call.getDouble("x"), let y = call.getDouble("y"), let w = call.getDouble("w"), let h = call.getDouble("h") {
            v.frame = CGRect(x: web.frame.minX + x, y: web.frame.minY + y, width: w, height: h)
        }
        if let a = call.getDouble("amount") { v.amount = a }
        if let s = call.getInt("seq") { v.seq = s }
        if let o = call.getInt("orient") { v.orient = o & 15 }
        if let a = call.getArray("affine") as? [Double] { v.affine = (a.count == 10 || a.count == 13) && a.allSatisfy({ $0.isFinite }) ? a.map { CGFloat($0) } : nil }
        if let a = call.getArray("sub") as? [Double], a.count == 4, a[2] > 0, a[3] > 0 { v.sub = CGRect(x: a[0], y: a[1], width: a[2], height: a[3]) }
        else if call.getArray("sub") != nil || call.getBool("noSub") == true { v.sub = nil }
        if let b = call.getString("cube"), let n = call.getInt("cubeSize") {
            v.cube = ABAIImageCore.cube(base64: b, size: n)
        } else if let name = call.getString("lut") {
            v.cube = name.isEmpty ? nil : ABAIImageCore.bundledLut(name).flatMap { ABAIImageCore.cube(fromAtlas: $0) }
        }
        /* 放大時要更清楚的那一張：需要的解析度＝畫面大小÷看得到的比例（上限 6144，4800 萬像素不整張解開） */
        let zoom = max(1, 1 / max(0.05, min(v.sub?.width ?? 1, v.sub?.height ?? 1)))
        /* maxSide（12/12 修圖預覽）：網頁工作圖的長邊 —— 原生解得比網頁清楚，按著（網頁）vs 放手（原生）就看得出換畫面，所以跟網頁一樣大 */
        let cap = max(256, min(6144, call.getInt("maxSide") ?? 6144))
        let need = min(cap, Int(max(v.bounds.width, v.bounds.height) * UIScreen.main.scale * 1.5 * zoom))
        if let path = call.getString("path"), path != loadedPath || need > loadedSide + 256, let url = ABAIImageCore.fileURL(from: path) {
            loadedPath = path; loadedSide = min(cap, max(1024, need))
            /* 一律用照片的一般亮度那一張（不展開 HDR 增益圖，使用者規定），只解到畫面需要的大小（再多留一點縮放空間） */
            let side = loadedSide
            v.loading = true
            loadQueue.async {
                var img: CIImage?
                if let cg = ABAIImageCore.downsample(url, maxPixel: side) { img = CIImage(cgImage: cg) }
                DispatchQueue.main.async {
                    guard self.loadedPath == path, self.loadedSide == side else { return }
                    self.view?.loading = false; self.view?.source = img
                }
            }
        } else {
            v.setNeedsDisplay()
        }
    }
}
