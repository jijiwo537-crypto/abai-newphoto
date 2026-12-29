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

/// 12/8 專業測試：原生照片層主執行緒最後做到哪一步（卡住偵測會印出來，見 QAPlugin）
enum ABAIStage { static var value = "" }

final class ABAICollageLayerView: MTKView, MTKViewDelegate {
    /// 無縫（P4，12/7）：同一組（g）的照片加權平均。box＝這張照片外擴融合帶後的範圍（點、y 往下），band＝左上右下各外擴多少
    struct Seam: Equatable { let g: Int; let box: CGRect; let left: CGFloat; let top: CGFloat; let right: CGFloat; let bottom: CGFloat }
    struct Cell: Equatable { let path: String; let rect: CGRect; let place: CGRect; var cube: String? = nil; var gcube: String? = nil; var optics: [String: Double]? = nil; var seam: Seam? = nil
        /// 12/9 單一畫面模式：選中一張時其他照片變暗（網頁以前自己畫暗的那張）
        var dim = false
        /// 12/21 第十九輪（創意拼圖整張由原生畫）：0＝中間那張、1＝墊在遮罩底下的、2＝四周包圍疊在遮罩上面的中間那張
        var part = 0
        /// 發光類特效：從還沒調色的照片算，照片自己的顏色之後才套（見 ABAICollageLayerView.glowKeys）
        var glow: Bool { optics.map(ABAICollageLayerView.isGlow) ?? false }
        /// 這張照片自己的特效的鍵：同一張照片、同一組色表＋特效共用。發光類跟顏色無關 → 拖曝光、換濾鏡不用重算；
        /// 整體的顏色（gcube）一律最後才套，不在鍵裡
        var opticsKey: String? { optics.map { o in [path, glow ? "" : (cube ?? ""), ABAICollageLayerView.fxSig(o)].joined(separator: "|") } }
    }
    /// 發光類（柔光、光暈、曝光溢出、霓虹、變形光斑）：跟修圖、網頁同一個順序 —— 先從還沒調色的照片取光，再套顏色（utils/glowFx.ts）
    static let glowKeys: Set<String> = ["soft", "fringeIntensity", "fxExposureSpill", "fxY2k", "fxAnamorphic"]
    static func isGlow(_ o: [String: Double]) -> Bool { o.contains { glowKeys.contains($0.key) && $0.value > 0 } }
    static func fxSig(_ o: [String: Double]) -> String { o.keys.sorted().map { "\($0)=\(o[$0]!)" }.joined(separator: ",") }
    /// 單張照片特效的光暈層（P3 第四段之二）：鍵 → 光暈層；算中的鍵
    private var photoOptics: [String: [(image: CIImage, strength: Float, mix: Bool)]] = [:]
    private var opticsPending: Set<String> = []
    /// 12/14：每張照片最後算好的光暈層。拖調節時色表一換、光暈層的鍵就換，新的算好之前先沿用這份
    /// （以前那一格直接不畫照片 → 創意拼圖套柔光後拖曝光，按著時照片變黑、放手才回來）
    /// 鍵＝照片路徑＋特效種類（參數名稱，不含數值）：換了別種特效不沿用，同一種特效只是強度／顏色變了才沿用
    private var lastOpticsByPath: [String: [(image: CIImage, strength: Float, mix: Bool)]] = [:]
    static func opticsKind(_ c: Cell) -> String { c.path + "|" + (c.optics?.keys.sorted().joined(separator: ",") ?? "") }
    // All currently requested variants. The same source may occupy multiple
    // cells with different adjustments; one cell must not cancel another's work.
    private var wantedEffectKeys: Set<String> = []
    private let wantedEffectLock = NSLock()
    /* 12/25 使用者回報「單張編輯時滑桿拖到 1 就是 100 的效果，回到 0 才正常」：拖動中每一格都是新的強度，算好時手指早就到下一格。
       以前「不是現在這一格要的」就丟掉 → 畫面一直沿用拖動前那張（多半是 100）；關掉特效再往上拖，也拿出關掉前那張。
       改成照要求的先後：算好的只要比畫面上那張新就換上；特效關掉就把舊的清掉 */
    private var effectAsk = 0
    private var effectShown: [String: Int] = [:]
    private func nextAsk() -> Int { effectAsk += 1; return effectAsk }
    /// 這一份比畫面上沿用的那份新（而且這張照片還開著特效）才換上
    private func takesOver(_ slot: String, path: String, ask: Int) -> Bool {
        guard ask > (effectShown[slot] ?? 0), cells.contains(where: { $0.path == path && $0.optics != nil }) else { return false }
        effectShown[slot] = ask; return true
    }
    /* 換成另一種特效、新的還在算的那幾格：先沿用這張照片上一種特效的樣子，都沒有就先畫沒有特效的照片。
       以前是整張不畫 → 露出底下，第一次套特效會閃一下（實機量到比拉滿還強 10 倍的跳動）。每張照片只留最近一種 */
    private func keepOptics(_ kind: String, _ path: String, _ im: [(image: CIImage, strength: Float, mix: Bool)]) {
        let used = Set(cells.filter { $0.path == path && $0.optics != nil }.map(Self.opticsKind))
        for k in lastOpticsByPath.keys where k != kind && k.hasPrefix(path + "|") && !used.contains(k) { lastOpticsByPath[k] = nil }
        lastOpticsByPath[kind] = im; lastFxByPath[path] = nil
    }
    private func keepFx(_ path: String, _ im: CIImage) {
        for k in lastOpticsByPath.keys where k.hasPrefix(path + "|") { lastOpticsByPath[k] = nil }
        lastFxByPath[path] = im
    }
    private func heldOptics(_ path: String) -> [(image: CIImage, strength: Float, mix: Bool)]? { lastOpticsByPath.first { $0.key.hasPrefix(path + "|") }?.value }
    private func wantsEffect(_ key: String) -> Bool {
        wantedEffectLock.lock()
        defer { wantedEffectLock.unlock() }
        return wantedEffectKeys.contains(key)
    }
    private let opticsQueue = DispatchQueue(label: "abai.collagelayer.photooptics", qos: .userInitiated)
    /// 從解好的照片（已套色表）做長邊 ≤800 的 sRGB 工作複本，交給 ABAIOptics 算光暈層（跟網頁照片特效同一套 800 像素做法）
    private func ensurePhotoOptics(_ c: Cell, source: CIImage) {
        guard let key = c.opticsKey, let fx = c.optics, photoOptics[key] == nil, !opticsPending.contains(key) else { return }
        opticsPending.insert(key)
        let kind = Self.opticsKind(c), path = c.path, ask = nextAsk()
        let ctx = ciContext
        opticsQueue.async { [weak self] in
            guard let me = self else { return }
            if !me.wantsEffect(key) {
                Self.dbgInc("opticsSkip")
                DispatchQueue.main.async {
                    me.opticsPending.remove(key)
                    if me.wantsEffect(key) { me.setNeedsDisplay() }
                }
                return
            }
            let images = Self.opticLayers(source, fx, ctx: ctx)
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.opticsPending.remove(key)
                if let im = images, !im.isEmpty {
                    if self.photoOptics.count > 12 { self.photoOptics = self.photoOptics.filter { self.wantsEffect($0.key) } }   // 還在用的留著，不然別張照片會重算
                    self.photoOptics[key] = im; self.contentRev += 1
                    if self.takesOver(kind, path: path, ask: ask) { self.keepOptics(kind, path, im) }
                    self.setNeedsDisplay()
                }
            }
        }
    }
    /// 照片（已套色表）→ 長邊 ≤800 的 sRGB 工作複本 → ABAIOptics 光暈層（預覽與存檔共用；跟網頁照片特效同一套 800 像素做法）
    static func opticLayers(_ source: CIImage, _ fx: [String: Double], ctx: CIContext) -> [(image: CIImage, strength: Float, mix: Bool)]? {
        let e = source.extent
        guard e.width > 0, e.height > 0 else { return nil }
        let k = min(1, 800 / max(e.width, e.height))
        let w = max(1, Int((e.width * k).rounded())), h = max(1, Int((e.height * k).rounded()))
        let small = source.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
            .applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: k, kCIInputAspectRatioKey: 1])
        var px = [UInt8](repeating: 0, count: w * h * 4)
        px.withUnsafeMutableBytes { ctx.render(small, toBitmap: $0.baseAddress!, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: ABAIImageCore.sRGB) }
        guard let layers = ABAIOptics.shared.sceneLayers(fx, working: px, w, h) else { return nil }
        let images: [(image: CIImage, strength: Float, mix: Bool)] = layers.compactMap { t in
            CIImage(mtlTexture: t.0, options: [.colorSpace: NSNull()]).map { (image: $0, strength: t.1, mix: t.2) }
        }
        return images.count == layers.count && !images.isEmpty ? images : nil
    }
    /// 照片（已套色表）縮到長邊 cap → ABAIFx 一般特效 → 結果（原點 0、由下往上，sRGB）。預覽與存檔共用
    static let lowfiAtlas: MTLTexture? = Bundle.main.url(forResource: "public/native/lowfi-lut", withExtension: "png")
        .flatMap(ABAIPipeline.loadLowfiAtlas)
    /// 12/9 診斷：最近一次整體特效走哪條路（整張／分條／退回 4096 再放大），給實機測試對照
    static var lastFxPath = ""
    static func fxImage(_ source: CIImage, _ fx: [String: Double], cap: Int, ctx: CIContext) -> CIImage? {
        let e = source.extent
        guard e.width > 0, e.height > 0, cap > 0 else { return nil }
        let k = min(1, CGFloat(cap) / max(e.width, e.height))
        let w = max(1, Int((e.width * k).rounded())), h = max(1, Int((e.height * k).rounded()))
        /* 邊緣先延伸再縮（跟 buildLevel 一樣）：直接縮最外一圈會變半透明 */
        let at0 = source.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
        let small = k < 1 ? at0.clampedToExtent().applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: k, kCIInputAspectRatioKey: 1]) : at0
        var px = [UInt8](repeating: 0, count: w * h * 4)
        px.withUnsafeMutableBytes { ctx.render(small, toBitmap: $0.baseAddress!, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: ABAIImageCore.sRGB) }
        let fxe = ABAIFx.shared
        /* 低保真要色階圖：跟修圖管線同一張 public/native/lowfi-lut.png（static let 只載一次、執行緒安全） */
        if (fx["fxLowfi"] ?? 0) > 0 {
            guard let atlas = Self.lowfiAtlas else { return nil }
            if fxe.lowfiAtlas == nil { fxe.lowfiAtlas = atlas }
        }
        /* 12/8：長邊超過 4096（存檔時成品裡很大的照片）改成分條算：一次只上傳一條（約 50 萬像素＋重疊列），
           GPU 不會同時放好幾張整張大小的貼圖；分條結果跟整張算一樣（同 ABAIPipeline 修圖存檔用的 applyStrips）。
           這個特效組合不能分條時退回長邊 4096 算再放大（略軟，但不會閃退、不會退回網頁那條會被關的路） */
        if max(w, h) > 4096 {
            let rowBytes = w * 4
            var out = Data(count: h * rowBytes)
            do {
                try fxe.applyStrips(fx, width: w, height: h, format: .rgba8Unorm, stripPixels: max(w, 524_288),
                    read: { y, rows, _ in px.withUnsafeBytes { Data($0[(y * rowBytes)..<((y + rows) * rowBytes)]) } },
                    write: { y, rows, data in out.replaceSubrange((y * rowBytes)..<((y + rows) * rowBytes), with: data) })
                /* CIImage(bitmapData:) 第 0 列在上（跟 CGImage 一樣），不用翻 */
                lastFxPath = "分條 \(w)x\(h)"
                return CIImage(bitmapData: out, bytesPerRow: rowBytes, size: CGSize(width: w, height: h), format: .RGBA8, colorSpace: ABAIImageCore.sRGB)
            } catch {
                defer { lastFxPath = "退回4096 \(w)x\(h)" }
                return fxImage(source, fx, cap: 4096, ctx: ctx).map {
                    $0.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: CGFloat(w) / $0.extent.width, kCIInputAspectRatioKey: 1])
                }
            }
        }
        guard let src = fxe.makeTexture(w, h, .rgba8Unorm, shared: true) else { return nil }
        px.withUnsafeBytes { src.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) }
        /* 結果第 0 列在上：包成 CIImage 後上下翻回 Core Image 的由下往上 */
        guard let out = fxe.apply(fx, src: src, sourceRGBA: px) else { return nil }
        lastFxPath = "整張 \(w)x\(h)"
        return CIImage(mtlTexture: out, options: [.colorSpace: ABAIImageCore.sRGB])?
            .transformed(by: CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(h)))
    }
    /* 12/8 深夜：單張照片的一般特效（fx 系列）交給 ABAIFx（跟網頁 glEffects 同一套著色器）。
       照片（已套色表）縮到需要的解析度（長邊＝畫面上需要的像素，至少 1024、最多解好的那張）→ ABAIFx 算一張結果 → 畫的時候當作照片本身放到格子裡。
       著色器用基準像素，跟解析度無關；放大到比上次大 1.25 倍以上才重算更清楚的（算的時候照樣畫舊的那張，不會閃） */
    static func isGeneralFx(_ o: [String: Double]) -> Bool { o.keys.contains { $0.hasPrefix("fx") } }
    private var photoFx: [String: (image: CIImage, cap: Int)] = [:]
    private var fxPending: Set<String> = []
    /// 每張照片最近一次算好的特效結果：參數剛換、新的還在算時先畫這張（不留空白；這一格不算畫好）
    private var lastFxByPath: [String: CIImage] = [:]
    private func ensurePhotoFx(_ key: String, _ path: String, _ fx: [String: Double], source: CIImage, cap: Int) {
        guard !fxPending.contains(key) else { return }
        fxPending.insert(key)
        let ask = nextAsk()
        let ctx = ciContext
        opticsQueue.async { [weak self] in
            guard let me = self else { return }
            if !me.wantsEffect(key) {
                DispatchQueue.main.async {
                    me.fxPending.remove(key)
                    if me.wantsEffect(key) { me.setNeedsDisplay() }
                }
                return
            }
            let image = Self.fxImage(source, fx, cap: cap, ctx: ctx)
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.fxPending.remove(key)
                guard let im = image else { return }
                /* 只留現在用得到的：以前累積 12 張才整批丟（每張可到 3000 多像素），拖滑桿時很吃記憶體，也會丟掉別張照片正在用的 */
                if self.photoFx.count > 2 { self.photoFx = self.photoFx.filter { self.wantsEffect($0.key) } }
                if (self.photoFx[key]?.cap ?? 0) < cap { self.photoFx[key] = (im, cap) }
                self.contentRev += 1
                if self.takesOver(path, path: path, ask: ask) { self.keepFx(path, im) }
                self.setNeedsDisplay()
            }
        }
    }
    /// 單張照片的濾鏡＋調節（網頁烤好的 33³ 色表，鍵 → 色表）。P3 第二段
    var cubes: [String: ABAIImageCore.Cube] = [:]
    private let commandQueue: MTLCommandQueue
    private let ciContext: CIContext
    var cells: [Cell] = [] {
        didSet {
            let keys = Set(cells.compactMap(\.opticsKey))
            wantedEffectLock.lock(); wantedEffectKeys = keys; wantedEffectLock.unlock()
            if cells.isEmpty {
                hadFull = false
                holdSince = nil
            }
            /* 特效關掉的照片：上一張特效圖不留（再打開時從很弱的強度開始，不能先閃出關掉前那張） */
            if !lastFxByPath.isEmpty || !lastOpticsByPath.isEmpty {
                let on = Set(cells.filter { $0.optics != nil }.map(\.path))
                if lastFxByPath.contains(where: { !on.contains($0.key) }) { lastFxByPath = lastFxByPath.filter { on.contains($0.key) } }
                if !lastOpticsByPath.isEmpty { lastOpticsByPath = lastOpticsByPath.filter { l in on.contains { l.key.hasPrefix($0 + "|") } } }
            }
            setNeedsDisplay()
        }
    }
    /* 12/14 實機（拼圖導入第一秒）：原生層第一次出現時照片陸續解好，前 0.5 秒上屏的是「0/5、1/5、2/5…」張 → 照片一張一張冒出來。
       還沒完整畫過一次時，有照片沒解好就先不上屏（最多等 1 秒），全部好了一次出現；畫過完整一次之後照舊（不影響拖動、換照片） */
    private var hadFull = false
    private var holdSince: CFTimeInterval? = nil
    /// 12/13：過場動畫（跟網頁的系統動畫同一個時鐘、同一條曲線）。from＝起點變換，begin＝CACurrentMediaTime 的開始時間
    struct Anim { let from: CGAffineTransform; let begin: CFTimeInterval; let dur: CFTimeInterval; let x1: Double; let y1: Double; let x2: Double; let y2: Double }
    var anim: Anim? { didSet { animLinkSync(); setNeedsDisplay() } }
    private var animLink: CADisplayLink?
    /// 這一格會上屏的時間（CADisplayLink.targetTimestamp）：動畫照這個時間算位置，跟系統動畫同一格對齊
    private var animTarget: CFTimeInterval = 0
    private final class AnimProxy { weak var v: ABAICollageLayerView?; init(_ v: ABAICollageLayerView) { self.v = v }
        @objc func tick(_ l: CADisplayLink) { v?.animTick(l) } }
    private func animLinkSync() {
        if anim != nil, animLink == nil {
            let l = CADisplayLink(target: AnimProxy(self), selector: #selector(AnimProxy.tick(_:)))
            l.add(to: .main, forMode: .common); animLink = l
        } else if anim == nil, let l = animLink { l.invalidate(); animLink = nil; animTarget = 0 }
    }
    fileprivate func animTick(_ l: CADisplayLink) {
        animTarget = l.targetTimestamp
        guard let a = anim else { return }
        if animTarget > a.begin + a.dur + 0.05 { anim = nil; return }   // 結束：最後一格（不變形）由 didSet 排的重畫畫
        setNeedsDisplay()
    }
    /// 現在這一格的變換（nil＝不在動畫中）
    func animTransform() -> CGAffineTransform? {
        guard let a = anim else { return nil }
        let now = animTarget > 0 ? animTarget : CACurrentMediaTime()
        let t = a.dur > 0 ? min(1, max(0, (now - a.begin) / a.dur)) : 1
        if t >= 1 { return nil }
        var u = t   // cubic-bezier：解 x(u)=t 再取 y(u)（跟網頁同一條曲線）
        for _ in 0..<8 {
            let x = 3 * (1 - u) * (1 - u) * u * a.x1 + 3 * (1 - u) * u * u * a.x2 + u * u * u - t
            let dx = 3 * (1 - u) * (1 - u) * a.x1 + 6 * (1 - u) * u * (a.x2 - a.x1) + 3 * u * u * (1 - a.x2)
            if abs(dx) < 1e-6 { break }
            u = min(1, max(0, u - x / dx))
        }
        let e = CGFloat(3 * (1 - u) * (1 - u) * u * a.y1 + 3 * (1 - u) * u * u * a.y2 + u * u * u), k = 1 - e, f = a.from
        return CGAffineTransform(a: f.a * k + e, b: 0, c: 0, d: f.d * k + e, tx: f.tx * k, ty: f.ty * k)
    }
    /// 12/8：已經排了重畫、還沒畫（排了的那一格會用最新的 generation 回報畫好）
    private(set) var drawQueued = false
    /// 上一格畫的時候所有照片都畫好了（之後內容完全沒變就可以直接回報畫好，不用再畫一次）
    private(set) var lastDrawReady = false
    /// 專業測試用：暫時不套色表（量色表那一步在 GPU 上花多少）
    var qaNoCube = false
    /* 12/8 晚：Core Image 交給 GPU 那一步（startTask：遇到新組合要編譯著色器，實機最慢 145ms）改在背景佇列做，
       App 主執行緒只組「要畫什麼」（很輕），不會再被卡住。同一條序列佇列：做金字塔那一階一定比用到它的那一格先送出。
       最多兩格在背景排隊；再多就先不畫、等前面的做完再補畫一次（主執行緒不會卡在等畫面緩衝） */
    /// 逐格錄影測試用（12/9）：原生每一格真正上屏的時間＋當時各格的色表鍵
    static var presentLogOn = false
    static var presentLog: [(Double, String)] = []
    /// 12/15 捏合同步偵錯：移動中每一格真正上屏的時間（Unix 毫秒）＋那是第幾版（generation）。網頁拿來對自己送出的位置，算原生照片落後幾格、差幾點
    static var syncLog: [[Double]] = []
    /// 12/16：網頁送出→外掛收到→主執行緒套用 各花多久（毫秒）：[收到-送出, 套用-送出]
    static var bridgeLat: [[Double]] = []
    /// 12/10 逐格錄影：最後真正上屏的那一張（合成好的畫面、畫面像素大小、view 在視窗的位置、點→像素倍率）。
    /// 系統截圖（drawHierarchy）抓不準 Metal 剛換新的那一格（實測抓到整片黑，但原生紀錄那一格 5/5 都畫了），錄影改用這張
    static var filmFrame: (image: CGImage, size: CGSize, viewFrame: CGRect, k: CGFloat, cells: Int)? = nil
    /// 錄影用：這一格畫完當下縮成小張（事後再畫，照片貼圖可能已經放掉 → 全黑）
    final class DrawableBox { var d: CAMetalDrawable? }
final class FilmBox { var cg: CGImage? }
    /// 錄影期間原生畫好卻沒真的上屏的格數（view 被藏起來／被系統丟掉）
    static var presentDropped = 0
    /// 12/14 逐格錄影除錯：這段錄影期間原生收到幾次更新、draw 被叫幾次、為什麼沒畫（快速捏合時原生 0 格上屏、停在放大的樣子）
    static var dbg: [String: Int] = [:]
    /// 專業測試：模擬記憶體警告（qaPurge）的時間、之後上屏缺照片的格數、多久畫齊（毫秒）
    static var qaPurgeAt: CFTimeInterval? = nil
    static var qaMissFrames = 0
    static var qaRecoveredMs: Double? = nil
    static let filmQueue = DispatchQueue(label: "abai.collagelayer.film", qos: .userInitiated)
    /// 正在讀回的錄影格數（上限 3，超過就跳過那一格，免得整張畫布的複本堆起來）
    static var filmPending = 0
    static func filmPendingTake() -> Bool { timingLock.lock(); defer { timingLock.unlock() }; guard filmPending < 3 else { return false }; filmPending += 1; return true }
    static var filmCanvas: CGRect? = nil   // 12/16：錄影那張是照哪個畫布框畫的（錄影疊圖時自己對到現在位置）
    static func filmPendingDone(_ cg: CGImage?, _ m: (size: CGSize, viewFrame: CGRect, k: CGFloat), _ cells: Int, _ canvas: CGRect? = nil) {
        timingLock.lock(); filmPending = max(0, filmPending - 1)
        if let cg = cg, presentLogOn { filmFrame = (cg, m.size, m.viewFrame, m.k, cells); filmCanvas = canvas }
        timingLock.unlock()
    }
    static func dbgInc(_ k: String) { timingLock.lock(); if presentLogOn { dbg[k, default: 0] += 1 }; timingLock.unlock() }
    /// 選中別張時其他照片變暗（跟網頁一樣蓋 65% 黑）
    static func dimmed(_ img: CIImage) -> CIImage {
        img.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: 0.35, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: 0.35, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: 0.35, w: 0)])
    }
    /// 每張照片上一次真的用到的色表（新色表還沒到時先沿用）
    var lastCubeByPath: [String: String] = [:]
    private let renderQueue = DispatchQueue(label: "abai.collagelayer.render", qos: .userInteractive)
    private(set) var inFlight = 0
    private var redrawAfterFlight = false
    override func setNeedsDisplay() { drawQueued = true; super.setNeedsDisplay() }
    /// 內容完全沒變的更新：正等著畫就由那一格回報；手上那格已經畫好就直接回報；都不是（上一格沒畫成）就再畫一次。
    /// 12/24：以前最後這種情況沒有人回報，網頁會一直等
    func reportSame() {
        if drawQueued { return }
        if inFlight > 0 || !lastDrawReady { setNeedsDisplay(); return }
        let gen = generation
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0 / 60) { [weak self] in self?.onDrawn?(gen) }
    }
    /// 整體特效（P3 第四段）：光暈層（整張拼圖座標、第 0 列在上的 Metal 貼圖做成的 CIImage）＋強度＋混合方式，
    /// scene＝整張拼圖在畫面上的範圍（CSS 點）。光暈層只跟拼圖內容有關，捏合、平移只改 scene
    /// glow＝發光類（從還沒調色的照片取光）：整體的顏色等光疊上去之後才套
    struct Spatial { var key: String; var layers: [(image: CIImage, strength: Float, mix: Bool)]; var scene: CGRect; var glow = false }
    var spatial: Spatial? { didSet { setNeedsDisplay() } }
    /// 網頁要的光暈層還沒算好（特效剛換）：先不回報畫好
    var spatialPending = false
    /* 「全部照片」的特效直接算在拼好的整張上（VHS、低保真、曝光溢出、霓虹、漏光、噪點、暗角…）。
       以前這些由網頁畫：手指在動時是一套（整張 GPU 結果蓋上去）、停下來又是另一套（切成一格一格再放回去），清楚程度差 17～33%。
       現在：照片照位置拼成一張（螢幕解析度、含底色）→ 特效引擎整張算一次 → 只放回照片那幾格（底色、間隔不變）。
       拖動中、停下來、放大縮小、存檔都是同一套 */
    /// 特效參數（nil＝沒有）
    var series: [String: Double]? { didSet { if oldValue != series { if series == nil { dropSeries() }; setNeedsDisplay() } } }
    /// 照片內容的版次（新照片解好、換金字塔、照片自己的特效算好）：整張特效的來源圖要跟著重拼
    private var contentRev = 0
    struct SeriesJob { let flat: CIImage; let rect: CGRect; let clips: [CGRect]; let fx: [String: Double]; let sig: String; let after: [ABAIImageCore.Cube]; let dims: [CGRect] }
    private lazy var seriesRenderer = SeriesRenderer(commandQueue, ciContext)
    private var seriesFails = 0
    private func dropSeries() { let r = seriesRenderer; renderQueue.async { r.clear() } }
    /// 特效引擎第一次用要編譯全部著色器（1～2 秒）：進拼圖兩秒後在背景先做好（不跟進場搶）；還沒好就點了特效 → 馬上做，
    /// 做好之前畫面停在上一格，不讓畫圖的佇列等它。0＝還沒、1＝正在、2＝好了（只在主執行緒）
    static var fxWarm = 0
    static func prewarmFx() { DispatchQueue.main.asyncAfter(deadline: .now() + 2) { if fxWarm == 0 { warmFx(qos: .utility) } } }
    static func warmFx(qos: DispatchQoS.QoSClass = .userInitiated, _ done: (() -> Void)? = nil) {
        if fxWarm == 2 { done?(); return }
        if let d = done { warmWaiters.append(d) }
        if fxWarm == 1 { return }
        fxWarm = 1
        DispatchQueue.global(qos: qos).async {
            let fx = ABAIFx.shared
            if fx.ready, fx.lowfiAtlas == nil, let a = lowfiAtlas { fx.lowfiAtlas = a }
            DispatchQueue.main.async { fxWarm = 2; let w = warmWaiters; warmWaiters = []; for f in w { f() } }
        }
    }
    private static var warmWaiters: [() -> Void] = []
    /// 整張特效：來源圖、結果都留著，只在 renderQueue 上用。自己一個物件 → 背景在算的時候不用抓著畫面元件（畫面元件只能在主執行緒放掉）
    final class SeriesRenderer {
        private let queue: MTLCommandQueue, ctx: CIContext
        /* 來源圖留著：拖特效滑桿時照片沒變，不用重拼；結果留著：只是重畫（選別張、拍底圖）不用重算 */
        private var src: (sig: String, tex: MTLTexture, bins: [Double]?)?
        private var out: (sig: String, image: CIImage)?
        /// Core Image 畫進貼圖時，第 0 列是不是畫面上緣（第一次用到時實際畫一張 1×2 的小圖看，不靠猜）
        private var rowZeroTop: Bool?
        init(_ q: MTLCommandQueue, _ c: CIContext) { queue = q; ctx = c }
        func clear() { src = nil; out = nil }
        private func fail(_ w: String) -> NSError { NSError(domain: "ABAISeries", code: 1, userInfo: [NSLocalizedDescriptionKey: w]) }
        private func draw(_ img: CIImage, into tex: MTLTexture) throws {
            guard let cb = queue.makeCommandBuffer() else { throw fail("指令緩衝") }
            let d = CIRenderDestination(mtlTexture: tex, commandBuffer: cb)
            d.colorSpace = ABAIImageCore.sRGB
            do { _ = try ctx.startTask(toRender: img, to: d) } catch { cb.commit(); throw fail("拼照片：\(error)") }
            cb.commit(); cb.waitUntilCompleted()
            guard cb.status == .completed else { throw fail("拼照片：\(cb.error.map { String(describing: $0) } ?? "不明")") }
        }
        private func probe() throws -> Bool {
            if let known = rowZeroTop { return known }
            let down = CIImage(color: CIColor(red: 1, green: 0, blue: 0)).cropped(to: CGRect(x: 0, y: 0, width: 1, height: 1))
            let up = CIImage(color: CIColor(red: 0, green: 0, blue: 1)).cropped(to: CGRect(x: 0, y: 1, width: 1, height: 1))
            guard let t = ABAIFx.shared.makeTexture(1, 2, .rgba8Unorm, shared: true) else { throw fail("來源貼圖") }
            try draw(up.composited(over: down), into: t)
            var px = [UInt8](repeating: 0, count: 8)
            t.getBytes(&px, bytesPerRow: 4, from: MTLRegionMake2D(0, 0, 1, 2), mipmapLevel: 0)
            let top = px[2] > px[0]   // 第 0 列是藍的＝上緣在第 0 列
            rowZeroTop = top
            return top
        }
        /// 回傳放在 job.rect 位置的結果
        func render(_ job: SeriesJob) throws -> CIImage {
            let r = job.rect, k = min(1, 4096 / max(r.width, r.height), (12_000_000 / (r.width * r.height)).squareRoot())
            let w = max(1, Int((r.width * k).rounded())), h = max(1, Int((r.height * k).rounded()))
            let srcSig = "\(w)x\(h)|" + job.sig, outSig = srcSig + "|" + ABAICollageLayerView.fxSig(job.fx)
            let fxe = ABAIFx.shared, flip = CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(h))
            var res: CIImage
            if let hit = out, hit.sig == outSig { res = hit.image } else {
                if src?.sig != srcSig {
                    src = nil   // 先放掉舊的再配新的，兩張不同時在
                    guard let tex = fxe.makeTexture(w, h, .rgba8Unorm, shared: true) else { throw fail("來源貼圖") }
                    var img = job.flat.transformed(by: CGAffineTransform(translationX: -r.minX, y: -r.minY))
                    if k < 1 { img = img.clampedToExtent().samplingLinear().transformed(by: CGAffineTransform(scaleX: CGFloat(w) / r.width, y: CGFloat(h) / r.height)) }
                    img = img.cropped(to: CGRect(x: 0, y: 0, width: w, height: h))
                    if !(try probe()) { img = img.transformed(by: flip) }   // 特效引擎要「第 0 列在上」
                    try draw(img, into: tex)
                    src = (srcSig, tex, nil)
                }
                guard let tex = src?.tex else { throw fail("來源貼圖") }
                if (job.fx["fxExposureSpill"] ?? 0) > 0, src?.bins == nil {   // 只有這個特效要看整張的亮度分布；同一張照片只算一次
                    var px = [UInt8](repeating: 0, count: w * h * 4)
                    px.withUnsafeMutableBytes { tex.getBytes($0.baseAddress!, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0) }
                    src?.bins = ABAIFx.highlightBins(px)   // 像素用完就放掉，只留 256 個數字
                }
                if (job.fx["fxLowfi"] ?? 0) > 0, fxe.lowfiAtlas == nil {
                    guard let a = ABAICollageLayerView.lowfiAtlas else { throw fail("低保真色階圖") }
                    fxe.lowfiAtlas = a
                }
                out = nil
                guard let t = fxe.apply(job.fx, src: tex, bins: src?.bins), let im = CIImage(mtlTexture: t, options: [.colorSpace: ABAIImageCore.sRGB]) else { throw fail("特效引擎") }
                res = im.transformed(by: flip)
                out = (outSig, res)
            }
            for cube in job.after { res = ABAIImageCore.apply(cube: cube, to: res) }
            if k < 1 { res = res.clampedToExtent().samplingLinear().transformed(by: CGAffineTransform(scaleX: r.width / CGFloat(w), y: r.height / CGFloat(h))) }
            return res.transformed(by: CGAffineTransform(translationX: r.minX, y: r.minY)).cropped(to: r)
        }
    }
    /// 只在照片那幾格換上 res（選中別張時變暗的那幾格再蓋一層），底色、間隔、邊框維持 under
    static func inCells(_ res: CIImage, _ clips: [CGRect], dims: [CGRect], over under: CIImage) -> CIImage {
        var mask = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: under.extent)
        for c in clips { mask = CIImage(color: CIColor(red: 1, green: 1, blue: 1)).cropped(to: c).composited(over: mask) }
        return darkened(res.applyingFilter("CIBlendWithAlphaMask", parameters: [kCIInputBackgroundImageKey: under, kCIInputMaskImageKey: mask]), dims)
    }
    /// 選中別張時變暗的那幾格（跟 dimmed 同一個深淺；整張特效算完才蓋，光暈、雜訊不會從變暗的照片算）
    static func darkened(_ img: CIImage, _ dims: [CGRect]) -> CIImage {
        var out = img
        for d in dims { out = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0.65)).cropped(to: d).composited(over: out) }
        return out
    }
    var cubeOrder: [String] = []
    /* 跟 ABAIOptics 的 composite 同一條式子（mix：依強度混合；否則濾色 b + (1-b)·l·s），在 sRGB 數值上做（網頁畫布上的數值） */
    /* 無縫：跟網頁（seamlessPreview 的 fused 模式、原生核心 seamFragment）同一個公式：權重＝四邊融合帶內 smoothstep 相乘，
       顏色在編碼後的值上加權平均（網頁是在畫布的編碼值上混），最後再轉回線性 */
    static let seamWeight = CIColorKernel(source:
        "kernel vec4 abaiSeamW(vec4 box, vec4 band) { vec2 p = destCoord(); vec2 lo = box.xy; vec2 hi = box.xy + box.zw;" +
        " if (p.x < lo.x || p.y < lo.y || p.x > hi.x || p.y > hi.y) return vec4(0.0, 0.0, 0.0, 1.0); float w = 1.0;" +
        " if (band.x > 0.0) w *= smoothstep(lo.x, lo.x + 2.0 * band.x, p.x); if (band.y > 0.0) w *= smoothstep(lo.y, lo.y + 2.0 * band.y, p.y);" +
        " if (band.z > 0.0) w *= 1.0 - smoothstep(hi.x - 2.0 * band.z, hi.x, p.x); if (band.w > 0.0) w *= 1.0 - smoothstep(hi.y - 2.0 * band.w, hi.y, p.y);" +
        " return vec4(w, w, w, 1.0); }")
    static let seamAdd = CIColorKernel(source:
        "kernel vec4 abaiSeamAdd(__sample acc, __sample img, __sample w) { vec3 c = max(img.rgb, vec3(0.0));" +
        " vec3 e = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); return vec4(acc.rgb + e * w.r, 1.0); }")
    static let seamCov = CIColorKernel(source:
        "kernel vec4 abaiSeamCov(__sample c, __sample w) { return vec4(c.r + w.r, 0.0, 0.0, 1.0); }")
    static let seamDiv = CIColorKernel(source:
        "kernel vec4 abaiSeamDiv(__sample s, __sample c) { vec3 e = s.rgb / max(c.r, 0.000001);" +
        " vec3 l = mix(e / 12.92, pow((e + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), e)); return vec4(l, 1.0); }")

    private static let opticKernel = CIColorKernel(source:
        "kernel vec4 abaiOptic(__sample b, __sample l, float s, float m) { vec3 r = m > 0.5 ? mix(b.rgb, l.rgb, s) : b.rgb + (vec3(1.0) - b.rgb) * l.rgb * s; return vec4(r * b.a, b.a); }")
    /* 12/8：結果乘上照片的不透明度（格子內是 1，數值不變；格子外是 0）→ 格子外保持透明，光暈整張只要算一次、直接疊上去 */
    /// 網頁挖透明的那幾層原本的底色（外層先畫）：照片底下先補回來，畫面其他地方的顏色不會變
    // The Metal layer is masked and transformed during gestures. Keep the
    // opaque workspace colour underneath it in stationary view coordinates.
    private let workspace = CALayer()
    private let stageFill = CALayer()
    // The parent clip is stationary. Keep it below both snapshot and Metal
    // so that narrowing the Metal mask cannot expose the black web backing.
    func updateStageFill(_ rect: CGRect?, color: CIColor?) {
        let area = rect?.intersection(bounds) ?? .null
        guard let color, !area.isEmpty else {
            if stageFill.superlayer != nil { stageFill.removeFromSuperlayer() }
            return
        }
        if stageFill.superlayer == nil { workspace.addSublayer(stageFill) }
        if stageFill.frame != area { stageFill.frame = area }
        let fill = UIColor(red: color.red, green: color.green, blue: color.blue, alpha: 1).cgColor
        if stageFill.backgroundColor != fill { stageFill.backgroundColor = fill }
    }
    /* 12/29：網頁自己畫整張拼圖時，用背景原本的顏色蓋住這一層的照片（這一層照樣畫、照樣上屏，掀開時已經是最新的）。
       顏色跟 workspace 同一份；跟網頁畫面同一次送出，所以不開交易（見 setOverlay） */
    private let veil: CALayer = { let l = CALayer(); let off: [String: CAAction] = ["backgroundColor": NSNull(), "frame": NSNull(), "position": NSNull(), "bounds": NSNull(), "sublayers": NSNull(), "hidden": NSNull(), "onOrderIn": NSNull(), "onOrderOut": NSNull()]; l.actions = off; return l }()
    var veiled: Bool { veil.superlayer != nil }
    func setVeil(_ on: Bool) {
        guard on != veiled else { return }
        guard on, let parent = superview, paintWorkspace(on: veil) else { veil.removeFromSuperlayer(); return }
        parent.layer.insertSublayer(veil, above: layer)
    }
    /// 把 l 鋪成「照片外面原本的底色」，跟這個畫面一樣大
    private func paintWorkspace(on l: CALayer) -> Bool {
        guard let base = workspace.backgroundColor ?? (stageFill.superlayer != nil ? UIColor.black.cgColor : nil) else { return false }
        l.frame = CGRect(origin: CGPoint(x: center.x - bounds.midX, y: center.y - bounds.midY), size: bounds.size); l.backgroundColor = base; l.sublayers = nil
        func patch(_ r: CGRect, _ c: CGColor?) { let q = CALayer(); q.actions = veil.actions; q.frame = r; q.backgroundColor = c; l.addSublayer(q) }
        for b in backs { patch(b.rect, UIColor(red: b.color.red, green: b.color.green, blue: b.color.blue, alpha: b.color.alpha).cgColor) }
        if stageFill.superlayer != nil { patch(stageFill.frame, stageFill.backgroundColor) }
        return true
    }
    var backs: [(rect: CGRect, color: CIColor)] = [] {
        didSet {
            if let parent = superview {
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                workspace.frame = CGRect(origin: CGPoint(x: center.x - bounds.midX, y: center.y - bounds.midY), size: bounds.size)
                let fill = backs.last { $0.color.alpha == 1 && $0.rect.insetBy(dx: -0.5, dy: -0.5).contains(bounds) }
                workspace.backgroundColor = fill.map {
                    UIColor(red: $0.color.red, green: $0.color.green, blue: $0.color.blue, alpha: 1).cgColor
                }
                let anchor = backdropBox.superlayer === parent.layer ? backdropBox : layer
                parent.layer.insertSublayer(workspace, below: anchor)
                CATransaction.commit()
            }
            setNeedsDisplay()
        }
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        guard workspace.superlayer != nil else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        workspace.bounds = bounds
        workspace.position = center
        CATransaction.commit()
    }
    override func willMove(toSuperview newSuperview: UIView?) {
        if newSuperview !== superview { workspace.removeFromSuperlayer(); veil.removeFromSuperlayer() }
        super.willMove(toSuperview: newSuperview)
    }
    /* 12/21 第十八輪（使用者：絕對不能有縫、縮放後每張照片位置好像動了一點）：格子邊剛好落在半個像素上時，
       浮點誤差（十億分之一）就會讓同一條邊這次往左、下次往右，相鄰兩張各自取整還會錯開一個像素＝縫。
       往同一邊推千分之一像素：同一條邊永遠取到同一個像素 */
    static func pixelEdge(_ v: CGFloat) -> CGFloat { (v + 0.001).rounded() }
    var maskedMargin: CGFloat = 0 {
        didSet { if maskedMargin != oldValue { setNeedsDisplay() } }
    }
    /// 12/9 單一畫面模式：拼圖畫布本身的底色（網頁那層變透明、只剩選取框等介面），畫在照片底下、裁到預覽框
    var solid: (rect: CGRect, color: CIColor)? = nil
    /// 12/21 第十九輪：拼圖畫布底色上面的底色塊（圖片區、遮罩區；先畫的在前）。空格子、遮罩底下看到的就是它，跟網頁、成品同一套顏色
    var fills: [(rect: CGRect, color: CIColor)] = []
    /// 中間那張照片往外多畫的範圍：frame＝圖片區、limit＝可以多畫到哪裡（上面一定有網頁不透明的遮罩蓋著）、pt＝最多幾點。
    /// 拉佔比時網頁的遮罩邊先動、原生慢一格，露出的是照片的延伸，不是一條黑縫；over＝中間那張疊在遮罩上面（四周包圍）
    struct Bleed: Equatable { var frame: CGRect; var limit: CGRect; var pt: CGFloat; var over: Bool }
    var bleed: Bleed? = nil
    static func sameFills(_ a: [(rect: CGRect, color: CIColor)], _ b: [(rect: CGRect, color: CIColor)]) -> Bool {
        a.count == b.count && zip(a, b).allSatisfy { $0.rect == $1.rect && $0.color == $1.color }
    }
    /// 中間那張的每一格，貼著圖片區外緣的那幾邊往外延伸（裡面相鄰格子的邊不動）
    static func bleedRect(_ clip: CGRect, frame: CGRect, limit: CGRect, by m: CGFloat) -> CGRect {
        let l = clip.minX <= frame.minX + 1.5 ? clip.minX - m : clip.minX, r = clip.maxX >= frame.maxX - 1.5 ? clip.maxX + m : clip.maxX
        let b = clip.minY <= frame.minY + 1.5 ? clip.minY - m : clip.minY, t = clip.maxY >= frame.maxY - 1.5 ? clip.maxY + m : clip.maxY
        return CGRect(x: l, y: b, width: r - l, height: t - b).intersection(limit)
    }
    /// 預覽框在畫面上的範圍（CSS 點）。12/7 使用者回報：放大時 App 最頂端看得到預覽 —— 原生層鋪滿整個畫面、照片只照格子裁，
    /// 放大後格子超出預覽框，從網頁透明的地方（頂端）露出來。照片一律再裁到預覽框裡；底色（backs）不受影響
    var viewClip: CGRect? { didSet { if viewClip != oldValue { setNeedsDisplay() } } }
    /* 12/9 使用者實測：放大縮小、平移時照片被裁掉／閃黑。網頁（挖洞的位置）和原生（照片）兩條路更新，原生常慢一格：
       洞先移到新位置、照片還在舊位置 → 露出底下的黑。移動中（網頁說 moving）每張照片往外多畫 bleed 點，
       只畫在拼圖畫布範圍裡（畫布上照片以外是網頁不透明的邊框／底色，蓋得住），先畫多出來的那圈、再畫每格本身 ——
       洞先動的那一格露出的是照片本身（晚一格的位置），不是黑 */
    var syncNow = false   // 12/15：網頁說這一版在移動中（含單一畫面模式）才記上屏時間（不是每格都掛上屏回呼）
    var moving = false { didSet { if moving != oldValue { setNeedsDisplay(); if !moving { scheduleSnapCheck() } } } }
    var canvasRect: CGRect? = nil
    /// 12/16 re102：整張拼圖（場景）在螢幕上的範圍。合成器位移照它算 —— 網頁畫布只畫看得到的一塊時，那塊換範圍不等於場景動了
    var sceneRect: CGRect? = nil
    /* 12/21 第十二輪：原生自己接兩指捏合（簡易拼圖單一畫面模式）時，手指現在對應的整張拼圖範圍。
       有它時合成器、底圖都對到它（同一格跟手），畫好的內容照樣以網頁那一版的 sceneRect 為準（frameCanvas） */
    var gestureScene: CGRect? = nil
    var liveScene: CGRect? { gestureScene ?? sceneRect }
    /* 12/21 第十四輪（使用者：要像一般的放大縮小）：簡易拼圖「一張圖、一個式子」。原生永遠用 1 倍的位置畫整張拼圖，
       縮放只是把畫好的這一張整個套 camT（不重畫、不重排）；screenClip＝螢幕上的預覽框（遮罩用），viewClip 這時是 1 倍的整張範圍（畫圖用） */
    var camT: CGAffineTransform? = nil { didSet { pickOverlay(); if (oldValue?.a ?? 1) != (camT?.a ?? 1) { onOverlayPlaced?() } } }
    /// 上層圖換了位置、大小或放大倍率：掛在它底下的物件圖層跟著排
    var onOverlayPlaced: (() -> Void)?
    /* 創意拼圖：網頁那層（貼圖、文字、遮罩，照片位置是透明的洞）照 1 倍畫好的一張圖。手勢中疊在照片上、跟照片同一個變形一起動 */
    let overlayLayer: CALayer = { let l = CALayer(); l.isHidden = true; l.contentsGravity = .resize; l.actions = ["contents": NSNull(), "hidden": NSNull(), "frame": NSNull(), "position": NSNull(), "bounds": NSNull(), "transform": NSNull(), "opacity": NSNull(), "onOrderIn": NSNull(), "onOrderOut": NSNull()]; return l }()
    var overlayGen = 0
    /* 12/24 實機：上層圖有 1.8 倍的像素，1 倍時交給系統即時縮小會有鋸齒（按著＝網頁顯示是平滑的，放手＝原生顯示有鋸齒，清晰度差兩成）。
       另外備一張剛好等於螢幕像素、事先平均縮好的：1 倍時用它，放大時才用原本那張 */
    private var overlayFull: CGImage?, overlayFit: CGImage?
    func setOverlayImages(_ full: CGImage, _ fit: CGImage?) { overlayFull = full; overlayFit = fit; overlayLayer.contents = nil; pickOverlay() }
    private func pickOverlay() {
        guard let full = overlayFull else { return }
        let want = (camT?.a ?? 1) < 1.05 ? (overlayFit ?? full) : full
        if let now = overlayLayer.contents, (now as AnyObject) === want { return }
        overlayLayer.contents = want
    }
    static func screenSized(_ img: CGImage, _ r: CGRect) -> CGImage? {
        let q = onPixels(r), s = UIScreen.main.scale, w = Int((q.width * s).rounded()), h = Int((q.height * s).rounded())
        guard w > 0, h > 0, w < img.width, h < img.height,
              let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        c.interpolationQuality = .medium; c.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        return c.makeImage()
    }
    /// 上層圖交來時量到的範圍（1 倍）
    var overlayHome: CGRect = .zero
    /* 12/22（使用者：進出動畫頁，預覽裡每個物件錯位、時機不同）：上層圖永遠疊在「螢幕上那張」的整張範圍上。
       整張拼圖換了大小或位置（切分頁、進出動畫頁）時，照片和上層圖在同一個交易裡一起換，不會一個先到、一個後到 */
    /* 12/24：WebKit 顯示畫布時四個邊各自取整到螢幕像素；原生這張以前照小數放 → 寬高不是整數像素時，離左上角越遠差越多（最多半個像素）。照同一個規則取整 */
    static func onPixels(_ r: CGRect) -> CGRect {
        let s = UIScreen.main.scale, x = pixelEdge(r.minX * s), y = pixelEdge(r.minY * s)
        return CGRect(x: x / s, y: y / s, width: (pixelEdge(r.maxX * s) - x) / s, height: (pixelEdge(r.maxY * s) - y) / s)
    }
    func placeOverlay(_ drawn: CGRect?) {
        guard camT != nil, let f = drawn, overlayLayer.contents != nil else { return }
        let h = overlayHome
        let same = abs(h.minX - f.minX) < 0.5 && abs(h.minY - f.minY) < 0.5 && abs(h.width - f.width) < 0.5 && abs(h.height - f.height) < 0.5
        let r = Self.onPixels(same ? h : f)
        if overlayLayer.frame != r { CATransaction.begin(); CATransaction.setDisableActions(true); overlayLayer.frame = r; onOverlayPlaced?(); CATransaction.commit() }
    }
    /// 進出動畫頁的過場中、而且畫面是在縮小：先不換成小張的，留著原本那張縮小（清楚），到定位再換
    var holdDraw = false { didSet { if oldValue && !holdDraw { setNeedsDisplay() } } }
    var screenClip: CGRect? = nil
    /* 12/16 捏合同步（一線 App 做法）：捏合中原生先在同一格用合成器把「已經畫好的那張」移到網頁現在的位置
       （跟網頁那層的 CSS 變形同一個主執行緒更新），清楚的新版畫好後在同一個畫面交易裡換上並重算剩下的位移。
       shownCanvas＝螢幕上那張是照哪個畫布框畫的；compositorOn＝現在圖層有沒有套位移 */
    var shownCanvas: CGRect? = nil
    // Keep subsequent solo frames on the transaction path until the resized drawable reaches the display.
    private var pendingSoloFrames = 0
    var compositorOn = false
    private var clipMask: CAShapeLayer? = nil
    static var compositorEnabled = true
    /// Map the last visible crop onto the new visible crop. During zoom-out a
    /// transformed drawable cannot supply pixels that were outside its viewport.
    /// Keep the requested transform whenever possible, otherwise constrain only
    /// this temporary presentation until the next Metal drawable arrives.
    static func coveredTransform(from: CGRect, to: CGRect, viewport: CGRect)
        -> (scale: CGFloat, dx: CGFloat, dy: CGFloat) {
        let source = from.intersection(viewport)
        let target = to.intersection(viewport)
        let requested = to.width / from.width
        let dx = to.minX - requested * from.minX
        let dy = to.minY - requested * from.minY
        guard !source.isEmpty, !target.isEmpty else { return (requested, dx, dy) }
        let scale = max(requested, target.width / source.width, target.height / source.height)
        let x = to.midX - scale * from.midX
        let y = to.midY - scale * from.midY
        return (scale,
                min(target.minX - scale * source.minX, max(target.maxX - scale * source.maxX, x)),
                min(target.minY - scale * source.minY, max(target.maxY - scale * source.maxY, y)))
    }

    /// Keep overscan around internal cells and partial preview tiles, but
    /// never paint outside the full composition into transparent UI space.
    static func overscanBounds(canvas: CGRect, scene: CGRect, margin: CGFloat) -> CGRect {
        canvas.insetBy(dx: -margin, dy: -margin).intersection(scene)
    }

    static func outerStrips(_ expanded: CGRect, outside frame: CGRect) -> [CGRect] {
        let inside = expanded.intersection(frame)
        if inside.isEmpty { return expanded.isEmpty ? [] : [expanded] }
        if inside == expanded { return [] }
        return [
            CGRect(x: expanded.minX, y: expanded.minY, width: expanded.width, height: inside.minY - expanded.minY),
            CGRect(x: expanded.minX, y: inside.maxY, width: expanded.width, height: expanded.maxY - inside.maxY),
            CGRect(x: expanded.minX, y: inside.minY, width: inside.minX - expanded.minX, height: inside.height),
            CGRect(x: inside.maxX, y: inside.minY, width: expanded.maxX - inside.maxX, height: inside.height)
        ].filter { !$0.isEmpty }
    }

    var constrainsPresentation: Bool {
        solid != nil && backdropBox.isHidden && viewClip != nil
    }

    func presentationTransform(from f: CGRect, to t: CGRect) -> CGAffineTransform {
        let requested = t.width / f.width
        let (s, dx, dy) = constrainsPresentation && camT == nil
            ? Self.coveredTransform(from: f, to: t, viewport: viewClip ?? bounds)
            : (requested, t.minX - requested * f.minX, t.minY - requested * f.minY)
        return CGAffineTransform(a: s, b: 0, c: 0, d: s,
                                 tx: dx - (1 - s) * bounds.midX, ty: dy - (1 - s) * bounds.midY)
    }

    /// 把照 from 畫的畫面，用圖層變形對到 to（以圖層中心為錨點）；同時用遮罩把畫面裁回 viewClip（變形不能讓照片跑出拼圖外框）
    func applyCompositor(from: CGRect?, to toIn: CGRect?) {
        placeOverlay(from)
        let to: CGRect? = (camT != nil && from != nil) ? (sceneRect ?? canvasRect ?? from!).applying(camT!) : toIn
        guard let f = from, let t = to, f.width > 0, t.width > 0, anim == nil else { resetCompositor(); return }
        if let run = slideRun, applySlide(run, from: f) { return }
        clearSlide()
        let requested = t.width / f.width
        let x = t.minX - requested * f.minX, y = t.minY - requested * f.minY
        if abs(requested - 1) < 0.0005 && abs(x) < 0.25 && abs(y) < 0.25 { resetCompositor(); return }
        syncBackdrop()
        // Only a single native scene can move independently. A mixed scene
        // must stay registered with the holes in the web overlay.
        let a = presentationTransform(from: f, to: t)
        let c = CGPoint(x: bounds.midX, y: bounds.midY)
        CATransaction.begin(); CATransaction.setDisableActions(true)
        layer.setAffineTransform(a)
        if let vc = (camT != nil ? (screenClip ?? viewClip) : viewClip) {
            let m = clipMask ?? CAShapeLayer(); clipMask = m
            m.frame = bounds
            /* 遮罩在圖層自己的座標裡、會跟著變形：把螢幕上的 viewClip 反算回圖層座標 */
            let toLocal = CGAffineTransform(translationX: -c.x, y: -c.y).concatenating(a.inverted()).concatenating(CGAffineTransform(translationX: c.x, y: c.y))
            // A backing snapshot can fill an uncovered edge, but never expand
            // the live solo texture beyond the composition's current frame.
            /* 第十五輪：一張圖縮放時，縮到 1 倍以下要把畫面裁在拼圖本身（viewClip＝1 倍時拼圖本身的範圍，套上鏡頭），不然拼圖外圖層的黑底會露出來跟著動 */
            let visible = camT != nil ? vc.intersection((viewClip ?? f).applying(camT!)) : (solid != nil ? vc.intersection(t) : vc)
            m.path = visible.isEmpty ? CGMutablePath() : UIBezierPath(rect: visible.applying(toLocal)).cgPath
            if layer.mask !== m { layer.mask = m }
        } else { layer.mask = nil }
        CATransaction.commit()
        compositorOn = true
        Self.lastComp = String(format: "s%.3f dx%.1f dy%.1f 底圖拍%d%@", a.a, a.tx, a.ty, Self.snapCount, backdropBox.isHidden ? "未墊" : "有墊")
    }
    /* 12/22 第二十四輪（進出動畫頁）：過場的每一格位置一次算好交給系統的動畫，由系統的合成程序照 120Hz 播 ——
       切頁那一刻網頁和主執行緒都很忙，自己每格改位置會掉格；交給系統就不會。
       過場中換上新畫的那張（大小不同）時，用同一個開始時間重算一次，位置剛好接著走 */
    struct SlideRun { let from, to: CGRect; let begin, dur: CFTimeInterval; let ease: (Double) -> Double }
    var slideRun: SlideRun?
    private var slideOnLayer = false
    static func lerp(_ a: CGRect, _ b: CGRect, _ e: Double) -> CGRect {
        let k = CGFloat(e); return CGRect(x: a.minX + (b.minX - a.minX) * k, y: a.minY + (b.minY - a.minY) * k, width: a.width + (b.width - a.width) * k, height: a.height + (b.height - a.height) * k)
    }
    /// 畫面由 f 這個範圍畫好、要顯示在 r 時：圖層的變形，和（圖層自己座標裡的）裁切範圍
    private func slideFrame(_ f: CGRect, _ r: CGRect) -> (CGAffineTransform, CGRect) {
        let a = presentationTransform(from: f, to: r), c = CGPoint(x: bounds.midX, y: bounds.midY)
        let toLocal = CGAffineTransform(translationX: -c.x, y: -c.y).concatenating(a.inverted()).concatenating(CGAffineTransform(translationX: c.x, y: c.y))
        let v = (screenClip ?? bounds).intersection(r)
        return (a, v.isEmpty ? .zero : v.applying(toLocal))
    }
    private func applySlide(_ run: SlideRun, from f: CGRect) -> Bool {
        guard run.to.width > 0, run.from.width > 0 else { return false }
        let n = max(2, Int((run.dur * 120).rounded()))
        var ts: [NSValue] = [], ps: [CGPath] = [], ks: [NSNumber] = []
        for i in 0...n {
            let t = Double(i) / Double(n), q = slideFrame(f, Self.lerp(run.from, run.to, run.ease(t)))
            ts.append(NSValue(caTransform3D: CATransform3DMakeAffineTransform(q.0))); ps.append(UIBezierPath(rect: q.1).cgPath); ks.append(NSNumber(value: t))
        }
        let end = slideFrame(f, run.to), m = clipMask ?? CAShapeLayer(); clipMask = m
        CATransaction.begin(); CATransaction.setDisableActions(true)
        layer.setAffineTransform(end.0); m.frame = bounds; m.path = UIBezierPath(rect: end.1).cgPath
        if layer.mask !== m { layer.mask = m }
        for (l, key, v) in [(layer, "transform", ts as [Any]), (m as CALayer, "path", ps as [Any])] {
            let k = CAKeyframeAnimation(keyPath: key); k.values = v; k.keyTimes = ks; k.calculationMode = .linear; k.duration = run.dur
            k.beginTime = l.convertTime(run.begin, from: nil); k.fillMode = .both; k.isRemovedOnCompletion = false
            k.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
            l.add(k, forKey: "abaiSlide")
        }
        CATransaction.commit()
        slideOnLayer = true; compositorOn = true
        Self.lastComp = "過場"
        return true
    }
    private func clearSlide() {
        guard slideOnLayer else { return }
        slideOnLayer = false; layer.removeAnimation(forKey: "abaiSlide"); clipMask?.removeAnimation(forKey: "abaiSlide")
    }
    /* 12/24 真螢幕錄影：換上不同大小的新畫面時，照片偶爾比位移晚一格到（上層圖、裁切都對，只有照片那層錯一格）。
       蘋果的「同一個交易一起上屏」並不保證準時 → 過場到定位後，先蓋一張跟螢幕上一模一樣的截圖，底下換好、過幾格再拿掉 */
    private var cover: UIView?
    /* 12/29 真螢幕錄影：離開動畫頁到定位時，截圖只蓋住拼圖本身；底下的照片早一格歸位，會從上緣露出 28 點 → 截圖後面連外圍一起鋪底色 */
    private var coverBack: CALayer?
    var coverNext = false
    /// 換好（或確定不用換）時呼叫一次
    var onSwapped: (() -> Void)?
    func hideCover() { cover?.removeFromSuperview(); cover = nil; coverBack?.removeFromSuperlayer(); coverBack = nil }
    private func showCover() -> Bool {
        guard let sup = superview, window != nil, !isHidden, let c = snapshotView(afterScreenUpdates: false) else { return false }
        hideCover()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        c.isUserInteractionEnabled = false; c.bounds = bounds; c.center = center; c.transform = transform
        if let m = clipMask, layer.mask === m { let k = CAShapeLayer(); k.frame = m.frame; k.path = m.path; c.layer.mask = k }
        sup.insertSubview(c, aboveSubview: self); cover = c
        let q = CALayer(); q.actions = veil.actions; if paintWorkspace(on: q) { sup.layer.insertSublayer(q, below: c.layer); coverBack = q }
        CATransaction.commit()
        Self.dbgInc("cover")
        return true
    }
    private func swapFinished() { let f = onSwapped; onSwapped = nil; f?() }
    static var lastComp = ""
    static var snapCount = 0   // 底圖拍了幾次（不分錄影與否，測試報告看得到）
    /// 這張要畫的位置跟螢幕上那張不同（差超過 0.25 點）→ 要跟位移同一交易上屏
    func frameCanvasDiffers(_ r: CGRect?) -> Bool {
        guard let a = r, let b = shownCanvas else { return r != nil }
        return abs(a.minX - b.minX) > 0.25 || abs(a.minY - b.minY) > 0.25 || abs(a.width - b.width) > 0.25 || abs(a.height - b.height) > 0.25
    }
    func resetCompositor() {
        syncBackdrop()
        guard compositorOn else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        clearSlide()
        layer.setAffineTransform(.identity); layer.mask = nil
        CATransaction.commit()
        compositorOn = false
    }
    /* 12/16 閃黑（re116 第 381 格）：快速縮回時合成器把上一張（只有螢幕大小）縮小對位，四周沒內容 → 露出底下的黑。
       一線 App 的做法：整張墊一張底圖。拼圖整張都在畫面裡、停住、內容沒變 0.3 秒時，把那一格上屏的畫面（同一份合成，
       像素一模一樣）拍下來，放在原生層正下方、每次都跟著整張拼圖的位置（sceneRect）走、裁在預覽框（viewClip）裡。
       內容（照片、色表、特效、版面）一變就先藏起來，等新的拍好才再露出 —— 不會露出舊內容 */
    let backdropBox = CALayer(), backdropImg = CALayer()
    var backdropSig = "", sigNow = "", sigSince = 0.0
    /* 內容指紋：只看照片、色表、特效、變暗（捏合時畫面外的格子會被跳過，不能把「有哪些格子」算進來）。
       版面另外比：拍底圖時記下每張照片在整張裡的相對位置，現在看得到的每一張都要對得上（看不到的不算） */
    var backdropPlaces: [String: CGRect] = [:]
    func contentSig() -> String {
        guard let s = sceneRect, s.width > 0, !cells.isEmpty else { return "" }
        var seen = Set<String>(), p = String(format: "%.1f|", contentScaleFactor)
        for c in cells.sorted(by: { ($0.path, $0.part) < ($1.path, $1.part) }) where seen.insert("\(c.part)|\(c.path)").inserted { p += "\(c.part)|" + c.path + "|" + (c.cube ?? "") + "|" + (c.gcube ?? "") + "|" + (c.opticsKey ?? "") + "|\(c.dim)|\(c.seam?.g ?? -1);" }
        p += "|" + (spatial?.key ?? "") + "|" + (series.map(Self.fxSig) ?? "") + "|" + (solid.map { "\($0.color)" } ?? "") + fills.map { "\($0.color)" }.joined(separator: ",")
        return p
    }
    func normPlaces() -> [String: CGRect] {
        guard let s = sceneRect, s.width > 0 else { return [:] }
        var m: [String: CGRect] = [:]
        for c in cells { m["\(c.part)|\(c.path)"] = CGRect(x: (c.place.minX - s.minX) / s.width, y: (c.place.minY - s.minY) / s.width, width: c.place.width / s.width, height: c.place.height / s.width) }
        return m
    }
    var lastPlaces: [String: CGRect] = [:], backdropFresh = false
    /// 現在看得到的每張照片，相對位置都跟 ref 一樣（needAll：ref 裡一定要有這張）
    static func placesClose(_ now: [String: CGRect], _ ref: [String: CGRect], needAll: Bool = false) -> Bool {
        for (k, r) in now {
            guard let o = ref[k] else { if needAll { return false }; continue }
            if abs(o.minX - r.minX) > 0.002 || abs(o.minY - r.minY) > 0.002 || abs(o.width - r.width) > 0.002 || abs(o.height - r.height) > 0.002 { return false }
        }
        return true
    }
    /* 停住後補畫一次好拍底圖：同時只排一個（拖照片時內容每格都變，每次都排會多畫一倍、實測拖照片 p90 17→57ms） */
    private var snapCheckPending = false
    func scheduleSnapCheck() {
        guard !snapCheckPending else { return }
        snapCheckPending = true
        let wait = max(0.05, 0.35 - (CACurrentMediaTime() - sigSince))
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
            guard let self = self else { return }
            self.snapCheckPending = false
            guard !self.sigNow.isEmpty, !self.backdropFresh else { return }
            if CACurrentMediaTime() - self.sigSince < 0.3 { self.scheduleSnapCheck(); return }   // 還在變：晚點再看
            if !self.moving { self.setNeedsDisplay() }
        }
    }
    func syncBackdrop() {
        guard let sup = superview else { return }
        if camT != nil { if !backdropBox.isHidden { CATransaction.begin(); CATransaction.setDisableActions(true); backdropBox.isHidden = true; CATransaction.commit() }; return }   // 一張圖模式：整張都畫了，不需要底圖
        let sig = contentSig()
        let pl = normPlaces()
        if sig != sigNow || !Self.placesClose(pl, lastPlaces) {   // 內容或版面有變：重新計時，停住後再拍
            sigNow = sig; lastPlaces = pl; sigSince = CACurrentMediaTime()
            if !sig.isEmpty { scheduleSnapCheck() }
        }
        backdropFresh = backdropImg.contents != nil && !sig.isEmpty && backdropSig == sig && Self.placesClose(pl, backdropPlaces, needAll: true)
        CATransaction.begin(); CATransaction.setDisableActions(true)
        if backdropBox.superlayer !== sup.layer {
            backdropBox.masksToBounds = true; backdropBox.addSublayer(backdropImg)
            backdropImg.contentsGravity = .resize
            sup.layer.insertSublayer(backdropBox, below: layer)
        }
        let org = CGPoint(x: center.x - bounds.width / 2, y: center.y - bounds.height / 2)
        let vc = viewClip ?? bounds
        backdropBox.frame = vc.offsetBy(dx: org.x, dy: org.y)
        if let s = liveScene { backdropImg.frame = s.offsetBy(dx: -vc.minX, dy: -vc.minY) }
        backdropBox.isHidden = isHidden || backdropImg.contents == nil || !backdropFresh || sceneRect == nil || anim != nil
        CATransaction.commit()
    }
    /// 每張照片解好的版本（照片路徑 → 解到多大、影像）。只在需要更清楚時才重解
    private var decoded: [String: (side: Int, image: CIImage)] = [:]
    private var pending: Set<String> = []
    private let loadQueue = DispatchQueue(label: "abai.collagelayer.load", qos: .userInitiated)
    /// 畫好一格就回報（網頁等到原生真的畫出來才把格子挖空，不會閃一下黑）
    var onDrawn: ((Int) -> Void)?
    var onPlaced: ((Int) -> Void)?   // 12/9 晚：每張照片都畫在這一版的位置了（解析度可能還沒到最高）
    var onError: ((Int, String) -> Void)?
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
            layer.wantsExtendedDynamicRangeContent = false   // 不開 EDR
            layer.isOpaque = false
        }
        isUserInteractionEnabled = false
    }

    required init(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { setNeedsDisplay() }

    /// 放掉所有解好的照片（記憶體警告、關掉時）
    func purge() {
        // 快取清空後須重新等待照片。保留上一張已提交畫面，沿用首次載入的一秒上限。
        hadFull = false
        holdSince = nil
        lastDrawReady = false
        decoded.removeAll(); photoOptics.removeAll(); lastOpticsByPath.removeAll()
        photoFx.removeAll(); lastFxByPath.removeAll(); levels.removeAll(); lastScale.removeAll()
        contentRev += 1; dropSeries()
    }

    /* 12/8 縮圖金字塔（頂尖修圖 App 的做法）：照片在畫面上是縮小著畫的（多解了一倍給捏合用），
       以前每一格都用 Lanczos 從大張重新縮（捏合時原生每格 CPU 18ms＋GPU 20ms）。
       改成：每張照片按 √2 一階做好「剛好比畫面大一點」的那一階（GPU 上 Lanczos 一次、留在 GPU），
       每格只從那一階線性縮小（停下來時最多 1.41 倍）。
       每張照片只留一階（跟畫面大小差不多，記憶體很小）；照片換新版本時一起換 */
    private var levels: [String: (side: Int, level: Int, bytes: Int, image: CIImage)] = [:]
    private var lastScale: [String: CGFloat] = [:]
    /// 同一張照片用兩種大小畫時，第二種大小的那一階（鍵的結尾）
    private static let secondSlot = "\u{1}2"
    /// 那一階直接在這一格的 GPU 指令裡用 Lanczos 畫進一張 GPU 貼圖（不讀回 CPU、不再上傳），之後每格直接取用
    private func buildLevel(_ path: String, _ d: (side: Int, image: CIImage), _ level: Int, _ buffer: MTLCommandBuffer) -> CIImage? {
        let e = d.image.extent, scale = pow(0.5.squareRoot(), Double(level))
        let w = Int((e.width * scale).rounded(.down)), h = Int((e.height * scale).rounded(.down))
        guard w >= 1, h >= 1, let dev = device, let flip = levelFlipped() else { return nil }
        let bytes = w * h * 4
        let others = levels.filter { $0.key != path }.reduce(0) { $0 + $1.value.bytes }
        guard others + bytes <= 200 << 20 else { return nil }   // 上限 200MB：超過就照舊每格 Lanczos
        let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        desc.usage = [.shaderRead, .shaderWrite, .renderTarget]; desc.storageMode = .private
        guard let tex = dev.makeTexture(descriptor: desc) else { return nil }
        /* 12/8 縫隙：先把邊緣延伸再縮（Lanczos 直接縮，最外一圈會變半透明，照片貼齊格子邊時透出細縫） */
        let img = d.image.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY)).clampedToExtent()
            .applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: scale, kCIInputAspectRatioKey: 1.0])
            .cropped(to: CGRect(x: 0, y: 0, width: w, height: h))
        /* 12/8 實機偶發卡死：那一階本來畫在這一格「還沒送出」的指令單上，之後讀那張貼圖時 Core Image 可能等這張單 → 主執行緒互等。
           改成自己一張指令單、畫完立刻送出（同一條佇列照送出順序執行：一定先畫好，這一格才讀到） */
        guard let lcb = commandQueue.makeCommandBuffer() else { return nil }
        let dest = CIRenderDestination(mtlTexture: tex, commandBuffer: lcb)
        dest.colorSpace = ABAIImageCore.displayP3
        /* 12/8 晚：送出也改到背景序列佇列（排在用到它的那一格前面，GPU 照送出順序執行） */
        let ctx = ciContext
        renderQueue.async { _ = try? ctx.startTask(toRender: img, to: dest); lcb.commit() }
        /* 畫進貼圖再包回 CIImage 會不會上下顛倒：第一次實際畫一張 1×2 的小圖確認（不靠猜，見 levelFlipped） */
        guard let wrapped = CIImage(mtlTexture: tex, options: [.colorSpace: ABAIImageCore.displayP3]) else { return nil }
        let out = flip ? wrapped.transformed(by: CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(h))) : wrapped
        levels[path] = (d.side, level, bytes, out); contentRev += 1
        Self.timingLock.lock(); Self.levelMade += 1; Self.timingLock.unlock()
        return out
    }
    /// 「Core Image 畫進 GPU 貼圖、再用 CIImage(mtlTexture:) 包回來」會不會上下顛倒：畫一張下紅上藍的 1×2 小圖、
    /// 包回來後只取上面那一格算平均色（1×1，讀回沒有方向問題）。藍＝沒顛倒、紅＝顛倒。只做一次；做不出來回 nil（不用金字塔）
    static var flipProbe: Bool??
    /// 12/8：本來第一次用時在 GPU 上實測（畫一張小圖再讀回），實機上會讓 App 主執行緒卡死（測試整項 5 分鐘沒反應）。
    /// 實測結果是「沒顛倒」，固定不翻；方向對不對由專業測試「原生照片層：網頁畫 vs 原生畫」每次驗證（方向錯會整片對不上）
    private func levelFlipped() -> Bool? { Self.flipProbe = .some(false); return false }
    /// 這一格要用金字塔哪一階。捏合中（倍率在變）：手上那一階只要不比畫面小、縮小不超過 2 倍就繼續用；
    /// 放大中要新做時多做大一階（接下來繼續放大還能用）。停下來（倍率沒變）才換成剛好那一階
    private func pickLevel(_ path: String, _ d: (side: Int, image: CIImage), _ smax: CGFloat, _ buffer: MTLCommandBuffer) -> CIImage? {
        let exact = max(0, Int((log(Double(smax)) / log(0.5.squareRoot())).rounded(.down)))
        let prev = lastScale[path]; lastScale[path] = smax
        let changing = prev.map { abs($0 - smax) > smax * 0.001 } ?? false
        let zoomIn = prev.map { smax > $0 } ?? false
        ABAIStage.value = "原生照片層 draw：金字塔 \(path.suffix(24))"
        if let l = levels[path], l.side == d.side {
            if l.level == exact { return l.image }
            let r = Double(smax) / pow(0.5.squareRoot(), Double(l.level))
            /* 12/16 真錄影 re107：靜止時位置有極小抖動會被當成「在動」，層級來回切一格（清晰度閃一下）→ 手上那層只要在合適範圍（1～2 倍）就一直沿用 */
            if r >= 0.5 && r <= 1.0 { return l.image }
        }
        let want = changing && zoomIn && exact > 1 ? exact - 1 : exact   // 第十六輪：放大中也至少用第 1 階，跟停下來同一張
        if want <= 0 { return nil }
        return buildLevel(path, d, want, buffer)
    }

    /// 這張照片至少要多大（長邊像素）：畫面上整張照片的長邊 × 螢幕倍率，往上取到 512 的倍數。
    /// 12/8：不夠時一次解到兩倍（上限 4096）：捏合放大 2 倍內一直清楚，不會先糊再變清楚
    private func wantedSide(_ c: Cell) -> Int {
        /* 12/8：先多解一倍（上限長邊 4096）：捏合放大到 2 倍內都已經夠清楚，不會「先糊、停下來才變清楚」；
           再放更大才重解，舊的那張留著畫到新的好 */
        let s = max(c.place.width, c.place.height) * contentScaleFactor
        return max(512, Int((s / 512).rounded(.up)) * 512)
    }

    private func ensureDecoded(_ c: Cell) {
        let need = wantedSide(c), want = max(need, min(4096, need * 2))
        if let d = decoded[c.path], d.side >= need || d.side >= Int(max(d.image.extent.width, d.image.extent.height)) + 1 { return }
        if pending.contains(c.path) { return }
        guard let url = ABAIImageCore.fileURL(from: c.path) else { return }
        pending.insert(c.path)
        let path = c.path
        loadQueue.async { [weak self] in
            let cg = ABAIImageCore.downsample(url, maxPixel: want)
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.pending.remove(path)
                if let cg = cg { self.decoded[path] = (want, CIImage(cgImage: cg)); self.contentRev += 1; self.setNeedsDisplay() }
            }
        }
    }

    /// 合成模式的工作複本（12/8）：網頁那層（照片挖空、已套整體顏色、sRGB RGBA8 未預乘）底下墊上原生自己的照片
    /// （已套色表，跟畫面上同一套），縮到工作複本大小。這裡只在主執行緒收集照片；回傳的閉包在背景執行緒做 GPU 合成並讀回。
    /// 照片還沒解好回傳 nil
    /// 12/8：照片縮到工作複本大小的那一份（還沒套色表）留著。拖單張調節時每格只有色表在變，
    /// 不用每格從大張原圖重新 Lanczos 縮小（只在背景佇列 opticsQueue 讀寫）
    private var workScaled: [String: CIImage] = [:]
    /// glow＝整體是發光類（柔光／光暈）：從還沒套整體顏色的照片取光
    func workingComposer(web: [UInt8], w: Int, h: Int, scene: CGRect, glow: Bool = false) -> (() -> [UInt8]?)? {
        guard w > 0, h > 0, scene.width > 0, scene.height > 0, web.count == w * h * 4 else { return nil }
        let sx = CGFloat(w) / scene.width, sy = CGFloat(h) / scene.height
        struct Part { let key: String; let raw: CIImage; let cube: ABAIImageCore.Cube?; var gcube: ABAIImageCore.Cube? = nil; let px: CGFloat; let py: CGFloat; let clip: CGRect }
        var parts: [Part] = []
        for c in cells {
            guard let d = decoded[c.path] else { ensureDecoded(c); return nil }
            var cube: ABAIImageCore.Cube? = nil
            if let key = c.cube { guard let cb = cubes[key] else { return nil }; cube = cb }
            /* 12/10：整體色表（gcube）也要套，光暈才是從「調好顏色的照片」算出來 */
            var gc: ABAIImageCore.Cube? = nil
            if !glow, let key = c.gcube { guard let cb = cubes[key] else { return nil }; gc = cb }
            let e = d.image.extent
            guard e.width > 0, e.height > 0, c.place.width > 0, c.place.height > 0 else { continue }
            /* 畫面座標（點，左上原點）→ 工作複本像素（Core Image 左下原點） */
            let px = (c.place.minX - scene.minX) * sx, py = CGFloat(h) - (c.place.maxY - scene.minY) * sy
            let ky = c.place.height * sy / e.height, kx = c.place.width * sx / e.width
            let raw = d.image.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY)).clampedToExtent()
                .applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: ky, kCIInputAspectRatioKey: kx / ky])
                .cropped(to: CGRect(x: 0, y: 0, width: e.width * kx, height: e.height * ky))
            let key = "\(c.path)|\(d.side)|\(Int((e.width * kx).rounded()))x\(Int((e.height * ky).rounded()))"
            let clip = CGRect(x: (c.rect.minX - scene.minX) * sx, y: CGFloat(h) - (c.rect.maxY - scene.minY) * sy, width: c.rect.width * sx, height: c.rect.height * sy)
            parts.append(Part(key: key, raw: raw, cube: cube, gcube: gc, px: px, py: py, clip: clip))
        }
        let ctx = ciContext
        return { [weak self] in
            var acc = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: CGRect(x: 0, y: 0, width: w, height: h))
            var keep: [String: CIImage] = [:]
            for p in parts {
                var small: CIImage
                if let hit = self?.workScaled[p.key] ?? keep[p.key] { small = hit }
                else {
                    let r = p.raw.extent.integral
                    guard r.width > 0, r.height > 0, r.width * r.height < 16_000_000,
                          let cg = ctx.createCGImage(p.raw, from: r, format: .RGBAh, colorSpace: ABAIImageCore.linearP3) else { continue }
                    small = CIImage(cgImage: cg).transformed(by: CGAffineTransform(translationX: r.minX, y: r.minY))
                }
                keep[p.key] = small
                if let cube = p.cube { small = ABAIImageCore.apply(cube: cube, to: small) }
                if let g = p.gcube { small = ABAIImageCore.apply(cube: g, to: small) }
                acc = small.transformed(by: CGAffineTransform(translationX: p.px, y: p.py))
                    .clampedToExtent().cropped(to: p.clip).composited(over: acc)
            }
            self?.workScaled = keep
            /* 網頁那層：未預乘 RGBA8（第 0 列在上）→ 預乘，疊在照片上；整張在 GPU 上合成，讀回未預乘 sRGB。
               12/14 實機：Core Image 讀寫點陣本來就是「第 0 列在上」，原本多翻兩次 → 網頁層翻兩次剛好抵銷，
               但照片部分被上下顛倒，整體柔光從顛倒的照片算（光暈位置上下相反）。兩次都拿掉 */
            let webImg = CIImage(bitmapData: Data(web), bytesPerRow: w * 4, size: CGSize(width: w, height: h), format: .RGBA8, colorSpace: ABAIImageCore.sRGB)
                .premultiplyingAlpha()
            let out = webImg.composited(over: acc)
                .unpremultiplyingAlpha()
            var px = [UInt8](repeating: 0, count: w * h * 4)
            ctx.render(out, toBitmap: &px, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: ABAIImageCore.sRGB)
            return px
        }
    }

    /// 照片（工作空間）→ sRGB 數值 → 依序疊上每一層光暈層（放大到整張拼圖在畫面上的位置、線性取樣）→ 換回工作空間
    static func applyOptics(_ photos: CIImage, _ sp: Spatial, k: CGFloat, height: CGFloat) -> CIImage? {
        guard let kernel = opticKernel, sp.scene.width > 0, sp.scene.height > 0,
              var base = photos.matchedFromWorkingSpace(to: ABAIImageCore.sRGB) else { return nil }
        let r = CGRect(x: sp.scene.minX * k, y: height - sp.scene.maxY * k, width: sp.scene.width * k, height: sp.scene.height * k)
        for l in sp.layers {
            let e = l.image.extent
            guard e.width > 0, e.height > 0 else { continue }
            /* Metal 貼圖第 0 列在上：先上下翻，再放到整張拼圖的位置 */
            let placed = l.image
                .transformed(by: CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -e.height))
                .samplingLinear()
                .transformed(by: CGAffineTransform(scaleX: r.width / e.width, y: r.height / e.height))
                .transformed(by: CGAffineTransform(translationX: r.minX, y: r.minY))
                .clampedToExtent()
            guard let next = kernel.apply(extent: base.extent, arguments: [base, placed, l.strength, l.mix ? 1 : 0] as [Any]) else { return nil }
            base = next
        }
        return base.matchedToWorkingSpace(from: ABAIImageCore.sRGB)
    }

    /* 12/8 深夜：照片自己的漏光／噪點／暗角（網頁 halationLayer 的 leak、simple 著色器同一條式子，在 sRGB 數值上算）。
       網頁的 pixel＝(uv.x, 1−uv.y)×照片大小（由上往下）；Core Image 由下往上，所以 v 要翻過來 */
    static func isPointFx(_ o: [String: Double]) -> Bool {
        let leak = (o["leakOpacity"] ?? 0) > 0, simple = (o["colorNoise"] ?? 0) > 0 || (o["vignette"] ?? 0) > 0
        let others = ["soft", "fringeIntensity", "blur"].contains { (o[$0] ?? 0) > 0 }
        return !others && !isGeneralFx(o) && (leak != simple)
    }
    private static let leakKernel = CIColorKernel(source:
        "kernel vec4 abaiLeak(__sample b, vec4 rect, vec2 dir, vec3 col, float amount) { vec2 q = destCoord();" +
        " vec2 uv = vec2((q.x - rect.x) / rect.z, 1.0 - (q.y - rect.y) / rect.w); vec2 pixel = (uv - 0.5) * rect.zw;" +
        " float a = clamp(dot(pixel, dir) / (max(rect.z, rect.w) * 1.5), 0.0, 1.0) * amount; return vec4(b.rgb + (vec3(1.0) - b.rgb) * col * a, b.a); }")
    private static let simpleKernel = CIColorKernel(source:
        "kernel vec4 abaiSimple(__sample b, __sample n, vec4 rect, float vignette, float grain) { vec2 q = destCoord();" +
        " vec2 pixel = vec2(q.x - rect.x, rect.w - (q.y - rect.y)); vec3 c = b.rgb;" +
        " vec3 ov = mix(2.0 * c * n.rgb, vec3(1.0) - 2.0 * (vec3(1.0) - c) * (vec3(1.0) - n.rgb), step(vec3(0.5), c)); c = mix(c, ov, grain * 0.63);" +
        " float radial = clamp((length(pixel - rect.zw * 0.5) - rect.z / 3.0) / (max(rect.z, rect.w) - rect.z / 3.0), 0.0, 1.0);" +
        " c *= 1.0 - radial * min(1.0, vignette * 0.8); return vec4(c, b.a); }")
    /// 噪點圖樣（ABAIOptics 同一張 512²，跟網頁一樣是均勻亂數；網頁每次開 App 重新亂數，所以本來就不會逐點相同）
    private static let noiseTile: CIImage? = ABAIOptics.shared.noise.flatMap { t in
        CIImage(mtlTexture: t, options: [.colorSpace: NSNull()]).map { $0.transformed(by: CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(t.height))) }
    }
    static func applyPointFx(_ img: CIImage, _ o: [String: Double], photo r: CGRect) -> CIImage? {
        guard r.width > 0, r.height > 0, var base = img.matchedFromWorkingSpace(to: ABAIImageCore.sRGB) else { return nil }
        let rect = CIVector(cgRect: r)
        if let op = o["leakOpacity"], op > 0 {
            let angle = ((o["leakAngle"] ?? 45) - 180) * .pi / 180, col = ABAIOptics.hslToRgb((o["leakHue"] ?? 15) / 360, 1, 0.5)
            guard let k = leakKernel, let next = k.apply(extent: base.extent, arguments: [base, rect, CIVector(x: CGFloat(cos(angle)), y: CGFloat(sin(angle))),
                  CIVector(x: CGFloat(col.0 / 255), y: CGFloat(col.1 / 255), z: CGFloat(col.2 / 255)), CGFloat(op / 100)] as [Any]) else { return nil }
            base = next
        } else {
            let grain = (o["colorNoise"] ?? 0) / 100, vignette = (o["vignette"] ?? 0) / 100
            /* 噪點一格＝照片長邊 ÷1080×512（網頁 noiseLayerFor／simple 著色器），從照片左上角開始鋪 */
            let s = max(r.width, r.height) / 1080
            guard let tile = noiseTile, let k = simpleKernel else { return nil }
            let noise = tile.samplingLinear().applyingFilter("CIAffineTile", parameters: [kCIInputTransformKey: NSValue(cgAffineTransform: CGAffineTransform(a: s, b: 0, c: 0, d: s, tx: r.minX, ty: r.maxY))])
            guard let next = k.apply(extent: base.extent, arguments: [base, noise, rect, CGFloat(vignette), CGFloat(grain)] as [Any]) else { return nil }
            base = next
        }
        return base.matchedToWorkingSpace(from: ABAIImageCore.sRGB)
    }

    // MARK: 切換比例的動畫（ABAICollageRatio）用的照片
    /// 要哪一張（photo＝第幾張、part＝1 是墊在遮罩底下的）；was＝現在應該在的位置（核對用）；place＝走完的位置；crop＝一路上看得到的範圍（0～1）；more＝畫大幾倍（越走越小的照大的畫）
    struct RatioAsk { let photo: Int, part: Int, was: CGRect?, place: CGRect, crop: CGRect, more: CGFloat }
    struct RatioPlate { let crop: CGRect; let image: CGImage }
    /// 照片跟 draw() 走同一串（同一階縮圖、同一組色表、同一份特效），畫成一張張可以自己動的圖。湊不齊就回傳原因，不勉強
    func ratioPlates(_ asks: [RatioAsk], cells held: [Cell], done: @escaping ([RatioPlate]?, String) -> Void) {
        let k = contentScaleFactor, H = drawableSize.height
        if spatial != nil || series != nil || spatialPending || qaNoCube { done(nil, "整張的特效"); return }
        var jobs: [(img: CIImage, px: CGRect, crop: CGRect)] = []
        for a in asks {
            let same = held.filter { ($0.part == 1) == (a.part == 1) }
            guard a.photo < same.count else { done(nil, "照片數量對不上"); return }
            let c = same[a.photo]
            if let w = a.was, max(abs(w.minX - c.place.minX), abs(w.minY - c.place.minY), abs(w.width - c.place.width), abs(w.height - c.place.height)) > 0.75 { done(nil, "照片位置對不上"); return }
            guard c.seam == nil, let d = decoded[c.path], a.place.width > 0, a.place.height > 0 else { done(nil, "照片還沒好"); return }
            if a.crop.width <= 0 || a.crop.height <= 0 { jobs.append((CIImage.empty(), .zero, .zero)); continue }
            var own: [ABAIImageCore.Cube] = [], glob: [ABAIImageCore.Cube] = []
            if let q = c.cube { guard let u = cubes[q] else { done(nil, "色表還沒好"); return }; own = [u] }
            if let q = c.gcube { guard let u = cubes[q] else { done(nil, "色表還沒好"); return }; glob = [u] }
            let before = c.optics == nil ? own + glob : (c.glow ? [] : own), after = c.optics == nil ? [] : (c.glow ? own + glob : glob)
            let q = k * a.more, e = d.image.extent, sx = a.place.width * q / e.width, sy = a.place.height * q / e.height, scale = max(sx, sy)
            /* 有自己特效的照片：用現成算好的那張；沒特效的用畫面上正在用的那一階，清晰度才會一樣 */
            var src = d.image, chain = before
            if let o = c.optics, Self.isGeneralFx(o) {
                guard let key = c.opticsKey, let f = photoFx[key] else { done(nil, "照片的特效還沒好"); return }
                src = f.image; chain = []
            } else if scale < 0.75, let l = levels[c.path] ?? levels[c.path + Self.secondSlot] {
                let f = Double(scale) / pow(0.5.squareRoot(), Double(l.level)); if f >= 0.45 && f <= 1.45 { src = l.image }
            }
            for cube in chain { src = ABAIImageCore.apply(cube: cube, to: src) }
            let se = src.extent, zx = a.place.width * q / se.width, zy = a.place.height * q / se.height
            let px = a.place.minX * q, py = H * a.more - a.place.maxY * q, full = CGRect(x: px, y: py, width: a.place.width * q, height: a.place.height * q)
            let base = src.transformed(by: CGAffineTransform(translationX: -se.minX, y: -se.minY)).clampedToExtent()
            var img = (min(zx, zy) < 0.45
                ? base.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: zy, kCIInputAspectRatioKey: zx / zy]).cropped(to: CGRect(x: 0, y: 0, width: full.width, height: full.height)).clampedToExtent()
                : base.samplingLinear().transformed(by: CGAffineTransform(scaleX: zx, y: zy))).transformed(by: CGAffineTransform(translationX: px, y: py))
            /* 要畫的那一塊對齊到像素；換回「佔整張照片的哪裡」給動畫用 */
            /* 超出照片的那一兩點（格子之間、照片和色塊交界多伸的）由上面延伸出去的邊緣顏色補 */
            let l = (full.minX + a.crop.minX * full.width).rounded(.down), rr = (full.minX + a.crop.maxX * full.width).rounded(.up)
            let t = (full.maxY - a.crop.minY * full.height).rounded(.up), b = (full.maxY - a.crop.maxY * full.height).rounded(.down)
            let area = CGRect(x: l, y: b, width: rr - l, height: t - b)
            guard area.width >= 1, area.height >= 1, area.width <= 8192, area.height <= 8192 else { done(nil, "照片太大"); return }
            img = img.cropped(to: area)
            if let o = c.optics, !Self.isGeneralFx(o) {
                if Self.isPointFx(o) { guard let f = Self.applyPointFx(img, o, photo: full) else { done(nil, "照片的特效畫不出來"); return }; img = f }
                else {
                    guard let key = c.opticsKey, let layers = photoOptics[key] else { done(nil, "照片的特效還沒好"); return }
                    guard let f = Self.applyOptics(img, Spatial(key: key, layers: layers, scene: a.place), k: q, height: H * a.more) else { done(nil, "照片的特效畫不出來"); return }
                    img = f
                }
            }
            for cube in after { img = ABAIImageCore.apply(cube: cube, to: img) }
            if c.dim { img = Self.dimmed(img) }
            jobs.append((img.cropped(to: area), area, CGRect(x: (area.minX - full.minX) / full.width, y: (full.maxY - area.maxY) / full.height, width: area.width / full.width, height: area.height / full.height)))
        }
        if jobs.reduce(0, { $0 + $1.px.width * $1.px.height }) > 40_000_000 { done(nil, "照片太大"); return }
        let ctx = ciContext
        renderQueue.async {
            var out: [RatioPlate] = [], bad = false
            autoreleasepool {
                for j in jobs {
                    if j.px.width < 1 { out.append(RatioPlate(crop: .zero, image: Self.clearDot)); continue }
                    guard let cg = ctx.createCGImage(j.img, from: j.px, format: .RGBA8, colorSpace: ABAIImageCore.displayP3) else { bad = true; return }
                    out.append(RatioPlate(crop: j.crop, image: cg))
                }
            }
            DispatchQueue.main.async { done(bad ? nil : out, bad ? "照片畫不出來" : "") }
        }
    }
    private static let clearDot: CGImage = {
        let c = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        return c.makeImage()!
    }()

    /// 12/8 量測：每格 CPU 準備（draw 開始到 commit）與 GPU 執行時間（ms），給專業測試看原生慢在哪
    static var timing: (cpu: [Double], gpu: [Double]) = ([], [])
    static var composes = 0, composeSkips = 0
    /// 12/8 金字塔：每格用了現成那一階幾次、退回每格 Lanczos 幾次、背景做了幾階
    static var levelHits = 0, levelMiss = 0, levelMade = 0
    /// 12/12：倍率正在變的格子還是對整張原圖做 Lanczos 的次數（應該是 0）
    static var zoomLanczos = 0
    static var drawableWait: [Double] = []
    /// 每次畫的 CPU 拆解：[金字塔選階／做階, Core Image 排程]（其餘是組合畫面的程式）
    static var cpuParts: [[Double]] = []
    static let timingLock = NSLock()
    func draw(in view: MTKView) {
        ABAIStage.value = "原生照片層 draw：開始"
        let probeT0 = CACurrentMediaTime()
        defer { ABAIStage.value = "原生照片層 draw：結束"; MainGapProbe.note("draw\(cells.count)格", probeT0) }
        Self.dbgInc("draw")
        if holdDraw { Self.dbgInc("holdSlide"); return }   // 過場到定位時會再排一次
        /* 12/16 re109：交易上屏時，畫面緩衝要等主執行緒那次交易送出才還回來；主執行緒卻卡在這裡等緩衝 → 互等 1 秒。
           → 交易上屏後立刻 flush（見上屏那段），這裡維持 2 格 */
        if inFlight >= 2 { Self.dbgInc("busy"); redrawAfterFlight = true; return }   // 背景還有兩格沒送出：先不畫（drawQueued 保持），做完再補
        /* 12/23 真螢幕錄影：離開動畫頁的第一格，照片自己跳到別的位置一格（有時新畫面先到、有時位移先到）。
           「跟位移同一個交易上屏」要在拿畫面緩衝之前就打開，以前是送出那一刻才切，那張緩衝還是照舊方式上屏 → 兩邊差一格。
           換方式時先等背景那幾格都送完，再切、再畫（同一種方式連續畫不受影響） */
        if anim == nil, let ml = layer as? CAMetalLayer {
            let want = Self.compositorEnabled && (compositorOn || slideRun != nil || frameCanvasDiffers(sceneRect ?? canvasRect) || pendingSoloFrames > 0)
            if want != ml.presentsWithTransaction {
                if inFlight > 0 { Self.dbgInc("txnWait"); redrawAfterFlight = true; return }
                ml.presentsWithTransaction = want; Self.dbgInc("txnSwitch")
            }
        }
        drawQueued = false
        syncBackdrop()
        let drawStart = CACurrentMediaTime()
        let ds = drawableSize
        /* 12/13 過場動畫中：照片、底色、畫布範圍套這一格的變換（外圍底色和可畫範圍不動，跟網頁一樣只有預覽框在動） */
        let axf = animTransform()
        let cells: [Cell] = axf.map { x in self.cells.map { c in
            var m = Cell(path: c.path, rect: c.rect.applying(x), place: c.place.applying(x), cube: c.cube, gcube: c.gcube, optics: c.optics,
                         seam: c.seam.map { s in Seam(g: s.g, box: s.box.applying(x), left: s.left * x.a, top: s.top * x.d, right: s.right * x.a, bottom: s.bottom * x.d) })
            m.dim = c.dim; m.part = c.part; return m } } ?? self.cells
        let solid = axf.flatMap { x in self.solid.map { (rect: $0.rect.applying(x), color: $0.color) } } ?? self.solid
        let fills = axf.map { x in self.fills.map { (rect: $0.rect.applying(x), color: $0.color) } } ?? self.fills
        let bleed = axf.flatMap { x in self.bleed.map { Bleed(frame: $0.frame.applying(x), limit: $0.limit.applying(x), pt: $0.pt, over: $0.over) } } ?? self.bleed
        let canvasRect = axf.flatMap { x in self.canvasRect.map { $0.applying(x) } } ?? self.canvasRect
        /* 12/8 專業測試：拿畫面緩衝要等多久（拿不到會卡住主執行緒，App 整個畫面跟著掉格） */
        /* 12/16 re109～111：畫面緩衝改在背景執行緒拿（專業 App 的做法）—— 主執行緒永遠不等緩衝，
           交易上屏要等主執行緒送出才還緩衝的情況就不會互等（以前卡 1 秒） */
        guard ds.width > 0, ds.height > 0, let mlayer = layer as? CAMetalLayer, let buffer = commandQueue.makeCommandBuffer() else { Self.dbgInc("noDrawable"); return }
        let dbox = DrawableBox()
        let k = contentScaleFactor
        var levelMs = 0.0
        var out = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: CGRect(origin: .zero, size: ds))
        for bk in backs {
            let r = CGRect(x: bk.rect.minX * k, y: ds.height - bk.rect.maxY * k, width: bk.rect.width * k, height: bk.rect.height * k)
            out = CIImage(color: bk.color).cropped(to: r).composited(over: out)
        }
        if let so = solid {
            var r = CGRect(x: so.rect.minX * k, y: ds.height - so.rect.maxY * k, width: so.rect.width * k, height: so.rect.height * k)
            if let vc = viewClip { r = r.intersection(CGRect(x: vc.minX * k, y: ds.height - vc.maxY * k, width: vc.width * k, height: vc.height * k)) }
            if !r.isNull, r.width > 0, r.height > 0 { out = CIImage(color: so.color).cropped(to: r).composited(over: out) }
        }
        /* 點 → 像素（y 翻成由下往上），邊對到像素格：跟照片的格子同一條規則，底色塊和照片之間不會隔一個像素 */
        func snapped(_ q: CGRect) -> CGRect {
            let l = Self.pixelEdge(q.minX * k), r = Self.pixelEdge(q.maxX * k), t = Self.pixelEdge(q.minY * k), b = Self.pixelEdge(q.maxY * k)
            return CGRect(x: l, y: ds.height - b, width: max(0, r - l), height: max(0, b - t))
        }
        for f in fills {
            var r = snapped(f.rect)
            if let vc = viewClip { r = r.intersection(CGRect(x: vc.minX * k, y: ds.height - vc.maxY * k, width: vc.width * k, height: vc.height * k)) }
            if !r.isNull, r.width > 0, r.height > 0 { out = CIImage(color: f.color).cropped(to: r).composited(over: out) }
        }
        var ready = !spatialPending
        /* 有整體特效：照片先合成一張（格子以外透明），套完光暈層再照格子裁回來 */
        let sp = spatial, se = series
        /* 特效引擎還在編譯著色器（只有第一次）：畫面停在上一格，好了再畫 */
        if se != nil, Self.fxWarm < 2 { Self.warmFx { [weak self] in self?.setNeedsDisplay() }; Self.dbgInc("fxWarm"); lastDrawReady = false; return }
        /* 整體的顏色什麼時候套：沒有整體特效、或整體是朦朧 → 每一格各自套；整張特效 → 先套在整張上再算特效；
           發光類（柔光、光暈、曝光溢出…）→ 光算完才套（跟修圖、網頁同一個順序） */
        let globAfter = se.map(Self.isGlow) ?? sp?.glow ?? false, globApart = se != nil || globAfter
        var globChain: [ABAIImageCore.Cube] = [], seSig = ""
        /// 選中別張時變暗的格子：有整體特效時，特效算完才蓋
        var dims: [CGRect] = []
        var photos = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: CGRect(origin: .zero, size: ds))
        var clips: [CGRect] = []
        let viewPx = viewClip.map { CGRect(x: $0.minX * k, y: ds.height - $0.maxY * k, width: $0.width * k, height: $0.height * k) }
        func place(_ img: CIImage, _ whole: CGRect) {
            let clip = viewPx.map { whole.intersection($0) } ?? whole, seen = !clip.isNull && clip.width > 0 && clip.height > 0
            if se != nil {   // 整張特效要看整張圖：來源不裁到畫面範圍（在畫面外的照片也算進去），最後放回照片那幾格時才裁
                guard whole.width > 0, whole.height > 0 else { return }
                photos = img.clampedToExtent().cropped(to: whole).composited(over: photos)
                if seen { clips.append(clip) }
                return
            }
            guard seen else { return }
            if sp != nil { photos = img.clampedToExtent().cropped(to: clip).composited(over: photos); clips.append(clip) }
            else { out = img.clampedToExtent().cropped(to: clip).composited(over: out) }
        }
        var placedCells: [(img: CIImage, clip: CGRect, part: Int)] = [], seamGroups = 0
        /* 無縫的一組：每張照片畫好就加進加權和；整組都畫好了才放上去（少一張就整組不放、這次不算畫好） */
        var seamAcc: (g: Int, sum: CIImage, cov: CIImage, clip: CGRect, total: Int, ok: Int, part: Int, glob: [ABAIImageCore.Cube])? = nil
        let zero = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 1)).cropped(to: CGRect(origin: .zero, size: ds))
        func flushSeam() {
            guard let a = seamAcc else { return }
            seamAcc = nil
            /* 12/21：跟一般照片排在同一串照順序畫（四周包圍：墊底的先、中間那張後），往外多畫的那圈也有它 */
            if a.ok == a.total, let k = Self.seamDiv, var res = k.apply(extent: a.clip, arguments: [a.sum, a.cov]) {
                for cube in a.glob { res = ABAIImageCore.apply(cube: cube, to: res) }   // 整體的顏色：融合好之後才套（跟網頁一樣）
                placedCells.append((res, a.clip, a.part)); seamGroups += 1
            } else { ready = false }
        }
        var missDec = 0, missCube = 0, missFx = 0
        var firstScale: [String: CGFloat] = [:], usedSecond = false
        for c in cells {
            if let a = seamAcc, c.seam?.g != a.g { flushSeam() }
            if let sm = c.seam {
                let l = Self.pixelEdge(c.rect.minX * k), r = Self.pixelEdge(c.rect.maxX * k), t = Self.pixelEdge(c.rect.minY * k), b = Self.pixelEdge(c.rect.maxY * k)
                if seamAcc == nil { seamAcc = (sm.g, zero, zero, CGRect(x: l, y: ds.height - b, width: r - l, height: b - t), 0, 0, c.part, []) }
                seamAcc!.total += 1
            }
            ensureDecoded(c)
            guard let d = decoded[c.path] else { ready = false; missDec += 1; continue }
            let e = d.image.extent
            guard e.width > 0, e.height > 0, c.place.width > 0, c.place.height > 0 else { continue }
            /* 照片整張縮放到它在畫面上的位置（點 → 像素，y 軸翻成 Core Image 的由下往上） */
            let sx = c.place.width * k / e.width, sy = c.place.height * k / e.height
            let px = c.place.minX * k, py = ds.height - c.place.maxY * k
            /* 12/10：要套的色表依序「照片自己的 → 整體的（gcube，全部照片共用）」。新色表還沒到 → 先沿用這張照片上一次的
               （單一畫面模式網頁不畫照片，跳過會整張消失；不套又會閃回原圖），這格照樣不算畫好、算缺色表，新的一到就換。
               縮小用的金字塔那一階也套同一串（以前那邊色表沒到就不套 → 閃回原圖） */
            var own: [ABAIImageCore.Cube] = [], glob: [ABAIImageCore.Cube] = []
            var chainOK = true, ownCurrent = true
            if !qaNoCube {
                for (key, memo) in [(c.cube, c.path), (c.gcube, "\u{1}global")] {
                    guard let key = key else { continue }
                    let mine = memo == c.path
                    var used = key
                    if cubes[key] != nil { lastCubeByPath[memo] = key }
                    else {
                        ready = false; missCube += 1; if mine { ownCurrent = false }
                        used = lastCubeByPath[memo] ?? key
                    }
                    guard let cube = cubes[used] else { chainOK = false; continue }
                    if mine { own.append(cube) } else { glob.append(cube) }
                    if se != nil, mine || !globAfter { seSig += used + ";" }
                }
            }
            guard chainOK else { missFx += 1; continue }
            if globApart { globChain = glob; glob = [] }
            if c.seam != nil { seamAcc!.glob = glob; glob = [] }   // 無縫：整組融合好才套
            /* 順序跟網頁、修圖一樣：發光類特效 → 照片自己的顏色 → 其他特效 → 整體的顏色。
               沒有自己的特效就一次套完。before＝特效之前、after＝特效之後 */
            let before: [ABAIImageCore.Cube] = c.optics == nil ? own + glob : (c.glow ? [] : own)
            let after: [ABAIImageCore.Cube] = c.optics == nil ? [] : (c.glow ? own + glob : glob)
            /* 有濾鏡／調節：在照片本身（縮放前）套色表，跟網頁一樣在 sRGB 上查表 */
            var src = d.image
            for cube in before { src = ABAIImageCore.apply(cube: cube, to: src) }
            if se != nil {   // 整張特效的來源圖指紋：照片、位置（像素）、自己的特效；內容換新看 contentRev
                let o = sceneRect ?? canvasRect ?? .zero
                func at(_ q: CGRect) -> String {
                    let v: [CGFloat] = [q.minX - o.minX, q.minY - o.minY, q.width, q.height]
                    return v.map { String(Int(($0 * k * 100).rounded())) }.joined(separator: ",")
                }
                seSig += "\(c.part)|" + c.path + "|" + (c.opticsKey ?? "") + "|" + at(c.rect) + "|" + at(c.place)
                if let sm = c.seam { seSig += "|" + at(sm.box) + "|\(sm.left),\(sm.top),\(sm.right),\(sm.bottom)" }
                seSig += "/"
            }
            /* 12/8：照片多解了一倍，平常是縮小著畫：縮到 0.75 以下要高品質縮小（直接線性縮細紋會閃）。
               先找金字塔裡「剛好比畫面大一點」的那一階（見 pickLevel），從它線性縮；做不了（超過記憶體上限）才每格 Lanczos */
            let general = c.optics.map(Self.isGeneralFx) ?? false
            if let o = c.optics, general || (!Self.isPointFx(o) && photoOptics[c.opticsKey ?? ""] == nil && lastOpticsByPath[Self.opticsKind(c)] == nil && lastFxByPath[c.path] != nil), let key = c.opticsKey {
                /* 特效照片的大小跟沒有特效時畫的那一階（pickLevel）一樣：以前另外縮一個大小，一碰到特效整張照片的清晰度就變一次，
                   滑桿 1 看起來像已經套了一半（實機：色差 60%、VHS 49%） */
                let full = max(e.width, e.height), z = max(sx, sy)
                let want = z < 0.75 ? Int((full * pow(0.5.squareRoot(), max(1, (log(z) / log(0.5.squareRoot())).rounded(.down)))).rounded(.down)) : Int(full)
                let hit = photoFx[key]
                if general, (c.glow || ownCurrent) && (hit == nil || want > Int(Double(hit!.cap) * 1.25)) { ensurePhotoFx(key, c.path, o, source: src, cap: want) }
                else if !general, c.glow || ownCurrent { ensurePhotoOptics(c, source: src) }
                if hit == nil { ready = false }
                if let h = hit, lastFxByPath[c.path] !== h.image { keepFx(c.path, h.image) }
                if var fxImg = hit?.image ?? lastFxByPath[c.path], fxImg.extent.width > 0, fxImg.extent.height > 0 {
                for cube in after { fxImg = ABAIImageCore.apply(cube: cube, to: fxImg) }
                let fe = fxImg.extent
                let placed = fxImg.transformed(by: CGAffineTransform(translationX: -fe.minX, y: -fe.minY)).clampedToExtent().samplingLinear()
                    .transformed(by: CGAffineTransform(scaleX: c.place.width * k / fe.width, y: c.place.height * k / fe.height))
                    .transformed(by: CGAffineTransform(translationX: px, y: py))
                /* 12/8：無縫＋照片自己的一般特效：特效後的照片照樣加權進無縫（跟下面一般照片同一段） */
                if let sm = c.seam, var a = seamAcc {
                    let box = CGRect(x: sm.box.minX * k, y: ds.height - sm.box.maxY * k, width: sm.box.width * k, height: sm.box.height * k)
                    let band = CIVector(x: sm.left * k, y: sm.bottom * k, z: sm.right * k, w: sm.top * k)
                    guard let wk = Self.seamWeight, let ak = Self.seamAdd, let ck = Self.seamCov,
                          let w = wk.apply(extent: a.clip, arguments: [CIVector(cgRect: box), band]),
                          let sum = ak.apply(extent: a.clip, arguments: [a.sum, placed.clampedToExtent(), w]),
                          let cov = ck.apply(extent: a.clip, arguments: [a.cov, w]) else { continue }
                    a.sum = sum; a.cov = cov; a.ok += 1; seamAcc = a
                    continue
                }
                let l = Self.pixelEdge(c.rect.minX * k), r = Self.pixelEdge(c.rect.maxX * k)
                let t = Self.pixelEdge(c.rect.minY * k), b = Self.pixelEdge(c.rect.maxY * k)
                let clip = CGRect(x: l, y: ds.height - b, width: r - l, height: b - t)
                if clip.width > 0, clip.height > 0 {
                    /* 12/10：特效照片也要跟一般照片一樣，選中別張時變暗。12/21：跟一般照片排在一起照順序畫（以前先畫，四周包圍時中間那張會被墊底的蓋住） */
                    if c.dim, sp != nil || se != nil { dims.append(clip) }
                    placedCells.append((c.dim && sp == nil && se == nil ? Self.dimmed(placed) : placed, clip, c.part))
                }
                continue
                }
                Self.dbgInc("fxWait")   // 沒有上一份可以沿用：往下照沒有特效的畫
            }
            let base = src.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
            let smax = max(sx, sy)
            let level = smax < 0.75 ? 1 : 0
            var lv: CIImage? = nil
            let lt0 = CACurrentMediaTime()
            /* 12/12 捏合卡頓（實機一格 60～80ms）：倍率在 0.71～0.75 之間、或放大時該做的那一階是 0 時，金字塔不提供，
               以前每格都對整張原圖做 Lanczos（CPU 排程＋GPU 都重）。倍率正在變的那幾格改用線性縮（不到 1.41 倍、手在動看不出來），
               停下來那一格照舊高品質 */
            /* 同一張照片畫兩次（中間那張＋墊在遮罩底下的）：大小一樣就共用同一階；不一樣（四周包圍：底下那張放大鋪滿）各留一階，
               不然兩邊每一格輪流重做 */
            var lk = c.path
            if let f0 = firstScale[c.path] { if abs(f0 - smax) > f0 * 0.001 { lk = c.path + Self.secondSlot; usedSecond = true } } else { firstScale[c.path] = smax }
            let zooming = lastScale[lk].map { abs($0 - smax) > smax * 0.001 } ?? false
            let picked = level > 0 ? pickLevel(lk, d, smax, buffer) : nil
            levelMs += (CACurrentMediaTime() - lt0) * 1000
            if level > 0, var li = picked {
                for cube in before { li = ABAIImageCore.apply(cube: cube, to: li) }
                lv = li
            }
            var img: CIImage
            if level > 0 { Self.timingLock.lock(); if lv != nil { Self.levelHits += 1 } else { Self.levelMiss += 1 }; Self.timingLock.unlock() }
            if let li = lv, li.extent.width > 0, li.extent.height > 0 {
                let le = li.extent
                /* 12/10 縫隙根本原因：縮放時邊緣像素會取樣到照片外面的「透明」，邊變半透明 → 透出底色。
                   先把照片邊緣延伸成無限大再縮放（跟匯出的做法一模一樣），最後再裁回照片真正的範圍 */
                img = li.transformed(by: CGAffineTransform(translationX: -le.minX, y: -le.minY)).clampedToExtent().samplingLinear()
                    .transformed(by: CGAffineTransform(scaleX: c.place.width * k / le.width, y: c.place.height * k / le.height))
                    .transformed(by: CGAffineTransform(translationX: px, y: py))
            } else {
                /* 第十六輪（使用者：縮放時模糊、放手才清楚）：0.7～0.75 倍以前是「在動用線性、停下來換 Lanczos」，停下那一格會突然變清楚。
                   這個範圍一律線性（縮不到 1.43 倍，看不出差），更小的由金字塔負責，動不動都同一種畫法 */
                let lanczos = min(sx, sy) < 0.7 && !(zooming && min(sx, sy) >= 0.5)
                if lanczos && zooming { Self.timingLock.lock(); Self.zoomLanczos += 1; Self.timingLock.unlock() }
                img = (lanczos
                    ? base.clampedToExtent().applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: sy, kCIInputAspectRatioKey: sx / sy])
                        .cropped(to: CGRect(x: 0, y: 0, width: e.width * sx, height: e.height * sy))   // 12/8 縫隙：邊緣不再半透明
                    : base.clampedToExtent().samplingLinear().transformed(by: CGAffineTransform(scaleX: sx, y: sy)))
                    .transformed(by: CGAffineTransform(translationX: px, y: py))
            }
            /* 12/10 使用者回報「沒放大時常有縫隙」：格子的邊對齊到螢幕像素（四捨五入），照片卻只裁到精確的小數位置 →
               中間差不到半個像素沒有照片、透出底色。照片邊緣延伸後裁到「往外取整」的像素範圍，多出的那一點由格子的邊界裁掉 */
            let pr = CGRect(x: px, y: py, width: c.place.width * k, height: c.place.height * k)
            img = img.clampedToExtent().cropped(to: CGRect(x: pr.minX.rounded(.down), y: pr.minY.rounded(.down),
                                                           width: pr.maxX.rounded(.up) - pr.minX.rounded(.down), height: pr.maxY.rounded(.up) - pr.minY.rounded(.down)))
            /* 照片自己的特效：光暈層放到整張照片在畫面上的位置，跟照片合成（算好之前這格先不算畫好） */
            if let o = c.optics, Self.isPointFx(o) {
                if lastFxByPath[c.path] != nil { lastFxByPath[c.path] = nil }   // 換成逐點算的特效：上一種的樣子不用再留
                /* 12/8 深夜：漏光、噪點＋暗角不用光暈層，直接在螢幕解析度逐點算（公式只看照片裡的相對位置，跟網頁一樣） */
                guard let fxImg = Self.applyPointFx(img, o,   // 不再裁回小數邊界：邊上那排會變半透明，兩張照片之間露出一條底色
                                                    photo: CGRect(x: px, y: py, width: c.place.width * k, height: c.place.height * k)) else { ready = false; missFx += 1; continue }
                img = fxImg
            } else if c.optics != nil, let key = c.opticsKey {
                var hitLayers = general ? nil : photoOptics[key]
                if let h = hitLayers { if lastFxByPath[c.path] != nil || lastOpticsByPath[Self.opticsKind(c)] == nil { keepOptics(Self.opticsKind(c), c.path, h) } }
                else {
                    if !general, c.glow || ownCurrent { ensurePhotoOptics(c, source: src) }
                    ready = false
                    hitLayers = lastOpticsByPath[Self.opticsKind(c)] ?? heldOptics(c.path)   // 新的光暈層還沒算好：先沿用這張上一份
                    if hitLayers != nil { Self.dbgInc("opticsStale") }
                }
                if let layers = hitLayers {
                    let place = Spatial(key: key, layers: layers, scene: c.place)
                    guard let fxImg = Self.applyOptics(img, place, k: k, height: ds.height) else { ready = false; missFx += 1; continue }
                    img = fxImg
                } else { Self.dbgInc("fxWait") }
            }
            for cube in after { img = ABAIImageCore.apply(cube: cube, to: img) }
            if let sm = c.seam, var a = seamAcc {
                let box = CGRect(x: sm.box.minX * k, y: ds.height - sm.box.maxY * k, width: sm.box.width * k, height: sm.box.height * k)
                /* Core Image 由下往上：網頁的「下」邊融合帶在 y 小的那邊 */
                let band = CIVector(x: sm.left * k, y: sm.bottom * k, z: sm.right * k, w: sm.top * k)
                guard let wk = Self.seamWeight, let ak = Self.seamAdd, let ck = Self.seamCov,
                      let w = wk.apply(extent: a.clip, arguments: [CIVector(cgRect: box), band]),
                      let sum = ak.apply(extent: a.clip, arguments: [a.sum, img.clampedToExtent(), w]),
                      let cov = ck.apply(extent: a.clip, arguments: [a.cov, w]) else { continue }
                a.sum = sum; a.cov = cov; a.ok += 1; seamAcc = a
                continue
            }
            /* 格子範圍對齊到像素格（跟網頁 scenePixelEdge 一樣，共用的邊只歸一格） */
            let l = Self.pixelEdge(c.rect.minX * k), r = Self.pixelEdge(c.rect.maxX * k)
            let t = Self.pixelEdge(c.rect.minY * k), b = Self.pixelEdge(c.rect.maxY * k)
            let clip = CGRect(x: l, y: ds.height - b, width: r - l, height: b - t)
            guard clip.width > 0, clip.height > 0 else { continue }
            /* 單一畫面模式：選中別張時這張變暗（跟網頁一樣蓋 65% 黑）。有整體特效時最後才蓋，光不會從變暗的照片算 */
            if c.dim, sp != nil || se != nil { dims.append(clip) }
            placedCells.append((c.dim && sp == nil && se == nil ? Self.dimmed(img) : img, clip, c.part))
        }
        flushSeam()
        if !usedSecond, levels.keys.contains(where: { $0.hasSuffix(Self.secondSlot) }) {   // 離開四周包圍：墊底那一階放掉
            levels = levels.filter { !$0.key.hasSuffix(Self.secondSlot) }; lastScale = lastScale.filter { !$0.key.hasSuffix(Self.secondSlot) }
        }
        if moving || maskedMargin > 0, sp == nil, se == nil, let cr = canvasRect {
            let margin: CGFloat = 28
            let m = margin * k
            let scene = axf == nil
                ? (sceneRect ?? cr).insetBy(dx: -maskedMargin, dy: -maskedMargin)
                : cr
            let limits = Self.overscanBounds(canvas: cr, scene: scene, margin: margin)
            let canvasPx = limits.isNull ? CGRect.null : CGRect(x: limits.minX * k, y: ds.height - limits.maxY * k,
                                  width: limits.width * k, height: limits.height * k)
            let picture = sceneRect ?? cr
            let picturePx = CGRect(x: picture.minX * k, y: ds.height - picture.maxY * k,
                                   width: picture.width * k, height: picture.height * k)
            for (img, clip, _) in placedCells {
                let extensionRect = clip.insetBy(dx: -m, dy: -m).intersection(canvasPx)
                guard !extensionRect.isEmpty else { continue }
                if moving {
                    place(img, extensionRect)
                } else if axf == nil {
                    // Only prepare the hidden perimeter at rest. Interior gaps
                    // and transparent areas of the composition must stay intact.
                    for strip in Self.outerStrips(extensionRect, outside: picturePx) { place(img, strip) }
                }
            }
        }
        // A skipped cell would expose the empty background. Keep the last drawable
        // until the cube or effect completion requests a complete replacement.
        if missFx > 0 { Self.dbgInc("holdIncomplete"); return }
        /* 單一畫面模式：中間那張先往遮罩底下多畫一圈（見 Bleed）。順序：底色 → 多畫的那圈 → 墊在遮罩底下的 → 中間那張；
           四周包圍是中間那張疊在上面，多畫的那圈排在墊底的後面 */
        let extra: [(img: CIImage, clip: CGRect)] = sp == nil && se == nil ? (bleed.map { bl in
            let fr = snapped(bl.frame), lim = snapped(bl.limit)
            return placedCells.filter { $0.part != 1 }.map { (img: $0.img, clip: Self.bleedRect($0.clip, frame: fr, limit: lim, by: (bl.pt * k).rounded(.up))) }.filter { !$0.clip.isNull && !$0.clip.isEmpty }
        } ?? []) : []
        if bleed?.over == true {
            for c in placedCells where c.part == 1 { place(c.img, c.clip) }
            for e in extra { place(e.img, e.clip) }
            for c in placedCells where c.part != 1 { place(c.img, c.clip) }
        } else {
            for e in extra { place(e.img, e.clip) }
            for c in placedCells { place(c.img, c.clip) }
        }
        ABAIStage.value = "原生照片層 draw：光暈層"
        if let v = viewPx { dims = dims.map { $0.intersection(v) }.filter { !$0.isNull && !$0.isEmpty } }
        var job: SeriesJob? = nil
        if let fx = se, !clips.isEmpty {
            /* 整張特效：照片＋底色拼成一張（跟網頁算特效的那張一樣），只放回照片那幾格 */
            let area = snapped((axf == nil ? sceneRect ?? canvasRect : canvasRect) ?? bounds)
            if area.width >= 1, area.height >= 1 {
                var flat = photos.composited(over: out)
                    .composited(over: CIImage(color: solid?.color ?? CIColor(red: 0, green: 0, blue: 0)).cropped(to: area)).cropped(to: area)
                if !globAfter { for cube in globChain { flat = ABAIImageCore.apply(cube: cube, to: flat) } }
                let after = globAfter ? globChain : []
                if Self.isPointFx(fx) {   // 漏光、噪點、暗角：每一點只看自己的位置，直接在這一格算
                    guard var res = Self.applyPointFx(flat, fx, photo: area) else { Self.dbgInc("holdIncomplete"); return }
                    for cube in after { res = ABAIImageCore.apply(cube: cube, to: res) }
                    out = Self.inCells(res, clips, dims: dims, over: out)
                } else {
                    let ground = ([solid?.color].compactMap { $0 } + fills.map { $0.color }).map { "\($0)" }.joined(separator: ",")
                    let sig = "\(contentRev)|\(qaNoCube)|" + ground + "|" + seSig
                    job = SeriesJob(flat: flat, rect: area, clips: clips, fx: fx, sig: sig, after: after, dims: dims)
                }
            }
        } else if let sp = sp, !clips.isEmpty {
            var shown = Self.applyOptics(photos, sp, k: k, height: ds.height) ?? photos
            for cube in globChain { shown = ABAIImageCore.apply(cube: cube, to: shown) }   // 發光類：光疊好才套整體的顏色
            /* 以前每個格子各裁一次（光暈鏈跑 N 次）；格子外已經是透明，整張疊一次就好 */
            out = Self.darkened(shown.composited(over: out), dims)
        }
        if !cells.isEmpty {
            if missDec == 0 { hadFull = true; holdSince = nil }
            else if !hadFull {
                let now = CACurrentMediaTime()
                if holdSince == nil {
                    holdSince = now
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.05) { [weak self] in self?.setNeedsDisplay() }   // 等滿 1 秒還沒好也要畫
                }
                if let h0 = holdSince, now - h0 < 1.0 { Self.dbgInc("firstHold"); return }
            }
        }
        /* 專業測試（僅測試觸發 qaPurge 後）：記錄真的要上屏的格子裡，缺照片的有幾格（＝等滿 1 秒仍缺、超時缺圖），以及多久畫齊（＝恢復） */
        if !cells.isEmpty, let p0 = Self.qaPurgeAt {
            Self.timingLock.lock()
            if missDec > 0 { Self.qaMissFrames += 1 } else if Self.qaRecoveredMs == nil { Self.qaRecoveredMs = (CACurrentMediaTime() - p0) * 1000 }
            Self.timingLock.unlock()
        }
        let dest = CIRenderDestination(width: Int(ds.width), height: Int(ds.height), pixelFormat: colorPixelFormat,
                                       commandBuffer: buffer, mtlTextureProvider: { dbox.d!.texture })   // 背景先拿到緩衝才開始畫（拿不到就不畫），這裡一定有
        dest.colorSpace = ABAIImageCore.linearP3
        let gen = generation, isReady = ready, ctx = ciContext, base = out, lm = levelMs, syncThis = syncNow
        let whole = job.map { (job: $0, renderer: seriesRenderer) }
        let frameCanvas = sceneRect ?? canvasRect
        let resizingSolo = solid != nil && (compositorOn || frameCanvasDiffers(frameCanvas))
        let viaTxn = Self.compositorEnabled && axf == nil && (compositorOn || frameCanvasDiffers(frameCanvas) || pendingSoloFrames > 0)
        let synchronizeSolo = viaTxn && resizingSolo
        // 12/16 拖照片 p90 18→60ms（re101→re108）：拖照片時整張位置沒變、合成器沒開，直接上屏不會配錯位移 → 不再因「同步」就走交易   // 12/16 re104：每張都走交易太慢（捏合測試 32→73 秒）→ 只有在動、有位移、或這張的位置跟螢幕上那張不同時才走。原註： 12/16 re100 真錄影：直接上屏那張會搭到別張的位移（照片縮一圈一格）→ 每張都跟位移同一個交易上屏
        let filmMeta = (size: ds, viewFrame: CGRect(x: center.x - bounds.width / 2, y: center.y - bounds.height / 2, width: bounds.width, height: bounds.height), k: k)   // 12/16：圖層有變形時 frame 不準，用未變形的位置
        let filmBox: FilmBox? = Self.presentLogOn ? FilmBox() : nil
        let filmCells = solid == nil ? 0 : cells.count   // 只有單一畫面模式（原生畫整張）錄影才疊原生；混合模式網頁在上面、原生只從洞露出
        let isPlaced = !isReady && missDec == 0 && missCube == 0 && missFx == 0 && !cells.contains { $0.seam != nil }   // 畫面外的格子本來就跳過，不算缺
        /* 12/10 使用者回報「照片之間很細的縫」：錄影時檢查相鄰照片的像素範圍有沒有隔 1～2 像素（應該剛好接上） */
        var seamGaps = 0
        if Self.presentLogOn {
            let cl = placedCells.map { $0.clip }
            for i in 0..<cl.count { for j in 0..<cl.count where i != j {
                let a = cl[i], b = cl[j]
                let dx = b.minX - a.maxX, dy = b.minY - a.maxY
                if dx > 0.5, dx < 2.5, min(a.maxY, b.maxY) - max(a.minY, b.minY) > 4 { seamGaps += 1 }
                if dy > 0.5, dy < 2.5, min(a.maxX, b.maxX) - max(a.minX, b.minX) > 4 { seamGaps += 1 }
            } }
        }
        let cubeSig = Self.presentLogOn ? "畫\(placedCells.count - seamGroups + cells.filter { $0.seam != nil }.count)/\(cells.count) 缺圖\(missDec) 缺色表\(missCube)" + (seamGaps > 0 ? " 縫\(seamGaps / 2)" : "") + (moving ? " 移動" : "") + "|" + cells.map { $0.cube ?? "-" }.joined(separator: ",") : ""
        if !viaTxn && pendingSoloFrames == 0 && inFlight == 0 {
            (layer as? CAMetalLayer)?.presentsWithTransaction = false
        }
        if synchronizeSolo {
            pendingSoloFrames += 1
        }
        inFlight += 1
        Self.dbgInc("submit")
        /* 底圖：整張在預覽框裡、全畫好、沒在動、內容停住 0.3 秒、還沒拍過這份內容 → 這一格順便拍下來（背景、低優先） */
        var snap: (sig: String, rect: CGRect, places: [String: CGRect])? = nil
        if isReady, !moving, axf == nil, !sigNow.isEmpty, !backdropFresh, CACurrentMediaTime() - sigSince >= 0.3,
           let s = sceneRect, s.width > 1, s.height > 1, (viewClip ?? bounds).insetBy(dx: -0.5, dy: -0.5).contains(s) {
            snap = (sigNow, CGRect(x: s.minX * k, y: ds.height - s.maxY * k, width: s.width * k, height: s.height * k).integral, normPlaces())
            Self.dbgInc("snap")
        }
        ABAIStage.value = "原生照片層 draw：送到背景"
        renderQueue.async { [weak self] in
            /* 整張特效先算好再拿畫面緩衝（緩衝只有幾張，算的時候不佔著） */
            var composed = base
            if let w = whole {
                do { composed = Self.inCells(try w.renderer.render(w.job), w.job.clips, dims: w.job.dims, over: base) }
                catch {
                    let msg = "整體特效：\(error.localizedDescription)"
                    Self.dbgInc("seriesFail")
                    DispatchQueue.main.async {
                        guard let self = self else { return }
                        self.inFlight -= 1; if synchronizeSolo { self.pendingSoloFrames -= 1 }
                        self.lastDrawReady = false; self.redrawAfterFlight = false
                        /* 做不出來：畫面停在上一格（不會變黑），等一下再試；連續三次都不行才說失敗，改回網頁畫。
                           在背景時系統本來就不准用 GPU，不算失敗 */
                        self.seriesFails = UIApplication.shared.applicationState == .background ? 0 : self.seriesFails + 1
                        if self.seriesFails >= 3 { self.onError?(gen, msg) }
                        else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in if let v = self { v.setNeedsDisplay() } } }
                    }
                    return
                }
            }
            let frame = composed
            let waitStart = CACurrentMediaTime()
            guard let drawable = mlayer.nextDrawable() else {
                Self.dbgInc("noDrawable")
                DispatchQueue.main.async { guard let self = self else { return }; self.inFlight -= 1; if synchronizeSolo { self.pendingSoloFrames -= 1 }; self.setNeedsDisplay() }
                return
            }
            dbox.d = drawable
            let waited = (CACurrentMediaTime() - waitStart) * 1000
            Self.timingLock.lock(); if Self.drawableWait.count < 600 { Self.drawableWait.append(waited) }; Self.timingLock.unlock()
            /* 12/7 CI：原生回報「畫好了」但畫面全空（合成那一步失敗、畫面留透明）。失敗就回報原因、不算畫好（網頁就不會挖空） */
            var err = ""
            let tt0 = CACurrentMediaTime()
            do { _ = try ctx.startTask(toRender: frame, to: dest) } catch { err = "合成：\(error)" }
            if let sn = snap, err.isEmpty {
                DispatchQueue.global(qos: .utility).async {
                    /* 半解析度就夠（只在快速縮回、畫面在動的那一兩格露出），GPU 工作只剩 1/4，不跟拖照片搶 */
                    let h = CGAffineTransform(scaleX: 0.5, y: 0.5)
                    let cg = ctx.createCGImage(frame.cropped(to: sn.rect).transformed(by: h), from: sn.rect.applying(h).integral, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.displayP3))
                    DispatchQueue.main.async { [weak self] in
                        guard let self = self, let cg = cg, self.sigNow == sn.sig, Self.placesClose(self.normPlaces(), sn.places) else { return }
                        CATransaction.begin(); CATransaction.setDisableActions(true)
                        self.backdropImg.contents = cg
                        CATransaction.commit()
                        self.backdropSig = sn.sig; self.backdropPlaces = sn.places; Self.snapCount += 1; self.syncBackdrop()
                    }
                }
            }
            /* 逐格錄影開著：GPU 畫完後，直接讀「真正要上屏的那張畫布」縮成寬 300 小圖
               （12/10：改讀合成前的畫面描述會漏掉照片貼圖，錄到整片底色 → 假全黑） */
            /* 12/14 實機：讀回改到另一條佇列後，① 上屏那一刻常常還沒讀好 → 錄影沿用上一格；② 讀的時候畫布可能已被下一格重用 →
               拖曝光 15 項全部誤判「照片連續 100～230ms 沒跟著滑桿變」（12/12 同樣的項目最長只 33～67ms）。
               改成：同一個 GPU 指令裡把這一格整張複製到自己的貼圖（不會被重用、不用等），畫完後在錄影佇列讀那張，讀好才更新錄影格。
               最多同時 3 張在讀，多了就跳過這一格（只在測試錄影時才有） */
            if let fb = filmBox, err.isEmpty, filmMeta.size.width > 0, Self.filmPendingTake() {
                let tex = drawable.texture
                let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: tex.pixelFormat, width: tex.width, height: tex.height, mipmapped: false)
                td.usage = [.shaderRead]; td.storageMode = .private
                if let copy = tex.device.makeTexture(descriptor: td), let blit = buffer.makeBlitCommandEncoder() {
                    blit.copy(from: tex, to: copy); blit.endEncoding()
                    let meta = filmMeta, cellsN = filmCells, fcv = frameCanvas
                    buffer.addCompletedHandler { b in
                        guard b.status != .error, let src = CIImage(mtlTexture: copy, options: [.colorSpace: ABAIImageCore.linearP3]) else { Self.filmPendingDone(nil, meta, cellsN, fcv); return }
                        let sc = 300 / meta.size.width, h = meta.size.height
                        /* Metal 貼圖由上往下、CoreImage 由下往上：翻正再縮 */
                        let up = src.transformed(by: CGAffineTransform(scaleX: sc, y: -sc).translatedBy(x: 0, y: -h))
                        Self.filmQueue.async {
                            let cg = ctx.createCGImage(up, from: CGRect(x: 0, y: 0, width: 300, height: (h * sc).rounded()), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB))
                            fb.cg = cg
                            Self.filmPendingDone(cg, meta, cellsN, fcv)
                        }
                    }
                } else { Self.filmPendingDone(nil, filmMeta, filmCells) }
            }
            let taskMs = (CACurrentMediaTime() - tt0) * 1000
            Self.timingLock.lock(); if Self.cpuParts.count < 600 { Self.cpuParts.append([lm, taskMs]) }; Self.timingLock.unlock()
            if err.isEmpty {
                /* 12/7：「畫好了」改成畫面真的上屏才回報：GPU 做完後再等兩個畫面更新（約 33ms）。
                   模擬器 CI 抓到：剛進工具時原生回報畫好、網頁就挖洞，但那一格還沒上屏 → 使用者看到一瞬間的空洞。
                   GPU 失敗照舊回報錯誤、不算畫好 */
                let gpuFailed = Atomic()
                buffer.addCompletedHandler { [weak self] b in
                    guard b.status == .error else { return }
                    gpuFailed.set()
                    let failed = "GPU：\(b.error.map { String(describing: $0) } ?? "不明")"
                    DispatchQueue.main.async { self?.onError?(gen, failed) }
                }
                if isReady {
                    buffer.addCompletedHandler { [weak self] _ in
                        guard !gpuFailed.isSet else { return }
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0 / 60) { self?.onDrawn?(gen) }
                    }
                } else if isPlaced {
                    buffer.addCompletedHandler { [weak self] _ in
                        guard !gpuFailed.isSet else { return }
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0 / 60) { self?.onPlaced?(gen) }
                    }
                }
            }
            if syncThis && !viaTxn {   // 12/15：網頁送 sync（移動中，含單一畫面模式）才記，最多留最近 600 格
                let g = Double(gen)
                drawable.addPresentedHandler { d in
                    /* 上屏時間拿不到（系統回 0）時用現在時間，並記成負的版號讓網頁知道是估的 */
                    let pt = d.presentedTime > 0 ? d.presentedTime : CACurrentMediaTime()
                    let unix = Date().timeIntervalSince1970 * 1000 - (CACurrentMediaTime() - pt) * 1000
                    Self.timingLock.lock(); Self.syncLog.append([d.presentedTime > 0 ? g : -g, unix]); if Self.syncLog.count > 600 { Self.syncLog.removeFirst(Self.syncLog.count - 600) }; Self.timingLock.unlock()
                }
            }
            if Self.presentLogOn {
                let sig = cubeSig
                drawable.addPresentedHandler { d in
                    guard d.presentedTime > 0 else { Self.timingLock.lock(); Self.presentDropped += 1; Self.timingLock.unlock(); return }
                    Self.timingLock.lock(); if Self.presentLog.count < 2000 { Self.presentLog.append((d.presentedTime * 1000, sig)) }
                    Self.timingLock.unlock()   // 錄影格改在讀好時更新（filmPendingDone）
                }
            }
            if !viaTxn { buffer.present(drawable) }
            buffer.addCompletedHandler { b in
                let g = (b.gpuEndTime - b.gpuStartTime) * 1000
                Self.timingLock.lock(); if Self.timing.gpu.count < 600 { Self.timing.gpu.append(g) }; Self.timingLock.unlock()
            }
            buffer.commit()
            /* 12/16 re103：每張都走交易後，在主執行緒等 GPU 排好會把主執行緒卡住（柔光重特效時滑桿 6 秒沒反應）→ 在背景這裡等好再交給主執行緒 */
            // Never remove the old layer transform while the replacement texture is still rendering.
            // This wait is confined to the serial render queue, never the main thread.
            if synchronizeSolo {
                buffer.waitUntilCompleted()
                guard err.isEmpty, buffer.status == .completed else {
                    DispatchQueue.main.async {
                        guard let self = self else { return }
                        self.pendingSoloFrames -= 1
                        self.inFlight -= 1
                        self.lastDrawReady = false
                        if !err.isEmpty { self.onError?(gen, err) }
                        if self.redrawAfterFlight { self.redrawAfterFlight = false; self.setNeedsDisplay() }
                    }
                    return
                }
                drawable.addPresentedHandler { [weak self] _ in
                    DispatchQueue.main.async { [weak self] in self?.pendingSoloFrames -= 1 }
                }
            } else if viaTxn { buffer.waitUntilScheduled() }
            let land = {
                guard let self = self else { return }
                if viaTxn {
                    /* 同一個畫面交易：換上新畫好的這張＋把它對到網頁「現在」的位置（捏合還在動就留剩下的位移，停了就歸零） */
                    CATransaction.begin(); CATransaction.setDisableActions(true)
                    (self.layer as? CAMetalLayer)?.presentsWithTransaction = true
                    if self.anim == nil { self.applyCompositor(from: frameCanvas, to: self.liveScene ?? self.canvasRect) } else { self.resetCompositor() }
                    self.shownCanvas = frameCanvas
                    drawable.present()
                    CATransaction.commit()
                    if synchronizeSolo { CATransaction.flush() }
                    Self.dbgInc(self.compositorOn ? "txnOn" : "txnOff")   // 12/16 偵錯：交易上屏後合成器還開著（照片有位移＋遮罩）幾次
                    if syncThis {   // 同步對帳：合成器已把畫面對到最新一版的位置 → 記最新版號，時間取下一次上屏（約 1 格後）
                        let unix = Date().timeIntervalSince1970 * 1000 + 1000.0 / 60
                        Self.timingLock.lock(); Self.syncLog.append([Double(self.generation), unix]); if Self.syncLog.count > 600 { Self.syncLog.removeFirst(Self.syncLog.count - 600) }; Self.timingLock.unlock()
                    }
                } else { self.shownCanvas = frameCanvas }
                self.inFlight -= 1; Self.dbgInc("done"); if whole != nil { self.seriesFails = 0 }
                if err.isEmpty { self.lastDrawReady = isReady } else { self.lastDrawReady = false; self.onError?(gen, err) }
                if self.redrawAfterFlight { self.redrawAfterFlight = false; self.setNeedsDisplay() }
            }
            DispatchQueue.main.async {
                guard let self = self, self.coverNext else { land(); return }
                if !self.frameCanvasDiffers(frameCanvas), self.frameCanvasDiffers(self.sceneRect ?? self.canvasRect) { land(); return }   // 這張還是舊版面的：等新版面那張
                self.coverNext = false
                guard viaTxn, self.anim == nil, self.frameCanvasDiffers(frameCanvas), self.showCover() else { land(); self.swapFinished(); return }
                let mine = self.cover
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.0 / 60) { [weak self] in   // 截圖先上屏，再換底下的
                    land()
                    DispatchQueue.main.asyncAfter(deadline: .now() + 4.0 / 60) { [weak self] in
                        guard let self = self else { return }
                        if self.cover === mine { self.hideCover() }
                        self.swapFinished()
                    }
                }
            }
        }
        let c = (CACurrentMediaTime() - drawStart) * 1000
        Self.timingLock.lock(); if Self.timing.cpu.count < 600 { Self.timing.cpu.append(c) }; Self.timingLock.unlock()
    }
}

