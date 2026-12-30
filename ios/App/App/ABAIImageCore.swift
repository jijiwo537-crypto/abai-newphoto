//
//  ABAIImageCore.swift
//  ABAI — 原生影像核心（App 與相簿編輯擴充共用）
//
//  所有原生外掛共用這一份：
//    ‧ 一個 Core Image context：工作色域是「線性、可延伸的 Display P3」，中間結果用 16 位元浮點。
//      調色時不會因為 8 位元而出現色階斷層，超過 1.0 的亮部（HDR）也不會被切掉。
//    ‧ ImageIO 縮小解碼：讀檔時就只解出需要的大小，4800 萬像素的照片不必整張解開。
//    ‧ 編碼：JPEG（P3）、HEIC、10 位元 HEIC，以及 iOS 18 起帶增益圖的 HDR。
//    ‧ 濾鏡 LUT：讀網頁那邊同一批 8×8 分塊的 webp，換成 Core Image 的 3D 色彩表。
//

import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import ImageIO
import UniformTypeIdentifiers

/// App 和相簿編輯擴充共用的編輯清單格式（存在 Photos 的 adjustmentData 裡）
enum ABAIAdjustment {
    static let formatIdentifier = "com.abai.photo.edits"
    static let formatVersion = "1"
}

enum ABAIImageCore {
    /// 讀照片給原生拼圖：照 EXIF 方向轉正、長邊最多 3072（4800 萬像素的原圖不整張解開，記憶體才不會爆）。
    /// 回傳照片＋轉正後的原始尺寸（網頁的 naturalWidth／naturalHeight，算底圖工作尺寸用）
    static func loadCollagePhoto(_ path: String, maxSide: Int = 3072) -> (img: CGImage, w: Int, h: Int)? {
        let url = path.hasPrefix("file://") ? URL(string: path) : URL(fileURLWithPath: path)
        guard let u = url, let src = CGImageSourceCreateWithURL(u as CFURL, nil),
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let pw = props[kCGImagePropertyPixelWidth] as? Int, let ph = props[kCGImagePropertyPixelHeight] as? Int, pw > 0, ph > 0 else { return nil }
        let orient = props[kCGImagePropertyOrientation] as? Int ?? 1
        let (w, h) = orient >= 5 && orient <= 8 ? (ph, pw) : (pw, ph)
        let opts: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                     kCGImageSourceThumbnailMaxPixelSize: min(maxSide, max(w, h)), kCGImageSourceShouldCacheImmediately: true]
        guard let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
        return (img, w, h)
    }


    // MARK: 色域與 context

    static let linearP3 = CGColorSpace(name: CGColorSpace.extendedLinearDisplayP3)!
    static let displayP3 = CGColorSpace(name: CGColorSpace.displayP3)!
    static let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!

    /// 共用的 context。每次新建會重新配置 GPU 資源，所以整個 App 只有一個。
    static let context: CIContext = CIContext(options: [
        .workingColorSpace: linearP3,
        .workingFormat: CIFormat.RGBAh,
        .cacheIntermediates: false,
    ])

    // MARK: 暫存檔

    /// App 自己的暫存資料夾。系統空間不夠時會清這裡，所以只放「可以重做」的東西。
    static let tempDir: URL = {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("abai", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    /// 相機的相簿（App 裡那一個）的照片：放在 Application Support，不會被系統清暫存清掉、App 更新也還在
    static let keepDir: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        let dir = base.appendingPathComponent("abai-camera-roll", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    static func newFileURL(ext: String) -> URL {
        tempDir.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext)
    }

    /// 網頁傳來的路徑可能帶 file:// 或 capacitor 的前綴，統一成檔案 URL
    static func fileURL(from path: String) -> URL? {
        if path.hasPrefix("file://") { return URL(string: path) }
        if let r = path.range(of: "/_capacitor_file_") {
            return URL(fileURLWithPath: String(path[r.upperBound...]).removingPercentEncoding ?? String(path[r.upperBound...]))
        }
        if path.hasPrefix("/") { return URL(fileURLWithPath: path) }
        return nil
    }

    // MARK: 讀取

    /// 原圖的像素尺寸（已經照 EXIF 方向轉正）。只讀檔頭，不解碼。
    static func pixelSize(of url: URL) -> CGSize? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let w = props[kCGImagePropertyPixelWidth] as? Int,
              let h = props[kCGImagePropertyPixelHeight] as? Int else { return nil }
        let orientation = props[kCGImagePropertyOrientation] as? Int ?? 1
        return orientation >= 5 ? CGSize(width: h, height: w) : CGSize(width: w, height: h)
    }

    /// 縮小解碼：長邊最多 maxPixel，轉正方向，保留原本的色彩描述檔。
    /// 對 JPEG／HEIC，ImageIO 會在解碼時就降取樣，記憶體只花在小圖上。
    /// likeWeb：要跟網頁把照片畫進畫布的那張一樣（修圖預覽的工作圖），見 halved
    static func downsample(_ url: URL, maxPixel: Int, likeWeb: Bool = false) -> CGImage? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        if let cg = autoreleasepool(invoking: { halved(src, max(1, maxPixel), likeWeb) }) { return cg }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: max(1, maxPixel),
        ]
        return CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary)
    }

    /// 12/22：先請 ImageIO 解成 1/2、1/4、1/8（解碼時就縮），再高品質縮到剛好 —— WebKit 把照片畫進畫布就是這樣做，挑幾分之一也照它的規則。
    /// 直接叫 ImageIO 做縮圖，HEIC（iPhone 相機預設）用的是會出現毛邊的縮法：跟原圖真值平均差 4～11、邊緣最大 212 階（這個做法 1.3～3.3、最大 71，時間一樣），
    /// 而且跟網頁畫的不一樣，修圖預覽從網頁換成原生的那一刻邊緣會跳一下（最大 154 → 20 階）。量法見 tests/native-parity/preview。
    /// JPEG、PNG 直接縮圖的結果跟這個做法逐點相同，一般用途照舊；修圖預覽的 JPEG 另外多解一級：硬體解碼縮一半時顏色會先糊掉（小塊顏色褪 20 階），網頁不會。
    /// 不適用（超過 8 位元、不用縮、讀不到尺寸）回 nil，照舊走 ImageIO
    private static func halved(_ src: CGImageSource, _ side: Int, _ likeWeb: Bool) -> CGImage? {
        guard let type = CGImageSourceGetType(src) as String?, let p = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let w = p[kCGImagePropertyPixelWidth] as? Int, let h = p[kCGImagePropertyPixelHeight] as? Int, w > 0, h > 0, max(w, h) > side,
              (p[kCGImagePropertyDepth] as? Int ?? 8) == 8, likeWeb || type.hasPrefix("public.hei") else { return nil }
        var f = 1; while f < 8, max(w, h) / (f * 2) >= side, w * h / (f * f) >= 5 << 20 { f *= 2 }
        let flat = likeWeb && type == "public.jpeg" && f > 1; if flat { f /= 2 }
        guard let cg = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceSubsampleFactor: f, kCGImageSourceShouldCache: false] as CFDictionary), cg.bitsPerComponent == 8 else { return nil }
        /* 轉正後的大小：網頁的工作圖寬高是無條件捨去（ImageEditor），差一個像素整張就對不齊同一個格子 */
        let o = p[kCGImagePropertyOrientation] as? Int ?? 1, turned = o >= 5 && o <= 8, k = Double(side) / Double(max(w, h)), n = { (v: Int) in max(1, likeWeb ? Int(Double(v) * k + 1e-6) : Int((Double(v) * k).rounded())) }
        let W = n(turned ? h : w), H = n(turned ? w : h), x = CGFloat(W), y = CGFloat(H), cs = cg.colorSpace.flatMap { $0.model == .rgb && $0.supportsOutput ? $0 : nil } ?? CGColorSpace(name: CGColorSpace.sRGB)!
        func sheet(_ w: Int, _ h: Int, _ q: CGInterpolationQuality) -> CGContext? { let g = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: (hasAlpha(cg) ? CGImageAlphaInfo.premultipliedLast : .noneSkipLast).rawValue); g?.interpolationQuality = q; return g }
        var pic = cg
        /* 要先一比一攤平：直接縮著畫的話，CG 會自己叫解碼器縮一半，顏色又糊掉。攤平後每四格平均成一半（跟網頁的軟體解碼最接近：上屏後平均差 1.1，不先縮一半是 2.2） */
        if flat { for (d, q) in [(1, CGInterpolationQuality.none), (2, .low)] { let hw = (cg.width + d - 1) / d, hh = (cg.height + d - 1) / d
            guard let a = sheet(hw, hh, q) else { return nil }; a.draw(pic, in: CGRect(x: 0, y: 0, width: hw, height: hh)); guard let m = a.makeImage() else { return nil }; pic = m } }
        guard let g = sheet(W, H, .high) else { return nil }
        switch o {   // EXIF 方向（CG 的 y 朝上）
        case 2: g.concatenate(CGAffineTransform(a: -1, b: 0, c: 0, d: 1, tx: x, ty: 0))
        case 3: g.concatenate(CGAffineTransform(a: -1, b: 0, c: 0, d: -1, tx: x, ty: y))
        case 4: g.concatenate(CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: y))
        case 5: g.concatenate(CGAffineTransform(a: 0, b: -1, c: -1, d: 0, tx: x, ty: y))
        case 6: g.concatenate(CGAffineTransform(a: 0, b: -1, c: 1, d: 0, tx: 0, ty: y))
        case 7: g.concatenate(CGAffineTransform(a: 0, b: 1, c: 1, d: 0, tx: 0, ty: 0))
        case 8: g.concatenate(CGAffineTransform(a: 0, b: 1, c: -1, d: 0, tx: x, ty: 0))
        default: break
        }
        g.draw(pic, in: CGRect(x: 0, y: 0, width: turned ? y : x, height: turned ? x : y))
        return g.makeImage()
    }

    /// 讀成 Core Image 影像（轉正方向）。expandHDR：照片帶 HDR 增益圖時，展開成真正的高動態範圍（iOS 18 起）。
    /// 編輯器的構圖（裁切、旋轉、翻轉、微調角度、梯形、縮放平移）：網頁算好的 3×3 投影矩陣（列優先，
    /// 「輸出像素 ← 原圖像素」，座標原點在左上、y 往下，見 utils/compose.ts 的 geoHomography），輸出 outW×outH。
    /// 在原生的浮點流程裡做，構圖過的照片存檔也不會先降成 8 位元
    static func warp(_ input: CIImage, homography m: [Double], outW: Int, outH: Int) -> CIImage? {
        guard m.count == 9, outW > 0, outH > 0 else { return nil }
        let e = input.extent
        guard e.width > 0, e.height > 0, !e.isInfinite else { return nil }
        let img = input.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
        let W = Double(e.width), H = Double(e.height), oh = Double(outH)
        /* 原圖的一個角（網頁座標）→ 輸出的位置（Core Image 座標，y 往上） */
        func corner(_ x: Double, _ y: Double) -> CIVector? {
            let w = m[6] * x + m[7] * y + m[8]
            guard abs(w) > 1e-12 else { return nil }
            return CIVector(x: (m[0] * x + m[1] * y + m[2]) / w, y: oh - (m[3] * x + m[4] * y + m[5]) / w)
        }
        guard let tl = corner(0, 0), let tr = corner(W, 0), let br = corner(W, H), let bl = corner(0, H),
              let f = CIFilter(name: "CIPerspectiveTransform") else { return nil }
        f.setValue(img, forKey: kCIInputImageKey)
        f.setValue(tl, forKey: "inputTopLeft"); f.setValue(tr, forKey: "inputTopRight")
        f.setValue(br, forKey: "inputBottomRight"); f.setValue(bl, forKey: "inputBottomLeft")
        return f.outputImage?.cropped(to: CGRect(x: 0, y: 0, width: outW, height: outH))
    }

    static func ciImage(_ url: URL, expandHDR: Bool = false) -> CIImage? {
        if url.pathExtension.lowercased() == "abpx" { return rawPixels(url) }
        var opts: [CIImageOption: Any] = [.applyOrientationProperty: true]
        if expandHDR, #available(iOS 18.0, *) { opts[.expandToHDR] = true }
        return CIImage(contentsOf: url, options: opts)
    }

    /// 這張照片有沒有 HDR 增益圖（iPhone 拍的 HDR 照片、iOS 18 的 ISO 增益圖）
    static func hasGainMap(_ url: URL) -> Bool {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return false }
        if CGImageSourceCopyAuxiliaryDataInfoAtIndex(src, 0, kCGImageAuxiliaryDataTypeHDRGainMap) != nil { return true }
        if #available(iOS 18.0, *) {
            if CGImageSourceCopyAuxiliaryDataInfoAtIndex(src, 0, kCGImageAuxiliaryDataTypeISOGainMap) != nil { return true }
        }
        return false
    }

    /// 不透明度：檔案格式本身可能帶透明（PNG、HEIC 也可以）
    static func hasAlpha(_ image: CGImage) -> Bool {
        switch image.alphaInfo {
        case .none, .noneSkipFirst, .noneSkipLast: return false
        default: return true
        }
    }

    // MARK: 編碼

    enum Format: String { case jpeg, heic, heic10, png }

    /// 是不是手機空間不夠（寫檔失敗的原因）
    static func isDiskFull(_ error: Error?) -> Bool {
        guard let e = error as NSError? else { return false }
        if e.domain == NSCocoaErrorDomain && e.code == NSFileWriteOutOfSpaceError { return true }
        if e.domain == NSPOSIXErrorDomain && e.code == Int(ENOSPC) { return true }
        return isDiskFull(e.userInfo[NSUnderlyingErrorKey] as? Error)
    }

    enum CoreError: LocalizedError {
        case decode, encode, unsupported(String)
        var errorDescription: String? {
            switch self {
            case .decode: return "讀不出影像"
            case .encode: return "編碼失敗"
            case .unsupported(let s): return "這台裝置不支援：\(s)"
            }
        }
    }

    /// 網頁直接交過來的原始像素（.abpx，見 utils/nativeImage 的 pixelsToNativeFile）：
    /// RGBA 8 位元、不透明、由上往下一列一列；檔尾 16 位元組＝"ABPX"、寬、高、色彩空間（第 12 個位元組：1＝Display P3，其他＝sRGB）。
    /// 不經過 PNG：網頁不必壓縮、這裡不必解壓縮，像素一個不差。格式不對（長度、檔尾）一律回 nil，呼叫端照舊失敗退回
    static func rawPixels(_ url: URL) -> CIImage? {
        guard let data = try? Data(contentsOf: url, options: .alwaysMapped), data.count > 16 else { return nil }
        let t = [UInt8](data.suffix(16))
        guard t[0] == 0x41, t[1] == 0x42, t[2] == 0x50, t[3] == 0x58 else { return nil }
        func u32(_ o: Int) -> Int { Int(t[o]) | Int(t[o + 1]) << 8 | Int(t[o + 2]) << 16 | Int(t[o + 3]) << 24 }
        let w = u32(4), h = u32(8)
        guard w > 0, h > 0, w <= 30000, h <= 30000, w * h * 4 + 16 == data.count,
              let provider = CGDataProvider(data: data.prefix(w * h * 4) as CFData),
              /* 檔尾第 12 個位元組＝1：像素是 Display P3（網頁的廣色域畫布直接讀出來的），否則 sRGB */
              let space = CGColorSpace(name: t[12] == 1 ? CGColorSpace.displayP3 : CGColorSpace.sRGB),
              let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: space,
                               /* 檔尾第 13 個位元組＝1：有透明（非預乘；分塊存檔交給原生合成照片時，照片格子是挖空的） */
                               bitmapInfo: CGBitmapInfo(rawValue: (t[13] == 1 ? CGImageAlphaInfo.last : CGImageAlphaInfo.noneSkipLast).rawValue),
                               provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent) else { return nil }
        return CIImage(cgImage: cg)
    }

    /// 成品頁顯示用的小圖（長邊 maxPixel 的 JPEG）：成品頁不必把整張原尺寸成品解進網頁（十幾張就是好幾百 MB）
    static func writePreview(_ image: CIImage, maxPixel: Int, space: CGColorSpace?) -> URL? {
        let e = image.extent
        guard maxPixel > 0, e.width > 0, e.height > 0, !e.isInfinite else { return nil }
        let k = min(1, Double(maxPixel) / Double(max(e.width, e.height)))
        var small = image.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
        if k < 1 { small = small.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: k, kCIInputAspectRatioKey: 1]) }
        let opts: [CIImageRepresentationOption: Any] = [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.9]
        guard let d = context.jpegRepresentation(of: small, colorSpace: space ?? displayP3, options: opts) else { return nil }
        let out = newFileURL(ext: "jpg")
        do { try d.write(to: out); return out } catch { return nil }
    }

    /// 把 CGImage 寫成檔案，保留它自己的色彩描述檔（P3 照片維持 P3）
    static func write(_ image: CGImage, to url: URL, format: Format, quality: Double) throws {
        let type: UTType
        switch format {
        case .jpeg: type = .jpeg
        case .png: type = .png
        case .heic, .heic10: type = .heic
        }
        guard let dest = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, 1, nil) else { throw CoreError.encode }
        var props: [CFString: Any] = [:]
        if format != .png { props[kCGImageDestinationLossyCompressionQuality] = quality }
        CGImageDestinationAddImage(dest, image, props as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { throw CoreError.encode }
    }

    /// 把 Core Image 的結果編碼成檔案。hdr 有值時（iOS 18 起）額外寫進增益圖：
    /// 一般螢幕看到的是 SDR 那一張，支援 HDR 的螢幕會用增益圖把亮部真的提亮。
    /// space：輸出的色彩空間（預設 Display P3；網頁成品原樣存檔時用 sRGB，像素不經過轉換）
    static func encode(_ image: CIImage, format: Format, quality: Double, hdr: CIImage? = nil, space: CGColorSpace? = nil) throws -> Data {
        let cs = space ?? displayP3
        var opts: [CIImageRepresentationOption: Any] = [
            CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): quality,
        ]
        if let hdr = hdr {
            if #available(iOS 18.0, *) { opts[.hdrImage] = hdr }
        }
        let data: Data?
        switch format {
        case .jpeg:
            data = context.jpegRepresentation(of: image, colorSpace: cs, options: opts)
        case .png:
            data = context.pngRepresentation(of: image, format: .RGBA8, colorSpace: cs, options: [:])
        case .heic:
            data = context.heifRepresentation(of: image, format: .RGBA8, colorSpace: cs, options: opts)
        case .heic10:
            data = try context.heif10Representation(of: image, colorSpace: cs, options: opts)
        }
        guard let out = data else { throw CoreError.encode }
        return out
    }

    /// 把原圖的拍攝資訊（EXIF：機型、鏡頭、光圈、快門、ISO、拍攝時間；GPS；IPTC；TIFF 的廠牌、型號）寫進成品。
    /// 調色、濾鏡過程中這些資訊不會跟著影像往下傳，存出來的照片就會少了拍攝資訊。
    /// 只動檔頭的中繼資料，不重新壓縮影像（畫質不受影響）。方向一律寫 1（像素已經轉正）、不帶原圖的像素尺寸（可能裁切過）。
    static func copyMetadata(_ data: Data, from original: URL) -> Data {
        guard let orig = CGImageSourceCreateWithURL(original as CFURL, nil),
              let src = CGImageSourceCreateWithData(data as CFData, nil), let type = CGImageSourceGetType(src) else { return data }
        /* 首選：原圖的拍攝資訊整份複製（不逐欄轉換）。逐欄寫入時很多欄位寫不進去（ISO 是陣列、GPS 是一組座標、
           RAW 檔的資訊結構也不同），只會剩下鏡頭名稱那一欄 —— 整份複製才完整：機型、鏡頭、ISO、快門、光圈、時間、地點。
           只改兩處：方向一律是 1（像素已經轉正）、拿掉原圖的像素尺寸（可能裁切過） */
        if let whole = CGImageSourceCopyMetadataAtIndex(orig, 0, nil), let m = CGImageMetadataCreateMutableCopy(whole) {
            for path in ["exif:PixelXDimension", "exif:PixelYDimension", "tiff:ImageWidth", "tiff:ImageLength"] {
                CGImageMetadataRemoveTagWithPath(m, nil, path as CFString)
            }
            CGImageMetadataSetValueMatchingImageProperty(m, kCGImagePropertyTIFFDictionary, kCGImagePropertyTIFFOrientation, NSNumber(value: 1))
            let out = NSMutableData()
            if let dest = CGImageDestinationCreateWithData(out as CFMutableData, type, 1, nil) {
                let opts: [CFString: Any] = [kCGImageDestinationMetadata: m, kCGImageDestinationMergeMetadata: true]
                if CGImageDestinationCopyImageSource(dest, src, opts as CFDictionary, nil) { return out as Data }
            }
        }
        /* 退路：逐欄寫入（讀不到整份資訊時） */
        guard let props = CGImageSourceCopyPropertiesAtIndex(orig, 0, nil) as? [CFString: Any] else { return data }
        let meta = CGImageMetadataCreateMutable()
        var n = 0
        let skip: Set<String> = [kCGImagePropertyExifPixelXDimension as String, kCGImagePropertyExifPixelYDimension as String,
                                 kCGImagePropertyTIFFOrientation as String, kCGImagePropertyOrientation as String]
        for dict in [kCGImagePropertyExifDictionary, kCGImagePropertyGPSDictionary, kCGImagePropertyIPTCDictionary,
                     kCGImagePropertyExifAuxDictionary, kCGImagePropertyTIFFDictionary] {
            guard let d = props[dict] as? [CFString: Any] else { continue }
            for (k, v) in d where !skip.contains(k as String) {
                if CGImageMetadataSetValueMatchingImageProperty(meta, dict, k, v as CFTypeRef) { n += 1 }
            }
        }
        guard n > 0 else { return data }
        CGImageMetadataSetValueMatchingImageProperty(meta, kCGImagePropertyTIFFDictionary, kCGImagePropertyTIFFOrientation, NSNumber(value: 1))
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out as CFMutableData, type, 1, nil) else { return data }
        let opts: [CFString: Any] = [kCGImageDestinationMetadata: meta, kCGImageDestinationMergeMetadata: true]
        guard CGImageDestinationCopyImageSource(dest, src, opts as CFDictionary, nil) else { return data }
        return out as Data
    }

    /// 把拍照地點寫進照片的 GPS 資訊（只動檔頭的中繼資料，不重新壓縮影像）
    static func addGPS(_ data: Data, lat: Double, lon: Double, alt: Double?, time: Date) -> Data {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil), let type = CGImageSourceGetType(src) else { return data }
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out as CFMutableData, type, 1, nil) else { return data }
        let meta = CGImageMetadataCreateMutable()
        let utc = TimeZone(identifier: "UTC") ?? .current
        let df = DateFormatter(); df.timeZone = utc; df.locale = Locale(identifier: "en_US_POSIX"); df.dateFormat = "yyyy:MM:dd"
        let tf = DateFormatter(); tf.timeZone = utc; tf.locale = Locale(identifier: "en_US_POSIX"); tf.dateFormat = "HH:mm:ss.SS"
        var gps: [(CFString, CFTypeRef)] = [
            (kCGImagePropertyGPSLatitude, NSNumber(value: abs(lat))), (kCGImagePropertyGPSLatitudeRef, (lat >= 0 ? "N" : "S") as NSString),
            (kCGImagePropertyGPSLongitude, NSNumber(value: abs(lon))), (kCGImagePropertyGPSLongitudeRef, (lon >= 0 ? "E" : "W") as NSString),
            (kCGImagePropertyGPSDateStamp, df.string(from: time) as NSString), (kCGImagePropertyGPSTimeStamp, tf.string(from: time) as NSString),
        ]
        if let a = alt { gps += [(kCGImagePropertyGPSAltitude, NSNumber(value: abs(a))), (kCGImagePropertyGPSAltitudeRef, NSNumber(value: a < 0 ? 1 : 0))] }
        for (k, v) in gps { CGImageMetadataSetValueMatchingImageProperty(meta, kCGImagePropertyGPSDictionary, k, v) }
        let opts: [CFString: Any] = [kCGImageDestinationMetadata: meta, kCGImageDestinationMergeMetadata: true]
        guard CGImageDestinationCopyImageSource(dest, src, opts as CFDictionary, nil) else { return data }
        return out as Data
    }

    // MARK: 濾鏡 LUT

    struct Cube {
        let size: Int
        let data: Data          // size³ 個 RGBA Float32，紅色變化最快、藍色最慢
    }

    private static var cubeCache: [String: Cube] = [:]
    private static let cubeLock = NSLock()

    /// 讀網頁那批 LUT（8×8 分塊、每塊 size×size：藍色＝第幾塊，塊裡 x＝紅、y＝綠）
    static func cube(fromAtlas url: URL) -> Cube? {
        let key = url.path
        cubeLock.lock(); defer { cubeLock.unlock() }
        if let c = cubeCache[key] { return c }
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
              let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
        let w = img.width, h = img.height
        guard w == h, w % 8 == 0 else { return nil }
        /* 8×8 格、共 64 層藍色。每格可能是 64px（相機濾鏡）或更大（低保真那張是 128px）：
           一律做成 64³ 的色彩表，大格子就等距取 64 個點 —— 不能拿格子寬度當層數，會讀出界 */
        let tile = w / 8
        let size = min(tile, 64)
        guard size >= 2 else { return nil }
        let pick = { (n: Int) -> Int in tile == size ? n : Int((Double(n) * Double(tile - 1) / Double(size - 1)).rounded()) }
        // 一律用 sRGB 讀出 8 位元值：LUT 本身就是在 sRGB 編碼值上做的
        var px = [UInt8](repeating: 0, count: w * h * 4)
        let drawn: Bool = px.withUnsafeMutableBytes { buf in
            guard let ctx = CGContext(data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                      space: sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
            return true
        }
        guard drawn else { return nil }
        if url.lastPathComponent == "f3.webp" || url.lastPathComponent == "f19.webp" {
            repairAtlas(&px, width: w)
        }
        var floats = [Float](repeating: 0, count: size * size * size * 4)
        var o = 0
        for bi in 0..<size {
            /* 層數不是 64 的時候（小於 64px 的格子）一樣要對到正確的藍色層 */
            let b = size == 64 ? bi : Int((Double(bi) * 63 / Double(size - 1)).rounded())
            let tx = (b % 8) * tile, ty = (b / 8) * tile
            for g in 0..<size {
                for r in 0..<size {
                    let i = ((ty + pick(g)) * w + tx + pick(r)) * 4
                    floats[o] = Float(px[i]) / 255
                    floats[o + 1] = Float(px[i + 1]) / 255
                    floats[o + 2] = Float(px[i + 2]) / 255
                    floats[o + 3] = 1
                    o += 4
                }
            }
        }
        let cube = Cube(size: size, data: floats.withUnsafeBufferPointer { Data(buffer: $0) })
        cubeCache[key] = cube
        return cube
    }

    /// 跟網頁 utils/lutAtlasRepair 同一個修法：只用同一塊內部的資料重建被壓縮污染的塊邊界
    private static func repairAtlas(_ px: inout [UInt8], width w: Int) {
        let tile = w / 8
        func smooth(_ x: Double) -> Double { let t = max(0, min(1, (x - 16) / 16)); return t * t * (3 - 2 * t) }
        for axis in 0..<2 {
            let before = px
            for by in 0..<8 { for bx in 0..<8 {
                for cross in 0..<tile { for side in 0..<2 { for d in 0..<2 { for k in 0..<3 {
                    func coord(_ n: Int) -> Int { side == 1 ? tile - 1 - n : n }
                    func index(_ n: Int) -> Int {
                        let x = bx * tile + (axis == 1 ? cross : coord(n))
                        let y = by * tile + (axis == 1 ? coord(n) : cross)
                        return (y * w + x) * 4 + k
                    }
                    let anchor = Double(before[index(2)])
                    let slope = (Double(before[index(4)]) - anchor) / 2
                    let predicted = max(0, min(255, anchor + Double(d - 2) * slope))
                    let i = index(d), delta = predicted - Double(before[i])
                    px[i] = UInt8(max(0, min(255, (Double(before[i]) + delta * smooth(abs(delta))).rounded())))
                }}}}
            }}
        }
    }

    /// 色溫：跟網頁觀景窗（components/Viewfinder.tsx 的 kelvinGain）同一條公式，在線性光上乘 R、B 增益、亮度不變
    static func kelvin(_ image: CIImage, _ k: Double) -> CIImage {
        let t = (k - 5000) / 5000 * 0.6
        var r = pow(2, t * 0.55), g = 1.0, b = pow(2, -t * 0.55)
        let n = r * 0.2126 + g * 0.7152 + b * 0.0722
        r /= n; g /= n; b /= n
        return image.applyingFilter("CIColorMatrix", parameters: [
            "inputRVector": CIVector(x: r, y: 0, z: 0, w: 0),
            "inputGVector": CIVector(x: 0, y: g, z: 0, w: 0),
            "inputBVector": CIVector(x: 0, y: 0, z: b, w: 0),
        ])
    }

    /* 銳化（12/12 從網頁搬到原生）：跟 utils/photoPixelCore 同一套 ——
       細節＝原圖（sRGB 編碼值）紅色通道減去上下左右四點平均，套完色後三個通道都加上 細節×½×k，k＝強度/100×0.59×2。
       加法在 sRGB 編碼值上做（跟網頁 8 位元那條一樣），做完轉回線性工作空間 */
    private static let sharpenAddKernel = CIColorKernel(source: """
    kernel vec4 abaiSharpenAdd(__sample c, __sample d, float k) { return vec4(c.rgb + d.r * k, c.a); }
    """)
    static func sharpen(_ colored: CIImage, source: CIImage, amount: Double) -> CIImage {
        guard amount > 0, amount.isFinite, let kern = sharpenAddKernel else { return colored }
        let ext = colored.extent
        guard !ext.isInfinite, !ext.isEmpty else { return colored }
        let weights = CIVector(values: [0, -0.25, 0, -0.25, 1, -0.25, 0, -0.25, 0], count: 9)
        let detail = source.applyingFilter("CILinearToSRGBToneCurve").clampedToExtent()
            .applyingFilter("CIConvolution3X3", parameters: ["inputWeights": weights, "inputBias": 0]).cropped(to: ext)
        let encoded = colored.applyingFilter("CILinearToSRGBToneCurve")
        let k = min(100, amount) / 100 * 0.59 * 2 * 0.5
        guard let out = kern.apply(extent: ext, arguments: [encoded, detail, k]) else { return colored }
        return out.applyingFilter("CISRGBToneCurveToLinear").cropped(to: ext)
    }

    /* 局部陰影／亮部（12/12 從網頁搬到原生）：跟 utils/localTone.makeLocalApplier 同一套 ——
       像素（sRGB 編碼 0…1）的亮度 Y → 保邊底圖雙線性四點、依「跟自己亮度差多少」加權（σ＝0.12）→ 這一帶的亮度 B →
       查增益表 → 提亮時亮部保護（最亮色版 0.75 以上漸少、不推過頂）→ 線性光裡乘上去 → 轉回編碼。
       底圖第 0 列是最上面（網頁的排法），CI 座標原點在左下，所以取樣時上下翻 */
    private static let localToneKernel = CIKernel(source: """
    float abaiLin(float v) { return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4); }
    float abaiEnc(float v) { return v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1.0 / 2.4) - 0.055; }
    float abaiRw(float d) { return 1.0 / (1.0 + d * d / 0.0144); }
    kernel vec4 abaiLocalTone(sampler s, sampler lin, sampler base, sampler gain, vec4 ext, vec2 bsz, float N) {
        vec2 dc = destCoord();
        vec4 c = sample(s, samplerCoord(s));
        vec3 e = clamp(c.rgb, 0.0, 1.0);
        float Y = dot(e, vec3(0.2126, 0.7152, 0.0722));
        float u = (dc.x - ext.x) / ext.z, v = 1.0 - (dc.y - ext.y) / ext.w;
        float fx = u * bsz.x - 0.5, fy = v * bsz.y - 0.5;
        float x0 = floor(fx), y0 = floor(fy), tx = fx - x0, ty = fy - y0;
        float xa = clamp(x0, 0.0, bsz.x - 1.0), xb = clamp(x0 + 1.0, 0.0, bsz.x - 1.0);
        float ya = bsz.y - 0.5 - clamp(y0, 0.0, bsz.y - 1.0), yb = bsz.y - 0.5 - clamp(y0 + 1.0, 0.0, bsz.y - 1.0);
        float b00 = sample(base, samplerTransform(base, vec2(xa + 0.5, ya))).r, b10 = sample(base, samplerTransform(base, vec2(xb + 0.5, ya))).r;
        float b01 = sample(base, samplerTransform(base, vec2(xa + 0.5, yb))).r, b11 = sample(base, samplerTransform(base, vec2(xb + 0.5, yb))).r;
        float w00 = (1.0 - tx) * (1.0 - ty) * abaiRw(Y - b00), w10 = tx * (1.0 - ty) * abaiRw(Y - b10);
        float w01 = (1.0 - tx) * ty * abaiRw(Y - b01), w11 = tx * ty * abaiRw(Y - b11);
        float ws = w00 + w10 + w01 + w11;
        float B = ws > 1e-6 ? (w00 * b00 + w10 * b10 + w01 * b01 + w11 * b11) / ws : (b00 + b10 + b01 + b11) * 0.25;
        B = clamp(B, 0.0, 1.0);
        float f = B * N, j = min(floor(f), N - 1.0);
        float g0 = sample(gain, samplerTransform(gain, vec2(j + 0.5, 0.5))).r, g1 = sample(gain, samplerTransform(gain, vec2(j + 1.5, 0.5))).r;
        float k = g0 + (g1 - g0) * (f - j);
        vec3 l = vec3(abaiLin(e.r), abaiLin(e.g), abaiLin(e.b));
        if (k > 1.0) {
            float M = max(e.r, max(e.g, e.b)), t = clamp((M - 0.75) / 0.25, 0.0, 1.0);
            k = 1.0 + (k - 1.0) * (1.0 - t * t * (3.0 - 2.0 * t));
            float mLin = max(l.r, max(l.g, l.b)), cap = mLin > 1e-6 ? 1.0 / mLin : 1e9;
            if (k > cap) k = cap < 1.0 ? 1.0 : cap;
        }
        vec4 o = sample(lin, samplerCoord(lin));
        return vec4(max(o.rgb * k, vec3(0.0)), o.a);
    }
    """)
    static func localTone(_ image: CIImage, base: Data, baseW: Int, baseH: Int, gain: Data) -> CIImage? {
        let ext = image.extent
        guard let kern = localToneKernel, !ext.isInfinite, !ext.isEmpty, baseW > 0, baseH > 0,
              base.count == baseW * baseH * 4, gain.count >= 8, gain.count % 4 == 0 else { return nil }
        let n = gain.count / 4
        let bImg = CIImage(bitmapData: base, bytesPerRow: baseW * 4, size: CGSize(width: baseW, height: baseH), format: .Rf, colorSpace: nil)
        let gImg = CIImage(bitmapData: gain, bytesPerRow: gain.count, size: CGSize(width: n, height: 1), format: .Rf, colorSpace: nil)
        /* 12/13：網頁的底圖、亮度、增益都是 sRGB 編碼值上算的。以前用「工作空間（線性 P3）＋sRGB 曲線」當編碼值，
           原圖不是 sRGB（P3 照片、發光先算那張被轉成 sRGB 再讀回、RAW）時跟網頁看到的數字不一樣 → 柔光＋陰影原生暗 8.8、RAW 亮 7.9。
           改成：判斷（亮度、增益、亮部保護）一律用真正的 sRGB 編碼值；乘上去則乘在原本的線性工作值上（線性空間互轉跟乘倍數可交換，
           sRGB 以外的廣色域顏色也不會被截掉） */
        guard let srgb = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        let enc = image.matchedFromWorkingSpace(to: srgb) ?? image.applyingFilter("CILinearToSRGBToneCurve")
        let args: [Any] = [enc, image, bImg, gImg, CIVector(x: ext.minX, y: ext.minY, z: ext.width, w: ext.height),
                           CIVector(x: CGFloat(baseW), y: CGFloat(baseH)), Double(n - 1)]
        guard let out = kern.apply(extent: ext, roiCallback: { i, r in i <= 1 ? r : (i == 2 ? bImg.extent : gImg.extent) }, arguments: args) else { return nil }
        return out.cropped(to: ext)
    }

    /* 顆粒（12/12 從網頁搬到原生）：跟編輯器 applyComplexEffects 第 1 步同一套 ——
       512×512 均勻隨機灰階圖樣，依長邊/1080 放大（雙線性）鋪滿，在 sRGB 編碼值上用「疊加」混合，不透明度＝強度/100×0.42。
       圖樣是隨機的，跟網頁那張逐點不會一樣；平均顏色和顆粒強度一樣 */
    private static let overlayKernel = CIColorKernel(source: """
    kernel vec4 abaiOverlay(__sample c, __sample n, float a) {
        vec3 b = clamp(c.rgb, 0.0, 1.0), s = n.rgb;
        vec3 o = mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
        return vec4(mix(c.rgb, o, a), c.a);
    }
    """)
    static func grain(_ image: CIImage, amount: Double) -> CIImage {
        let ext = image.extent
        guard amount > 0, amount.isFinite, let kern = overlayKernel, !ext.isInfinite, !ext.isEmpty else { return image }
        let n = 512
        var bytes = [UInt8](repeating: 255, count: n * n * 4)
        var rng = SystemRandomNumberGenerator()
        for i in stride(from: 0, to: bytes.count, by: 4) { let v = UInt8.random(in: 0...254, using: &rng); bytes[i] = v; bytes[i + 1] = v; bytes[i + 2] = v }
        /* colorSpace nil：不做色彩管理，取樣到的就是編碼值（跟網頁畫布一樣在編碼值上內插） */
        let tile = CIImage(bitmapData: Data(bytes), bytesPerRow: n * 4, size: CGSize(width: n, height: n), format: .RGBA8, colorSpace: nil)
        let s = max(ext.width, ext.height) / 1080
        let tiler = CIFilter.affineTile(); tiler.inputImage = tile; tiler.transform = CGAffineTransform(scaleX: s, y: s)
        guard let tiled = tiler.outputImage else { return image }
        let pattern = tiled.transformed(by: CGAffineTransform(translationX: ext.minX, y: ext.minY)).cropped(to: ext)
        let enc = image.applyingFilter("CILinearToSRGBToneCurve")
        guard let out = kern.apply(extent: ext, arguments: [enc, pattern, min(100, amount) / 100 * 0.42]) else { return image }
        return out.applyingFilter("CISRGBToneCurveToLinear").cropped(to: ext)
    }

    /* 彩噪 II（網頁 ImageEditor 第 3 步）：在長邊 800 的工作圖上鋪彩色雜訊（雜訊一格＝原圖 2×scale1080 像素），
       透明度＝強度×0.756×(1−亮度³)（亮度取工作圖、編碼值），工作圖放大回原尺寸再用 overlay 疊上 */
    private static let noise2Kernel = CIColorKernel(source: """
    kernel vec4 abaiNoise2(__sample c, __sample n, __sample m, float a) {
        vec3 b = clamp(c.rgb, 0.0, 1.0), s = n.rgb;
        float l = clamp(dot(m.rgb, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
        vec3 o = mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
        return vec4(mix(c.rgb, o, a * (1.0 - l * l * l)), c.a);
    }
    """)
    static func colorNoise2(_ image: CIImage, amount: Double) -> CIImage {
        let ext = image.extent
        guard amount > 0, amount.isFinite, let kern = noise2Kernel, !ext.isInfinite, !ext.isEmpty else { return image }
        let n = 512
        var bytes = [UInt8](repeating: 255, count: n * n * 4)
        var rng = SystemRandomNumberGenerator()
        for i in stride(from: 0, to: bytes.count, by: 4) { bytes[i] = UInt8.random(in: 0...254, using: &rng); bytes[i + 1] = UInt8.random(in: 0...254, using: &rng); bytes[i + 2] = UInt8.random(in: 0...254, using: &rng) }
        let tile = CIImage(bitmapData: Data(bytes), bytesPerRow: n * 4, size: CGSize(width: n, height: n), format: .RGBA8, colorSpace: nil)
        let maxSide = max(ext.width, ext.height), k = min(1, 800 / maxSide)
        let pw = max(1, floor(ext.width * k)), ph = max(1, floor(ext.height * k))
        let sx = ext.width / pw, sy = ext.height / ph
        /* 工作圖上的雜訊：一格 = scale1080×2×k 個工作像素，再線性放大回原尺寸（跟網頁畫布放大一樣變柔） */
        let tiler = CIFilter.affineTile(); tiler.inputImage = tile
        let ns = maxSide / 1080 * 2 * k; tiler.transform = CGAffineTransform(scaleX: ns, y: ns)
        guard let tiled = tiler.outputImage else { return image }
        let small = CGRect(x: 0, y: 0, width: pw, height: ph)
        let up = CGAffineTransform(scaleX: sx, y: sy).concatenating(CGAffineTransform(translationX: ext.minX, y: ext.minY))
        let pattern = tiled.cropped(to: small).clampedToExtent().transformed(by: up).cropped(to: ext)
        let enc = image.applyingFilter("CILinearToSRGBToneCurve")
        /* 亮度遮罩：網頁從長邊 800 的工作圖取、再放大（等於模糊過）—— 這裡直接在原尺寸用一格工作像素寬的方塊模糊 */
        let maskUp = enc.clampedToExtent().applyingFilter("CIBoxBlur", parameters: ["inputRadius": max(1, sx)]).cropped(to: ext)
        guard let out = kern.apply(extent: ext, arguments: [enc, pattern, maskUp, min(100, amount) / 100 * 0.756]) else { return image }
        return out.applyingFilter("CISRGBToneCurveToLinear").cropped(to: ext)
    }

    /* 遮色片（局部調整）：這個遮色片的調整烤成色彩表（網頁 maskTonePixels），選取範圍是一張灰階圖（白＝選到，網頁 maskAlpha 畫的）。
       跟網頁一樣在編碼值上混：結果＝原本＋(調整後−原本)×選取 */
    static func maskBlend(_ image: CIImage, cube: Cube, alpha: CIImage) -> CIImage? {
        let ext = image.extent, ae = alpha.extent
        guard !ext.isInfinite, !ext.isEmpty, !ae.isInfinite, ae.width >= 1, ae.height >= 1,
              abs(ext.width / ext.height - ae.width / ae.height) < 0.02 * ext.width / ext.height else { return nil }   // 範圍圖跟成品比例對不上（構圖不同）→ 退回網頁
        let adj = apply(cube: cube, to: image)
        let up = alpha.transformed(by: CGAffineTransform(translationX: -ae.minX, y: -ae.minY)
            .concatenating(CGAffineTransform(scaleX: ext.width / ae.width, y: ext.height / ae.height))
            .concatenating(CGAffineTransform(translationX: ext.minX, y: ext.minY))).clampedToExtent().cropped(to: ext)
        guard let f = CIFilter(name: "CIBlendWithMask") else { return nil }
        f.setValue(adj.applyingFilter("CILinearToSRGBToneCurve"), forKey: kCIInputImageKey)
        f.setValue(image.applyingFilter("CILinearToSRGBToneCurve"), forKey: kCIInputBackgroundImageKey)
        f.setValue(up, forKey: kCIInputMaskImageKey)
        return f.outputImage?.applyingFilter("CISRGBToneCurveToLinear").cropped(to: ext)
    }

    /// 編輯器調色之後的那幾步（跟網頁同順序）：銳化 → 顆粒 → 彩噪 II → 遮色片。一般照片（NativeImagePlugin）和 RAW（RawDecodePlugin）共用。
    /// 遮色片任何一個讀不出來就回 nil（呼叫端拒絕 → 網頁照舊存）
    static func editorExtras(_ image: CIImage, source: CIImage, sharpen sh: Double, grain gr: Double, colorNoise2 n2: Double, masks: [[String: Any]]) -> CIImage? {
        var img = image
        if sh > 0 { img = sharpen(img, source: source, amount: sh) }
        if gr > 0 { img = grain(img, amount: gr) }
        if n2 > 0 { img = colorNoise2(img, amount: n2) }
        for m in masks {
            guard let cp = m["cubePath"] as? String, let cs = (m["cubeSize"] as? NSNumber)?.intValue, let ap = m["alphaPath"] as? String,
                  let cu = fileURL(from: cp), let cd = try? Data(contentsOf: cu), let mc = cube(data: cd, size: cs),
                  let au = fileURL(from: ap), let a = CIImage(contentsOf: au, options: [.colorSpace: NSNull()]),
                  let out = maskBlend(img, cube: mc, alpha: a) else { return nil }
            img = out
        }
        return img
    }

    /// 存成 8 位元前的抖色：約 1/255 的細微雜訊，把濾鏡在漸層上造成的色階打散（肉眼看不到雜訊）
    static func dither(_ image: CIImage) -> CIImage {
        guard let f = CIFilter(name: "CIDither") else { return image }
        f.setValue(image, forKey: kCIInputImageKey)
        f.setValue(1.0 / 255.0, forKey: "inputIntensity")
        return (f.outputImage ?? image).cropped(to: image.extent)
    }

    /// 超出 sRGB 的顏色（廣色域照片裡很亮、很飽和的地方，例如打光的膚色）保持色相收進 sRGB：太飽和的往同亮度的灰收，
    /// 太亮的用一段平滑的肩部收到 1。
    /// 色彩表是在 sRGB 上查的：不先收的話，查表時每個通道各自被截在 0～1，亮部會在某個亮度突然「撞牆」，
    /// 變成一圈生硬的斷層（觀景窗的畫面本來就在 sRGB 裡，所以預覽看不到、成品才有）。工作色域是線性 Display P3
    private static let srgbGamutKernel = CIColorKernel(source: """
    kernel vec4 abaiSrgbGamut(__sample s) {
        vec3 p = s.rgb;
        vec3 c = vec3(dot(vec3(1.22474527, -0.22490439, 0.0), p),
                      dot(vec3(-0.04205797, 1.04208095, 0.0), p),
                      dot(vec3(-0.01964227, -0.07865486, 1.0985372), p));
        /* 負的（比 sRGB 更飽和）：往同亮度的灰收 */
        float l = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
        float mn = min(min(c.r, c.g), c.b);
        if (mn < 0.0) c = vec3(l) + (c - vec3(l)) * (l / max(l - mn, 1.0e-6));
        /* 超過 1 的（比 sRGB 更亮的飽和色）：最亮的通道從 0.95 開始平滑地收到 1（三個通道等比例，色相不變）。
           斜率在 0.95 連續、到 P3 最亮的紅（1.2247）剛好收到 1 —— 不會突然撞牆變成一圈斷層 */
        float n = max(max(c.r, c.g), c.b);
        if (n > 0.95) {
            float x = min(1.0, (n - 0.95) / (1.2247 - 0.95));
            float f = 0.95 + 0.05 * (1.0 - pow(1.0 - x, (1.2247 - 0.95) / 0.05));
            c *= f / n;
        }
        return vec4(dot(vec3(0.82259286, 0.17753395, 0.0), c),
                    dot(vec3(0.03319952, 0.96678355, 0.0), c),
                    dot(vec3(0.01708535, 0.07239572, 0.91030145), c), s.a);
    }
    """)
    static func intoSrgbGamut(_ image: CIImage) -> CIImage {
        guard let k = srgbGamutKernel else { return image }
        return k.apply(extent: image.extent, arguments: [image]) ?? image
    }

    /// 套 3D 色彩表（在 sRGB 編碼值上查表，跟網頁一致），amount 0～1 跟原圖混合
    static func apply(cube: Cube, to image: CIImage, amount: Double = 1) -> CIImage {
        guard amount > 0.001, let f = CIFilter(name: "CIColorCubeWithColorSpace") else { return image }
        f.setValue(intoSrgbGamut(image), forKey: kCIInputImageKey)
        f.setValue(cube.size, forKey: "inputCubeDimension")
        f.setValue(cube.data, forKey: "inputCubeData")
        f.setValue(sRGB, forKey: "inputColorSpace")
        guard let out = f.outputImage else { return image }
        if amount >= 0.999 { return out }
        guard let mix = CIFilter(name: "CIDissolveTransition") else { return out }
        mix.setValue(image, forKey: kCIInputImageKey)
        mix.setValue(out, forKey: kCIInputTargetImageKey)
        mix.setValue(amount, forKey: kCIInputTimeKey)
        return mix.outputImage ?? out
    }

    /// 網頁直接傳一張色彩表進來（size³ 個 RGBA Float32，base64）
    static func cube(base64: String, size: Int) -> Cube? {
        guard size > 1, let d = Data(base64Encoded: base64) else { return nil }
        let n = size * size * size * 4
        if d.count == n * MemoryLayout<Float>.size { return Cube(size: size, data: d) }
        /* 12/7：網頁也可能送 RGBA 位元組（小四倍），這裡換成 Float32；alpha 一律 1 */
        guard d.count == n else { return nil }
        var f = [Float](repeating: 1, count: n)
        d.withUnsafeBytes { (p: UnsafeRawBufferPointer) in for i in 0..<n where i & 3 != 3 { f[i] = Float(p[i]) / 255 } }
        return Cube(size: size, data: f.withUnsafeBufferPointer { Data(buffer: $0) })
    }

    /// 原生自己算好的 RGBA 位元組
    static func cube(rgba: [UInt8], size: Int) -> Cube {
        let d = rgba.withUnsafeBufferPointer { s in [Float](unsafeUninitializedCapacity: s.count) { o, n in for i in 0..<s.count { o[i] = i & 3 == 3 ? 1 : Float(s[i]) / 255 }; n = s.count } }.withUnsafeBufferPointer { Data(buffer: $0) }
        return Cube(size: size, data: d)
    }

    /// 同上，但色彩表放在檔案裡（64³ 的表 base64 有 5MB 多，不適合整包塞進橋接）
    static func cube(data d: Data, size: Int) -> Cube? {
        guard d.count == size * size * size * 4 * MemoryLayout<Float>.size else { return nil }
        return Cube(size: size, data: d)
    }

    static let linearSRGB = CGColorSpace(name: CGColorSpace.extendedLinearSRGB)!

    /* 補回超出 sRGB 的部分。輸入都在工作色域（線性 P3）：
         l＝色彩表的結果（只看得到 sRGB 範圍內），s＝原圖，c＝原圖夾進 sRGB 範圍後的樣子。
       差值 s−c 就是被色彩表「看不到」的那一塊，拆成兩部分補回：
         亮度（HDR 亮部超過 1 的部分）：整份補回；
         色彩（P3 比 sRGB 更鮮豔的部分）：照色彩表保留了多少彩度等比例補 —— 黑白濾鏡就不會透出殘色，
         加飽和的濾鏡最多補回原本那一份。 */
    /* 補回超出 sRGB 的部分。輸入都在工作色域（線性 P3）：
         l＝編輯後的結果（色彩表的結果，或網頁算好的成品；只看得到 sRGB 範圍內），
         s＝原圖，c＝原圖夾進 sRGB 範圍後的樣子。
       差值 s−c 就是編輯「看不到」的那一塊，拆成兩部分補回：
         亮度（HDR 亮部超過 1 的部分）：照編輯把那裡調亮／調暗了多少等比例補（暗角、壓暗的遮色片也會壓到亮部）；
         色彩（P3 比 sRGB 更鮮豔的部分）：照編輯保留了多少彩度等比例補 —— 黑白濾鏡就不會透出殘色，
         加飽和的濾鏡最多補回原本那一份。 */
    private static let gamutKernel: CIColorKernel? = CIColorKernel(source: """
        kernel vec4 abaiKeepGamut(__sample l, __sample s, __sample c) {
            vec3 w = vec3(0.2289746, 0.6917385, 0.0792869);
            vec3 r = s.rgb - c.rgb;
            float yr = dot(r, w);
            vec3 rc = r - vec3(yr);
            float ky = clamp(dot(l.rgb, w) / max(dot(c.rgb, w), 0.0001), 0.0, 2.0);
            float chL = max(max(l.r, l.g), l.b) - min(min(l.r, l.g), l.b);
            float chC = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
            float k = clamp(chL / max(chC, 0.0001), 0.0, 1.0);
            return vec4(l.rgb + vec3(yr * ky) + rc * k, l.a);
        }
        """)

    /// 原圖夾進 sRGB 範圍（線性、工作色域）
    private static func clampedToSRGB(_ image: CIImage) -> CIImage? {
        guard let inSRGB = image.matchedFromWorkingSpace(to: linearSRGB) else { return nil }
        let clampedSRGB = inSRGB.applyingFilter("CIColorClamp", parameters: ["inputMinComponents": CIVector(x: 0, y: 0, z: 0, w: 0),
                                                                            "inputMaxComponents": CIVector(x: 1, y: 1, z: 1, w: 1)])
        return clampedSRGB.matchedToWorkingSpace(from: linearSRGB)
    }

    /// 套色彩表，但保留原圖超出 sRGB 的廣色域顏色與 HDR 亮部（sRGB 範圍內的顏色跟 apply 完全一樣）
    static func applyKeepingGamut(cube: Cube, to image: CIImage) -> CIImage {
        guard let k = gamutKernel, let clamped = clampedToSRGB(image) else { return apply(cube: cube, to: image) }
        let l = apply(cube: cube, to: clamped)
        return k.apply(extent: image.extent, arguments: [l, image, clamped]) ?? l
    }

    /// 網頁算好的成品（sRGB）＋原圖超出 sRGB 的部分。兩張大小不一樣（裁切過）就只用成品
    static func keepGamut(edited: CIImage, original: CIImage) -> CIImage {
        guard edited.extent.size == original.extent.size, let k = gamutKernel, let clamped = clampedToSRGB(original) else { return edited }
        let o = original.transformed(by: CGAffineTransform(translationX: edited.extent.minX - original.extent.minX, y: edited.extent.minY - original.extent.minY))
        let c = clamped.transformed(by: CGAffineTransform(translationX: edited.extent.minX - original.extent.minX, y: edited.extent.minY - original.extent.minY))
        return k.apply(extent: edited.extent, arguments: [edited, o, c]) ?? edited
    }

    /// 像素已經轉正了：屬性裡的方向一律改成 1，不然存出去的檔案會被看圖程式再轉一次
    static func uprightProperties(_ image: CIImage) -> CIImage {
        var props = image.properties
        props[kCGImagePropertyOrientation as String] = 1
        if var tiff = props[kCGImagePropertyTIFFDictionary as String] as? [String: Any] {
            tiff[kCGImagePropertyTIFFOrientation as String] = 1
            props[kCGImagePropertyTIFFDictionary as String] = tiff
        }
        return image.settingProperties(props)
    }

    /// App 內建資源（網頁打包進 App 的 public 資料夾）裡的 LUT
    static func bundledLut(_ name: String) -> URL? {
        let clean = (name as NSString).lastPathComponent
        if let u = Bundle.main.url(forResource: "public/luts/\((clean as NSString).deletingPathExtension)", withExtension: (clean as NSString).pathExtension) { return u }
        return Bundle.main.url(forResource: (clean as NSString).deletingPathExtension, withExtension: (clean as NSString).pathExtension)
    }
}
