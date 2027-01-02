//
//  NativeImagePlugin.swift
//  ABAI — 讀圖、縮圖、存檔、記憶體預算的原生端
//
//  網頁那邊的對應：utils/nativeImage.ts
//    ‧ memory：系統現在還讓這個 App 用多少記憶體（os_proc_available_memory），
//      網頁的照片快取預算照這個數字調，而不是寫死一個值。
//    ‧ downsample：用 ImageIO 在解碼時就縮小，網頁拿到的是已經縮好的小檔，
//      WebKit 完全不必解開整張原圖。
//    ‧ render：原圖在原生端用 16 位元浮點、線性 P3 套色彩表，直接編成 JPEG／HEIC／10 位元 HEIC，
//      必要時帶 HDR 增益圖。整張原圖不經過網頁，也不受網頁的記憶體上限限制。
//    ‧ encode：把網頁合成好的成品轉成 HEIC／10 位元 HEIC／P3 JPEG。
//    ‧ beginBackgroundTask／endBackgroundTask：存檔時切到背景也能做完。
//

import Foundation
import ImageIO
import Capacitor
import CoreImage
import UIKit
import os

/// App 現在能不能用圖形處理器。iOS 不准背景的 App 用它：切到背景後 Core Image 不會丟錯誤，而是安靜地交出空白的圖。
/// 做之前拿一次 mark（nil＝在背景），做完再比一次：不一樣＝中途離開過，這次的結果不能用
enum ABAIForeground {
    private static let lock = NSLock()
    private static var active = true, leaves = 0, watching = false
    /// 在主執行緒呼叫（外掛載入時）
    static func watch() {
        guard !watching else { return }
        watching = true
        active = UIApplication.shared.applicationState != .background
        let nc = NotificationCenter.default
        nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { _ in lock.lock(); active = false; leaves += 1; lock.unlock() }
        nc.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil) { _ in lock.lock(); active = true; lock.unlock() }
    }
    static var mark: Int? { lock.lock(); defer { lock.unlock() }; return active ? leaves : nil }
}