@objc(NativeCollageLayerPlugin)
public class NativeCollageLayerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeCollageLayerPlugin"
    public let jsName = "NativeCollageLayer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cubeParity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "timing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncLog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "animate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaPurge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaPurgeStat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaTouch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "overlay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lift", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liftGrab", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liftDrive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liftDrop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liftStat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "overlayShow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fitCancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "morph", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gestureStat", returnType: CAPPluginReturnPromise),
    ]
    private var view: ABAICollageLayerView?
    private var memoryObserver: NSObjectProtocol?

    /// 量測（專業測試用）：拿走到目前為止每格的 CPU／GPU 時間並清空
    @objc func timing(_ call: CAPPluginCall) {
        ABAICollageLayerView.timingLock.lock(); let t = ABAICollageLayerView.timing; ABAICollageLayerView.timing = ([], [])
        let cs = ABAICollageLayerView.composes, sk = ABAICollageLayerView.composeSkips; ABAICollageLayerView.composes = 0; ABAICollageLayerView.composeSkips = 0
        let lh = ABAICollageLayerView.levelHits, lm = ABAICollageLayerView.levelMiss, lmade = ABAICollageLayerView.levelMade
        let zl = ABAICollageLayerView.zoomLanczos; ABAICollageLayerView.zoomLanczos = 0
        ABAICollageLayerView.levelHits = 0; ABAICollageLayerView.levelMiss = 0; ABAICollageLayerView.levelMade = 0
        let dw = ABAICollageLayerView.drawableWait; ABAICollageLayerView.drawableWait = []
        let parts = ABAICollageLayerView.cpuParts; ABAICollageLayerView.cpuParts = []
        ABAICollageLayerView.timingLock.unlock()
        let colourBake = ABAINativeCubes.takeStats()
        /* App 主執行緒每格間隔（專業測試第一次問時才開始量）：看掉格是不是原生主執行緒被卡住 */
        let gaps = MainGapProbe.shared.take()
        let mainSlow = Thread.isMainThread ? MainGapProbe.shared.takeSlow() : DispatchQueue.main.sync { MainGapProbe.shared.takeSlow() }
        let flip: String = ABAICollageLayerView.flipProbe.map { $0.map { $0 ? "顛倒（已翻回）" : "沒顛倒" } ?? "看不出來（不用金字塔）" } ?? "還沒測"
        call.resolve(["cpuLevel": parts.map { $0[0] }, "cpuTask": parts.map { $0[1] }, "drawableWait": dw, "mainGaps": gaps, "mainSlow": mainSlow, "cpu": t.cpu, "gpu": t.gpu, "composes": cs, "skips": sk, "levelHits": lh, "levelMiss": lm, "levelMade": lmade, "zoomLanczos": zl, "levelFlip": flip, "opaqueFlips": NativePreviewPlugin.opaqueFlips, "colourBake": colourBake.ms, "colourFail": colourBake.fails])
    }
    /// 12/15 捏合同步偵錯：拿走移動中每格上屏的紀錄（[generation, Unix 毫秒]）
    @objc func syncLog(_ call: CAPPluginCall) {
        ABAICollageLayerView.timingLock.lock(); let l = ABAICollageLayerView.syncLog; ABAICollageLayerView.syncLog = []; let bl = ABAICollageLayerView.bridgeLat; ABAICollageLayerView.bridgeLat = []; ABAICollageLayerView.timingLock.unlock()
        call.resolve(["log": l, "lat": bl])
    }
    /// 專業測試專用：跟收到系統記憶體警告時做一樣的事（放掉解好的照片、重畫），只在測試帶 qa 記號時才做
    @objc func qaPurge(_ call: CAPPluginCall) {
        guard call.getString("qa") == "abai-pro-qa" else { call.reject("僅限專業測試"); return }
        DispatchQueue.main.async {
            ABAICollageLayerView.timingLock.lock(); ABAICollageLayerView.qaPurgeAt = CACurrentMediaTime(); ABAICollageLayerView.qaMissFrames = 0; ABAICollageLayerView.qaRecoveredMs = nil; ABAICollageLayerView.timingLock.unlock()
            self.view?.purge(); self.view?.setNeedsDisplay()
            call.resolve(["view": self.view != nil])
        }
    }
    @objc func qaPurgeStat(_ call: CAPPluginCall) {
        ABAICollageLayerView.timingLock.lock()
        let m = ABAICollageLayerView.qaMissFrames, r = ABAICollageLayerView.qaRecoveredMs
        if call.getBool("end") ?? false { ABAICollageLayerView.qaPurgeAt = nil }
        ABAICollageLayerView.timingLock.unlock()
        var o: [String: Any] = ["missFrames": m]; if let r = r { o["recoveredMs"] = r }
        call.resolve(o)
    }
    @objc func available(_ call: CAPPluginCall) { let gpu = MTLCreateSystemDefaultDevice() != nil; call.resolve(["available": gpu, "anim": true, "colour": true, "slide": true, "morph": true, "series": gpu]) }
    /// 專業測試：同一組參數，原生烤的色表跟網頁烤的（data＝RGBA8 base64）差多少
    @objc func cubeParity(_ call: CAPPluginCall) {
        guard let fx = call.getObject("fx"), let b = call.getString("data"), let web = Data(base64Encoded: b) else { call.reject("參數不對"); return }
        /* 第一次含載濾鏡檔（解 webp）：量第二次（實際拖滑桿時濾鏡檔早就載好） */
        guard ABAINativeCubes.bake(fx as [String: Any]) != nil else { call.resolve(["ok": false, "why": "原生烤不出來（濾鏡檔載不到）"]); return }
        let t0 = CACurrentMediaTime()
        guard let mine = ABAINativeCubes.bake(fx as [String: Any]) else { call.resolve(["ok": false, "why": "原生烤不出來"]); return }
        let ms = (CACurrentMediaTime() - t0) * 1000
        guard web.count == mine.count else { call.resolve(["ok": false, "why": "大小不同 \(web.count) vs \(mine.count)"]); return }
        var diff = 0, mx = 0, sum = 0
        for i in 0..<mine.count where i & 3 != 3 { let d = abs(Int(mine[i]) - Int(web[i])); if d > 0 { diff += 1; sum += d; mx = max(mx, d) } }
        call.resolve(["ok": true, "diff": diff, "max": mx, "mean": Double(sum) / Double(mine.count / 4 * 3), "ms": ms])
    }

    /// 12/13：過場動畫跟網頁同一個時鐘（使用者回報進出動畫頁時底圖跟遮罩時機不同）。
    /// a/d/tx/ty＝起點變換（WebView 的 CSS 點，左上為原點），start＝開始時間（Unix 毫秒），dur＝毫秒；dur 0＝停掉
    @objc func animate(_ call: CAPPluginCall) {
        func n(_ k: String, _ def: Double) -> Double { call.getDouble(k) ?? def }
        let from = CGAffineTransform(a: n("a", 1), b: 0, c: 0, d: n("d", 1), tx: n("tx", 0), ty: n("ty", 0))
        let dur = n("dur", 0) / 1000
        /* 優先用「幾毫秒後開始」（跟網頁的動畫時鐘同一個單調時鐘、不受系統時間漂移影響；誤差只剩傳過來那幾毫秒） */
        let begin = call.getDouble("delay").map { CACurrentMediaTime() + $0 / 1000 } ?? (CACurrentMediaTime() + (n("start", 0) / 1000 - Date().timeIntervalSince1970))
        let curve = (n("x1", 0.42), n("y1", 0), n("x2", 0.58), n("y2", 1))
        DispatchQueue.main.async {
            guard let v = self.view else { call.resolve(); return }
            v.anim = dur > 0 && from.a > 0 && from.d > 0 ? .init(from: from, begin: begin, dur: dur, x1: curve.0, y1: curve.1, x2: curve.2, y2: curve.3) : nil
            call.resolve()
        }
    }

    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有 WebView"); return }
            if self.view == nil {
                guard let v = ABAICollageLayerView.make() else { call.reject("這台裝置沒有 Metal"); return }
                v.frame = web.frame
                parent.insertSubview(v, belowSubview: web)
                v.onDrawn = { [weak self] gen in self?.notifyListeners("drawn", data: ["generation": gen]) }
                v.onPlaced = { [weak self] gen in self?.notifyListeners("placed", data: ["generation": gen]) }
                v.onError = { [weak self] gen, e in self?.notifyListeners("drawError", data: ["generation": gen, "error": String(e.prefix(300))]) }
                self.view = v
                self.installTouch(on: web); self.watchTheme(web)
                ABAICollageLayerView.prewarmFx()   // 特效引擎先在背景做好：第一次點特效不用等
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
            var optics: [String: Double]? = nil
            if let op = o["optics"] as? [String: Any] { optics = op.compactMapValues { ($0 as? NSNumber)?.doubleValue } }
            var seam: ABAICollageLayerView.Seam? = nil
            if let sm = o["seam"] as? [String: Any] {
                func e(_ k: String) -> CGFloat? { (sm[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
                guard let g = (sm["g"] as? NSNumber)?.intValue, let ex = e("ex"), let ey = e("ey"), let ew = e("ew"), let eh = e("eh"),
                      let el = e("el"), let et = e("et"), let er = e("er"), let eb = e("eb"), ew > 0, eh > 0 else { return nil }
                seam = .init(g: g, box: CGRect(x: ex, y: ey, width: ew, height: eh), left: el, top: et, right: er, bottom: eb)
            }
            var cell = ABAICollageLayerView.Cell(path: p, rect: CGRect(x: l, y: t, width: r - l, height: b - t), place: CGRect(x: ix, y: iy, width: iw, height: ih), cube: o["cube"] as? String, gcube: o["gcube"] as? String, optics: optics, seam: seam)
            cell.dim = (o["dim"] as? Bool) ?? false
            cell.part = (o["part"] as? NSNumber)?.intValue ?? 0
            return cell

        }
        let cubeMsgs = call.getArray("cubes") as? [[String: Any]] ?? []
        var newCubes: [(String, ABAIImageCore.Cube)] = cubeMsgs.compactMap { o in
            guard let k = o["key"] as? String, let n = (o["size"] as? NSNumber)?.intValue, let b = o["data"] as? String,
                  let cube = ABAIImageCore.cube(base64: b, size: n) else { return nil }
            return (k, cube)
        }
        /* 12/14：網頁只送參數的色表（沒有 data、有 own／glob）在這裡（外掛的背景執行緒）當場烤好，跟這一版格子同一則生效 ——
           不用等、不用沿用舊色表，各張照片同一格一起換新 */
        let specMsgs = cubeMsgs.filter { $0["data"] == nil && ($0["own"] != nil || $0["glob"] != nil) }
        var colourFail: [String] = []
        if !specMsgs.isEmpty {
            let baked = ABAINativeCubes.bakeSpecs(specMsgs)
            for (k, rgba) in baked { newCubes.append((k, ABAINativeCubes.cube(rgba))) }
            let ok = Set(baked.map { $0.0 })
            colourFail = specMsgs.compactMap { $0["key"] as? String }.filter { !ok.contains($0) }
        }
        let backs: [(CGRect, CIColor)]? = (call.getArray("backs") as? [[String: Any]])?.compactMap { o in
            func d(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            guard let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"), let cr = d("cr"), let cg = d("cg"), let cb = d("cb") else { return nil }
            let ca = min(1, max(0, d("ca") ?? 1))
            /* 網頁的 CSS 顏色是 sRGB（0～255）；半透明的照樣半透明疊（例如黑底上的白色 4%） */
            return (CGRect(x: l, y: t, width: r - l, height: b - t), CIColor(red: cr / 255, green: cg / 255, blue: cb / 255, alpha: ca, colorSpace: ABAIImageCore.sRGB) ?? CIColor(red: cr / 255, green: cg / 255, blue: cb / 255, alpha: ca))
        }
        var stageClip: CGRect?
        if let o = call.getObject("workspace"),
           let l = o["l"] as? NSNumber, let t = o["t"] as? NSNumber,
           let r = o["r"] as? NSNumber, let b = o["b"] as? NSNumber {
            let rect = CGRect(x: l.doubleValue, y: t.doubleValue,
                              width: r.doubleValue - l.doubleValue, height: b.doubleValue - t.doubleValue)
            if rect.width > 0 && rect.height > 0 { stageClip = rect }
        }
        var viewClip: CGRect? = nil
        if let vo = call.getObject("view") {
            func d(_ k: String) -> CGFloat? { (vo[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            if let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"), r > l, b > t { viewClip = CGRect(x: l, y: t, width: r - l, height: b - t) }
        }
        let moving = call.getBool("moving") ?? false
        var solid: (rect: CGRect, color: CIColor)? = nil
        if let so = call.getObject("solid") {
            func d(_ k: String) -> CGFloat? { (so[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            if let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"), let cr = d("cr"), let cg = d("cg"), let cb = d("cb"), r > l, b > t {
                solid = (CGRect(x: l, y: t, width: r - l, height: b - t), CIColor(red: cr / 255, green: cg / 255, blue: cb / 255, alpha: 1, colorSpace: ABAIImageCore.sRGB) ?? CIColor(red: cr / 255, green: cg / 255, blue: cb / 255))
            }
        }
        /* 12/21 第十九輪：底色塊、照片可以多畫的範圍（見 ABAICollageLayerView.fills／bleed） */
        let fills: [(rect: CGRect, color: CIColor)] = (call.getArray("fills") as? [[String: Any]] ?? []).compactMap { o in
            func d(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            guard let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"), let cr = d("cr"), let cg = d("cg"), let cb = d("cb"), r > l, b > t else { return nil }
            return (CGRect(x: l, y: t, width: r - l, height: b - t), CIColor(red: cr / 255, green: cg / 255, blue: cb / 255, alpha: 1, colorSpace: ABAIImageCore.sRGB) ?? CIColor(red: cr / 255, green: cg / 255, blue: cb / 255))
        }
        var bleed: ABAICollageLayerView.Bleed? = nil
        if let bo = call.getObject("bleed") {
            func d(_ k: String) -> CGFloat? { (bo[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            if let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"), let fl = d("fl"), let ft = d("ft"), let fr = d("fr"), let fb = d("fb"), let pt = d("pt"),
               r > l, b > t, fr > fl, fb > ft, pt > 0 {
                bleed = .init(frame: CGRect(x: fl, y: ft, width: fr - fl, height: fb - ft), limit: CGRect(x: l, y: t, width: r - l, height: b - t), pt: min(28, pt), over: (bo["over"] as? Bool) ?? false)
            }
        }
        let whole = call.getBool("whole") ?? false
        var canvasRect: CGRect? = nil
        if let co = call.getObject("canvas") {
            func d(_ k: String) -> CGFloat? { (co[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            if let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"), r > l, b > t { canvasRect = CGRect(x: l, y: t, width: r - l, height: b - t) }
        }
        var sceneRect: CGRect? = nil
        if let so = call.getObject("scene") {
            func d(_ k: String) -> CGFloat? { (so[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            if let l = d("l"), let t = d("t"), let w = d("w"), let h = d("h"), w > 0, h > 0 { sceneRect = CGRect(x: l, y: t, width: w, height: h) }
        }
        let spatialRaw = call.getObject("spatial")
        /* 12/10：工作複本（整張拼圖的小圖，可能上 MB）在這裡（外掛的背景執行緒）先解開，不在主執行緒解 —— 捏合中途換新工作複本那一格主執行緒卡到 71ms */
        var workBytes: [UInt8]? = nil
        if let o = spatialRaw, let data = o["data"] as? String, let w = (o["w"] as? NSNumber)?.intValue, let h = (o["h"] as? NSNumber)?.intValue,
           let bytes = Data(base64Encoded: data), bytes.count == w * h * 4 { workBytes = [UInt8](bytes) }
        let spatialOff = call.getBool("spatialOff") ?? false
        var anim: ABAICollageLayerView.Anim? = nil
        var animStop = false
        if let ao = call.getObject("anim") {
            func n(_ k: String, _ def: Double) -> Double { (ao[k] as? NSNumber)?.doubleValue ?? def }
            let from = CGAffineTransform(a: n("a", 1), b: 0, c: 0, d: n("d", 1), tx: n("tx", 0), ty: n("ty", 0))
            let dur = n("dur", 0) / 1000
            let begin = (ao["delay"] as? NSNumber).map { CACurrentMediaTime() + $0.doubleValue / 1000 } ?? (CACurrentMediaTime() + (n("start", 0) / 1000 - Date().timeIntervalSince1970))
            if dur > 0, from.a > 0, from.d > 0 { anim = .init(from: from, begin: begin, dur: dur, x1: n("x1", 0.42), y1: n("y1", 0), x2: n("x2", 0.58), y2: n("y2", 1)) } else { animStop = true }
        }
        let slideMsg: Slide? = call.getObject("slide").flatMap { o in
            func n(_ k: String) -> Double? { (o[k] as? NSNumber)?.doubleValue }
            guard let l = n("l"), let t = n("t"), let w = n("w"), let h = n("h"), let dur = n("dur"), w > 0, h > 0, dur > 0 else { return nil }
            return Slide(id: Int(n("id") ?? 0), from: CGRect(x: l, y: t, width: w, height: h), dur: dur / 1000, x1: n("x1") ?? 0.42, y1: n("y1") ?? 0, x2: n("x2") ?? 0.58, y2: n("y2") ?? 1, now: o["now"] as? Bool ?? false)
        }
        let sentAt = (call.getDouble("sentAt") ?? 0), recvAt = Date().timeIntervalSince1970 * 1000
        let qaNoCube = call.getBool("qaNoCube")
        let cam: Cam? = call.getObject("cam").flatMap { o in
            func d(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            guard let k = d("k"), let tx = d("tx"), let ty = d("ty"), let cx = d("cx"), let cy = d("cy"), let w = d("w"), let h = d("h"), let mk = d("maxK"), k > 0, w > 0, h > 0, [k, tx, ty, cx, cy, w, h, mk].allSatisfy({ $0.isFinite }) else { return nil }
            return Cam(on: (o["on"] as? Bool) ?? false, rest: (o["rest"] as? Bool) ?? false, k: k, tx: tx, ty: ty, cx: cx, cy: cy, w: w, h: h, maxK: max(1, mk), fit: (o["fit"] as? Bool) ?? false, ov: (o["ov"] as? NSNumber)?.intValue ?? 0, pinch: (o["pinch"] as? Bool) ?? true)
        }
        ABAICollageLayerView.dbgInc("update")
        DispatchQueue.main.async {
            let probeT0 = CACurrentMediaTime(); defer { MainGapProbe.note("update", probeT0) }
            if sentAt > 0 { let now = Date().timeIntervalSince1970 * 1000; ABAICollageLayerView.timingLock.lock(); ABAICollageLayerView.bridgeLat.append([recvAt - sentAt, now - sentAt]); if ABAICollageLayerView.bridgeLat.count > 600 { ABAICollageLayerView.bridgeLat.removeFirst(100) }; ABAICollageLayerView.timingLock.unlock() }
            guard let v = self.view else { ABAICollageLayerView.dbgInc("updateNoView"); call.resolve(); return }
            /* 12/16：圖層有合成器變形時 frame 是變形後的外框，不能拿來比（會把變形當成尺寸變了而重設）→ 比 bounds＋center */
            if let web = self.bridge?.webView, v.bounds.size != web.bounds.size || v.center != CGPoint(x: web.frame.midX, y: web.frame.midY) {
                v.bounds = CGRect(origin: .zero, size: web.bounds.size); v.center = CGPoint(x: web.frame.midX, y: web.frame.midY)
            }
            /* 12/13：過場動畫跟「換到最後位置」同一則訊息、同一格生效（分兩則可能中間一格先跳到終點） */
            if let a = anim { v.anim = a } else if animStop { v.anim = nil }
            if v.anim != nil { v.resetCompositor(); (v.layer as? CAMetalLayer)?.presentsWithTransaction = false }   // 過場動畫自己算位置、直接上屏：不能留著合成器的位移   // 12/14：停掉動畫跟新位置同一則生效
            v.maskedMargin = min(28, max(0, CGFloat(call.getDouble("maskedMargin") ?? 0)))
            var cells = cells, solid = solid, backs = backs, canvasRect = canvasRect, sceneRect = sceneRect, viewClip = viewClip, fills = fills, bleed = bleed
            let fm = (cam?.on ?? false) && (cam?.fit ?? false) && v.anim == nil
            self.fitWhy = cam == nil ? "noCam" : !(cam!.on) ? "camOff" : !(cam!.fit) ? "noFit" : v.anim != nil ? "anim" : ""
            if fm, let c = cam {
                /* 一張圖模式：網頁送來的是「現在螢幕上」的位置 → 用網頁同一版的鏡頭換回 1 倍。
                   只有靜止那一版（鏡頭跟畫面一致）、而且格子齊全（放大時網頁可能只送看得到的格子）才拿來換位置；其他版只換內容（色表、特效） */
                self.fitOn = true
                let inv = Self.camAffine(c.k, c.tx, c.ty, c).inverted()
                /* whole＝網頁這一版送的是整張拼圖的每一格（不是只畫看得到的那一塊）→ 放大著換照片、加照片也整份換上 */
                let samePaths = whole || Set(cells.map { $0.path }) == Set(v.cells.map { $0.path })
                if !self.fitHave || (c.rest && (abs(c.k - 1) < 0.001 || samePaths)) {
                    cells = cells.map { Self.mapCell($0, inv, 1 / c.k) }
                    solid = solid.map { (rect: $0.rect.applying(inv), color: $0.color) }
                    fills = fills.map { (rect: $0.rect.applying(inv), color: $0.color) }
                    bleed = bleed.map { .init(frame: $0.frame.applying(inv), limit: $0.limit.applying(inv), pt: $0.pt, over: $0.over) }
                    backs = backs?.map { ($0.0.applying(inv), $0.1) }
                    canvasRect = canvasRect?.applying(inv); sceneRect = sceneRect?.applying(inv)
                    if self.fitHave, let h = Self.holdAffine(from: sceneRect, to: v.sceneRect) {
                        cells = Self.holdCells(cells.map { Self.mapCell($0, h, h.a) }, v.cells)
                        if let old = v.solid {
                            solid = solid.map { n in let q = n.rect.applying(h); return (rect: Self.near(old.rect, q) ? old.rect : q, color: n.color) }
                        } else { solid = solid.map { (rect: $0.rect.applying(h), color: $0.color) } }
                        fills = fills.enumerated().map { i, n in
                            let q = n.rect.applying(h)
                            return (rect: i < v.fills.count && Self.near(v.fills[i].rect, q) ? v.fills[i].rect : q, color: n.color)
                        }
                        bleed = bleed.map { n in
                            let f = n.frame.applying(h), l = n.limit.applying(h)
                            if let o = v.bleed, Self.near(o.frame, f), Self.near(o.limit, l) { return .init(frame: o.frame, limit: o.limit, pt: n.pt, over: n.over) }
                            return .init(frame: f, limit: l, pt: n.pt, over: n.over)
                        }
                        canvasRect = canvasRect.map { r in let q = r.applying(h); return v.canvasRect.map { Self.near($0, q) ? $0 : q } ?? q }
                        sceneRect = v.sceneRect; self.stat("fitHold")
                    }
                    if c.rest { self.fitHave = true }
                    self.stat("fitGeo")
                } else {
                    /* 同一張照片可能畫兩份（中間那張＋墊在遮罩底下的，變暗的狀態不一樣）→ 用「照片＋哪一份」對 */
                    let byKey = Dictionary(cells.map { ("\($0.part)|\($0.path)", $0) }, uniquingKeysWith: { a, _ in a })
                    cells = v.cells.map { o in guard let n = byKey["\(o.part)|\(o.path)"] else { return o }; var m = o; m.cube = n.cube; m.gcube = n.gcube; m.optics = n.optics; m.dim = n.dim; return m }
                    let fresh = fills
                    fills = v.fills.enumerated().map { i, o in (rect: o.rect, color: fresh.count == v.fills.count ? fresh[i].color : o.color) }
                    bleed = v.bleed; solid = v.solid; backs = v.backs.map { ($0.rect, $0.color) }; canvasRect = v.canvasRect; sceneRect = v.sceneRect
                }
                v.screenClip = stageClip ?? viewClip
                viewClip = sceneRect ?? canvasRect
                self.camCfg = c
                if let s = slideMsg { self.takeSlide(s, v) }
                if self.slide == nil && self.gesture == nil && self.spring == nil && self.jsAgrees(c) { self.camNow = (c.k, c.tx, c.ty); v.camT = Self.camAffine(c.k, c.tx, c.ty, c) }
            } else if self.fitOn { self.leaveFit(v) }
            if !fm, let s = slideMsg { self.slideDone(s.id, "notFit") }
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            if v.solid?.rect != solid?.rect || v.solid?.color != solid?.color { v.solid = solid; v.setNeedsDisplay() }
            if !ABAICollageLayerView.sameFills(v.fills, fills) { v.fills = fills; v.setNeedsDisplay() }
            if v.bleed != bleed { v.bleed = bleed; v.setNeedsDisplay() }
            if let b = backs { v.backs = b.map { (rect: $0.0, color: $0.1) } }
            v.updateStageFill(stageClip, color: solid?.color)
            v.viewClip = viewClip
            v.canvasRect = canvasRect; v.sceneRect = sceneRect ?? canvasRect
            if self.slide != nil {   // 過場中：新版面的範圍換了，這一格的位置照同一段過場重新對準
                v.camT = self.slideCam(v)
                /* 縮小的時候先留著原本那張（比較清楚），到定位再換；放大的時候馬上照新的大小畫 */
                v.holdDraw = self.slideHolds(v)
                /* 12/23 真螢幕錄影：離開動畫頁的第一格照片會跳一格。「跟位移同一格上屏」這個設定本身也要等一次畫面交易才生效，
                   剛打開就換新畫面還是會差一格 → 過場一收到就先打開，新畫面等過場真的開始走才換上（釘在起點時畫面完全不動） */
                if v.inFlight == 0, let ml = v.layer as? CAMetalLayer, !ml.presentsWithTransaction { ml.presentsWithTransaction = true }
            }
            v.moving = moving && !fm; v.syncNow = call.getBool("sync") ?? false
            if !fm { self.takeCam(cam, scene: v.sceneRect, view: v) }
            /* 12/16：位置一變，同一格先用合成器移動螢幕上那張（不等背景重畫） */
            if ABAICollageLayerView.compositorEnabled, v.anim == nil {   // 12/16：位置一變（不只捏合中）同一格就用合成器跟上
                v.applyCompositor(from: v.shownCanvas, to: v.liveScene)
                if v.syncNow {   // 同步對帳：這一版的位置下一格就由合成器上屏
                    let unix = Date().timeIntervalSince1970 * 1000 + 1000.0 / 60
                    ABAICollageLayerView.timingLock.lock(); ABAICollageLayerView.syncLog.append([Double(gen), unix]); if ABAICollageLayerView.syncLog.count > 600 { ABAICollageLayerView.syncLog.removeFirst(ABAICollageLayerView.syncLog.count - 600) }; ABAICollageLayerView.timingLock.unlock()
                }
            }
            CATransaction.commit()
            for (k, c) in newCubes { v.cubes[k] = c; v.cubeOrder.removeAll { $0 == k }; v.cubeOrder.append(k) }
            /* 12/10：以前超過 32 張就只留「這次用到的」，拖滑桿時剛收到、下一格要用的也被丟掉 → 網頁一直補送（實測 300 多次）。
               改成照收到的先後，只丟最舊的；這次用到的、沿用中的永遠留著。33 格色表一張約 0.6MB，最多 48 張 */
            if v.cubes.count > 48 {
                let used = Set(cells.compactMap { $0.cube } + cells.compactMap { $0.gcube }).union(v.lastCubeByPath.values)
                var drop = v.cubes.count - 48
                for k in v.cubeOrder where drop > 0 && !used.contains(k) { v.cubes[k] = nil; drop -= 1 }
                v.cubeOrder = v.cubeOrder.filter { v.cubes[$0] != nil }
            }
            v.generation = gen
            if let q = qaNoCube, q != v.qaNoCube { v.qaNoCube = q; v.setNeedsDisplay() }
            /* 12/8：內容完全沒變（拖滑桿時色表還在背景烤、沿用上一格）就不重畫 —— 原生每畫一次 GPU 5～8ms，
               畫面合成跟著變重，實機 App 主執行緒每格被拖到 50ms。這一版的「畫好了」照樣回報（畫面上已經是這個內容） */
            if v.cells != cells { v.cells = cells }
            else if !v.drawQueued && v.lastDrawReady && v.inFlight == 0 && spatialRaw == nil {
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.0 / 60) { [weak v] in v?.onDrawn?(gen) }
            }
            else if v.inFlight > 0 && spatialRaw == nil { v.setNeedsDisplay() }   // 背景那一格還沒上屏：再畫一次，用它回報
            /* 整體特效放在格子、色表都換好之後：合成模式要用這一版的照片格子（12/8） */
            self.needWork = false
            if spatialOff { v.spatial = nil; v.spatialPending = false; v.series = nil; self.spatialKey = ""; self.spatialKind = "" }
            else if let o = spatialRaw { self.takeSpatial(o, into: v, bytes: workBytes) }
            /* 12/10：這一版用到、原生手上卻沒有的色表告訴網頁（網頁以為送過了就不會再送） */
            let missing = Array(Set(cells.compactMap { $0.cube } + cells.compactMap { $0.gcube }).filter { v.cubes[$0] == nil })
            var res: [String: Any] = missing.isEmpty ? [:] : ["missing": missing]
            if self.needWork { res["needWork"] = true }
            if !colourFail.isEmpty { res["colourFail"] = colourFail }   // 原生烤不出來（濾鏡檔載不到）：網頁改回自己烤
            call.resolve(res)
        }
    }

    /// 整體特效（P3 第四段）。spatial＝{ work, fxKey, fx, l, t, r, b, w?, h?, data? }：
    ///   work＝工作複本的鍵（整張拼圖內容＋整體顏色；data 只在這個鍵第一次出現時送，RGBA8 base64、長邊 ≤800），
    ///   fxKey／fx＝特效參數（拖滑桿時只有這個在變，光暈層從同一份工作複本重算，800 像素很快），l/t/r/b＝整張拼圖在畫面上的範圍（CSS 點）
    private var work: (key: String, px: [UInt8], w: Int, h: Int)?
    private var spatialKey = ""
    /// 照片還沒解好、合成或光暈層失敗時自己重試的次數（網頁有新的更新就重算；超過上限就等下一次網頁更新）
    private var spatialRetry = 0
    private var retryTok = 0
    /// 最新一次更新的整體特效內容（重試一律用最新的，不會把舊參數放回來）
    private var spatialMsg: JSObject?
    /// 最新一次更新的整張拼圖範圍（光暈層在背景算好時用）
    private var spatialScene = CGRect.zero
    /// 這一版的工作複本沒收到，回應裡請網頁補送
    private var needWork = false
    /// 專業測試：整體特效現在停在哪一步（空的＝好了）
    private var spatialWhy = ""
    private func retrySpatial(_ v: ABAICollageLayerView) {
        spatialRetry += 1; retryTok += 1
        let tok = retryTok
        if spatialRetry <= 100 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self, weak v] in
            guard let self = self, let v = v, v === self.view, v.spatialPending, self.retryTok == tok, let o = self.spatialMsg else { return }
            self.takeSpatial(o, into: v, retry: true)
        } }
        else if spatialRetry == 101 { v.onError?(v.generation, "光暈層一直沒好（\(spatialWhy)）") }
    }
    /// 最新要算的整體特效鍵（主執行緒寫、背景讀；傳 nil 只讀）
    private var latestKey = ""
    private let latestLock = NSLock()
    /// 現在的整體特效是哪一種、工作複本是哪一份（強度不算）：拖滑桿時算好的只要是同一種、比畫面上的新，就先放上去
    private var spatialKind = ""
    private var spatialAsk = 0, spatialShown = 0
    private func latestSpatial(_ set: String?) -> String { latestLock.lock(); defer { latestLock.unlock() }; if let k = set { latestKey = k }; return latestKey }
    private let opticsQueue = DispatchQueue(label: "abai.collagelayer.optics", qos: .userInitiated)
    private func takeSpatial(_ o: JSObject, into v: ABAICollageLayerView, bytes pre: [UInt8]? = nil, retry: Bool = false) {
        func d(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
        guard let wk = o["work"] as? String, let fk = o["fxKey"] as? String, let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b") else { return }
        let sent = CGRect(x: l, y: t, width: r - l, height: b - t)
        /* 一張圖模式：照片一直停在 1 倍的位置，放大只是把畫好的整張放大 → 光暈的範圍也要用 1 倍的
           （以前用網頁送來的「放大後」範圍，照片卻在 1 倍的位置 → 放大時光暈跟照片對不上） */
        let scene = fitOn ? (v.sceneRect ?? sent) : sent
        spatialScene = scene; spatialMsg = o; retryTok += 1; if !retry { spatialRetry = 0 }
        var fx: [String: Double] = [:]
        for (k, val) in (o["fx"] as? JSObject) ?? [:] { if let n = val as? NSNumber { fx[k] = n.doubleValue } }
        /* 直接算在拼好的整張上的特效：不用工作複本，換參數就重畫 */
        if (o["series"] as? Bool) ?? false {
            let key = "series|" + fk
            spatialKind = ""
            if spatialKey != key { spatialKey = key; _ = latestSpatial(key) }   // 還在背景算的舊光暈層不要再放上來
            let same = v.series == fx && v.spatial == nil && !v.spatialPending
            v.spatialPending = false
            if v.spatial != nil { v.spatial = nil }
            v.series = fx
            if same { v.reportSame() }
            return
        }
        let glow = ABAICollageLayerView.isGlow(fx)
        if let px = pre, let w = (o["w"] as? NSNumber)?.intValue, let h = (o["h"] as? NSNumber)?.intValue { work = (wk, px, w, h) }
        let hybrid = (o["hybrid"] as? Bool) ?? false
        /* 合成模式（12/8）：網頁只送照片以外那一層（照片挖空），照片由這裡自己合成進去。
           鍵加上每格照片的位置＋色表：拖照片調節時只有這個在變，網頁不用每格重做工作複本 */
        /* 位置用「相對整張拼圖」的比例（千分之一）：捏合、平移時整張一起動，比例不變，不用重合成 */
        func rel(_ r: CGRect) -> String {
            guard scene.width > 0, scene.height > 0 else { return "" }
            let q = { (x: CGFloat) in Int((x * 1000).rounded()) }
            return "\(q((r.minX - scene.minX) / scene.width)),\(q((r.minY - scene.minY) / scene.height)),\(q(r.width / scene.width)),\(q(r.height / scene.height))"
        }
        let cellsSig = hybrid ? v.cells.map { c in "\(c.path)|\(c.cube ?? "")|\(glow ? "" : c.gcube ?? "")|\(rel(c.place))|\(rel(c.rect))" }.joined(separator: ";") : ""
        let key = wk + "|" + fk + (hybrid ? "|" + cellsSig : "")
        if key == spatialKey {
            if let s = v.spatial, s.scene != scene { v.spatial?.scene = scene }
            /* 內容、位置都沒變：上面格子沒變就不用重畫，照樣回報畫好。還在算光暈層的話，算好那一次會回報 */
            else if !v.spatialPending { v.reportSame() }
            return
        }
        /* 工作複本沒收到：先不算畫好，跟網頁要（12/24：以前只是等，網頁那次沒做出來就永遠等不到） */
        guard let wv = work, wv.key == wk else { v.spatialPending = true; needWork = true; spatialWhy = "等工作複本"; return }
        var compose: (() -> [UInt8]?)? = nil
        if hybrid {
            guard let c = v.workingComposer(web: wv.px, w: wv.w, h: wv.h, scene: scene, glow: glow) else {
                v.spatialPending = true
                /* 12/14 實機：照片還沒解好就放棄，畫面靜止時不會再有更新來叫它重算 → 整體柔光永遠出不來（原生跟沒套特效一模一樣）。
                   照片解好之前每 0.1 秒自己重試（最多 10 秒；期間來了新的更新就以新的為準） */
                spatialWhy = "等照片解好"
                retrySpatial(v)
                return
            }
            compose = c
        }
        spatialKey = key
        let kind = fx.filter { $0.value > 0 }.keys.sorted().joined(separator: ",") + "|\(glow)"; spatialKind = kind
        spatialAsk += 1; let ask = spatialAsk
        v.spatialPending = true; spatialWhy = "算光暈層"
        if v.spatial != nil { v.spatial?.scene = scene }
        _ = latestSpatial(key)
        opticsQueue.async { [weak self, weak v] in
            /* 合成模式：在這個背景執行緒做 GPU 合成並讀回（不卡主執行緒） */
            /* 拖動中排了好幾格：只算最新的那一格，舊的直接跳過 */
            guard let self = self, self.latestSpatial(nil) == key else { ABAICollageLayerView.timingLock.lock(); ABAICollageLayerView.composeSkips += 1; ABAICollageLayerView.timingLock.unlock(); return }
            var px = wv.px
            if let c = compose {
                ABAICollageLayerView.timingLock.lock(); ABAICollageLayerView.composes += 1; ABAICollageLayerView.timingLock.unlock()
                guard let r = c() else {   // 合成失敗：清掉鍵、自己再試
                    DispatchQueue.main.async { guard let v = v, self.spatialKey == key else { return }; self.spatialKey = ""; self.spatialWhy = "合成失敗"; self.retrySpatial(v) }
                    return
                }
                px = r
            }
            let layers = ABAIOptics.shared.sceneLayers(fx, working: px, wv.w, wv.h)
            let images: [(image: CIImage, strength: Float, mix: Bool)]? = layers?.compactMap { t in
                CIImage(mtlTexture: t.0, options: [.colorSpace: NSNull()]).map { (image: $0, strength: t.1, mix: t.2) }
            }
            DispatchQueue.main.async {
                guard let v = v else { return }
                /* 12/25：手指已經拖到下一格，但這一份比畫面上那份新 → 先放上去（還是算「沒畫好」，等最新那份）。以前直接丟掉，整段拖完才變 */
                if self.spatialKey != key {
                    guard self.spatialKind == kind, ask > self.spatialShown, v.spatialPending, v.series == nil, let im = images, im.count == layers?.count, !im.isEmpty else { return }
                    self.spatialShown = ask
                    v.spatial = .init(key: key, layers: im, scene: self.spatialScene, glow: glow); v.setNeedsDisplay(); return
                }
                self.spatialShown = ask
                /* 12/24：光暈層沒算出來 → 以前當成畫好，畫面沒有特效，同樣內容的下一次更新也永遠不會回報。改成自己再試（最多 10 秒） */
                guard let im = images, im.count == layers?.count, !im.isEmpty else { self.spatialKey = ""; self.spatialWhy = "光暈層沒算出來"; self.retrySpatial(v); return }
                self.spatialRetry = 0; self.spatialWhy = ""
                v.spatial = .init(key: key, layers: im, scene: self.spatialScene, glow: glow)   // 算的時候畫面可能又動了：用最新的範圍
                if v.series != nil { v.series = nil }   // 從「直接算在整張上」的特效換過來：新的光暈層好了才換掉，中間不會閃一格沒有特效
                v.spatialPending = false
                v.setNeedsDisplay()
            }
        }
    }

    // MARK: 12/21 第十二輪：原生直接接兩指捏合（簡易拼圖單一畫面模式）
    /* 以前：手指 → 網頁算鏡頭 → 過橋送原生 → 原生移照片，實機照片比手指晚 1～3 格（最多差 500 點）。
       現在：原生自己收觸控、用跟網頁完全一樣的公式算鏡頭（倍率＝起始倍率×兩指距離比、兩指中點對住同一點、平移夾在範圍內），
       同一格用合成器把畫好的照片移過去。網頁照樣收同樣的觸控、算出一樣的鏡頭、照常重畫變清楚；原生不等它。
       基準（倍率 1 時整張拼圖的位置）只在網頁「靜止」那一版校正；放手後等網頁靜止那一版到了才交回網頁的位置（兩邊算的一樣，不會跳） */
    struct Cam { let on: Bool; let rest: Bool; let k, tx, ty, cx, cy, w, h, maxK: CGFloat; var fit = false; var ov = 0; var pinch = true }
    private struct Gesture { var ids: [ObjectIdentifier]; let d0, k0, px, py: CGFloat }
    private var camCfg: Cam?
    private var restCam: Cam?
    private var scene0: CGRect?
    private var gesture: Gesture?
    private var gestureEnded = false
    /// 原生最後算的鏡頭（放手後等網頁靜止那一版「追到這裡」才交回）
    private var gLast: (k: CGFloat, tx: CGFloat, ty: CGFloat)?
    private var touchRec: TouchTap?
    private var touchPts: [ObjectIdentifier: CGPoint] = [:]
    private var touchOrder: [ObjectIdentifier] = []
    private var gStat: [String: Double] = [:]
    private func stat(_ k: String, _ v: Double = 1, max m: Bool = false) { gStat[k] = m ? Swift.max(gStat[k] ?? 0, v) : (gStat[k] ?? 0) + v }
    /// 關掉開關（除錯用）：defaults 的 abaiNativeGesture = false
    private var nativeGestureAllowed: Bool { (UserDefaults.standard.object(forKey: "abaiNativeGesture") as? Bool) ?? true }

    /// 只觀察觸控、永遠不「辨識成功」：不搶、不延後網頁的觸控（網頁照樣收到同樣的手指）
    final class TouchTap: UIGestureRecognizer, UIGestureRecognizerDelegate {
        var onTouches: ((_ phase: Int, _ touches: Set<UITouch>) -> Void)?
        var onReset: (() -> Void)?
        override func reset() { super.reset(); onReset?() }
        override init(target: Any?, action: Selector?) {
            super.init(target: target, action: action)
            cancelsTouchesInView = false; delaysTouchesBegan = false; delaysTouchesEnded = false; delegate = self
        }
        override func touchesBegan(_ t: Set<UITouch>, with e: UIEvent) { onTouches?(0, t) }
        override func touchesMoved(_ t: Set<UITouch>, with e: UIEvent) { onTouches?(1, t) }
        override func touchesEnded(_ t: Set<UITouch>, with e: UIEvent) { onTouches?(2, t); finishIfIdle(e) }
        override func touchesCancelled(_ t: Set<UITouch>, with e: UIEvent) { onTouches?(2, t); finishIfIdle(e) }
        private func finishIfIdle(_ e: UIEvent) {
            let live = (e.allTouches ?? []).filter { $0.phase != .ended && $0.phase != .cancelled }
            if live.isEmpty, state == .possible { state = .failed }
        }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith o: UIGestureRecognizer) -> Bool { true }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldBeRequiredToFailBy o: UIGestureRecognizer) -> Bool { false }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRequireFailureOf o: UIGestureRecognizer) -> Bool { false }
    }

    private func installTouch(on web: WKWebView) {
        guard touchRec == nil else { return }
        let r = TouchTap(target: nil, action: nil)
        r.onTouches = { [weak self, weak web] phase, touches in
            guard let self = self, let web = web else { return }
            for t in touches { self.touch(phase, id: ObjectIdentifier(t), at: t.location(in: web)) }
        }
        /* 全部手指離開（或系統取消）時清空記住的手指：殘留的手指會讓下一次「兩指」判斷錯 */
        r.onReset = { [weak self] in
            guard let self = self else { return }
            if self.gesture != nil { self.endGesture() }
            self.touchPts = [:]; self.touchFrom = [:]; self.touchOrder = []; if self.lift.active { self.lift.fingers([]) }
        }
        web.addGestureRecognizer(r); touchRec = r
    }

    /// 網頁每一版都帶鏡頭；靜止那一版拿來校正基準（倍率 1 時整張拼圖的位置），也拿來結束放手後的等待
    private func takeCam(_ c: Cam?, scene: CGRect?, view v: ABAICollageLayerView) {
        camCfg = c
        /* 網頁說這張不能原生接手勢了（不再是單一畫面、進動畫頁…）：手勢中就交回網頁 */
        if gesture != nil, !(c?.on ?? false) { abortGesture() }
        guard let c = c, let s = scene, s.width > 0, s.height > 0 else { return }
        /* 測試用：用基準＋網頁這一版的鏡頭推算整張拼圖位置，跟網頁量到的比（公式對不對） */
        /* 只在靜止那一版比：手勢中網頁的鏡頭數值比畫面（CSS）早一格更新，那時量到的位置本來就還是上一格的（fd98ec0f 誤報 50～650 點） */
        if c.rest, let s0 = scene0 { let p = Self.forward(s0, k: c.k, tx: c.tx, ty: c.ty, cam: c)
            stat("modelErr", Double(Swift.max(abs(p.minX - s.minX), abs(p.minY - s.minY), abs(p.width - s.width), abs(p.height - s.height))), max: true) }
        guard c.rest else { return }
        restCam = c
        scene0 = CGRect(x: c.cx + (s.minX - c.cx - c.tx) / c.k, y: c.cy + (s.minY - c.cy - c.ty) / c.k, width: s.width / c.k, height: s.height / c.k)
        /* 放手後網頁靜止的這一版到了：交回網頁的位置（記兩邊差多少，應該 ≈ 0） */
        if gesture == nil, let g = v.gestureScene, let f = gLast, abs(c.k - f.k) < 0.002, abs(c.tx - f.tx) < 1, abs(c.ty - f.ty) < 1 {
            stat("endDiff", Double(Swift.max(abs(g.minX - s.minX), abs(g.minY - s.minY), abs(g.width - s.width))), max: true)
            v.gestureScene = nil; gestureEnded = false; stat("handBack")
        }
    }
    static func forward(_ s0: CGRect, k: CGFloat, tx: CGFloat, ty: CGFloat, cam c: Cam) -> CGRect {
        CGRect(x: c.cx + tx + k * (s0.minX - c.cx), y: c.cy + ty + k * (s0.minY - c.cy), width: k * s0.width, height: k * s0.height)
    }

    private func touch(_ phase: Int, id: ObjectIdentifier, at p: CGPoint) {
        switch phase {
        case 0:
            touchPts[id] = p; touchFrom[id] = p; touchOrder.append(id)
            if lift.active { lift.fingers(touchOrder.compactMap { touchPts[$0] }); return }   // 這幾根手指是在動選中的物件
            if gesture != nil { abortGesture(); return }
            if touchOrder.count == 2 { startGesture() }
        case 1:
            guard touchPts[id] != nil else { return }
            touchPts[id] = p
            if lift.active { lift.move(touchOrder.compactMap { touchPts[$0] }); return }
            moveGesture()
        default:
            touchPts[id] = nil; touchFrom[id] = nil; touchOrder.removeAll { $0 == id }
            if lift.active { lift.fingers(touchOrder.compactMap { touchPts[$0] }); return }
            if let g = gesture, g.ids.contains(id) { endGesture() }
        }
    }
    // MARK: 一張圖模式的手勢（第十四輪）
    private var fitOn = false, fitHave = false, fitWhy = ""
    private var fitFrom: (k: CGFloat, tx: CGFloat, ty: CGFloat) = (1, 0, 0)
    private var camNow: (k: CGFloat, tx: CGFloat, ty: CGFloat) = (1, 0, 0)
    private var lastMid: CGPoint = .zero
    private var spring: CADisplayLink?
    private var springFinish: (() -> Void)?
    private var awaitJS: (k: CGFloat, tx: CGFloat, ty: CGFloat, until: CFTimeInterval)?
    private final class LinkProxy { let f: (CADisplayLink) -> Void; init(_ f: @escaping (CADisplayLink) -> Void) { self.f = f }; @objc func tick(_ l: CADisplayLink) { f(l) } }
    static func camAffine(_ k: CGFloat, _ tx: CGFloat, _ ty: CGFloat, _ c: Cam) -> CGAffineTransform {
        CGAffineTransform(a: k, b: 0, c: 0, d: k, tx: c.cx + tx - k * c.cx, ty: c.cy + ty - k * c.cy)
    }
    static func mapCell(_ c: ABAICollageLayerView.Cell, _ t: CGAffineTransform, _ s: CGFloat) -> ABAICollageLayerView.Cell {
        var m = ABAICollageLayerView.Cell(path: c.path, rect: c.rect.applying(t), place: c.place.applying(t), cube: c.cube, gcube: c.gcube, optics: c.optics,
            seam: c.seam.map { x in .init(g: x.g, box: x.box.applying(t), left: x.left * s, top: x.top * s, right: x.right * s, bottom: x.bottom * s) })
        m.dim = c.dim; m.part = c.part; return m
    }
    /// 原生剛把鏡頭交給網頁：網頁還沒套上那一版之前，送來的舊鏡頭不拿（最多等 1 秒）
    private func jsAgrees(_ c: Cam) -> Bool {
        guard let w = awaitJS else { return true }
        if (abs(c.k - w.k) < 0.002 && abs(c.tx - w.tx) < 0.75 && abs(c.ty - w.ty) < 0.75) || CACurrentMediaTime() > w.until { awaitJS = nil; return true }
        stat("jsWait"); return false
    }
    private func leaveFit(_ v: ABAICollageLayerView) {
        fitOn = false; fitHave = false; spring?.invalidate(); spring = nil; awaitJS = nil; gesture = nil
        if let s = slide { stopSlide(); slideDone(s.id, "leaveFit") }
        v.camT = nil; v.screenClip = nil; v.resetCompositor()
        CATransaction.begin(); CATransaction.setDisableActions(true); v.overlayLayer.isHidden = true; CATransaction.commit()
    }
    /* 12/21 第十八輪：放大後靜止時網頁量到的位置（排版只能到 1/64 點）換回 1 倍，每次都差一點點，照片邊就可能換一個像素、放大後看得出來。
       整張拼圖的範圍差不到 0.08 點＝同一個版面：把這一版對回原本那一版的範圍，每一格再跟原本比，差不到 0.02 點就沿用原本的數字（完全不重畫） */
    static func holdAffine(from s: CGRect?, to o: CGRect?) -> CGAffineTransform? {
        guard let s = s, let o = o, s.width > 0, s.height > 0, o.width > 0, o.height > 0,
              abs(s.minX - o.minX) < 0.08, abs(s.minY - o.minY) < 0.08, abs(s.width - o.width) < 0.08, abs(s.height - o.height) < 0.08 else { return nil }
        let a = o.width / s.width, d = o.height / s.height
        return CGAffineTransform(a: a, b: 0, c: 0, d: d, tx: o.minX - a * s.minX, ty: o.minY - d * s.minY)
    }
    static func near(_ a: CGRect, _ b: CGRect) -> Bool {
        abs(a.minX - b.minX) < 0.02 && abs(a.minY - b.minY) < 0.02 && abs(a.width - b.width) < 0.02 && abs(a.height - b.height) < 0.02
    }
    static func holdCells(_ now: [ABAICollageLayerView.Cell], _ old: [ABAICollageLayerView.Cell]) -> [ABAICollageLayerView.Cell] {
        now.enumerated().map { i, n in
            guard i < old.count, old[i].path == n.path, near(old[i].rect, n.rect), near(old[i].place, n.place) else { return n }
            var seam = n.seam
            if let a = n.seam, let b = old[i].seam, a.g == b.g, near(a.box, b.box), abs(a.left - b.left) < 0.02, abs(a.top - b.top) < 0.02, abs(a.right - b.right) < 0.02, abs(a.bottom - b.bottom) < 0.02 { seam = b }
            var m = ABAICollageLayerView.Cell(path: n.path, rect: old[i].rect, place: old[i].place, cube: n.cube, gcube: n.gcube, optics: n.optics, seam: seam)
            m.dim = n.dim; m.part = n.part; return m
        }
    }
    /// 網頁那層照 1 倍畫好的圖（PNG 檔）。rect＝送出那一刻畫布在螢幕上的位置，配同一刻的鏡頭換回 1 倍
    @objc func overlay(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), let gen = call.getInt("gen") else { call.reject("缺參數"); return }
        let k = CGFloat(call.getDouble("k") ?? 1), tx = CGFloat(call.getDouble("tx") ?? 0), ty = CGFloat(call.getDouble("ty") ?? 0)
        let cx = CGFloat(call.getDouble("cx") ?? 0), cy = CGFloat(call.getDouble("cy") ?? 0)
        let r = CGRect(x: call.getDouble("l") ?? 0, y: call.getDouble("t") ?? 0, width: call.getDouble("w") ?? 0, height: call.getDouble("h") ?? 0)
        let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
        DispatchQueue.global(qos: .userInitiated).async {
            /* 背景先解碼成點陣（主執行緒放上去時不用再解） */
            var cg: CGImage? = nil
            if let src = CGImageSourceCreateWithURL(url as CFURL, nil) {
                cg = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
            }
            try? FileManager.default.removeItem(at: url)
            let c = Cam(on: true, rest: true, k: k, tx: tx, ty: ty, cx: cx, cy: cy, w: 1, h: 1, maxK: 6)
            let fitR = k > 0 ? r.applying(Self.camAffine(k, tx, ty, c).inverted()) : r
            let small = cg.flatMap { ABAICollageLayerView.screenSized($0, fitR) }
            DispatchQueue.main.async {
                guard let v = self.view, let img = cg, k > 0, r.width > 0 else { call.resolve(["ok": false]); return }
                if self.gesture != nil || self.spring != nil || self.slide?.begin != nil { call.resolve(["ok": false, "busy": true]); return }   // 手勢中、過場中不換（換了位置會跳）
                CATransaction.begin(); CATransaction.setDisableActions(true)
                if v.overlayLayer.superlayer !== v.layer { v.layer.addSublayer(v.overlayLayer) }
                self.lift.detach()
                v.setOverlayImages(img, small); v.overlayLayer.frame = ABAICollageLayerView.onPixels(fitR); v.overlayHome = fitR
                v.placeOverlay(v.shownCanvas)
                CATransaction.commit()
                v.overlayGen = gen; self.stat("overlayIn")
                call.resolve(["ok": true])
            }
        }
    }
    // MARK: 切換比例、排版的變形過渡（12/28，見 ABAICollageMorph）
    private let morphing = ABAICollageMorph()
    /// 比例動畫用的照片：第一次開始時手上的那幾格（連按時底下的新版面還沒到，沿用這份）
    private var ratioCells: [ABAICollageLayerView.Cell] = []
    /// do＝hold（蓋住，畫面看起來沒變）／go（比例的動畫：開始動就回覆）／drop（收掉；after＝等動畫走完再收）／stat
    @objc func morph(_ call: CAPPluginCall) {
        func box(_ k: String) -> CGRect { let a = (call.getArray(k) ?? []).compactMap { ($0 as? NSNumber)?.doubleValue }; return a.count == 4 ? CGRect(x: a[0], y: a[1], width: a[2], height: a[3]) : .zero }
        let what = call.getString("do") ?? "", id = call.getInt("id") ?? 0, stage = box("stage"), rect = box("rect")
        let whole = call.getBool("whole") ?? false
        DispatchQueue.main.async {
            switch what {
            case "hold":
                guard let web = self.bridge?.webView else { call.resolve(["ok": false]); return }
                let at = CGPoint(x: web.frame.minX, y: web.frame.minY), s = stage.offsetBy(dx: at.x, dy: at.y)
                if whole { call.resolve(["ok": self.morphing.holdWhole(id: id, stage: s, web: web)]); return }
                guard let v = self.view, v.lastDrawReady else { call.resolve(["ok": false]); return }
                let mid = CGPoint(x: stage.midX, y: stage.midY), c = v.backs.last { $0.rect.contains(mid) }?.color
                let color = c.map { UIColor(red: $0.red, green: $0.green, blue: $0.blue, alpha: 1) } ?? .black
                call.resolve(["ok": self.morphing.hold(id: id, stage: s, rect: rect.offsetBy(dx: at.x, dy: at.y), color: color, picture: v, web: web)])
            case "go":
                guard let web = self.bridge?.webView, let v = self.view, let plan = ABAICollageRatio.Plan(call.options ?? [:]) else { call.resolve(["ok": false, "why": "資料不對"]); return }
                let at = CGPoint(x: web.frame.minX, y: web.frame.minY), s = stage.offsetBy(dx: at.x, dy: at.y), again = self.morphing.riding
                if !again { guard v.lastDrawReady else { call.resolve(["ok": false, "why": "原生畫面還沒好"]); return }; self.ratioCells = v.cells }
                let asks = plan.plates.map { p in ABAICollageLayerView.RatioAsk(photo: p.photo, part: p.part, was: again ? nil : p.was.offsetBy(dx: stage.minX, dy: stage.minY), place: p.place.offsetBy(dx: stage.minX, dy: stage.minY), crop: p.crop, more: plan.more) }
                let t0 = CACurrentMediaTime()
                let mid = CGPoint(x: stage.midX, y: stage.midY), c = v.backs.last { $0.rect.contains(mid) }?.color
                let color = c.map { UIColor(red: $0.red, green: $0.green, blue: $0.blue, alpha: 1) } ?? .black
                v.ratioPlates(asks, cells: self.ratioCells) { [weak self] plates, why in
                    guard let self = self else { return }
                    guard let plates = plates else { call.resolve(["ok": false, "why": why]); return }
                    plan.loadSheet { sheet in
                        guard sheet != nil || !plan.needsSheet else { call.resolve(["ok": false, "why": "圖案的圖讀不到"]); return }
                        let left = self.morphing.go(id: id, stage: s, color: color, plan: plan, plates: plates, sheet: sheet, web: web)
                        call.resolve(["ok": left > 0, "ms": left * 1000, "prep": (CACurrentMediaTime() - t0) * 1000])
                    }
                }
            case "drop":
                guard id == 0 || id == self.morphing.id else { call.resolve(); return }
                let left = call.getBool("after") ?? false ? self.morphing.left : 0
                if left <= 0 { self.morphing.drop(); call.resolve(); return }
                DispatchQueue.main.asyncAfter(deadline: .now() + left) { if id == 0 || id == self.morphing.id { self.morphing.drop() }; call.resolve() }
            default: let o = self.morphing.stat(); if call.getBool("reset") ?? false { self.morphing.resetStat() }; call.resolve(o)
            }
        }
    }
    // MARK: 選中的物件自己一個圖層（12/28）
    private var touchFrom: [ObjectIdentifier: CGPoint] = [:]
    private lazy var snapTap = UIImpactFeedbackGenerator(style: .light)
    private lazy var lift: ABAIObjectLift = {
        let l = ABAIObjectLift()
        l.zoom = { [weak self] in self?.view?.camT?.a ?? 1 }
        l.onSnap = { [weak self] in self?.snapTap.impactOccurred(intensity: 0.7); self?.snapTap.prepare() }   // 跟網頁那一下 snap 同一個力道
        l.onRedraw = { [weak self] k, grown, rot in guard let self = self else { return }; var d: [String: Any] = ["id": self.lift.cfg.id, "k": k, "grown": grown, "rot": rot]; if let s = self.lift.stretch { d["stretch"] = s }; self.notifyListeners("liftRedraw", data: d) }
        l.onEnd = { [weak self] mode, cx, cy, k, rot in
            guard let self = self else { return }
            self.stat("lift_" + mode); self.notifyListeners("lift", data: ["id": self.lift.cfg.id, "gen": self.view?.overlayGen ?? 0, "mode": mode, "cx": cx, "cy": cy, "k": k, "rot": rot, "w": self.lift.cfg.w, "h": self.lift.cfg.h])
        }
        return l
    }()
    private static func picture(_ path: String?) -> CGImage? {
        guard let path = path, !path.isEmpty else { return nil }
        let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
        defer { try? FileManager.default.removeItem(at: url) }
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
    }
    /// 收下三層。below／object／above 是圖檔（沒給＝沿用手上那張；above 給空字串＝上面沒有東西）；big＝只補放大用的清楚版
    @objc func lift(_ call: CAPPluginCall) {
        let gen = call.getInt("gen") ?? 0, id = call.getString("id") ?? "", o = call.options ?? [:]
        func num(_ k: String, _ d: Double = 0) -> Double { (o[k] as? NSNumber)?.doubleValue ?? d }
        func list(_ v: Any?) -> [Double] { (v as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } ?? [] }
        func box(_ k: String) -> CGRect? { let v = list(o[k]); return v.count == 4 ? CGRect(x: v[0], y: v[1], width: v[2], height: v[3]) : nil }
        let below = call.getString("below"), object = call.getString("object"), above = call.getString("above"), big = call.getString("big")
        let objectAt = box("objectAt"), bigAt = box("bigAt"), page = box("page"), cam = list(o["cam"])
        var c = ABAIObjectLift.Config()
        c.id = id; c.cw = num("cw", 1); c.ch = num("ch", 1); c.cx = num("cx"); c.cy = num("cy"); c.w = num("w", 1); c.h = num("h", 1); c.rot = num("rot")
        let ink = list(o["ink"]); if ink.count == 4 { c.ink = ink }
        let n = o["lines"] as? [String: Any] ?? [:]
        c.lines = .init(cw: c.cw, ch: c.ch, xs: list(n["xs"]), ys: list(n["ys"]), seamXs: list(n["seamXs"]), seamYs: list(n["seamYs"]), midXs: list(n["midXs"]), midYs: list(n["midYs"]))
        c.mates = (o["mates"] as? [Any])?.map { list($0) } ?? []
        c.snap = call.getBool("snap") ?? true; c.kMin = num("kMin", 0.15); c.kMax = num("kMax", 8); c.redraw = call.getBool("redraw") ?? false
        if let path = call.getString("live") {   // 縮放途中重畫好的那張
            let at = box("liveAt"), k = num("liveK"), rot = num("liveRot"), stretch = (o["liveStretch"] as? [String: Any])?.compactMapValues { ($0 as? NSNumber)?.doubleValue }
            DispatchQueue.global(qos: .userInteractive).async { let img = Self.picture(path); DispatchQueue.main.async { self.lift.redrawn(img.flatMap { i in at.map { .init(image: i, at: $0) } }, k: k, rot: rot, id: id, stretch: stretch); call.resolve(["ok": img != nil]) } }
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let imgBelow = Self.picture(below), imgObject = Self.picture(object), imgAbove = Self.picture(above), imgBig = Self.picture(big)
            var home: CGRect? = nil, small: CGImage? = nil
            if let r = page, cam.count == 5, cam[0] > 0 {
                let m = Cam(on: true, rest: true, k: cam[0], tx: cam[1], ty: cam[2], cx: cam[3], cy: cam[4], w: 1, h: 1, maxK: 6)
                let q = r.applying(Self.camAffine(m.k, m.tx, m.ty, m).inverted()); home = q
                small = imgBelow.flatMap { ABAICollageLayerView.screenSized($0, q) }
            }
            DispatchQueue.main.async {
                func no(_ why: String) { self.stat("liftNo_" + why); call.resolve(["ok": false, "why": why]) }
                guard let v = self.view else { no("view"); return }
                if let b = imgBig, let at = bigAt { if !self.lift.active { self.lift.sharpen(.init(image: b, at: at), id: id) }; call.resolve(["ok": self.lift.cfg.id == id]); return }
                guard !self.lift.active, self.gesture == nil, self.spring == nil, self.slide == nil else { no("busy"); return }
                if below != nil && imgBelow == nil || object != nil && (imgObject == nil || objectAt == nil) || !(above ?? "").isEmpty && imgAbove == nil { no("file"); return }
                if below == nil && !self.lift.attached || object == nil && self.lift.cfg.id != id { no("missing"); return }
                CATransaction.begin(); CATransaction.setDisableActions(true)
                if v.overlayLayer.superlayer !== v.layer { v.layer.addSublayer(v.overlayLayer) }
                if let img = imgBelow, let q = home { v.setOverlayImages(img, small); v.overlayLayer.frame = ABAICollageLayerView.onPixels(q); v.overlayHome = q; v.placeOverlay(v.shownCanvas) }
                self.lift.attach(to: v.overlayLayer); v.onOverlayPlaced = { [weak self] in self?.lift.layout() }
                self.lift.update(c, object: imgObject.flatMap { p in objectAt.map { .init(image: p, at: $0) } }, above: above == nil ? .none : .some(imgAbove))
                CATransaction.commit()
                v.overlayGen = gen; self.stat("liftIn"); self.snapTap.prepare()
                call.resolve(["ok": true])
            }
        }
    }
    /// 網頁確認：現在按著的手指是在動選中的物件
    @objc func liftGrab(_ call: CAPPluginCall) {
        let gen = call.getInt("gen") ?? 0, id = call.getString("id") ?? "", grip = ABAIObjectGesture.grip(call.getObject("grip"))
        DispatchQueue.main.async {
            guard let v = self.view, self.lift.cfg.id == id, v.overlayGen == gen, !v.overlayLayer.isHidden, !self.lift.active, self.gesture == nil, self.spring == nil, self.slide == nil else { self.stat("grabNo"); call.resolve(["ok": false]); return }
            let ids = self.touchOrder.filter { self.touchPts[$0] != nil }
            let ok = self.lift.grab(grip: grip, starts: ids.map { self.touchFrom[$0] ?? self.touchPts[$0]! }, now: ids.map { self.touchPts[$0]! })
            self.stat(ok ? "grab" : "grabLate"); call.resolve(["ok": ok])
        }
    }
    /// 按著不動變成「長按互換照片」：手指接下來拖的是縮圖，不是這個物件 → 停在現在的位置
    @objc func liftDrop(_ call: CAPPluginCall) { DispatchQueue.main.async { self.lift.cancel(); call.resolve() } }
    /// 專業測試：讓按著的手指在原生這邊照螢幕更新率走一段（from／to＝[x,y] 或 [x1,y1,x2,y2]），回報每一格的時間與誤差
    @objc func liftDrive(_ call: CAPPluginCall) {
        func pts(_ k: String) -> [CGPoint] { let v = (call.options?[k] as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } ?? []; return stride(from: 0, to: v.count - 1, by: 2).map { CGPoint(x: v[$0], y: v[$0 + 1]) } }
        let a = pts("from"), b = pts("to"), ms = call.getDouble("ms") ?? 800
        DispatchQueue.main.async {
            guard self.lift.active, !a.isEmpty, a.count == b.count else { call.resolve(["ok": false, "why": self.lift.active ? "點數不對" : "沒有接手"]); return }
            self.lift.drive = .init(from: a, to: b, ms: ms, done: { r in
                for (i, k) in self.touchOrder.enumerated() where i < b.count { self.touchPts[k] = b[i] }
                var q = r; if q["ok"] == nil { q["ok"] = true }; call.resolve(q)
            })
        }
    }
    @objc func liftStat(_ call: CAPPluginCall) {
        DispatchQueue.main.async { var r = self.lift.stat; r["gen"] = self.view?.overlayGen ?? 0; r["shown"] = self.view.map { !$0.overlayLayer.isHidden } ?? false; call.resolve(r) }
    }
    /* 12/21 第十八輪（使用者：創意拼圖正常縮放，上方遮罩、圖案時不時閃一下）。以前每次捏合開始和結束都換一次手：
       網頁那層和原生這張有 1～3 格同時在畫面上，半透明的遮罩、陰影疊兩次＝閃一下。
       現在停著的時候一直由原生這張顯示，整段縮放都不換手；只有內容在編輯時才換回網頁，而且兩邊在同一格換：
       網頁把畫布的顯示／隱藏跟 <meta theme-color> 一起改，WebKit 會把主題色放在同一次畫面更新裡交給 App
       （WebPageProxy::didCommitMainFrameData，跟套用網頁圖層在主執行緒的同一輪），這裡收到就併進同一次送出一起切換原生這張。
       overlayShow 是保險：主題色那條路 0.1 秒內沒到才照它切 */
    private var ovWant = false, ovSeq = 0
    private var themeObs: NSKeyValueObservation?
    /// 主題色代碼：#010203＝原生這張顯示；其他＝網頁那層顯示
    private static func themeSaysNative(_ c: UIColor?, _ blue: Int = 3) -> Bool {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard let c = c, c.getRed(&r, green: &g, blue: &b, alpha: &a) else { return false }
        return Int((r * 255).rounded()) == 1 && Int((g * 255).rounded()) == 2 && Int((b * 255).rounded()) == blue
    }
    private func watchTheme(_ web: WKWebView) {
        guard themeObs == nil else { return }
        themeObs = web.observe(\.themeColor, options: [.new]) { [weak self] w, _ in
            guard let self = self else { return }
            let c = w.themeColor; self.setOverlay(Self.themeSaysNative(c), "ovTheme")
            let on = Self.themeSaysNative(c, 4); if let v = self.view, v.veiled != on { v.setVeil(on); self.stat(v.veiled ? "veilOn" : "veilOff") }
        }
    }
    private func setOverlay(_ on: Bool, _ why: String) {
        guard let v = view else { return }
        let show = on && v.overlayLayer.contents != nil
        guard v.overlayLayer.isHidden == show else { return }
        /* 12/22 真螢幕錄影：拖圖案、放手時上層物件有一格整個不見（使用者說的「遮罩、圖案時不時閃一下」）。
           WebKit 收到一次畫面更新時先通知主題色（didCommitMainFrameData），接著才更新網頁的圖層。這裡要是自己開交易，
           它就是最外層的，commit 當下就送去上屏，網頁那層晚一步才到 → 中間空一格。
           所以不自己開交易：改動併進這一輪主執行緒的交易，跟網頁的圖層同一次送出（這一層的隱含動畫已經用 actions 關掉） */
        if show, v.overlayLayer.superlayer !== v.layer { v.layer.addSublayer(v.overlayLayer) }
        if !show { lift.cancel() }
        v.overlayLayer.isHidden = !show
        v.placeOverlay(v.shownCanvas)
        stat(why)
        if slide != nil { if show { runSlide() } else { finishSlide("overlayGone") } }   // 上層圖跟照片都在同一層了 → 過場從這一格開始
        /* 原生正在縮放、網頁卻說內容變了（例如拖著物件時第二根手指才放上來）：這張已經是舊的，收手還給網頁 */
        if !show, fitOn, (camCfg?.ov ?? 0) != 0 {
            if gesture != nil { cancelFit("overlayGone") } else if spring != nil { springFinish?() }   // 正在彈回：直接到定位、交回網頁
        }
    }
    @objc func overlayShow(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false, seq = call.getInt("seq") ?? 0
        DispatchQueue.main.async {
            self.ovWant = on; self.ovSeq = seq
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
                guard let self = self, self.ovSeq == seq else { return }
                self.setOverlay(self.ovWant, "ovFallback")
            }
            call.resolve()
        }
    }
    // MARK: 進出動畫頁的過場（12/22）
    /* 使用者：進出動畫頁時，預覽畫面每個物件會錯位、時機不同。以前這 0.42 秒是兩個系統各自動：
       網頁那層（遮罩、圖案、文字）跑網頁的動畫、照片由原生每格重畫；網頁正忙著換面板，動畫晚開始、照片先走，每個東西就對不上。
       現在整張拼圖（照片＋上層圖）在同一個圖層裡，過場只動這一個圖層（跟兩指縮放同一套）→ 任何一格都不可能錯開。
       上層圖還沒換成原生顯示之前先停在起點，換好的那一格才開始動 */
    struct Slide { let id: Int; var from: CGRect; let dur: CFTimeInterval; let x1, y1, x2, y2: Double; var now = false; var begin: CFTimeInterval? = nil
        /// cubic-bezier：解 x(u)=t 再取 y(u)（跟網頁原本的過場同一條曲線）
        func ease(_ t: Double) -> Double {
            if t <= 0 { return 0 }; if t >= 1 { return 1 }
            var u = t
            for _ in 0..<8 {
                let x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u - t
                let dx = 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2)
                if abs(dx) < 1e-6 { break }
                u = min(1, max(0, u - x / dx))
            }
            return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u
        }
    }
    private var slide: Slide?
    /// 過場這一刻，整張拼圖在螢幕上的範圍
    private func slideRect(_ s: Slide, _ to: CGRect) -> CGRect {
        guard let b = s.begin else { return s.from }
        return ABAICollageLayerView.lerp(s.from, to, s.ease((CACurrentMediaTime() - b) / s.dur))
    }
    private func slideCam(_ v: ABAICollageLayerView) -> CGAffineTransform? {
        guard let s = slide, let to = v.sceneRect, to.width > 0, to.height > 0 else { return v.camT }
        if let b = s.begin { v.slideRun = .init(from: s.from, to: to, begin: b, dur: s.dur, ease: s.ease) }
        let r = slideRect(s, to), a = r.width / to.width, d = r.height / to.height
        return CGAffineTransform(a: a, b: 0, c: 0, d: d, tx: r.minX - a * to.minX, ty: r.minY - d * to.minY)
    }
    private func takeSlide(_ m: Slide, _ v: ABAICollageLayerView) {
        var s = m
        /* 上一段還沒跑完又切頁：從螢幕上現在的位置接著走 */
        if let old = slide, let r = v.sceneRect {
            /* 專業測試：接手的那一刻，螢幕上真正的位置跟新的起點差幾點（要是 0 才沒有瞬移） */
            if old.begin != nil, let f = v.shownCanvas, let p = v.layer.presentation() {
                let c = CGPoint(x: v.bounds.midX, y: v.bounds.midY), a = p.affineTransform(), at = slideRect(old, r)
                stat("slideTurn"); stat("slideJump", Double(Swift.max(abs(c.x + (f.minX - c.x) * a.a + a.tx - at.minX), abs(c.y + (f.minY - c.y) * a.d + a.ty - at.minY))), max: true)
            }
            s.from = slideRect(old, r); s.begin = nil; stopSlide(); slideDone(old.id, "next") }
        gesture = nil; spring?.invalidate(); spring = nil; springFinish = nil; awaitJS = nil
        v.hideCover(); v.coverNext = false; v.onSwapped?(); v.onSwapped = nil
        slide = s; stat("slides")
        if s.now || !v.overlayLayer.isHidden && v.overlayLayer.contents != nil { DispatchQueue.main.async { [weak self] in self?.runSlide() } }
        /* 上層圖一直沒來（不該發生）：1 秒後直接到定位，畫面不會卡在起點 */
        let id = s.id
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in if let w = self?.slide, w.id == id, w.begin == nil { self?.finishSlide("timeout") } }
    }
    /// 過場全程留著原本那張，到定位才換（移動中換畫面會有一格對不上）
    private func slideHolds(_ v: ABAICollageLayerView) -> Bool { slide != nil && v.shownCanvas != nil }
    private func runSlide() {
        guard var s = slide, s.begin == nil, let v = view else { return }
        s.begin = CACurrentMediaTime(); slide = s
        v.camT = slideCam(v)
        v.applyCompositor(from: v.shownCanvas, to: v.shownCanvas)
        if v.slideRun != nil { stat("slideRuns") }
        let id = s.id
        notifyListeners("slideBegin", data: ["id": id, "at": Date().timeIntervalSince1970 * 1000])   // 真的開始滑了：網頁上要跟著走的按鈕這一刻才動
        /* 專業測試：走到一半時，系統動畫算出來的位置跟該在的位置差幾點 */
        DispatchQueue.main.asyncAfter(deadline: .now() + s.dur / 2) { [weak self] in
            guard let self = self, let w = self.slide, w.id == id, let v = self.view, let to = v.sceneRect, let f = v.shownCanvas, let p = v.layer.presentation() else { return }
            let c = CGPoint(x: v.bounds.midX, y: v.bounds.midY), a = p.affineTransform(), want = self.slideRect(w, to)
            let x = c.x + (f.minX - c.x) * a.a + a.tx, y = c.y + (f.minY - c.y) * a.d + a.ty
            self.stat("slideMidOff", Double(Swift.max(abs(x - want.minX), abs(y - want.minY))), max: true); self.stat("slideMid")
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + s.dur) { [weak self] in if self?.slide?.id == id { self?.finishSlide("") } }
    }
    private func stopSlide() { slide = nil; view?.slideRun = nil; view?.holdDraw = false }
    /// 到定位（或中途要交回）：整張停在新版面的位置
    private func finishSlide(_ why: String) {
        guard let s = slide else { return }
        if let b = s.begin { stat("slideLateMs", Swift.max(0, (CACurrentMediaTime() - b - s.dur) * 1000), max: true) }   // 收尾晚了多久（這段時間畫面已經停在定位，不影響看到的）
        let landing = why.isEmpty && view?.holdDraw == true
        slide = nil; view?.slideRun = nil
        if let v = view, fitOn, let c = camCfg {
            camNow = (c.k, c.tx, c.ty); v.camT = Self.camAffine(c.k, c.tx, c.ty, c)
            v.applyCompositor(from: v.shownCanvas, to: v.shownCanvas)
        }
        guard landing, let v = view else { view?.holdDraw = false; slideDone(s.id, why); return }
        /* 蓋著截圖換好底下的畫面，才告訴網頁「到定位了」；最多等 0.5 秒 */
        let id = s.id; var told = false
        let tell = { [weak self] in guard !told else { return }; told = true; self?.slideDone(id, why) }
        v.onSwapped = tell; v.coverNext = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak v] in if !told { v?.coverNext = false; v?.onSwapped = nil; v?.hideCover(); tell() } }
        v.holdDraw = false
    }
    private func slideDone(_ id: Int, _ why: String) { notifyListeners("slideEnd", data: ["id": id, "why": why]) }
    /// 這次兩指不是縮放整張（網頁在調選中的東西）：回到手指放上來之前的樣子
    private func cancelFit(_ why: String) {
        guard fitOn, gesture != nil else { return }
        gesture = nil; spring?.invalidate(); spring = nil; springFinish = nil
        setCam(fitFrom.k, fitFrom.tx, fitFrom.ty); stat("cancel"); fitResult(false, why)
    }
    @objc func fitCancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.finishSlide("cancel"); self.cancelFit("notScene"); call.resolve() }
    }
    static func rubberK(_ raw: CGFloat, _ m: CGFloat) -> CGFloat { raw < 1 ? 1 - (1 - raw) * 0.35 : raw > m ? m + (raw - m) * 0.25 : raw }
    static func rubber(_ v: CGFloat, _ l: CGFloat) -> CGFloat { v > l ? l + (v - l) * 0.35 : v < -l ? -l + (v + l) * 0.35 : v }
    private func setCam(_ k: CGFloat, _ tx: CGFloat, _ ty: CGFloat) {
        camNow = (k, tx, ty)
        guard let v = view, let c = camCfg else { return }
        v.hideCover()   // 手指已經在縮放：不能蓋著舊截圖
        v.camT = Self.camAffine(k, tx, ty, c)
        v.applyCompositor(from: v.shownCanvas, to: v.shownCanvas)
        stat("minK", Double(10 - k), max: true)
    }
    private func startFit() {
        guard slide == nil, nativeGestureAllowed, let c = camCfg, c.on, c.fit, let v = view, v.anim == nil, fitHave,
              touchOrder.count == 2, let a = touchPts[touchOrder[0]], let b = touchPts[touchOrder[1]] else { stat("notStarted"); fitResult(false, "notStarted"); return }
        let stage = CGRect(x: c.cx - c.w / 2, y: c.cy - c.h / 2, width: c.w, height: c.h)
        guard stage.contains(a), stage.contains(b) else { stat("outside"); fitResult(false, "outside"); return }
        /* 選中照片、圖案、物件時，兩指是在調那一個（網頁處理），整張拼圖不能跟著縮放 */
        guard c.pinch else { stat("selected"); fitResult(false, "selected"); return }
        /* 創意拼圖要有跟網頁現在這一版一致的那層圖、而且正顯示著才接（網頁也照同一個條件決定自己不接） */
        if c.ov != 0 { guard v.overlayGen == c.ov, v.overlayLayer.contents != nil, !v.overlayLayer.isHidden else { stat("overlayStale"); fitResult(false, "overlayStale ov=\(c.ov) gen=\(v.overlayGen) img=\(v.overlayLayer.contents != nil) show=\(!v.overlayLayer.isHidden)"); return }
            stat("overlayShown") }
        spring?.invalidate(); spring = nil; awaitJS = nil
        let (k0, tx0, ty0) = camNow
        fitFrom = camNow
        let mx = (a.x + b.x) / 2 - c.cx, my = (a.y + b.y) / 2 - c.cy
        lastMid = CGPoint(x: mx, y: my)
        gesture = Gesture(ids: [touchOrder[0], touchOrder[1]], d0: Swift.max(1, hypot(a.x - b.x, a.y - b.y)), k0: k0, px: (mx - tx0) / k0, py: (my - ty0) / k0)
        stat("starts"); fitResult(true, "")
    }
    /// 告訴網頁這一次兩指有沒有接到：網頁照這個決定藏不藏自己那層（沒接到就立刻由網頁接手，不會白白藏著）
    private func fitResult(_ ok: Bool, _ why: String) { notifyListeners("fit", data: ["ok": ok, "why": why]) }
    private func moveFit() {
        guard let g = gesture, let c = camCfg, let a = touchPts[g.ids[0]], let b = touchPts[g.ids[1]] else { return }
        let k = Self.rubberK(g.k0 * Swift.max(1, hypot(a.x - b.x, a.y - b.y)) / g.d0, c.maxK)
        let mx = (a.x + b.x) / 2 - c.cx, my = (a.y + b.y) / 2 - c.cy
        lastMid = CGPoint(x: mx, y: my)
        let lx = Swift.max(0, (Swift.max(k, 1) - 1) * c.w / 2), ly = Swift.max(0, (Swift.max(k, 1) - 1) * c.h / 2)
        setCam(k, Self.rubber(mx - g.px * k, lx), Self.rubber(my - g.py * k, ly))
        stat("moves")
    }
    /// 放手：彈回合法範圍（以兩指最後的中點為中心），彈完把鏡頭交給網頁
    private func endFit() {
        gesture = nil; stat("ends")
        guard let c = camCfg else { return }
        let (k, tx, ty) = camNow
        let kf = Swift.min(Swift.max(k, 1), c.maxK)
        let lx = (kf - 1) * c.w / 2, ly = (kf - 1) * c.h / 2
        let txf = Swift.max(-lx, Swift.min(lx, lastMid.x - (lastMid.x - tx) / k * kf)), tyf = Swift.max(-ly, Swift.min(ly, lastMid.y - (lastMid.y - ty) / k * kf))
        let finish = { [weak self] in
            guard let self = self else { return }
            self.spring?.invalidate(); self.spring = nil; self.springFinish = nil
            self.setCam(kf, txf, tyf)
            self.awaitJS = (kf, txf, tyf, CACurrentMediaTime() + 1)
            self.notifyListeners("cam", data: ["k": Double(kf), "tx": Double(txf), "ty": Double(tyf)]); self.stat("notify")
        }
        if abs(kf - k) < 0.0005 && abs(txf - tx) < 0.25 && abs(tyf - ty) < 0.25 { finish(); return }
        stat("springs"); springFinish = finish
        let t0 = CACurrentMediaTime(), dur = 0.32
        let link = CADisplayLink(target: LinkProxy { [weak self] _ in
            guard let self = self else { return }
            let u = Swift.min(1, (CACurrentMediaTime() - t0) / dur)
            if u >= 1 { finish(); return }
            let e = CGFloat(1 - pow(1 - u, 3))
            self.setCam(k + (kf - k) * e, tx + (txf - tx) * e, ty + (tyf - ty) * e)
        }, selector: #selector(LinkProxy.tick(_:)))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
        link.add(to: .main, forMode: .common); spring = link
    }
    private func startGesture() {
        if fitOn { startFit(); return }
        /* 第十五輪：網頁要的是一張圖模式、原生卻沒進入 → 把原因回報給網頁（網頁立刻自己接、測試印出原因） */
        if touchOrder.count == 2 { fitResult(false, "notFit:" + (fitWhy.isEmpty ? "noUpdate" : fitWhy)) }
        guard nativeGestureAllowed, let c = camCfg, c.on, let rc = restCam, scene0 != nil, let v = view, v.anim == nil, ABAICollageLayerView.compositorEnabled,
              touchOrder.count == 2, let a = touchPts[touchOrder[0]], let b = touchPts[touchOrder[1]] else { stat("notStarted"); return }
        let stage = CGRect(x: c.cx - c.w / 2, y: c.cy - c.h / 2, width: c.w, height: c.h)
        guard stage.contains(a), stage.contains(b) else { stat("outside"); return }
        /* 保險：用基準推算「現在」的整張位置，要跟畫面上那張（網頁最後一版）一致（差 ≤ 1 點）才接手；
           不一致（例如網頁還在過場）就照舊由網頁帶，絕不在手指剛放上去時跳一下 */
        if let s0 = scene0, let cur = v.sceneRect {
            let p = Self.forward(s0, k: rc.k, tx: rc.tx, ty: rc.ty, cam: c)
            let e = Swift.max(abs(p.minX - cur.minX), abs(p.minY - cur.minY), abs(p.width - cur.width), abs(p.height - cur.height))
            stat("startErr", Double(e), max: true)
            if e > 1 { stat("startMismatch"); return }
        }
        /* 跟網頁 viewPinchRef 同一套：d0＝兩指距離、px/py＝兩指中點在倍率 1 座標裡的位置 */
        let mx = (a.x + b.x) / 2 - c.cx, my = (a.y + b.y) / 2 - c.cy
        gesture = Gesture(ids: [touchOrder[0], touchOrder[1]], d0: Swift.max(1, hypot(a.x - b.x, a.y - b.y)), k0: rc.k,
                          px: (mx - rc.tx) / rc.k, py: (my - rc.ty) / rc.k)
        gestureEnded = false; gLast = (rc.k, rc.tx, rc.ty); stat("starts")
    }
    private func moveGesture() {
        if fitOn { moveFit(); return }
        guard let g = gesture, let c = camCfg, let s0 = scene0, let v = view, let a = touchPts[g.ids[0]], let b = touchPts[g.ids[1]] else { return }
        if v.anim != nil { abortGesture(); return }
        let dist = Swift.max(1, hypot(a.x - b.x, a.y - b.y))
        let k = Swift.max(1, Swift.min(c.maxK, g.k0 * (dist / g.d0)))
        let mx = (a.x + b.x) / 2 - c.cx, my = (a.y + b.y) / 2 - c.cy
        /* 網頁 applyView：平移夾在 ±(倍率-1)×舞台寬高的一半 */
        let lx = Swift.max(0, (k - 1) * c.w * 0.5), ly = Swift.max(0, (k - 1) * c.h * 0.5)
        let tx = Swift.max(-lx, Swift.min(lx, mx - g.px * k)), ty = Swift.max(-ly, Swift.min(ly, my - g.py * k))
        let sc = Self.forward(s0, k: k, tx: tx, ty: ty, cam: c)
        v.gestureScene = sc; gLast = (k, tx, ty)
        v.applyCompositor(from: v.shownCanvas, to: sc)
        stat("moves")
    }
    private func endGesture() {
        guard gesture != nil else { return }
        if fitOn { endFit(); return }
        gesture = nil; gestureEnded = true; stat("ends")
        /* 保險：網頁靜止那一版一直沒來（不該發生）→ 1.5 秒後交回網頁的位置 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self = self, self.gesture == nil, self.gestureEnded, let v = self.view, v.gestureScene != nil else { return }
            self.gestureEnded = false; v.gestureScene = nil; self.stat("timeout")
            v.applyCompositor(from: v.shownCanvas, to: v.sceneRect)
        }
    }
    private func abortGesture() {
        if fitOn { if gesture != nil { endFit() }; return }
        gesture = nil; gestureEnded = false; stat("aborts")
        if let v = view, v.gestureScene != nil { v.gestureScene = nil; v.applyCompositor(from: v.shownCanvas, to: v.sceneRect) }
    }

    /// 專業測試：照網頁送的手指位置餵同一套原生觸控（真手指沒辦法自動化）。type: down/move/up
    @objc func qaTouch(_ call: CAPPluginCall) {
        let ty = call.getString("type") ?? "", id = call.getInt("id") ?? 0, x = call.getDouble("x") ?? 0, y = call.getDouble("y") ?? 0
        DispatchQueue.main.async {
            self.touch(ty == "down" ? 0 : ty == "move" ? 1 : 2, id: ObjectIdentifier(Self.qaKey(id)), at: CGPoint(x: x, y: y))
            call.resolve()
        }
    }
    private static var qaKeys: [Int: NSObject] = [:]
    private static func qaKey(_ i: Int) -> NSObject { if let o = qaKeys[i] { return o }; let o = NSObject(); qaKeys[i] = o; return o }
    /// 專業測試：原生捏合統計（讀了就歸零）
    @objc func gestureStat(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var r: [String: Any] = self.gStat; r["active"] = self.gesture != nil; r["holding"] = self.view?.gestureScene != nil
            r["on"] = self.camCfg?.on ?? false; r["hasBase"] = self.scene0 != nil; r["spring"] = self.spring != nil; r["camK"] = Double(self.camNow.k); r["fit"] = self.fitOn; r["veiled"] = self.view?.veiled ?? false
            if let v = self.view { r["draw"] = "手上第 \(v.generation) 版、畫好=\(v.lastDrawReady)、等著畫=\(v.drawQueued)、在途=\(v.inFlight)、整體特效=\(v.series != nil ? "直接算" : v.spatial != nil ? "光暈層" : "沒有")\(v.spatialPending ? "（\(self.spatialWhy)，試了 \(self.spatialRetry) 次）" : "")" }
            self.gStat = [:]; call.resolve(r)
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.view?.purge()
            if let v = self.view { CATransaction.begin(); CATransaction.setDisableActions(true); v.backdropImg.contents = nil; v.backdropBox.removeFromSuperlayer(); CATransaction.commit(); v.backdropSig = ""; v.backdropPlaces = [:]; v.backdropFresh = false }   // 底圖跟著原生層一起拿掉
            self.spatialKey = ""; self.spatialKind = ""; self.work = nil; self.spatialMsg = nil; self.themeObs?.invalidate(); self.themeObs = nil
            if let s = self.slide { self.stopSlide(); self.slideDone(s.id, "hide") }
            self.lift.detach(); self.morphing.drop()
            self.view?.removeFromSuperview()
            self.view = nil
            if let t = self.touchRec { t.view?.removeGestureRecognizer(t); self.touchRec = nil }
            if let v = self.view, self.fitOn { self.leaveFit(v) }; self.spring?.invalidate(); self.spring = nil; self.fitOn = false; self.fitHave = false
            self.gesture = nil; self.gestureEnded = false; self.camCfg = nil; self.restCam = nil; self.scene0 = nil; self.touchPts = [:]; self.touchOrder = []
            if let o = self.memoryObserver { NotificationCenter.default.removeObserver(o); self.memoryObserver = nil }
            /* 12/8 使用者回報：連按特效時照片四周的黑邊一直閃白 —— WKWebView 每切一次不透明，那一格會先露出預設白底。
               延後 1.5 秒切回還是會切（12/9 實機：連按期間 12 次）→ 原生層關掉後 WebView 一直維持透明：
               底下那層和視窗都是黑色、網頁本身也是黑底，看起來完全一樣，只是不再切換 */
            call.resolve()
        }
    }
}

/// 跨執行緒的一次性旗標（GPU 完成與上屏回呼在不同執行緒）
private final class Atomic {
    private let lock = NSLock(); private var on = false
    func set() { lock.lock(); on = true; lock.unlock() }
    var isSet: Bool { lock.lock(); defer { lock.unlock() }; return on }
}

/// 12/8 專業測試用：App 主執行緒的畫面更新間隔（CADisplayLink）。只有專業測試呼叫 timing() 才會開始量
final class MainGapProbe: NSObject {
    static let shared = MainGapProbe()
    private var link: CADisplayLink?
    private var last: CFTimeInterval = 0
    private var gaps: [Double] = []
    /* 12/15 re79：捏合中主執行緒有一格 84～101ms，要知道是誰：原生在主執行緒上做的事超過 12ms 就記「做什麼、多久」 */
    private static var slow: [String] = []
    static func note(_ what: String, _ t0: CFTimeInterval) {
        let ms = (CACurrentMediaTime() - t0) * 1000
        if ms > 12, slow.count < 40 { slow.append("\(what) \(Int(ms))ms") }
        if ms > 1 { if work.count > 200 { work.removeFirst(100) }; work.append((t0, what, ms)) }
    }
    /// 主執行緒上做過的事（1 毫秒以上），給「哪一格慢了、當時在做什麼」對照用
    private static var work: [(t: CFTimeInterval, what: String, ms: Double)] = []
    func since(_ t: CFTimeInterval) -> [String] { Self.work.filter { $0.t >= t }.map { "\(Int(($0.t - t) * 1000)):\($0.what) \(String(format: "%.1f", $0.ms))" } }
    func takeSlow() -> [String] { let s = Self.slow; Self.slow = []; return s }
    func take() -> [Double] {
        if !Thread.isMainThread { return DispatchQueue.main.sync { take() } }
        if link == nil {
            let l = CADisplayLink(target: self, selector: #selector(tick(_:)))
            l.add(to: .main, forMode: .common); link = l
        }
        let g = gaps; gaps = []; last = 0
        return g
    }
    @objc private func tick(_ l: CADisplayLink) {
        if last > 0, gaps.count < 1200 { gaps.append((l.timestamp - last) * 1000) }
        last = l.timestamp
    }
}

/// 12/14 架構改正第 1 項：照片的顏色由原生自己算（網頁只送調整參數，不再在網頁烤 33³ 色表再用 base64 傳過來）。
/// 算法跟網頁 photoFx.bakePhotoFxLut 同一套：ABAIColorCore.bake33（tests/native-parity 逐位元對過）；
/// 濾鏡強度不到 100% 時「有濾鏡／沒濾鏡」兩顆再混一次（Uint8ClampedArray 四捨五入、.5 取偶數）；
/// 「自己的＋整體的」合成照網頁 nativeCollageLayer.cubeFor：在每個格點上把自己的結果查整體色表（三線性、Math.round）。
enum ABAINativeCubes {
    static let N = 33
    private static let lock = NSLock()
    private static var fxCache: [String: [UInt8]] = [:]
    private static var fxOrder: [String] = []
    private static var films: [String: ([UInt8], Int)] = [:]
    /// 每次烤（毫秒）：專業測試從 timing() 拿走
    static var bakeMs: [Double] = []
    static var fails = 0
    static func takeStats() -> (ms: [Double], fails: Int) { lock.lock(); defer { bakeMs = []; fails = 0; lock.unlock() }; return (bakeMs, fails) }

    /// 參數的鍵（排序過的 JSON，同一組參數同一個鍵）
    static func key(_ fx: [String: Any]) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: fx, options: [.sortedKeys]) else { return "\(fx)" }
        return String(decoding: d, as: UTF8.self)
    }
    static func film(_ id: String) -> ([UInt8], Int)? {
        lock.lock(); let hit = films[id]; lock.unlock()
        if let f = hit { return f }
        guard let f = ABAIPipeline.loadFilmTable(id) else { return nil }
        lock.lock(); films[id] = f
        if films.count > 6, let old = films.keys.first(where: { $0 != id }) { films[old] = nil }
        lock.unlock()
        return f
    }
    /// 一組調整 → 33³ RGBA8（紅色變化最快）；濾鏡載不到回 nil
    static func bake(_ fx: [String: Any]) -> [UInt8]? {
        func num(_ k: String) -> Double { let v = (fx[k] as? NSNumber)?.doubleValue ?? 0; return v.isFinite ? v : 0 }
        var p = ABAIColorCore.Params()
        p.brightness = num("brightness"); p.exposure = num("exposure"); p.contrast = num("contrast"); p.highlights = num("highlights"); p.shadows = num("shadows")
        p.whites = num("whites"); p.blacks = num("blacks"); p.temp = num("temp"); p.tint = num("tint"); p.sat = num("sat"); p.vib = num("vib")
        p.lutAmount = (fx["lutAmount"] as? NSNumber)?.doubleValue ?? 100
        var film: ([UInt8], Int)? = nil
        if let id = fx["lut"] as? String, !id.isEmpty, id != "none" { guard let f = Self.film(id) else { return nil }; film = f }
        let amt = p.lutAmount / 100
        guard let fm = film, amt < 1 else { return ABAIColorCore.bake33(p, film: film?.0, filmSize: film?.1 ?? 0) }
        /* 濾鏡不到 100%：「有濾鏡」「沒濾鏡」兩顆同時烤（實機一顆 2～8ms，兩顆平行不加倍） */
        var two: [[UInt8]] = [[], []]
        two.withUnsafeMutableBufferPointer { buf in
            DispatchQueue.concurrentPerform(iterations: 2) { i in buf[i] = i == 0 ? ABAIColorCore.bake33(p, film: fm.0, filmSize: fm.1) : ABAIColorCore.bake33(p, film: nil, filmSize: 0) }
        }
        let a = two[0], b = two[1]
        var m = a
        for i in 0..<a.count { m[i] = ABAIColorCore.u8(Double(b[i]) + (Double(a[i]) - Double(b[i])) * amt) }
        return m
    }
    /// 有快取就直接拿（拖單張時整體那一組不變、拖整體時各張自己的不變，都不用重烤）
    static func cached(_ k: String, _ fx: [String: Any]) -> [UInt8]? {
        lock.lock(); if let hit = fxCache[k] { fxOrder.removeAll { $0 == k }; fxOrder.append(k); lock.unlock(); return hit }; lock.unlock()
        let t0 = CACurrentMediaTime()
        guard let v = bake(fx) else { lock.lock(); fails += 1; lock.unlock(); return nil }
        lock.lock()
        fxCache[k] = v; fxOrder.removeAll { $0 == k }; fxOrder.append(k)
        while fxOrder.count > 24 { fxCache[fxOrder.removeFirst()] = nil }
        if bakeMs.count < 400 { bakeMs.append((CACurrentMediaTime() - t0) * 1000) }
        lock.unlock()
        return v
    }
    /// 網頁 lookup()：三線性查表（RGBA8、紅色變化最快），輸入 0～255 → 輸出 0～255（四則運算順序照抄，結果一致）
    static func compose(_ own: [UInt8], _ glob: [UInt8], _ n: Int) -> [UInt8] {
        var out = [UInt8](repeating: 255, count: own.count)
        let m = Double(n - 1)
        @inline(__always) func f(_ v: UInt8) -> Double { min(m, max(0, Double(v) / 255 * m)) }
        for i in stride(from: 0, to: own.count, by: 4) {
            let x = f(own[i]), y = f(own[i + 1]), z = f(own[i + 2])
            let x0 = Int(x.rounded(.down)), y0 = Int(y.rounded(.down)), z0 = Int(z.rounded(.down))
            let x1 = min(n - 1, x0 + 1), y1 = min(n - 1, y0 + 1), z1 = min(n - 1, z0 + 1)
            let ax = x - Double(x0), ay = y - Double(y0), az = z - Double(z0)
            for c in 0..<3 {
                @inline(__always) func at(_ xx: Int, _ yy: Int, _ zz: Int) -> Double { Double(glob[((zz * n + yy) * n + xx) * 4 + c]) }
                let c00 = at(x0, y0, z0) * (1 - ax) + at(x1, y0, z0) * ax, c10 = at(x0, y1, z0) * (1 - ax) + at(x1, y1, z0) * ax
                let c01 = at(x0, y0, z1) * (1 - ax) + at(x1, y0, z1) * ax, c11 = at(x0, y1, z1) * (1 - ax) + at(x1, y1, z1) * ax
                let v = (c00 * (1 - ay) + c10 * ay) * (1 - az) + (c01 * (1 - ay) + c11 * ay) * az
                out[i + c] = UInt8(max(0, min(255, (v + 0.5).rounded(.down))))   // Math.round（結果本來就在 0～255）
            }
        }
        return out
    }
    static func cube(_ rgba: [UInt8]) -> ABAIImageCore.Cube {
        var f = [Float](repeating: 1, count: rgba.count)
        for i in 0..<rgba.count where i & 3 != 3 { f[i] = Float(rgba[i]) / 255 }
        return ABAIImageCore.Cube(size: N, data: f.withUnsafeBufferPointer { Data(buffer: $0) })
    }
    /// 一批「參數色表」（網頁送 { key, own?, glob? }）：不同的參數平行烤（各張照片同一格一起換新），回傳烤好的 RGBA8
    static func bakeSpecs(_ specs: [[String: Any]]) -> [(String, [UInt8])] {
        var fxs: [String: [String: Any]] = [:]
        for o in specs { for part in ["own", "glob"] { if let f = o[part] as? [String: Any] { fxs[key(f)] = f } } }
        let keys = Array(fxs.keys)
        var res = [[UInt8]?](repeating: nil, count: keys.count)
        res.withUnsafeMutableBufferPointer { buf in
            DispatchQueue.concurrentPerform(iterations: keys.count) { i in buf[i] = cached(keys[i], fxs[keys[i]]!) }
        }
        var got: [String: [UInt8]] = [:]
        for (i, k) in keys.enumerated() { if let r = res[i] { got[k] = r } }
        return specs.compactMap { o in
            guard let k = o["key"] as? String else { return nil }
            let own = (o["own"] as? [String: Any]).map { got[key($0)] }, glob = (o["glob"] as? [String: Any]).map { got[key($0)] }
            if case .some(.none) = own { return nil }; if case .some(.none) = glob { return nil }   // 有要卻烤不出來（濾鏡檔載不到）
            switch (own ?? nil, glob ?? nil) {
            case let (a?, g?): return (k, compose(a, g, N))
            case let (a?, nil): return (k, a)
            case let (nil, g?): return (k, g)
            default: return nil
            }
        }
    }
}

#if targetEnvironment(simulator)
/// 模擬器的系統沒有「畫面真的上螢幕」的通知：等兩格當作已經上了，時間回 0（呼叫端本來就會當成估的）。
/// 只有 GitHub 上的模擬器檢查會編到這段，手機版沒有
extension CAMetalDrawable {
    var presentedTime: CFTimeInterval { 0 }
    func addPresentedHandler(_ done: @escaping (any CAMetalDrawable) -> Void) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0 / 60) { done(self) }
    }
}
#endif
