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
    var source: CIImage? { didSet { colorRev &+= 1; setNeedsDisplay() } }
    var cube: ABAIImageCore.Cube? { didSet { cubeId = -1; colorRev &+= 1; setNeedsDisplay() } }   // 誰換了色表都先當「不知道是哪一版」，有版號的呼叫接著再設
    /// 12/21 第七輪：現在這顆色表是網頁哪一版（cubeId）。縮放、平移中網頁只送位置不送色表（約 190KB），靠它確認手上那顆是對的
    var cubeId = -1
    var amount: Double = 1 { didSet { if amount != oldValue { colorRev &+= 1 }; setNeedsDisplay() } }
    /// 相機的色溫（套在濾鏡之前；5500 跟網頁觀景窗一樣有一點點暖）。nil＝不套（一般照片預覽）
    var kelvin: Double? = nil { didSet { if kelvin != oldValue { colorRev &+= 1; setNeedsDisplay() } } }
    /// 相機的即時特效（套在濾鏡之後）
    var fx = ABAICameraFx() { didSet { if fx != oldValue { colorRev &+= 1; setNeedsDisplay() } } }
    /// true＝填滿畫面（相機觀景窗），false＝照原比例完整放進來（編輯預覽）
    var fill = false { didSet { if fill != oldValue { colorRev &+= 1 } } }
    /// 修圖原生預覽（12/7）：網頁每次送新設定帶一個編號；這一版真的上屏才回報（網頁收到才把畫布藏起來，不會露出空白）
    var seq = 0
    /// 放大時只畫照片的這一塊（0～1，左上為原點；nil＝整張）。網頁算好「畫面上看得到的那一塊」送來
    /// 正在解更清楚的那一張：這段時間畫出來的不算「這一版上屏」（不然網頁會先藏起來、露出一下糊的）
    var loading = false
    var sub: CGRect? = nil { didSet { if sub != oldValue { setNeedsDisplay() } } }
    /// 12/22（修圖預覽）：縮小照片時用跟系統合成器一樣的取樣（雙線性）。網頁的畫布就是合成器縮到螢幕像素的，
    /// 兩邊同一種取樣，畫面從網頁換成原生（剛打開照片、特效拉回 0）才會一樣清楚。以前用 Mitchell，網頁比原生清楚 16～41%（51c35fe9 實機）
    var likeWeb = false { didSet { if likeWeb != oldValue { setNeedsDisplay() } } }
    /// 12/21 第五輪（修圖預覽）：照片的轉向翻轉（構圖裡的 90 度轉、左右／上下翻轉）。位元：0～3＝順時針轉幾個 90 度、4＝左右翻、8＝上下翻。
    /// 跟網頁 compose 同一個順序：先翻轉、再轉，之後 sub（裁切＋看得到的那塊）以轉好的照片為準
    var orient = 0 { didSet { if orient != oldValue { colorRev &+= 1; setNeedsDisplay() } } }
    /// 12/21 第五輪（修圖預覽）：拉正角度、構圖縮放平移時整個構圖是一個仿射矩陣（網頁 geoAffine，y 朝下、原圖像素為單位）。
    /// 10 個數：矩陣 a b c d e f、原圖寬高、構圖後寬高。13 個數（梯形）：3×3 投影矩陣 9 個、原圖寬高、構圖後寬高。
    /// 有它就不看 orient；sub 以構圖後的照片為準
    var affine: [CGFloat]? = nil { didSet { if affine != oldValue { colorRev &+= 1; setNeedsDisplay() } } }
    /// 12/21 第六輪：只裁切（沒有拉正、梯形等）時的裁切框（0～1、左上原點，轉向翻轉之後的照片上）。先裁好（取整數像素，跟網頁一樣），
    /// 後面局部陰影亮部的底圖、sub 都以裁好的照片為準
    var crop: CGRect? = nil { didSet { if crop != oldValue { colorRev &+= 1; setNeedsDisplay() } } }
    /// 12/21 第六輪：修圖的局部陰影／亮部（網頁 utils/localTone 同一套，原生存檔 ABAIImageCore.localTone 同一支）：保邊底圖＋增益表
    struct Local: Equatable { let key: String; let base: Data; let w: Int; let h: Int; let gain: Data }
    var local: Local? = nil { didSet { if local != oldValue { colorRev &+= 1; setNeedsDisplay() } } }
    /// 12/21 第六輪：修圖的銳化（0～100，原生存檔 ABAIImageCore.sharpen 同一支：細節從套色前的照片取、套色後加上去）
    var sharpen: Double = 0 { didSet { if sharpen != oldValue { colorRev &+= 1; setNeedsDisplay() } } }
    var onDrawn: ((Int) -> Void)?
    /// 日期戳記（nil＝不印）。印在看得到的那一塊的右下角，跟拍出來的照片同一個位置
    var dateText: String? = nil { didSet { if dateText != oldValue { setNeedsDisplay() } } }
    /// 小框構圖的倍率（1＝沒有框）：照片只會是中間 1/zoom 那一塊，日期印在那一塊的右下角
    var dateZoom: CGFloat = 1 { didSet { if dateZoom != oldValue { setNeedsDisplay() } } }
    /// 手機現在怎麼拿（逆時針轉幾個 90° 才是拍出來那張擺正的樣子）：日期要印在那張照片的長邊上
    var dateTurns: Int = 0 { didSet { if dateTurns != oldValue { setNeedsDisplay() } } }
    /// 最後畫上去的那一格（已經裁成看得到的範圍、套好濾鏡）：離開相機的過場要用它當定格畫面
    private(set) var lastFrame: CIImage?

    /* 12/21 第十輪：縮放、平移時顏色沒變，以前每一格都把整條修圖（局部陰影亮部、色表、銳化…）重算一次，再取看得到的那塊。
       改成：顏色這一版畫完存成一張貼圖（16 位元浮點、線性 P3，跟原本運算同精度，離線量讀回跟直接畫最大差 0），
       縮放、平移的每一格只從這張貼圖取樣上屏。顏色一變（拖滑桿）就丟掉、照舊直接畫（不會每格多畫整張）。
       只給修圖預覽用（不是相機填滿、沒有日期），太大的（超過 600 萬像素，約 48MB）不存，照舊直接畫 */
    private(set) var colorRev = 0
    private var lastDrawRev = -1
    private var colorTex: MTLTexture?
    private var colorTexRev = -1
    private var colorTexExtent = CGRect.zero
    private var statCacheBuilds = 0, statCacheHits = 0
    private var memObserver: NSObjectProtocol?
    deinit { if let o = memObserver { NotificationCenter.default.removeObserver(o) } }

    /// 把最後一格存成 JPEG（長邊 maxSide），回傳檔案位置。
    /// 相機拍完先放在左下角的小圖用後面三個，跟成品同樣的構圖：zoom＝小框構圖（只留框裡那一塊）、
    /// turns＝手機橫拿（1 頂端朝左、3 頂端朝右，轉正）、mirrored＝前鏡頭（觀景窗是鏡像，照片不是，翻回來）
    func snapshotFile(maxSide: CGFloat, zoom: CGFloat = 1, turns: Int = 0, mirrored: Bool = false) -> URL? {
        guard var img = lastFrame else { return nil }
        if zoom > 1.001 {
            let e = img.extent
            img = img.cropped(to: e.insetBy(dx: e.width * (1 - 1 / zoom) / 2, dy: e.height * (1 - 1 / zoom) / 2))
        }
        if turns == 1 { img = img.transformed(by: CGAffineTransform(a: 0, b: 1, c: -1, d: 0, tx: 0, ty: 0)) }
        if turns == 3 { img = img.transformed(by: CGAffineTransform(a: 0, b: -1, c: 1, d: 0, tx: 0, ty: 0)) }
        if mirrored { img = img.transformed(by: CGAffineTransform(scaleX: -1, y: 1)) }
        let e = img.extent
        guard e.width > 0, e.height > 0 else { return nil }
        let k = min(1, maxSide / max(e.width, e.height))
        let scaled = img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY)).transformed(by: CGAffineTransform(scaleX: k, y: k))
        guard let cg = ciContext.createCGImage(scaled, from: CGRect(x: 0, y: 0, width: floor(e.width * k), height: floor(e.height * k)), format: .RGBA8, colorSpace: ABAIImageCore.sRGB),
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
            layer.wantsExtendedDynamicRangeContent = false
            layer.isOpaque = false
        }
        isUserInteractionEnabled = false
        /* 記憶體吃緊：先丟掉顏色快取（下一格照舊直接畫，畫面不變） */
        memObserver = NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in
            self?.colorTex = nil; self?.colorTexRev = -1
        }
    }

    required init(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { setNeedsDisplay() }

    /* 12/21 第九輪：f365eba1 實機縮放動畫平均一格 26ms、偶爾 58～62ms。拿畫布（currentDrawable）在主執行緒上，
       前面的格子 GPU 還沒畫完時會卡住主執行緒等 —— 主執行緒一卡，網頁那邊的畫面也跟著晚。
       改成：已經有 2 格在路上就先不畫、記著，等前一格畫完再畫最新的（主執行緒永遠不等） */
    private var inFlight = 0
    private var redrawPending = false
    /// 給專業測試：每格 CPU 準備最久、拿畫布等最久、因為前面還在畫而先跳過幾次（讀了就歸零）
    private var statDrawMs = 0.0, statWaitMs = 0.0, statSkips = 0, statDraws = 0
    func takeStats() -> [String: Any] {
        defer { statDrawMs = 0; statWaitMs = 0; statSkips = 0; statDraws = 0; statCacheBuilds = 0; statCacheHits = 0 }
        return ["drawMs": statDrawMs, "waitMs": statWaitMs, "skips": statSkips, "draws": statDraws, "cacheBuilds": statCacheBuilds, "cacheHits": statCacheHits, "cacheMB": colorTex.map { Double($0.width * $0.height * 8) / 1_048_576 } ?? 0]
    }

    func draw(in view: MTKView) {
        if inFlight >= 2 { redrawPending = true; statSkips += 1; return }
        let t0 = CACurrentMediaTime()
        guard let src = source, let drawable = currentDrawable,
              let buffer = commandQueue.makeCommandBuffer() else { return }
        let t1 = CACurrentMediaTime()
        statWaitMs = max(statWaitMs, (t1 - t0) * 1000)
        var img = src
        let ds = drawableSize
        guard ds.width > 0, ds.height > 0 else { return }
        let rev = colorRev
        let cacheable = !fill && dateText == nil && !loading
        /* 顏色沒變（上一格也是這一版）才用／才建快取：拖滑桿中每格顏色都變，照舊只算看得到的那塊 */
        let wantCache = cacheable && rev == lastDrawRev
        lastDrawRev = rev
        if colorTexRev != rev, colorTex != nil { colorTex = nil; colorTexRev = -1 }   // 顏色換了：舊的那張馬上放掉
        if wantCache, let t = colorTex, colorTexRev == rev, let ci = CIImage(mtlTexture: t, options: [.colorSpace: ABAIImageCore.linearP3]) {
            img = ci.oriented(.downMirrored).transformed(by: CGAffineTransform(translationX: colorTexExtent.minX, y: colorTexExtent.minY))
            statCacheHits += 1
        } else {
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
        if let c = crop, !fill, affine == nil {
            /* 取整數像素裁（網頁 composeCanvas 也是四捨五入到整數像素），再搬回原點：整數平移，像素不重新取樣 */
            let e = img.extent
            let x0 = (e.minX + c.minX * e.width).rounded(), x1 = (e.minX + c.maxX * e.width).rounded()
            let y0 = (e.minY + (1 - c.maxY) * e.height).rounded(), y1 = (e.minY + (1 - c.minY) * e.height).rounded()
            if x1 - x0 >= 1, y1 - y0 >= 1 {
                img = img.cropped(to: CGRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0)).transformed(by: CGAffineTransform(translationX: -x0, y: -y0))
            }
        }
        /* 銳化的細節要從「套色之前、構圖之後」那張取（跟原生存檔 editorExtras 一樣） */
        let pre = img
        if !fill, let L = local, let l = ABAIImageCore.localTone(img, base: L.base, baseW: L.w, baseH: L.h, gain: L.gain) { img = l }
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
        if !fill, sharpen > 0 { img = ABAIImageCore.sharpen(img, source: pre, amount: sharpen) }
        if fx.isOn { img = fx.apply(to: img) }
        if let d = dateText, !d.isEmpty {
            let e = img.extent, z = max(1, dateZoom)
            img = ABAIDateStamp.stampDate(d, on: img, region: e.insetBy(dx: e.width * (1 - 1 / z) / 2, dy: e.height * (1 - 1 / z) / 2), uprightTurns: dateTurns)
        }
        if wantCache {
            let ex = img.extent
            if ex.minX.isFinite, ex.minY.isFinite, ex.width >= 1, ex.height >= 1, ex == ex.integral, ex.width * ex.height <= 6_000_000, let dev = device {
                let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba16Float, width: Int(ex.width), height: Int(ex.height), mipmapped: false)
                d.usage = [.shaderRead, .shaderWrite, .renderTarget]; d.storageMode = .private
                /* 每次建新的一張（前一格可能還在讀舊的；command buffer 會留著它直到畫完） */
                if let t = dev.makeTexture(descriptor: d) {
                    let cd = CIRenderDestination(width: t.width, height: t.height, pixelFormat: .rgba16Float, commandBuffer: buffer, mtlTextureProvider: { t })
                    cd.colorSpace = ABAIImageCore.linearP3
                    if (try? ciContext.startTask(toRender: img.transformed(by: CGAffineTransform(translationX: -ex.minX, y: -ex.minY)), to: cd)) != nil,
                       let ci = CIImage(mtlTexture: t, options: [.colorSpace: ABAIImageCore.linearP3]) {
                        colorTex = t; colorTexRev = rev; colorTexExtent = ex; statCacheBuilds += 1
                        img = ci.oriented(.downMirrored).transformed(by: CGAffineTransform(translationX: ex.minX, y: ex.minY))
                    }
                }
            }
        }
        }
        lastFrame = img
        /* 要上屏的那一塊（照片座標，可以是小數）：放大時只有看得到的那一塊 */
        var e = img.extent
        if let s = sub, !fill {
            let e0 = img.extent
            e = CGRect(x: e0.minX + s.minX * e0.width, y: e0.minY + (1 - s.maxY) * e0.height, width: s.width * e0.width, height: s.height * e0.height)
        }
        guard e.width > 0, e.height > 0 else { return }
        if !fill {
            /* 12/21 第七輪（c0b5e986 實機：放大 3 倍時網頁 vs 原生區塊最大 9～25，一般大小都過）：
               ① 縮放取樣改在 sRGB 數值上做，跟 WebKit 合成器、網頁畫布縮放一樣。CI 對中間結果（套色、銳化之後）預設在線性光取樣：
                  放大 3 倍時亮暗交界的中間格比網頁亮 30 多階（離線量：線性光 124/168、網頁 87/143、改後 86/143）。
               ② 邊緣夾住、多留 2 像素真實鄰居再取樣，最後裁到正好：以前裁到看得到的框才放大，螢幕邊那一排混到透明（alpha 170/255），
                  露出底色的細線；照片本身的邊也一樣夾住（網頁畫布貼圖取樣也是夾住邊緣） */
            img = img.clampedToExtent().cropped(to: e.insetBy(dx: -2, dy: -2).integral)
                .applyingFilter("CILinearToSRGBToneCurve").insertingIntermediate(cache: false)
        }
        /* 照原比例縮進畫面、置中（相機 fill：蓋滿）。
           12/21 第七輪：編輯預覽（!fill）改成寬、高各自剛好撐滿（跟網頁畫布 objectFit: fill 一樣）。以前寬高用同一個倍率再置中，
           兩邊比例差一點點時左右會各留約 1 像素透明、露出底色（14db729d 實機：放大 3 倍那組只有左右最外 2 格截圖像素差 14） */
        let k = fill ? max(ds.width / e.width, ds.height / e.height) : min(ds.width / e.width, ds.height / e.height)
        /* 只在比例只差一點點（< 1%，取整數造成的）時才各自撐滿；差很多的（HDR、RAW 預覽等共用這個畫面、框比照片大）照舊等比例置中，不會變形 */
        let sx = ds.width / e.width, sy = ds.height / e.height, nearSame = !fill && abs(sx / sy - 1) < 0.01
        let kx = nearSame ? sx : k, ky = nearSame ? sy : k
        img = img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
        /* 12/14 實機（nativeEditPreview）：縮小用 affine 是雙線性、縮超過一半會跳像素 → 邊緣小區塊跟網頁（高品質縮放）差 11～12。
           縮小時改用 Lanczos（有濾波），跟網頁一樣平順；放大仍用 affine */
        /* 12/14 實機量：Lanczos 比網頁銳利約 5%（色塊邊緣差 10）。網頁高品質縮放較柔和 → 改用 Mitchell 雙三次（B=C=1/3，不加銳） */
        if !likeWeb, ky < 0.999, let f = CIFilter(name: "CIBicubicScaleTransform") {
            f.setValue(img, forKey: kCIInputImageKey); f.setValue(ky, forKey: kCIInputScaleKey); f.setValue(kx / ky, forKey: kCIInputAspectRatioKey)
            f.setValue(1.0 / 3, forKey: "inputB"); f.setValue(1.0 / 3, forKey: "inputC")
            img = (f.outputImage ?? img.transformed(by: CGAffineTransform(scaleX: kx, y: ky)))
            img = img.cropped(to: CGRect(x: 0, y: 0, width: e.width * kx, height: e.height * ky))
        } else { img = img.transformed(by: CGAffineTransform(scaleX: kx, y: ky)) }
        /* 取樣完：裁到正好那一塊（多留的鄰居不上屏），再換回線性光給後面合成 */
        if !fill { img = img.cropped(to: CGRect(x: 0, y: 0, width: e.width * kx, height: e.height * ky)).applyingFilter("CISRGBToneCurveToLinear") }
        img = img.transformed(by: CGAffineTransform(translationX: (ds.width - e.width * kx) / 2, y: (ds.height - e.height * ky) / 2))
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
        inFlight += 1
        buffer.addCompletedHandler { [weak self] _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.inFlight = max(0, self.inFlight - 1)
                if self.redrawPending { self.redrawPending = false; self.setNeedsDisplay() }
            }
        }
        buffer.present(drawable)
        buffer.commit()
        statDraws += 1; statDrawMs = max(statDrawMs, (CACurrentMediaTime() - t1) * 1000)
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
    /// 局部陰影亮部的底圖（約 200KB）只在換了才從網頁傳過來；這裡留最後一份（跟畫面元件分開，畫面收掉再開不用重傳）
    private var localStore: (key: String, base: Data, w: Int, h: Int)?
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
            /* 局部陰影亮部要的底圖這邊沒有（網頁以為傳過了）：什麼都不改、請網頁連底圖再送一次（不能先畫一張沒有陰影亮部的） */
            if self.needsLocalBase(call) { call.resolve(["needLocal": true]); return }
            if self.needsCube(call) { call.resolve(["needCube": true]); return }
            NativePreviewPlugin.setWebTransparent(web, true)
            self.applyBackdrop(call, web: web, parent: parent)
            /* 同一個原生畫面也給別的預覽用（HDR 預覽等）：它們不帶修圖這幾項 → 一律回到預設，不沿用上一個用途留下的構圖、陰影亮部、銳化 */
            if let v = self.view {
                if call.getInt("orient") == nil { v.orient = 0 }
                if call.getArray("affine") == nil { v.affine = nil }
                if call.getArray("crop") == nil { v.crop = nil }
                if call.getString("localKey") == nil { v.local = nil }
                if call.getDouble("sharpen") == nil { v.sharpen = 0 }
            }
            self.apply(call, web: web)
            /* 12/21 第七輪：回報原生這張解到多大（給專業測試核對「跟網頁工作圖一樣大」） */
            var r: [String: Any] = ["side": self.loadedSide]
            if let st = self.view?.takeStats() { r.merge(st) { a, _ in a } }
            call.resolve(r)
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
            if self.needsLocalBase(call) { call.resolve(["needLocal": true]); return }
            if self.needsCube(call) { call.resolve(["needCube": true]); return }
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

    /// 先收下這次帶來的底圖；要做局部陰影亮部、手上卻沒有那份底圖 → true
    private func needsLocalBase(_ call: CAPPluginCall) -> Bool {
        guard let lk = call.getString("localKey"), !lk.isEmpty else { return false }
        if let b64 = call.getString("localBase"), let d = Data(base64Encoded: b64), let w = call.getInt("localBaseW"), let h = call.getInt("localBaseH"),
           w > 0, h > 0, w <= 1024, h <= 1024, d.count == w * h * 4 { localStore = (lk, d, w, h) }
        return localStore?.key != lk
    }

    /// 12/21 第七輪：網頁這次沒帶色表、只說「用第 cubeId 版」，手上卻不是那一版（畫面元件剛重開、被別的預覽換過）→ 什麼都不改、請網頁連色表再送
    private func needsCube(_ call: CAPPluginCall) -> Bool {
        guard call.getString("cube") == nil, call.getString("lut") == nil, let id = call.getInt("cubeId") else { return false }
        return view?.cubeId != id
    }

    /// 看得到的那一塊（網頁座標，點）→ 對齊實體像素的畫面位置，以及它在照片裡的範圍（0～1，可以略超出：邊緣夾住取樣）。
    /// 照片自己的邊四捨五入（跟合成器一樣：像素中心在照片裡才算）；被畫面裁掉的邊往外取整，不會在邊上露出一條底色
    static func onPixels(_ r: CGRect, photo p: CGRect, origin o: CGPoint, scale: CGFloat) -> (CGRect, CGRect) {
        let k = max(1, scale), e: CGFloat = 0.01
        let x0 = ((o.x + r.minX) * k).rounded(r.minX > p.minX + e ? .down : .toNearestOrAwayFromZero), y0 = ((o.y + r.minY) * k).rounded(r.minY > p.minY + e ? .down : .toNearestOrAwayFromZero)
        let x1 = max(x0 + 1, ((o.x + r.maxX) * k).rounded(r.maxX < p.maxX - e ? .up : .toNearestOrAwayFromZero)), y1 = max(y0 + 1, ((o.y + r.maxY) * k).rounded(r.maxY < p.maxY - e ? .up : .toNearestOrAwayFromZero))
        let f = CGRect(x: x0 / k, y: y0 / k, width: (x1 - x0) / k, height: (y1 - y0) / k)
        return (f, CGRect(x: (f.minX - o.x - p.minX) / p.width, y: (f.minY - o.y - p.minY) / p.height, width: f.width / p.width, height: f.height / p.height))
    }

    private func apply(_ call: CAPPluginCall, web: WKWebView) {
        guard let v = view else { return }
        if let lk = call.getString("localKey") {
            if !lk.isEmpty, let st = localStore, st.key == lk, let g64 = call.getString("localGain"), let g = Data(base64Encoded: g64), g.count >= 8, g.count % 4 == 0 {
                v.local = ABAIMetalView.Local(key: lk, base: st.base, w: st.w, h: st.h, gain: g)
            } else { v.local = nil }
        }
        if let sh = call.getDouble("sharpen") { v.sharpen = sh.isFinite ? max(0, min(100, sh)) : 0 }
        if let c = call.getArray("crop") as? [Double] { v.crop = c.count == 4 && c[2] > 0 && c[3] > 0 && c.allSatisfy({ $0.isFinite }) ? CGRect(x: c[0], y: c[1], width: c[2], height: c[3]) : nil }
        let photo = (call.getArray("photo") as? [Double]).flatMap { $0.count == 4 && $0[2] > 0 && $0[3] > 0 && $0.allSatisfy { $0.isFinite } ? CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) : nil }
        if let x = call.getDouble("x"), let y = call.getDouble("y"), let w = call.getDouble("w"), let h = call.getDouble("h") {
            let r = CGRect(x: x, y: y, width: w, height: h); v.likeWeb = photo != nil
            /* 12/22：photo＝整張照片在網頁上真正上屏的位置（點，可以有小數，見 utils/nativeEditPreview.ts screenRectOf）。原生這塊畫面的邊對齊實體像素，
               照片照小數位置取樣：以前直接照版面的小數位置放（直式照片上緣落在 265.5 像素），系統要把上下兩排混在一起，整張變柔，還跟網頁差 1.5 個像素 */
            if let p = photo { (v.frame, v.sub) = NativePreviewPlugin.onPixels(r, photo: p, origin: web.frame.origin, scale: web.window?.screen.scale ?? UIScreen.main.scale) }
            else { v.frame = r.offsetBy(dx: web.frame.minX, dy: web.frame.minY) }
        }
        if let a = call.getDouble("amount") { v.amount = a }
        if let s = call.getInt("seq") { v.seq = s }
        if let o = call.getInt("orient") { v.orient = o & 15 }
        if let a = call.getArray("affine") as? [Double] { v.affine = (a.count == 10 || a.count == 13) && a.allSatisfy({ $0.isFinite }) ? a.map { CGFloat($0) } : nil }
        if photo != nil { /* 上面已經算好 */ }
        else if let a = call.getArray("sub") as? [Double], a.count == 4, a[2] > 0, a[3] > 0 { v.sub = CGRect(x: a[0], y: a[1], width: a[2], height: a[3]) }
        else if call.getArray("sub") != nil || call.getBool("noSub") == true { v.sub = nil }
        if let b = call.getString("cube"), let n = call.getInt("cubeSize") {
            v.cube = ABAIImageCore.cube(base64: b, size: n); v.cubeId = v.cube == nil ? -1 : (call.getInt("cubeId") ?? -1)
        } else if let name = call.getString("lut") {
            v.cube = name.isEmpty ? nil : ABAIImageCore.bundledLut(name).flatMap { ABAIImageCore.cube(fromAtlas: $0) }; v.cubeId = -1
        }
        /* 放大時要更清楚的那一張：需要的解析度＝畫面大小÷看得到的比例（上限 6144，4800 萬像素不整張解開） */
        let zoom = max(1, 1 / max(0.05, min(v.sub?.width ?? 1, v.sub?.height ?? 1)))
        /* maxSide（12/12 修圖預覽）：網頁工作圖的長邊 —— 原生解得比網頁清楚，按著（網頁）vs 放手（原生）就看得出換畫面，所以跟網頁一樣大 */
        let cap = max(256, min(6144, call.getInt("maxSide") ?? 6144))
        /* 12/21 第六輪：修圖預覽（有 maxSide）一律解到跟網頁工作圖一樣大：銳化（3×3）、裁切、構圖都在同一個像素格子上算，
           畫面上才跟網頁一樣（以前沒放大時只解到螢幕 1.5 倍，裁切、構圖放大時比網頁糊；加了銳化就看得出來） */
        let hasMax = call.getInt("maxSide") != nil
        let need = hasMax ? cap : min(cap, Int(max(v.bounds.width, v.bounds.height) * UIScreen.main.scale * 1.5 * zoom))
        /* 12/21 第七輪：有 maxSide 時解碼大小一定要「剛好等於」網頁工作圖（以前只在變大時重解：裁切過解到 2400，裁切還原後網頁回到 1800，
           原生還停在 2400 → 銳化、縮放取樣不在同一個像素格子上，放大 3 倍就看得出差）。maxSide 只在換照片、改構圖時變，不會每格重解 */
        let want = hasMax ? cap : min(cap, max(1024, need))
        if let path = call.getString("path"), path != loadedPath || (hasMax ? want != loadedSide : need > loadedSide + 256), let url = ABAIImageCore.fileURL(from: path) {
            loadedPath = path; loadedSide = want
            /* 一律用照片的一般亮度那一張（不展開 HDR 增益圖，使用者規定），只解到畫面需要的大小（再多留一點縮放空間） */
            let side = loadedSide
            v.loading = true
            loadQueue.async {
                var img: CIImage?
                if let cg = ABAIImageCore.downsample(url, maxPixel: side, likeWeb: hasMax) { img = CIImage(cgImage: cg) }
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