@objc(NativeImagePlugin)
public class NativeImagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeImagePlugin"
    public let jsName = "NativeImage"
    override public func load() {
        // 原生光學存檔的診斷（第一塊的輸入／輸出亮度）寫進穩定性紀錄
        ABAIOptics.shared.diagnostic = { StabilityPlugin.write($0) }
        ABAIForeground.watch()
    }
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "memory", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downsample", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeTemp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appendTemp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "render", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "renderTiled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pictureFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "encode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "assembleTiles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "persist", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepDir", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "draftFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "draftFiles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "beginBackgroundTask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endBackgroundTask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "subjectMask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cutout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lineArt", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lineArtRelease", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "colorMatch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "colorMatchCancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "transferFullRes", returnType: CAPPluginReturnPromise),
    ]

    /// 縮圖、編碼都是重工作：用一條序列佇列，同時只做一件，記憶體尖峰可預期
    private let queue = DispatchQueue(label: "abai.nativeimage", qos: .userInitiated, autoreleaseFrequency: .workItem)
    private var tasks: [Int: UIBackgroundTaskIdentifier] = [:]
    private var nextTask = 1

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }

    /// 12/12 人像／仿色工作室大照片存檔：網頁給工作尺寸的成品 P、原圖 D（.abpx），原生解原尺寸原圖做導向上採樣（見 ABAIPipeline.transferFullRes）
    @objc func transferFullRes(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? ""),
              let pu = ABAIImageCore.fileURL(from: call.getString("pPath") ?? ""), let du = ABAIImageCore.fileURL(from: call.getString("dPath") ?? "") else {
            call.reject("缺少檔案"); return
        }
        let pw = call.getInt("pw") ?? 0, ph = call.getInt("ph") ?? 0, W = call.getInt("w") ?? 0, H = call.getInt("h") ?? 0
        let png = (call.getString("format") ?? "png") == "png", quality = call.getDouble("quality") ?? 1
        queue.async {
            autoreleasepool {
                guard pw > 0, ph > 0, W > 0, H > 0, let src = ABAIImageCore.ciImage(url),
                      Int(src.extent.width.rounded()) == W, Int(src.extent.height.rounded()) == H else { call.reject("大小對不上"); return }
                if let s = CGImageSourceCreateWithURL(url as CFURL, nil), let p = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [CFString: Any],
                   p[kCGImagePropertyHasAlpha] as? Bool == true { call.reject("有透明"); return }
                guard let P = try? Data(contentsOf: pu, options: .alwaysMapped), let D = try? Data(contentsOf: du, options: .alwaysMapped),
                      P.count == pw * ph * 4 + 16, D.count == pw * ph * 4 + 16 else { call.reject("像素檔不對"); return }
                let target = ABAIImageCore.newFileURL(ext: png ? "png" : "jpg")
                do {
                    try P.withUnsafeBytes { pp in try D.withUnsafeBytes { dd in
                        try ABAIPipeline.shared.transferFullRes(source: src, P: pp.bindMemory(to: UInt8.self).baseAddress!, D: dd.bindMemory(to: UInt8.self).baseAddress!,
                                                                pw: pw, ph: ph, to: target, png: png, quality: quality, metaFrom: url)
                    } }
                    call.resolve(["path": target.path, "width": W, "height": H])
                } catch {
                    try? FileManager.default.removeItem(at: target)
                    call.reject("導向上採樣失敗：\(error)")
                }
            }
        }
    }

    @objc func capabilities(_ call: CAPPluginCall) {
        // 不出 HDR（見 render）：回報不支援增益圖，網頁就不會走 HDR 的路
        let hdr = false
        let heic10 = true
        let headroom = 1.0   // 不用 EDR（不出 HDR 亮度），永遠回報 1
        call.resolve(["hdrGainMap": hdr, "heic10": heic10, "edrHeadroom": headroom, "tiledExport": true, "tiledOptics": true, "sharpen": true, "localTone": true, "grain": true, "colorNoise2": true, "masks": true, "rawExtras": true, "glowFirst": true, "rawTiled": true, "tiledMasks": true, "opticMasks": true, "multiOptic": true, "transferFullRes": true, "glowFx": true])
    }

    /// available：系統現在還讓這個 App 再用多少位元組（超過就會被系統關掉）
    @objc func memory(_ call: CAPPluginCall) {
        let avail = os_proc_available_memory()
        call.resolve([
            "available": Double(avail),
            "physical": Double(ProcessInfo.processInfo.physicalMemory),
        ])
    }

    @objc func info(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? ""),
              let size = ABAIImageCore.pixelSize(of: url) else { call.reject("讀不到這個檔案"); return }
        call.resolve(["width": Int(size.width), "height": Int(size.height), "hdr": ABAIImageCore.hasGainMap(url)])
    }

    /// subjectMask({ path, kind: 'subject' | 'person' }) → { path, width, height }：遮色片的「自動選取」。
    /// 用 iOS 內建的影像分析（照片 App「拷貝主體」同一套）：
    ///   subject：畫面裡的主體（人、動物、物品都算；iOS 17 起）
    ///   person ：人物（精細模式，頭髮邊緣也算；iOS 15 起）
    /// 輸入先縮到長邊 1536 再分析（夠精細、記憶體固定在幾十 MB 內，不會因為原圖很大而吃爆），
    /// 輸出一張灰階 PNG（白＝選到），網頁再放大到照片的尺寸使用。
    @objc func subjectMask(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        guard let kind = ABAIMaskSelection.Kind(rawValue: call.getString("kind") ?? "subject") else {
            call.reject("無效的自動遮罩類型"); return
        }
        queue.async {
            autoreleasepool {
                do {
                    guard let src = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) else {
                        call.reject("讀不到這張照片"); return
                    }
                    let fitted = try ABAIMaskSelection.select(src, kind: kind, context: ABAIImageCore.context)
                    let out = ABAIImageCore.newFileURL(ext: "png")
                    let gray = CGColorSpaceCreateDeviceGray()
                    try ABAIImageCore.context.writePNGRepresentation(of: fitted, to: out, format: .L8, colorSpace: gray, options: [:])
                    call.resolve(["path": out.path, "width": Int(fitted.extent.width.rounded()), "height": Int(fitted.extent.height.rounded())])
                } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// cutout({ path }) → { path, width, height, box: [x, y, w, h] }：一鍵去背。輸出透明 PNG（原本的色域），box＝主體佔原圖的哪一塊（0～1）
    @objc func cutout(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        guard #available(iOS 17, *) else { call.reject(ABAIMaskSelection.Failure.unavailable.localizedDescription); return }
        queue.async {
            autoreleasepool {
                do {
                    guard let src = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) else { call.reject("讀不到這張照片"); return }
                    let r = try ABAIMaskSelection.cutout(src, context: ABAIImageCore.context)
                    let out = ABAIImageCore.newFileURL(ext: "png")
                    let space = src.colorSpace?.model == .rgb ? src.colorSpace! : CGColorSpace(name: CGColorSpace.sRGB)!
                    try ABAIImageCore.context.writePNGRepresentation(of: r.image, to: out, format: .RGBA8, colorSpace: space, options: [:])
                    call.resolve(["path": out.path, "width": Int(r.image.extent.width), "height": Int(r.image.extent.height), "box": [r.box.minX, r.box.minY, r.box.width, r.box.height].map { Double($0) }])
                } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// 點陣文字的線稿：path＝RGBA 原始像素檔，回傳每點一個位元組的灰階檔（見 ABAILineArt）
    @objc func lineArt(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? ""), let rgba = try? Data(contentsOf: url),
              let model = Bundle.main.url(forResource: "line-art", withExtension: "onnx", subdirectory: "public/models") else { call.reject("缺照片或模型"); return }
        let t = CACurrentMediaTime()
        ABAILineArt.shared.run(model: model, rgba: rgba, width: call.getInt("width") ?? 0, height: call.getInt("height") ?? 0) { r in
            do {
                let out = ABAIImageCore.newFileURL(ext: "raw")
                try r.get().write(to: out)
                call.resolve(["path": out.path, "ms": Int((CACurrentMediaTime() - t) * 1000)])
            } catch { call.reject("線稿沒算成：\(error)") }
        }
    }
    @objc func lineArtRelease(_ call: CAPPluginCall) { ABAILineArt.shared.release(); call.resolve() }

    /// 「專業」仿色：path、refPath＝原圖、參考圖的 RGBA 原始像素檔，回傳仿色後的原圖（每點三個 32 位元浮點，先整張紅、再綠、再藍；見 ABAIColorMatch）。
    /// 在背景或算到一半離開 App：iOS 不讓背景的 App 用顯示卡，回錯誤碼 background，網頁等回到前景再叫一次
    @objc func colorMatch(_ call: CAPPluginCall) {
        guard let mark = ABAIForeground.mark else { call.reject("在背景", "background"); return }
        func picture(_ path: String, _ w: String, _ h: String) -> ABAIColorMatch.Picture? {
            guard let url = ABAIImageCore.fileURL(from: call.getString(path) ?? ""), let d = try? Data(contentsOf: url) else { return nil }
            return .init(rgba: d, w: call.getInt(w) ?? 0, h: call.getInt(h) ?? 0)
        }
        guard let content = picture("path", "width", "height"), let style = picture("refPath", "refWidth", "refHeight"),
              let model = Bundle.main.url(forResource: "fwd", withExtension: "onnx", subdirectory: "public/models/cap") else { call.reject("缺照片或模型"); return }
        let t = CACurrentMediaTime()
        ABAIColorMatch.shared.run(model: model, content: content, style: style) { r in
            guard ABAIForeground.mark == mark else { call.reject("算到一半離開了 App", "background"); return }
            do {
                let out = ABAIImageCore.newFileURL(ext: "raw")
                try r.get().write(to: out)
                call.resolve(["path": out.path, "ms": Int((CACurrentMediaTime() - t) * 1000)])
            } catch { call.reject("仿色沒算成：\(error)") }
        }
    }
    @objc func colorMatchCancel(_ call: CAPPluginCall) { ABAIColorMatch.shared.cancel(); call.resolve() }

    /// 縮小解碼並存成小檔。有透明的存 PNG，其餘存 P3 JPEG。
    @objc func downsample(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        let maxPixel = call.getInt("maxPixel") ?? 1024
        let quality = call.getDouble("quality") ?? 0.95
        queue.async {
            autoreleasepool {
                guard let img = ABAIImageCore.downsample(url, maxPixel: maxPixel) else { call.reject("讀不出影像"); return }
                let alpha = ABAIImageCore.hasAlpha(img)
                let out = ABAIImageCore.newFileURL(ext: alpha ? "png" : "jpg")
                do {
                    try ABAIImageCore.write(img, to: out, format: alpha ? .png : .jpeg, quality: quality)
                    call.resolve(["path": out.path, "width": img.width, "height": img.height])
                } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// 網頁的 Blob（沒有原生路徑的檔案）先寫到暫存，之後就能用路徑處理
    @objc func writeTemp(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { call.reject("沒有資料"); return }
        let ext = call.getString("ext") ?? "bin"
        queue.async {
            let out = ABAIImageCore.newFileURL(ext: ext)
            do { try data.write(to: out); call.resolve(["path": out.path]) }
            catch { call.reject(error.localizedDescription) }
        }
    }

    /// 分段寫檔：大檔案一次用 base64 傳過來會太大，切成幾 MB 一段依序接上。
    /// 第一段不給 path（建新檔），之後每段帶上一段回傳的 path
    @objc func appendTemp(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { call.reject("沒有資料"); return }
        let ext = call.getString("ext") ?? "bin"
        let given = call.getString("path").flatMap { ABAIImageCore.fileURL(from: $0) }
        queue.async {
            let url = given ?? ABAIImageCore.newFileURL(ext: ext)
            do {
                if given == nil || !FileManager.default.fileExists(atPath: url.path) {
                    try data.write(to: url)
                } else {
                    let h = try FileHandle(forWritingTo: url)
                    defer { try? h.close() }
                    try h.seekToEnd()
                    try h.write(contentsOf: data)
                }
                call.resolve(["path": url.path])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// 原生全解析度輸出：原圖 → （色彩表）→ 編碼。
    /// 參數：path、format（jpeg／heic／heic10／png）、quality、maxPixel（0＝原尺寸）、
    ///      lut（App 內建 LUT 檔名，例如 f3.webp）或 cube＋cubeSize（網頁算好的色彩表）、amount、hdr（帶增益圖）
    @objc func render(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        var format = ABAIImageCore.Format(rawValue: call.getString("format") ?? "jpeg") ?? .jpeg
        let quality = call.getDouble("quality") ?? 0.95
        /* 拍攝資訊要從哪個檔讀（RAW：原本的 RAW 檔；不給＝就是 path 那張） */
        let metaURL = call.getString("metaPath").flatMap { ABAIImageCore.fileURL(from: $0) }
        let maxPixel = call.getInt("maxPixel") ?? 0
        let amount = call.getDouble("amount") ?? 1
        // HDR 只在原圖真的帶增益圖時才做：沒有的照片寫一張一樣的增益圖只是白白變大
        /* 使用者規定：預覽、存好頁面、成品都不能出現 HDR 那種超亮的亮部。
           一律存成一般亮度（SDR）：帶增益圖的照片只讀它的 SDR 那一張（跟一般螢幕看到的一樣），不寫增益圖 */
        let wantHDR = false
        // 修圖存檔：色彩表只套在 sRGB 範圍內，超出的廣色域與 HDR 亮部另外補回（見 ABAIImageCore.applyKeepingGamut）
        let keepGamut = call.getBool("keepGamut") ?? false
        let cubePath = call.getString("cubePath")
        let basePath = call.getString("basePath")             // 網頁算好的成品（有局部、空間類的編輯時）
        /* baseOnly：畫面完全用網頁的成品，原生只負責編碼成指定格式、寫入原圖的拍攝資訊（不補色、不動任何像素） */
        let baseOnly = call.getBool("baseOnly") ?? false
        if wantHDR && format == .heic10 { format = .heic }   // 帶增益圖的 HDR 照片用系統標準的 8 位元 HEIC＋增益圖
        let lutName = call.getString("lut")
        let cubeB64 = call.getString("cube"), cubeSize = call.getInt("cubeSize") ?? 0
        let aspect = call.getDouble("aspect") ?? 0          // 寬÷高；有給就從中間裁成這個比例
        let zoom = max(1, call.getDouble("zoom") ?? 1)      // 再從中間放大裁切（相機的小框構圖）
        let fx = ABAICameraFx(call.getObject("fx"))          // 相機特效（跟觀景窗同一套）
        let kelvin = call.getDouble("kelvin")                // 相機色溫（跟觀景窗同一條公式）
        let develop = call.getDouble("develop") ?? 0         // 底片模式：少曝光拍的照片沖回幾格（見 ABAIDateStamp.swift）
        let dateText = call.getString("date").flatMap { $0.isEmpty ? nil : $0 }   // 日期戳記
        let gps = call.getObject("gps")                      // 拍照地點（相機開了「位置」時）
        /* 編輯器的構圖：3×3 投影矩陣＋輸出尺寸（見 ABAIImageCore.warp） */
        let homography = (call.getArray("homography") as? [NSNumber])?.map { $0.doubleValue }
        let outW = call.getInt("outW") ?? 0, outH = call.getInt("outH") ?? 0
        /* preview：另外輸出一張長邊這麼大的 JPEG 給成品頁顯示（0＝不要） */
        let preview = call.getInt("preview") ?? 0
        let tiledOnly = call.getBool("tiledOnly") ?? false
        let tiledEffects = call.getObject("tiledEffects") ?? [:]
        let glowFirst = call.getBool("glowFirst") ?? false   // 12/12：柔光／光暈在原圖上先算（見 ABAIPipeline.glowFirst）
        let qaLocalOff = call.getBool("qaLocalOff") ?? false   // 12/13 專業測試診斷用：不套局部陰影亮部（查柔光＋陰影亮部被套兩次）
        let sharpen = call.getDouble("sharpen") ?? 0   // 銳化（見 ABAIImageCore.sharpen）
        let grain = call.getDouble("grain") ?? 0       // 顆粒（見 ABAIImageCore.grain）
        let masks = call.getArray("masks", JSObject.self) ?? []   // 遮色片：[{ cubePath, cubeSize, alphaPath }]（見 ABAIImageCore.maskBlend）
        /* 12/14：朦朧／漏光／噪點＋遮色片：網頁是光學之後才混遮色片 → 遮色片留到分塊匯出的光學之後（ABAIPipeline.exportTiledColour postMasks） */
        let masksAfterOptics = call.getBool("masksAfterOptics") ?? false
        let colorNoise2 = call.getDouble("colorNoise2") ?? 0   // 彩噪 II（見 ABAIImageCore.colorNoise2）
        /* 局部陰影／亮部（見 ABAIImageCore.localTone）：底圖、增益表都是 base64 的 Float32 */
        let localBase = call.getString("localBase").flatMap { Data(base64Encoded: $0) }, localGain = call.getString("localGain").flatMap { Data(base64Encoded: $0) }
        let localBaseW = call.getInt("localBaseW") ?? 0, localBaseH = call.getInt("localBaseH") ?? 0
        /* 拍照的後製（utils/cameraShots.ts）：App 在背景、或做到一半切到背景，都回 background，回到前景再做一次 */
        let foregroundOnly = call.getBool("foregroundOnly") ?? false
        queue.async {
            autoreleasepool {
                let mark = ABAIForeground.mark
                if foregroundOnly && mark == nil { call.reject("App 在背景", "background"); return }
                var image: CIImage?
                if maxPixel > 0, let cg = ABAIImageCore.downsample(url, maxPixel: maxPixel) { image = CIImage(cgImage: cg) }
                else { image = ABAIImageCore.ciImage(url, expandHDR: wantHDR) }
                guard var img = image else { call.reject("讀不出影像"); return }
                if let hm = homography {
                    guard let w = ABAIImageCore.warp(img, homography: hm, outW: outW, outH: outH) else { call.reject("構圖失敗"); return }
                    img = w
                }
                if aspect > 0 || zoom > 1.001 {
                    var e = img.extent
                    if aspect > 0 {
                        if e.width / e.height > aspect { let w = e.height * aspect; e = CGRect(x: e.midX - w / 2, y: e.minY, width: w, height: e.height) }
                        else { let h = e.width / aspect; e = CGRect(x: e.minX, y: e.midY - h / 2, width: e.width, height: h) }
                    }
                    if zoom > 1.001 { e = e.insetBy(dx: e.width * (1 - 1 / zoom) / 2, dy: e.height * (1 - 1 / zoom) / 2) }
                    img = img.cropped(to: e.integral).transformed(by: CGAffineTransform(translationX: -e.integral.minX, y: -e.integral.minY))
                }
                if let k = kelvin { img = ABAIImageCore.kelvin(img, k) }
                if abs(develop) > 0.001 { img = ABAIDateStamp.develop(img, ev: develop) }
                var tiledFx: [String: Any] = tiledEffects
                var glowFile: URL? = nil
                defer { if let u = glowFile { try? FileManager.default.removeItem(at: u) } }
                if glowFirst, tiledOnly, !tiledEffects.isEmpty {
                    do { let (g, u) = try ABAIPipeline.shared.glowFirst(img, fx: tiledEffects); img = g; glowFile = u; tiledFx = ABAIPipeline.afterGlow(tiledEffects) }
                    catch { call.reject("發光先算失敗：\(error.localizedDescription)"); return }
                }
                var cube: ABAIImageCore.Cube?
                if let cp = cubePath, cubeSize > 1, let u = ABAIImageCore.fileURL(from: cp), let d = try? Data(contentsOf: u) { cube = ABAIImageCore.cube(data: d, size: cubeSize) }
                else if let b = cubeB64, cubeSize > 1 { cube = ABAIImageCore.cube(base64: b, size: cubeSize) }
                else if let n = lutName, let u = ABAIImageCore.bundledLut(n) { cube = ABAIImageCore.cube(fromAtlas: u) }
                if baseOnly, let bp = basePath, let bu = ABAIImageCore.fileURL(from: bp), let base = ABAIImageCore.ciImage(bu) {
                    img = base
                } else if keepGamut, let bp = basePath, let bu = ABAIImageCore.fileURL(from: bp), let base = ABAIImageCore.ciImage(bu) {
                    img = ABAIImageCore.keepGamut(edited: base, original: img)
                } else if let c = cube { let src0 = img
                    if let lb = localBase, let lg = localGain, !qaLocalOff {
                        guard let l = ABAIImageCore.localTone(img, base: lb, baseW: localBaseW, baseH: localBaseH, gain: lg) else { call.reject("局部陰影亮部失敗"); return }
                        img = l
                    }
                    img = keepGamut ? ABAIImageCore.applyKeepingGamut(cube: c, to: img) : ABAIImageCore.apply(cube: c, to: img, amount: amount)
                    guard let ex = ABAIImageCore.editorExtras(img, source: src0, sharpen: sharpen, grain: grain, colorNoise2: colorNoise2,
                                                              masks: masksAfterOptics ? [] : masks.map { o in o.mapValues { $0 as Any } }) else { call.reject("遮色片失敗"); return }
                    img = ex }
                if keepGamut { img = ABAIImageCore.uprightProperties(img) }
                if fx.isOn { img = fx.apply(to: img) }
                /* 日期＋分塊特效（12/12）：字要印在特效之後，交給分塊匯出在最後加；其他情況照舊先印 */
                let postDate: String? = (tiledOnly && !tiledFx.isEmpty) ? dateText : nil
                if let d = dateText, postDate == nil { img = ABAIDateStamp.stampDate(d, on: img) }
                /* HDR：調完色的結果就是 HDR 那一張；SDR 那一張是把亮部壓回 1.0 以內的版本。
                   原圖本身沒有 HDR 資訊時，兩張一樣，就不帶增益圖。 */
                var hdr: CIImage? = nil
                var sdr = img
                if wantHDR, #available(iOS 18.0, *) {
                    hdr = img
                    sdr = img.applyingFilter("CIToneMapHeadroom", parameters: ["inputTargetHeadroom": 1.0])
                }
                /* 套了濾鏡、又要存成 8 位元（JPEG／一般 HEIC）：存檔前加約一階的抖色。
                   色彩表在漸層（天空、皮膚）上會讓相鄰顏色擠在一起，直接截成 8 位元就是一圈一圈的色階；
                   跟網頁編輯頁的著色器同一招（±½ 階），肉眼看不到雜訊，但色階會被打散。10 位元不需要。 */
                if cube != nil && format != .heic10 && tiledEffects.isEmpty { sdr = ABAIImageCore.dither(sdr) }
                if tiledOnly {
                    let tiledFormat: ABAIPipeline.TiledFormat
                    switch format {
                    case .jpeg: tiledFormat = .jpeg
                    case .heic: tiledFormat = .heic
                    case .heic10: tiledFormat = .heic10
                    case .png: tiledFormat = .png
                    default: call.reject("分塊格式不支援"); return
                    }
                    guard !wantHDR, !baseOnly, basePath == nil, !fx.isOn, gps == nil else {
                        call.reject("分塊匯出需要原本的處理流程"); return
                    }
                    if !tiledEffects.isEmpty {
                        guard ["jpg", "jpeg", "heic", "heif"].contains(url.pathExtension.lowercased()),
                              let source = CGImageSourceCreateWithURL(url as CFURL, nil),
                              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
                              properties[kCGImagePropertyHasAlpha] as? Bool != true else {
                            call.reject("特效分塊匯出需要原本的處理流程"); return
                        }
                    }
                    var postMasks: [(cube: ABAIImageCore.Cube, alpha: CIImage)] = []
                    if masksAfterOptics {
                        guard !tiledEffects.isEmpty else { call.reject("遮色片在光學之後需要分塊特效"); return }
                        for m0 in masks { let m = m0.mapValues { $0 as Any }
                            guard let cp = m["cubePath"] as? String, let cs = (m["cubeSize"] as? NSNumber)?.intValue, let ap = m["alphaPath"] as? String,
                                  let cu = ABAIImageCore.fileURL(from: cp), let cd = try? Data(contentsOf: cu), let mc = ABAIImageCore.cube(data: cd, size: cs),
                                  let au = ABAIImageCore.fileURL(from: ap), let a = CIImage(contentsOf: au, options: [.colorSpace: NSNull()]) else {
                                call.reject("遮色片失敗"); return
                            }
                            let ext = sdr.extent, ae = a.extent
                            guard ae.width >= 1, ae.height >= 1, abs(ext.width / ext.height - ae.width / ae.height) < 0.02 * ext.width / ext.height else { call.reject("遮色片比例不符"); return }
                            postMasks.append((mc, a))
                        }
                    }
                    let target = ABAIImageCore.newFileURL(ext: format == .png ? "png" : (format == .jpeg ? "jpg" : "heic"))
                    do {
                        try ABAIPipeline.shared.exportTiledColour(sdr, to: target, fx: tiledFx,
                                                                  format: tiledFormat, quality: quality,
                                                                  useSRGBEffects: !tiledEffects.isEmpty, date: postDate, postMasks: postMasks)
                        let data = try Data(contentsOf: target, options: .mappedIfSafe)
                        try ABAIImageCore.copyMetadata(data, from: metaURL ?? url).write(to: target, options: .atomic)
                        var result: [String: Any] = ["path": target.path, "width": Int(sdr.extent.width), "height": Int(sdr.extent.height)]
                        if preview > 0, let image = ABAIImageCore.ciImage(target),
                           let thumb = ABAIImageCore.writePreview(image, maxPixel: preview, space: nil) {
                            result["previewPath"] = thumb.path
                        }
                        call.resolve(result)
                    } catch {
                        try? FileManager.default.removeItem(at: target)
                        call.reject(error.localizedDescription)
                    }
                    return
                }
                do {
                    /* baseOnly：網頁成品是 sRGB，照 sRGB 存（像素不轉色彩空間，跟網頁成品一模一樣） */
                    var data = try ABAIImageCore.encode(sdr, format: format, quality: quality, hdr: hdr, space: baseOnly ? CGColorSpace(name: CGColorSpace.sRGB) : nil)
                    /* 原圖的拍攝資訊（機型、鏡頭、光圈、快門、ISO、拍攝時間、GPS）帶進成品（只動檔頭、不重新壓縮） */
                    data = ABAIImageCore.copyMetadata(data, from: metaURL ?? url)
                    if let g = gps, let lat = (g["lat"] as? NSNumber)?.doubleValue, let lon = (g["lon"] as? NSNumber)?.doubleValue {
                        let t = (g["time"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue) } ?? Date()
                        data = ABAIImageCore.addGPS(data, lat: lat, lon: lon, alt: (g["alt"] as? NSNumber)?.doubleValue, time: t)
                    }
                    let out = ABAIImageCore.newFileURL(ext: format == .png ? "png" : (format == .jpeg ? "jpg" : "heic"))
                    try data.write(to: out)
                    var res: [String: Any] = ["path": out.path, "width": Int(img.extent.width), "height": Int(img.extent.height)]
                    if preview > 0, let pv = ABAIImageCore.writePreview(sdr, maxPixel: preview, space: baseOnly ? CGColorSpace(name: CGColorSpace.sRGB) : nil) {
                        res["previewPath"] = pv.path
                    }
                    if foregroundOnly && ABAIForeground.mark != mark {
                        for k in ["path", "previewPath"] { if let p = res[k] as? String { try? FileManager.default.removeItem(atPath: p) } }
                        call.reject("App 切到背景", "background"); return
                    }
                    call.resolve(res)
                } catch { call.reject(error.localizedDescription, foregroundOnly && ABAIForeground.mark != mark ? "background" : ABAIImageCore.isDiskFull(error) ? "disk_full" : nil) }
            }
        }
    }

    /// 原生分塊匯出入口。呼叫端收到 fallback 時可以沿用自己的匯出路線。
    @objc func renderTiled(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else {
            call.reject("沒有來源路徑")
            return
        }
        let format: ABAIPipeline.TiledFormat, ext: String
        switch call.getString("format") ?? "jpeg" {
        case "jpeg": (format, ext) = (.jpeg, "jpg")
        case "heic": (format, ext) = (.heic, "heic")
        case "heic10": (format, ext) = (.heic10, "heic")
        case "png": (format, ext) = (.png, "png")
        default:
            call.resolve(["fallback": true, "reason": "format"])
            return
        }
        let fx = call.getObject("fx") ?? [:]
        let quality = call.getDouble("quality") ?? 0.97
        queue.async {
            guard let image = ABAIImageCore.ciImage(url) else { call.reject("讀不出影像"); return }
            let target = ABAIImageCore.newFileURL(ext: ext)
            do {
                try ABAIPipeline.shared.exportTiledColour(image, to: target, fx: fx, format: format, quality: quality)
                call.resolve(["path": target.path, "width": Int(image.extent.width), "height": Int(image.extent.height)])
            } catch ABAIPipeline.TiledExportError.requiresFullScene {
                call.resolve(["fallback": true, "reason": "effect"])
            } catch {
                // 沒有成品路徑時，呼叫端可以完整沿用既有匯出流程。
                call.resolve(["fallback": true, "reason": "render"])
            }
        }
    }

    /// JPG 沒有透明：透明的地方補白（跟 DNG 一樣），不然系統會填成黑的
    private static func onWhite(_ image: CGImage) -> CGImage {
        switch image.alphaInfo { case .none, .noneSkipFirst, .noneSkipLast: return image; default: break }
        guard let space = image.colorSpace, space.model == .rgb,
              let ctx = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return image }
        let r = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        ctx.setFillColor(red: 1, green: 1, blue: 1, alpha: 1); ctx.fill(r); ctx.draw(image, in: r)
        return ctx.makeImage() ?? image
    }
    /// 網頁合成好的成品（path 或 base64）轉成指定格式
    /** 有沒有哪裡是透明的（畫布存出來的圖一律帶透明欄位，要真的看內容） */
    private static func seeThrough(_ image: CGImage) -> Bool {
        switch image.alphaInfo { case .none, .noneSkipFirst, .noneSkipLast: return false; default: break }
        let w = image.width, h = image.height, rows = 256   // 一段一段看，不必整張再解一份
        guard let ctx = CGContext(data:nil,width:w,height:min(rows,h),bitsPerComponent:8,bytesPerRow:w,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGImageAlphaInfo.alphaOnly.rawValue), let data = ctx.data else { return true }
        ctx.setBlendMode(.copy); ctx.interpolationQuality = .none
        var top = 0
        while top < h {
            let n = min(rows,h-top)
            guard let part = image.cropping(to:CGRect(x:0,y:top,width:w,height:n)) else { return true }
            ctx.draw(part,in:CGRect(x:0,y:0,width:w,height:n))
            let first = (min(rows,h)-n)*w, p = data.assumingMemoryBound(to:UInt8.self)
            for i in first..<(first+n*w) where p[i] < 255 { return true }
            top += n
        }
        return false
    }

    @objc func pictureFile(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), let input = ABAIImageCore.fileURL(from:path),
              let wanted = call.getString("format"), ["auto","dng","png","jpg","heic"].contains(wanted)
        else { call.reject("格式或來源無效"); return }
        let limit = call.getInt("width") ?? 0
        queue.async {
            autoreleasepool {
                var url = ABAIImageCore.newFileURL(ext:wanted == "auto" ? "png" : wanted)
                do {
                    guard let src = CGImageSourceCreateWithURL(input as CFURL,nil),
                          let meta = CGImageSourceCopyPropertiesAtIndex(src,0,nil) as? [String:Any],
                          let w = meta[kCGImagePropertyPixelWidth as String] as? Int,
                          let h = meta[kCGImagePropertyPixelHeight as String] as? Int, w > 0, h > 0
                    else { throw CocoaError(.fileReadCorruptFile) }
                    let image: CGImage?
                    if limit > 0 && w > limit {
                        let maxSide = Int((Double(max(w,h))*Double(limit)/Double(w)).rounded())
                        image = CGImageSourceCreateThumbnailAtIndex(src,0,[
                            kCGImageSourceCreateThumbnailFromImageAlways:true,
                            kCGImageSourceCreateThumbnailWithTransform:true,
                            kCGImageSourceThumbnailMaxPixelSize:maxSide
                        ] as CFDictionary)
                    } else {
                        image = CGImageSourceCreateImageAtIndex(src,0,[kCGImageSourceShouldCacheImmediately:true] as CFDictionary)
                    }
                    guard let image else { throw CocoaError(.fileReadCorruptFile) }
                    /* 自動：照片存最高品質的 HEIC（跟 PNG 比，沒有一個像素差超過 6/255，檔案小四成）；真的有透明的地方才存 PNG */
                    let format = wanted == "auto" ? (Self.seeThrough(image) ? "png" : "heic") : wanted
                    if wanted == "auto" && format != "png" { url = ABAIImageCore.newFileURL(ext:format) }
                    if format == "dng" {
                        try ABAILinearDNG.write(image,to:url)
                    } else {
                        let uti = format == "png" ? "public.png" : format == "jpg" ? "public.jpeg" : "public.heic"
                        guard let dst = CGImageDestinationCreateWithURL(url as CFURL,uti as CFString,1,nil) else { throw CocoaError(.fileWriteUnknown) }
                        CGImageDestinationAddImage(dst,format == "jpg" ? Self.onWhite(image) : image,[kCGImageDestinationLossyCompressionQuality:wanted == "auto" ? 1.0 : 0.98] as CFDictionary)
                        guard CGImageDestinationFinalize(dst) else { throw CocoaError(.fileWriteUnknown) }
                    }
                    call.resolve(["path":url.path,"format":format])
                } catch {
                    try? FileManager.default.removeItem(at:url)
                    call.reject("輸出圖片失敗：\(error.localizedDescription)")
                }
            }
        }
    }

    @objc func encode(_ call: CAPPluginCall) {
        let format = ABAIImageCore.Format(rawValue: call.getString("format") ?? "heic") ?? .heic
        let quality = call.getDouble("quality") ?? 0.97
        let path = call.getString("path"), b64 = call.getString("data")
        queue.async {
            autoreleasepool {
                var src: URL?
                if let p = path { src = ABAIImageCore.fileURL(from: p) }
                else if let b = b64, let d = Data(base64Encoded: b) {
                    let u = ABAIImageCore.newFileURL(ext: "png"); try? d.write(to: u); src = u
                }
                guard let s = src, let img = ABAIImageCore.ciImage(s) else { call.reject("讀不出影像"); return }
                do {
                    let data = try ABAIImageCore.encode(img, format: format, quality: quality)
                    let out = ABAIImageCore.newFileURL(ext: format == .png ? "png" : (format == .jpeg ? "jpg" : "heic"))
                    try data.write(to: out)
                    if b64 != nil { try? FileManager.default.removeItem(at: s) }
                    call.resolve(["path": out.path])
                } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// 分塊存檔：網頁把成品一塊一塊畫好（每塊各是一個 .abpx 原始像素檔），這裡依位置拼成一整張大的 .abpx（寫在檔案裡、不佔記憶體），
    /// 再交給原本的 encode 編成 HEIC／JPEG。網頁的單張畫布有 4096 邊長、約 1600 萬像素的上限；拼起來就不受這個限制，照片原本多大就能存多大。
    /// tiles：[{path, x, y}]；width／height：成品大小；p3：像素是不是 Display P3。任何一步不對就整個失敗（呼叫端照原本的方式存），不會存出缺一塊的圖
    @objc func assembleTiles(_ call: CAPPluginCall) {
        let W = call.getInt("width") ?? 0, H = call.getInt("height") ?? 0, p3 = call.getBool("p3") ?? false
        let format = ABAIImageCore.Format(rawValue: call.getString("format") ?? "heic") ?? .heic
        let quality = call.getDouble("quality") ?? 0.97
        let tiles = (call.getArray("tiles") as? [[String: Any]]) ?? []
        guard W > 0, H > 0, W <= 20000, H <= 20000, W * H <= 80_000_000, !tiles.isEmpty else { call.reject("尺寸不對"); return }
        /* P5：照片交給原生合成。cells＝每一格照片（成品像素、左上原點）：path、格子 l/t/r/b、整張照片位置 ix/iy/iw/ih、色表鍵 cube；
           gcube＝「全部照片」的色表鍵（每一格都一樣）；cubes＝色表本身（跟原生照片層同一份）。有 cells 時每一塊的照片格子是挖空的（透明），
           這裡先畫照片、再疊上每一塊 */
        let cellList = (call.getArray("cells") as? [[String: Any]]) ?? []
        var cubeMap: [String: ABAIImageCore.Cube] = [:]
        for o in (call.getArray("cubes") as? [[String: Any]]) ?? [] {
            if let k = o["key"] as? String, let n = (o["size"] as? NSNumber)?.intValue, let b = o["data"] as? String,
               let c = ABAIImageCore.cube(base64: b, size: n) { cubeMap[k] = c }
        }
        let cubeTable = cubeMap
        /* 12/7 B 階段：整體柔光／光暈。spatial＝{ fx, w, h, data（整張拼圖長邊 800、已套整體顏色，RGBA8 base64） }：
           跟原生照片層預覽同一套（ABAIOptics.sceneLayers 算光暈層 → applyOptics 疊在照片上），整張拼圖＝整張成品 */
        var spatialIn: (fx: [String: Double], px: [UInt8], w: Int, h: Int)? = nil
        if let o = call.getObject("spatial") {
            guard let w = (o["w"] as? NSNumber)?.intValue, let h = (o["h"] as? NSNumber)?.intValue, let b = o["data"] as? String,
                  let bytes = Data(base64Encoded: b), bytes.count == w * h * 4 else { call.reject("整體特效資料不對"); return }
            var fx: [String: Double] = [:]
            for (k, v) in (o["fx"] as? JSObject) ?? [:] { if let n = v as? NSNumber { fx[k] = n.doubleValue } }
            spatialIn = (fx, [UInt8](bytes), w, h)
        }
        let spatialWork = spatialIn
        /* 12/9 ④：整體一般特效（VHS／故障方塊…，ABAIFx 跟網頁同一套著色器）：拼好、照片合成好之後整張套一次 */
        var seriesIn: [String: Double] = [:]
        for (k, v) in (call.getObject("globalFx") ?? [:]) { if let n = v as? NSNumber { seriesIn[k] = n.doubleValue } }
        let series = seriesIn
        /* 整體的顏色什麼時候套（跟預覽 NativeCollageLayerPlugin 的 draw、修圖同一個順序）：整體是發光類（柔光、光暈、曝光溢出…）→ 光算完才套；
           其他算在整張上的特效 → 先套在拼好的整張上再算特效；都沒有 → 每一格各自套 */
        let glow = ABAICollageLayerView.isGlow(series) || (spatialWork.map { ABAICollageLayerView.isGlow($0.fx) } ?? false)
        let hold = glow || !series.isEmpty, holdKey = hold ? cellList.first?["gcube"] as? String : nil
        let globCube: ABAIImageCore.Cube? = holdKey.flatMap { cubeTable[$0] }
        if holdKey != nil, globCube == nil { call.reject("整體的色表不見了"); return }
        queue.async {
            autoreleasepool {
                let big = ABAIImageCore.newFileURL(ext: "abpx")
                var tilePaths: [URL] = []
                defer { for u in tilePaths { try? FileManager.default.removeItem(at: u) } }
                do {
                    // 先開一個「寬×高×4＋檔尾」的檔案，每一塊照列寫進對應的位置
                    FileManager.default.createFile(atPath: big.path, contents: nil)
                    let out = try FileHandle(forWritingTo: big)
                    defer { try? out.close() }
                    try out.truncate(atOffset: UInt64(W * H * 4 + 16))
                    var covered = 0
                    for t in tiles {
                        guard let p = t["path"] as? String, let u = ABAIImageCore.fileURL(from: p),
                              let x = (t["x"] as? NSNumber)?.intValue, let y = (t["y"] as? NSNumber)?.intValue else { throw NSError(domain: "tiles", code: 1) }
                        tilePaths.append(u)
                        let d = try Data(contentsOf: u, options: .alwaysMapped)
                        guard d.count > 16 else { throw NSError(domain: "tiles", code: 2) }
                        let tail = [UInt8](d.suffix(16))
                        guard tail[0] == 0x41, tail[1] == 0x42, tail[2] == 0x50, tail[3] == 0x58 else { throw NSError(domain: "tiles", code: 3) }
                        func u32(_ o: Int) -> Int { Int(tail[o]) | Int(tail[o + 1]) << 8 | Int(tail[o + 2]) << 16 | Int(tail[o + 3]) << 24 }
                        let tw = u32(4), th = u32(8)
                        // 每一塊一定要整塊落在成品裡面，而且大小對得上
                        guard tw > 0, th > 0, x >= 0, y >= 0, x + tw <= W, y + th <= H, d.count == tw * th * 4 + 16 else { throw NSError(domain: "tiles", code: 4) }
                        for row in 0..<th {
                            try out.seek(toOffset: UInt64(((y + row) * W + x) * 4))
                            out.write(d.subdata(in: (row * tw * 4)..<((row + 1) * tw * 4)))
                        }
                        covered += tw * th
                    }
                    // 每一塊都要剛好鋪滿（不能少一塊、不能重疊）
                    guard covered == W * H else { throw NSError(domain: "tiles", code: 5) }
                    var tail = [UInt8](repeating: 0, count: 16)
                    tail[0] = 0x41; tail[1] = 0x42; tail[2] = 0x50; tail[3] = 0x58
                    for (o, v) in [(4, W), (8, H)] { for k in 0..<4 { tail[o + k] = UInt8((v >> (8 * k)) & 255) } }
                    if p3 { tail[12] = 1 }
                    /* 照片交給原生合成時每一塊的照片格子是挖空的：拼好的這張也要標「有透明」，不然透明的地方會被當成黑色蓋在照片上（12/7 CI 平均差 72） */
                    if !cellList.isEmpty { tail[13] = 1 }
                    try out.seek(toOffset: UInt64(W * H * 4)); out.write(Data(tail))
                    try out.close()
                    // 拼好的這張就是一般的 .abpx：照原本的 encode 編碼（保留色彩空間）
                    guard let tilesImg = ABAIImageCore.ciImage(big) else { throw NSError(domain: "tiles", code: 6) }
                    var img = tilesImg
                    if !cellList.isEmpty {
                        var sp: ABAICollageLayerView.Spatial? = nil
                        if let s = spatialWork {
                            guard let layers = ABAIOptics.shared.sceneLayers(s.fx, working: s.px, s.w, s.h), !layers.isEmpty else { throw NSError(domain: "tiles", code: 8) }
                            let ims = layers.compactMap { t in CIImage(mtlTexture: t.0, options: [.colorSpace: NSNull()]).map { (image: $0, strength: t.1, mix: t.2) } }
                            guard ims.count == layers.count else { throw NSError(domain: "tiles", code: 9) }
                            sp = .init(key: "export", layers: ims, scene: CGRect(x: 0, y: 0, width: W, height: H))
                        }
                        guard let composed = NativeImagePlugin.composePhotos(cells: cellList, cubes: cubeTable, over: img, width: W, height: H, spatial: sp, hold: hold, after: series.isEmpty ? globCube : nil) else { throw NSError(domain: "tiles", code: 7) }
                        img = composed
                    }
                    if !series.isEmpty {
                        let fctx = CIContext(options: [.workingColorSpace: ABAIImageCore.linearP3, .cacheIntermediates: false])
                        let full = CGRect(x: 0, y: 0, width: W, height: H)
                        var flat = img.composited(over: CIImage(color: .black).cropped(to: full))
                        if !glow, let g = globCube { flat = ABAIImageCore.apply(cube: g, to: flat) }
                        /* 漏光、噪點、暗角：每一點只看自己的位置，直接算；其他交給特效引擎整張算 */
                        guard var fxd = ABAICollageLayerView.isPointFx(series) ? ABAICollageLayerView.applyPointFx(flat, series, photo: full)
                            : ABAICollageLayerView.fxImage(flat, series, cap: max(W, H), ctx: fctx) else { throw NSError(domain: "tiles", code: 10) }
                        if glow, let g = globCube { fxd = ABAIImageCore.apply(cube: g, to: fxd) }
                        /* 跟預覽一樣只有照片那幾格有特效：底色、間隔、邊框照網頁畫的那幾塊（照片格子在那幾塊上是挖空的） */
                        img = cellList.isEmpty ? fxd : tilesImg.composited(over: fxd).cropped(to: full)
                    }
                    let data = try ABAIImageCore.encode(img, format: format, quality: quality, space: CGColorSpace(name: p3 ? CGColorSpace.displayP3 : CGColorSpace.sRGB))
                    let file = ABAIImageCore.newFileURL(ext: format == .png ? "png" : (format == .jpeg ? "jpg" : "heic"))
                    try data.write(to: file)
                    try? FileManager.default.removeItem(at: big)
                    call.resolve(["path": file.path, "width": W, "height": H, "fxPath": series.isEmpty ? "" : ABAICollageLayerView.lastFxPath])
                } catch {
                    try? FileManager.default.removeItem(at: big)
                    call.reject("分塊存檔失敗：\(error.localizedDescription)")
                }
            }
        }
    }

    /// P5：照片從原圖畫在底下（套色表），網頁畫的那一張（照片格子挖空）疊在上面，最後鋪在不透明黑底上（成品一律不透明）。
    /// 畫法跟原生照片層（NativeCollageLayerPlugin 的 draw）一樣：照片整張縮放到它的位置、只露出格子範圍（對齊像素）、色表在縮放前套。
    /// 每張照片只解到成品需要的大小（ImageIO 解碼時就縮），同一張照片多格共用一份。任何一格讀不到就整個失敗（呼叫端改走原本的存法）
    static func composePhotos(cells: [[String: Any]], cubes: [String: ABAIImageCore.Cube], over tiles: CIImage, width W: Int, height H: Int, spatial: ABAICollageLayerView.Spatial? = nil,
                              hold: Bool = false, after: ABAIImageCore.Cube? = nil) -> CIImage? {
        /* hold＝整體有特效：每一格先不套整體的顏色。光暈層疊好之後才套（after）；整張特效的那一種由呼叫端套 */
        let Hf = CGFloat(H)
        var decoded: [String: CIImage] = [:]
        var need: [String: Int] = [:]
        struct C { let path: String; let rect: CGRect; let place: CGRect; let cube: String?; var gcube: String? = nil; var seam: ABAICollageLayerView.Seam? = nil; var optics: [String: Double]? = nil }
        var list: [C] = []
        for o in cells {
            func d(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
            guard let p = o["path"] as? String, let l = d("l"), let t = d("t"), let r = d("r"), let b = d("b"),
                  let ix = d("ix"), let iy = d("iy"), let iw = d("iw"), let ih = d("ih"), iw > 0, ih > 0, r > l, b > t else { return nil }
            var c = C(path: p, rect: CGRect(x: l, y: t, width: r - l, height: b - t), place: CGRect(x: ix, y: iy, width: iw, height: ih), cube: o["cube"] as? String)
            if let sm = o["seam"] as? [String: Any] {
                func e(_ k: String) -> CGFloat? { (sm[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
                guard let g = (sm["g"] as? NSNumber)?.intValue, let ex = e("ex"), let ey = e("ey"), let ew = e("ew"), let eh = e("eh"),
                      let el = e("el"), let et = e("et"), let er = e("er"), let eb = e("eb"), ew > 0, eh > 0 else { return nil }
                c.seam = .init(g: g, box: CGRect(x: ex, y: ey, width: ew, height: eh), left: el, top: et, right: er, bottom: eb)
            }
            if let op = o["optics"] as? [String: Any] { c.optics = op.compactMapValues { ($0 as? NSNumber)?.doubleValue } }
            c.gcube = o["gcube"] as? String
            for k in [c.cube, c.gcube] { if let k = k, cubes[k] == nil { return nil } }
            list.append(c)
            need[p] = max(need[p] ?? 0, Int(max(iw, ih).rounded(.up)))
        }
        for (p, side) in need {
            guard let url = ABAIImageCore.fileURL(from: p) else { return nil }
            /* 原圖本身比需要的小：照原圖大小（不放大解碼） */
            let full = ABAIImageCore.pixelSize(of: url).map { Int(max($0.width, $0.height)) } ?? side
            guard let cg = ABAIImageCore.downsample(url, maxPixel: min(side, max(1, full))) else { return nil }
            decoded[p] = CIImage(cgImage: cg)
        }
        var out = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 1)).cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
        /* 無縫（P4）：同一組照片加權平均（公式同預覽，見 ABAICollageLayerView 的 seam 核心），整組畫完才放上去 */
        let zero = out
        var acc: (g: Int, sum: CIImage, cov: CIImage, clip: CGRect, glob: ABAIImageCore.Cube?)? = nil
        func flush() -> Bool {
            guard let a = acc else { return true }
            acc = nil
            guard let k = ABAICollageLayerView.seamDiv, var res = k.apply(extent: a.clip, arguments: [a.sum, a.cov]) else { return false }
            if let g = a.glob { res = ABAIImageCore.apply(cube: g, to: res) }   // 整體的顏色：融合好之後才套（同預覽）
            out = res.cropped(to: a.clip).composited(over: out)
            return true
        }
        for c in list {
            if let a = acc, c.seam?.g != a.g, !flush() { return nil }
            guard let im = decoded[c.path] else { return nil }
            let e = im.extent
            guard e.width > 0, e.height > 0 else { return nil }
            var src = im
            /* 順序同預覽（見 NativeCollageLayerPlugin 的 draw）：發光類特效 → 照片自己的顏色 → 其他特效 → 整體的顏色 */
            let own = c.cube.flatMap { cubes[$0] }, glob = hold ? nil : c.gcube.flatMap { cubes[$0] }
            let late = c.optics.map(ABAICollageLayerView.isGlow) ?? false
            if let cube = own, !late { src = ABAIImageCore.apply(cube: cube, to: src) }
            /* 12/8 深夜：照片自己的特效（跟原生照片層預覽同一套）。一般特效：在成品需要的大小（超過 4096 分條算，≤8192）算好再當作照片放上去 */
            let placeCI = CGRect(x: c.place.minX, y: Hf - c.place.maxY, width: c.place.width, height: c.place.height)
            if let o = c.optics, ABAICollageLayerView.isGeneralFx(o) {
                guard let fxSrc = ABAICollageLayerView.fxImage(src, o, cap: min(8192, Int(max(c.place.width, c.place.height).rounded(.up))), ctx: ABAIImageCore.context) else { return nil }
                src = fxSrc
            }
            let e2 = src.extent
            let sx = c.place.width / e2.width, sy = c.place.height / e2.height
            var img = src
                .transformed(by: CGAffineTransform(translationX: -e2.minX, y: -e2.minY))
                .samplingLinear()
                .transformed(by: CGAffineTransform(scaleX: sx, y: sy))
                .transformed(by: CGAffineTransform(translationX: c.place.minX, y: Hf - c.place.maxY))
            if let o = c.optics, !ABAICollageLayerView.isGeneralFx(o) {
                if ABAICollageLayerView.isPointFx(o) {
                    guard let r = ABAICollageLayerView.applyPointFx(img.clampedToExtent().cropped(to: placeCI.integral), o, photo: placeCI) else { return nil }
                    img = r
                } else {
                    guard let layers = ABAICollageLayerView.opticLayers(src, o, ctx: ABAIImageCore.context),
                          let r = ABAICollageLayerView.applyOptics(img.clampedToExtent().cropped(to: placeCI.integral), .init(key: "", layers: layers, scene: c.place), k: 1, height: Hf) else { return nil }
                    img = r
                }
            }
            if let cube = own, late { img = ABAIImageCore.apply(cube: cube, to: img) }
            if let cube = glob, c.seam == nil { img = ABAIImageCore.apply(cube: cube, to: img) }
            let l = c.rect.minX.rounded(), r = c.rect.maxX.rounded(), t = c.rect.minY.rounded(), b = c.rect.maxY.rounded()
            let clip = CGRect(x: l, y: Hf - b, width: r - l, height: b - t)
            guard clip.width > 0, clip.height > 0 else { continue }
            if let sm = c.seam {
                if acc == nil { acc = (sm.g, zero, zero, clip, glob) }
                guard var a = acc else { return nil }
                let box = CGRect(x: sm.box.minX, y: Hf - sm.box.maxY, width: sm.box.width, height: sm.box.height)
                let band = CIVector(x: sm.left, y: sm.bottom, z: sm.right, w: sm.top)
                guard let wk = ABAICollageLayerView.seamWeight, let ak = ABAICollageLayerView.seamAdd, let ck = ABAICollageLayerView.seamCov,
                      let w = wk.apply(extent: a.clip, arguments: [CIVector(cgRect: box), band]),
                      let sum = ak.apply(extent: a.clip, arguments: [a.sum, img.clampedToExtent(), w]),
                      let cov = ck.apply(extent: a.clip, arguments: [a.cov, w]) else { return nil }
                a.sum = sum; a.cov = cov; acc = a
                continue
            }
            out = img.clampedToExtent().cropped(to: clip).composited(over: out)
        }
        if !flush() { return nil }
        /* 整體柔光／光暈：疊在照片上（跟預覽一樣只照片那幾格看得到：其他地方被網頁畫的那幾塊蓋住） */
        if let sp = spatial {
            guard let shown = ABAICollageLayerView.applyOptics(out, sp, k: 1, height: Hf) else { return nil }
            out = shown.cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
        }
        if let g = after { out = ABAIImageCore.apply(cube: g, to: out) }
        return tiles.composited(over: out).cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
    }

    /// 只刪 App 自己的檔案（暫存資料夾、相機相簿資料夾）
    @objc func remove(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.resolve(); return }
        let p = url.standardizedFileURL.path
        guard p.hasPrefix(ABAIImageCore.tempDir.standardizedFileURL.path) || p.hasPrefix(ABAIImageCore.keepDir.standardizedFileURL.path) else { call.resolve(); return }
        try? FileManager.default.removeItem(at: url)
        call.resolve()
    }

    /// 相機相簿資料夾現在的位置。App 更新後整個 App 資料夾的路徑會換（檔案還在），網頁要用這個把記住的舊路徑換過來
    /// 也可以帶 paths：回傳其中已經不存在的（missing）
    @objc func keepDir(_ call: CAPPluginCall) {
        let paths = (call.getArray("paths") as? [String]) ?? []
        let missing = paths.filter { p in
            guard let u = ABAIImageCore.fileURL(from: p) else { return true }
            return !FileManager.default.fileExists(atPath: u.path)
        }
        call.resolve(["path": ABAIImageCore.keepDir.standardizedFileURL.path, "missing": missing])
    }

    // ── 草稿用的照片檔 ─────────────────────────────────────────────
    // 草稿不再把照片的位元組複製進網頁的資料庫：原生檔案「複製」進草稿資料夾，草稿只記路徑。
    // APFS 上 copyItem 是檔案複製（clonefile）：不實際複製資料、不多佔空間、幾乎瞬間完成。
    // 放在 Application Support（系統清暫存不會清到），並且不進 iCloud 備份。
    private static let draftDir: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        var dir = base.appendingPathComponent("abai-drafts", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var rv = URLResourceValues(); rv.isExcludedFromBackup = true
        try? dir.setResourceValues(rv)
        return dir
    }()

    /// 草稿裡記的是「檔名」：App 更新後沙盒路徑可能改變，所以一律用現在的資料夾＋檔名找檔案。
    /// 舊格式（完整路徑）只認得在 abai-drafts 底下的：取最後的檔名。其他任何路徑都不接受（不會碰到草稿資料夾以外的檔案）
    private static func draftURL(_ ref: String) -> URL? {
        let name: String
        if ref.contains("/") {
            guard ref.contains("/abai-drafts/") else { return nil }
            name = (ref as NSString).lastPathComponent
        } else { name = ref }
        guard !name.isEmpty, name != ".", name != "..", !name.hasPrefix(".") else { return nil }
        return draftDir.appendingPathComponent(name, isDirectory: false)
    }

    /// 把一個原生檔案放進草稿資料夾，回傳草稿裡的檔名（已經在裡面就原樣回傳）
    @objc func draftFile(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        queue.async {
            let fm = FileManager.default
            let dir = Self.draftDir.resolvingSymlinksInPath().path
            let src = url.resolvingSymlinksInPath()
            var isDir: ObjCBool = false
            guard fm.fileExists(atPath: src.path, isDirectory: &isDir), !isDir.boolValue else { call.reject("檔案不見了"); return }
            if src.path.hasPrefix(dir + "/") { call.resolve(["path": src.path, "name": src.lastPathComponent]); return }
            let ext = src.pathExtension.isEmpty ? "jpg" : src.pathExtension
            let dest = Self.draftDir.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext)
            do { try fm.copyItem(at: src, to: dest); call.resolve(["path": dest.path, "name": dest.lastPathComponent]) }
            catch { call.reject(error.localizedDescription) }
        }
    }

    /// 草稿資料夾的整理：keep（檔名）以外的檔案刪掉；回傳 keep 裡不存在的（給接回草稿時判斷哪張不見了）、以及資料夾現在的位置。
    /// prune 給 false 就只檢查、不刪。只會動草稿資料夾裡面的檔案
    @objc func draftFiles(_ call: CAPPluginCall) {
        let keep = (call.getArray("keep") as? [String]) ?? []
        let prune = call.getBool("prune") ?? true
        queue.async {
            let fm = FileManager.default
            let keepNames = Set(keep.compactMap { Self.draftURL($0)?.lastPathComponent })
            let missing = keep.filter { r in
                guard let u = Self.draftURL(r) else { return true }
                return !fm.fileExists(atPath: u.path)
            }
            var removed = 0
            if prune, let items = try? fm.contentsOfDirectory(at: Self.draftDir, includingPropertiesForKeys: nil) {
                for it in items where !keepNames.contains(it.lastPathComponent) {
                    if (try? fm.removeItem(at: it)) != nil { removed += 1 }
                }
            }
            call.resolve(["missing": missing, "removed": removed, "dir": Self.draftDir.path])
        }
    }

    /// 暫存資料夾裡的檔案搬進相機相簿資料夾（永久保存），回傳新路徑。已經在裡面就原樣回傳
    @objc func persist(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        queue.async {
            let keep = ABAIImageCore.keepDir.standardizedFileURL.path
            if url.standardizedFileURL.path.hasPrefix(keep) { call.resolve(["path": url.path]); return }
            let ext = url.pathExtension.isEmpty ? "jpg" : url.pathExtension
            let dest = ABAIImageCore.keepDir.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext)
            do {
                if url.standardizedFileURL.path.hasPrefix(ABAIImageCore.tempDir.standardizedFileURL.path) { try FileManager.default.moveItem(at: url, to: dest) }
                else { try FileManager.default.copyItem(at: url, to: dest) }
                call.resolve(["path": dest.path])
            } catch { call.reject(error.localizedDescription, ABAIImageCore.isDiskFull(error) ? "disk_full" : nil) }
        }
    }

    /// 存檔開始時呼叫：切到背景後系統會再多給幾十秒把事情做完
    @objc func beginBackgroundTask(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let id = self.nextTask; self.nextTask += 1
            var task: UIBackgroundTaskIdentifier = .invalid
            task = UIApplication.shared.beginBackgroundTask(withName: call.getString("name") ?? "abai-export") { [weak self] in
                UIApplication.shared.endBackgroundTask(task)
                self?.tasks[id] = nil
                self?.notifyListeners("backgroundTaskExpired", data: ["id": id])
            }
            self.tasks[id] = task
            call.resolve(["id": id])
        }
    }

    @objc func endBackgroundTask(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        DispatchQueue.main.async {
            if let t = self.tasks.removeValue(forKey: id) { UIApplication.shared.endBackgroundTask(t) }
            call.resolve()
        }
    }
}



// LinearRaw DNG: already rendered RGB, not Bayer sensor samples.
// A single uncompressed strip, streamed in bands to bound scratch memory.
enum ABAILinearDNG {
    private static func le<T: FixedWidthInteger>(_ v: T) -> Data {
        withUnsafeBytes(of: v.littleEndian) { Data($0) }
    }
    static func write(_ image: CGImage, to url: URL) throws {
        let w = image.width, h = image.height
        guard w > 0, h > 0, w <= 65535, h <= 65535, w*h <= 100_000_000,
              let space = CGColorSpace(name: CGColorSpace.linearDisplayP3) else { throw CocoaError(.fileWriteUnknown) }
        var entries: [(UInt16,UInt16,UInt32,Data)] = []
        func short(_ tag: UInt16, _ n: UInt16) { entries.append((tag,3,1,le(n))) }
        func long(_ tag: UInt16, _ n: Int) { entries.append((tag,4,1,le(UInt32(n)))) }
        func ascii(_ tag: UInt16, _ value: String) {
            let bytes = Data(value.utf8)+Data([0])
            entries.append((tag,2,UInt32(bytes.count),bytes))
        }
        long(254,0); long(256,w); long(257,h)
        entries.append((258,3,3,Data([16,0,16,0,16,0])))
        short(259,1); short(262,34892); ascii(271,"ABAI"); ascii(272,"Linear RGB")
        long(273,0); short(274,1); short(277,3); long(278,h); long(279,w*h*6); short(284,1)
        ascii(305,"ABAI")
        entries.append((50706,1,4,Data([1,4,0,0])))
        entries.append((50707,1,4,Data([1,1,0,0])))
        ascii(50708,"ABAI Linear RGB")
        entries.append((50717,4,3,le(UInt32(65535))+le(UInt32(65535))+le(UInt32(65535))))
        // ColorMatrix1: XYZ D65 to linear Display P3, scaled by 10^7.
        var matrix = Data()
        for n: Int32 in [24934969,-9313836,-4027108,-8294890,17626641,236247,358458,-761724,9568845] {
            matrix.append(le(n)); matrix.append(le(Int32(10000000)))
        }
        entries.append((50721,10,9,matrix))
        var neutral = Data()
        for _ in 0..<6 { neutral.append(le(UInt32(1))) }
        entries.append((50728,5,3,neutral)); short(50778,21)
        var header = Data([73,73,42,0,8,0,0,0])
        header.append(le(UInt16(entries.count)))
        var extra = Data(), offsetIndex = 0
        let base = 14+entries.count*12
        for (tag,type,count,bytes) in entries {
            header.append(le(tag)); header.append(le(type)); header.append(le(count))
            if tag == 273 { offsetIndex = header.count }
            if bytes.count <= 4 {
                header.append(bytes); header.append(Data(repeating:0,count:4-bytes.count))
            } else {
                header.append(le(UInt32(base+extra.count))); extra.append(bytes)
                if extra.count%2 != 0 { extra.append(0) }
            }
        }
        header.append(le(UInt32(0))); header.append(extra)
        header.replaceSubrange(offsetIndex..<offsetIndex+4,with:le(UInt32(header.count)))
        try header.write(to:url,options:.withoutOverwriting)
        do {
            let file = try FileHandle(forWritingTo:url)
            defer { try? file.close() }
            try file.seekToEnd()
            for top in stride(from:0,to:h,by:128) {
                try autoreleasepool {
                    let rows = min(128,h-top)
                    let flags = CGBitmapInfo.byteOrder16Little.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue
                    guard let ctx = CGContext(data:nil,width:w,height:rows,bitsPerComponent:16,bytesPerRow:w*8,space:space,bitmapInfo:flags),
                          let mem = ctx.data else { throw CocoaError(.fileWriteUnknown) }
                    let rect = CGRect(x:0,y:0,width:w,height:rows)
                    ctx.setFillColor(gray:1,alpha:1); ctx.fill(rect)
                    ctx.draw(image,in:CGRect(x:0,y:top+rows-h,width:w,height:h))
                    ctx.flush()
                    let pixels = mem.assumingMemoryBound(to:UInt16.self)
                    for i in 0..<(w*rows) {
                        pixels[3*i] = pixels[4*i]
                        pixels[3*i+1] = pixels[4*i+1]
                        pixels[3*i+2] = pixels[4*i+2]
                    }
                    try file.write(contentsOf: Data(bytes:mem,count:w*rows*6))
                }
            }
            try file.synchronize()
        } catch { try? FileManager.default.removeItem(at:url); throw error }
    }
}
