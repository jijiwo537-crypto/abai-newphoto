//
//  PhotoLibraryPlugin.swift
//  ABAI — App 自己的相簿畫面用的資料來源（PhotoKit）
//
//  網頁那邊的對應：utils/nativeGallery.ts、components/NativeGallery.tsx
//    access()                    目前的相簿權限（不跳詢問）
//    request()                   跳出權限詢問
//    albums({ filter })          相簿清單：最近項目、個人收藏、影片、自拍、人像、螢幕截圖、自己建的相簿
//    assets({ album, filter, offset, limit })   一頁一頁拿照片（新的在前）
//    thumbs({ ids, size })       縮圖檔（快取在 Caches，同一張同尺寸只做一次）
//    export({ ids })             把選好的原檔拿出來（照片原格式、影片原檔），回傳路徑
//    manageLimited()             只開放部分照片時，讓使用者再多選幾張
//    openSettings()              權限被拒時帶到「設定」
//  事件：libraryChanged（開放的照片範圍變了）
//

import Foundation
import Capacitor
import Photos
import PhotosUI
import UniformTypeIdentifiers
import AVFoundation
import ImageIO
import UIKit

@objc(PhotoLibraryPlugin)
public class PhotoLibraryPlugin: CAPPlugin, CAPBridgedPlugin, PHPhotoLibraryChangeObserver {
    public let identifier = "PhotoLibraryPlugin"
    public let jsName = "PhotoLibrary"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaAssetKind", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "access", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "albums", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "assets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "alphaFlags", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "warmAlpha", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "thumbs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rawHero", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rawIds", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "export", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manageLimited", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    private let imageManager = PHCachingImageManager()
    private let work = DispatchQueue(label: "abai.library", qos: .userInitiated, attributes: .concurrent)
    private var fetchCache: [String: PHFetchResult<PHAsset>] = [:]
    private let cacheLock = NSLock()
    private var observing = false

    private lazy var thumbDir: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        let dir = base.appendingPathComponent("abai-thumbs", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    @objc func qaAssetKind(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject("測試 App 不碰相簿"); return }
        /// 測試剛存進相簿的那幾張（只查給的編號，不看別的照片）：真正的檔案格式、大小
        #if DEBUG
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        DispatchQueue.global().async {
            var list: [[String: Any]] = []
            PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil).enumerateObjects { a, _, _ in list.append(["uti": PHAssetResource.assetResources(for: a).map { $0.uniformTypeIdentifier }.joined(separator: "+"), "w": a.pixelWidth, "h": a.pixelHeight]) }
            call.resolve(["list": list])
        }
        #else
        call.reject("只有測試版才有")
        #endif
    }
    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }

    private static func statusName(_ s: PHAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "authorized"
        case .limited: return "limited"
        case .denied: return "denied"
        case .restricted: return "restricted"
        default: return "notDetermined"
        }
    }

    @objc func access(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.resolve(["status": "denied"]); return }
        let s = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        if s == .authorized || s == .limited { startObserving() }
        call.resolve(["status": Self.statusName(s)])
    }

    @objc func request(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.resolve(["status": "denied"]); return }
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { s in
            self.startObserving()
            call.resolve(["status": Self.statusName(s)])
        }
    }

    private func startObserving() {
        guard ABAIVariant.photos, !observing else { return }
        observing = true
        PHPhotoLibrary.shared().register(self)
    }

    public func photoLibraryDidChange(_ changeInstance: PHChange) {
        /* 系統的通知很多跟清單無關（剛給權限、iCloud 在同步、背景分析照片）。只有列過的清單真的變了才通知畫面重來 ——
           以前每次都整個重來，第一次給權限時清單快好了又被丟掉，黑很久才出現照片 */
        cacheLock.lock()
        let touched = fetchCache.isEmpty || fetchCache.values.contains { changeInstance.changeDetails(for: $0) != nil }
        if touched { fetchCache.removeAll() }
        cacheLock.unlock()
        if touched { notifyListeners("libraryChanged", data: [:]) }
    }

    // MARK: 相簿與照片

    /// 可以導入的影片最長幾秒（不到 10.5 秒，也就是「照片」App 顯示 0:10 以內）
    static let maxVideoSeconds: Double = 10.5

    private func options(_ filter: String) -> PHFetchOptions {
        let o = PHFetchOptions()
        o.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        /* 影片只列 10 秒以內的（使用者規定）。上限放到 10.5 秒：「照片」App 顯示成 0:10 的影片實際長度常常是 10.0x 秒 */
        let shortVideo = String(format: "(mediaType == %d && duration < %f)", PHAssetMediaType.video.rawValue, Self.maxVideoSeconds)
        switch filter {
        case "images": o.predicate = NSPredicate(format: "mediaType == %d", PHAssetMediaType.image.rawValue)
        case "videos": o.predicate = NSPredicate(format: shortVideo)
        default: o.predicate = NSPredicate(format: "mediaType == %d || \(shortVideo)", PHAssetMediaType.image.rawValue)
        }
        return o
    }

    private func fetch(album: String, filter: String) -> PHFetchResult<PHAsset> {
        let key = "\(album)|\(filter)"
        cacheLock.lock(); defer { cacheLock.unlock() }
        if let hit = fetchCache[key] { return hit }
        let result: PHFetchResult<PHAsset>
        if album.isEmpty || album == "recents" {
            result = PHAsset.fetchAssets(with: options(filter))
        } else if let col = PHAssetCollection.fetchAssetCollections(withLocalIdentifiers: [album], options: nil).firstObject {
            result = PHAsset.fetchAssets(in: col, options: options(filter))
        } else {
            result = PHAsset.fetchAssets(with: options(filter))
        }
        fetchCache[key] = result
        return result
    }

    @objc func albums(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let filter = call.getString("filter") ?? "any"
        work.async {
            var out: [[String: Any]] = []
            let recents = self.fetch(album: "recents", filter: filter)
            out.append(["id": "recents", "title": "最近項目", "count": recents.count, "cover": recents.firstObject?.localIdentifier ?? ""])
            let smart: [(PHAssetCollectionSubtype, String)] = [
                (.smartAlbumFavorites, "個人收藏"), (.smartAlbumVideos, "影片"), (.smartAlbumSelfPortraits, "自拍"),
                (.smartAlbumDepthEffect, "人像"), (.smartAlbumLivePhotos, "原況照片"), (.smartAlbumScreenshots, "螢幕截圖"),
            ]
            for (sub, title) in smart {
                if filter == "images" && sub == .smartAlbumVideos { continue }
                guard let col = PHAssetCollection.fetchAssetCollections(with: .smartAlbum, subtype: sub, options: nil).firstObject else { continue }
                let r = PHAsset.fetchAssets(in: col, options: self.options(filter))
                if r.count > 0 { out.append(["id": col.localIdentifier, "title": title, "count": r.count, "cover": r.firstObject?.localIdentifier ?? ""]) }
            }
            let user = PHAssetCollection.fetchAssetCollections(with: .album, subtype: .any, options: nil)
            user.enumerateObjects { col, _, _ in
                let r = PHAsset.fetchAssets(in: col, options: self.options(filter))
                if r.count > 0 { out.append(["id": col.localIdentifier, "title": col.localizedTitle ?? "相簿", "count": r.count, "cover": r.firstObject?.localIdentifier ?? ""]) }
            }
            call.resolve(["albums": out])
        }
    }

    @objc func assets(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let album = call.getString("album") ?? "recents"
        let filter = call.getString("filter") ?? "any"
        let offset = max(0, call.getInt("offset") ?? 0)
        let limit = max(1, call.getInt("limit") ?? 120)
        work.async {
            let r = self.fetch(album: album, filter: filter)
            let end = min(r.count, offset + limit)
            var items: [[String: Any]] = []
            if offset < end {
                let page = r.objects(at: IndexSet(integersIn: offset..<end))
                self.learnKinds(page)
                for a in page {
                    items.append([
                        "id": a.localIdentifier,
                        "w": a.pixelWidth, "h": a.pixelHeight,
                        "video": a.mediaType == .video,
                        "duration": a.duration,
                        "maybeAlpha": self.mayHaveAlpha(a),
                    ])
                }
            }
            call.resolve(["total": r.count, "items": items])
        }
    }

    // MARK: 去背（透明）偵測
    //
    // 大部分工具不收去背圖，相簿要先把它們藏起來。
    //   ‧ 列表時只看檔案類型（UTI，不讀檔）：PNG／WebP／GIF／TIFF 標成「可能透明」，網頁先不顯示。
    //   ‧ alphaFlags 只查這些：PNG 先讀檔頭幾 KB（顏色格式沒有透明通道、也沒有 tRNS → 不透明，
    //     截圖大多在這一步就確認了）；有透明通道的再解一張 96px 小縮圖逐像素確認。
    //   ‧ 結果依「照片 id＋修改時間」快取（記憶體＋Caches 檔），同一張不會再查。

    private var alphaCache: [String: Bool] = [:]
    private var alphaCacheLoaded = false
    private lazy var alphaCacheURL: URL = thumbDir.appendingPathComponent("alpha-flags.plist")

    private func alphaKey(_ a: PHAsset) -> String {
        "\(a.localIdentifier)|\(Int(a.modificationDate?.timeIntervalSince1970 ?? 0))"
    }

    private func photoResource(_ a: PHAsset) -> PHAssetResource? {
        let res = PHAssetResource.assetResources(for: a)
        return res.first(where: { $0.type == .photo }) ?? res.first(where: { $0.type == .fullSizePhoto }) ?? res.first
    }

    private func alphaCapableType(_ uti: String) -> Bool {
        let u = uti.lowercased()
        return u.contains("png") || u.contains("webp") || u.contains("gif") || u.contains("tiff")
    }

    /* 每張照片的檔案類型只問系統一次（一次要好幾毫秒，相簿一頁 150 張；去背、RAW 兩個判斷共用），好幾張同時問 */
    private struct Kind { let alpha: Bool; let raw: Bool }
    private var kinds: [String: Kind] = [:]
    private func kind(_ a: PHAsset) -> Kind {
        let key = alphaKey(a)
        cacheLock.lock(); let known = kinds[key]; cacheLock.unlock()
        if let k = known { return k }
        let k: Kind = autoreleasepool {
            let res = PHAssetResource.assetResources(for: a)
            let main = res.first(where: { $0.type == .photo }) ?? res.first(where: { $0.type == .fullSizePhoto }) ?? res.first
            let edited = res.contains { $0.type == .fullSizePhoto || $0.type == .adjustmentData }
            let raw = !edited && ((res.first(where: { $0.type == .photo }) ?? res.first).flatMap { UTType($0.uniformTypeIdentifier) }?.conforms(to: .rawImage) ?? false)
            return Kind(alpha: main.map { alphaCapableType($0.uniformTypeIdentifier) } ?? false, raw: raw)
        }
        cacheLock.lock(); kinds[key] = k; cacheLock.unlock()
        return k
    }
    private func learnKinds(_ list: [PHAsset]) {
        cacheLock.lock(); let todo = list.filter { $0.mediaType == .image && kinds[alphaKey($0)] == nil }; cacheLock.unlock()
        guard !todo.isEmpty else { return }
        DispatchQueue.concurrentPerform(iterations: todo.count) { _ = self.kind(todo[$0]) }
    }

    fileprivate func mayHaveAlpha(_ a: PHAsset) -> Bool {
        guard a.mediaType == .image else { return false }
        loadAlphaCache()
        cacheLock.lock(); let known = alphaCache[alphaKey(a)]; cacheLock.unlock()
        if let k = known { return k }
        return kind(a).alpha
    }

    private func loadAlphaCache() {
        cacheLock.lock(); defer { cacheLock.unlock() }
        if alphaCacheLoaded { return }
        alphaCacheLoaded = true
        if let d = NSDictionary(contentsOf: alphaCacheURL) as? [String: Bool] { alphaCache = d }
    }

    private func saveAlphaCache() {
        cacheLock.lock(); let snapshot = alphaCache; cacheLock.unlock()
        (snapshot as NSDictionary).write(to: alphaCacheURL, atomically: true)
    }

    /// 讀檔頭（最多 8KB）。只在本機有檔案時讀，不從 iCloud 下載。
    private func headBytes(_ r: PHAssetResource) -> Data {
        let lock = NSLock()
        var head = Data()
        var reqId: PHAssetResourceDataRequestID = 0
        var cancelled = false
        let sem = DispatchSemaphore(value: 0)
        let o = PHAssetResourceRequestOptions()
        o.isNetworkAccessAllowed = false
        let mgr = PHAssetResourceManager.default()
        let id = mgr.requestData(for: r, options: o, dataReceivedHandler: { chunk in
            lock.lock()
            if head.count < 8192 { head.append(chunk.prefix(8192 - head.count)) }
            let enough = head.count >= 8192 && !cancelled
            if enough { cancelled = true }
            let rid = reqId
            lock.unlock()
            if enough && rid != 0 { mgr.cancelDataRequest(rid) }
        }, completionHandler: { _ in sem.signal() })
        lock.lock(); reqId = id; let late = cancelled; lock.unlock()
        if late { mgr.cancelDataRequest(id) }
        _ = sem.wait(timeout: .now() + 3)
        lock.lock(); defer { lock.unlock() }
        return head
    }

    /// PNG 檔頭：顏色格式 4（灰階＋透明）、6（RGBA），或 IDAT 之前有 tRNS → 可能透明
    private func pngHeaderMayHaveAlpha(_ d: Data) -> Bool {
        let b = [UInt8](d)
        guard b.count >= 26, b[0] == 0x89, b[1] == 0x50, b[2] == 0x4E, b[3] == 0x47 else { return true }
        let colorType = b[25]
        if colorType == 4 || colorType == 6 { return true }
        // 走過各個區塊，看 IDAT 之前有沒有 tRNS
        var i = 8
        while i + 8 <= b.count {
            let len = Int(b[i]) << 24 | Int(b[i + 1]) << 16 | Int(b[i + 2]) << 8 | Int(b[i + 3])
            let t = String(bytes: b[(i + 4)..<(i + 8)], encoding: .ascii) ?? ""
            if t == "tRNS" { return true }
            if t == "IDAT" || t == "IEND" { return false }
            i += 12 + max(0, len)
        }
        return false
    }

    /// 解一張小縮圖，逐像素看有沒有不是完全不透明的
    private func thumbnailHasAlpha(_ a: PHAsset) -> Bool {
        let o = PHImageRequestOptions()
        o.isSynchronous = true
        o.isNetworkAccessAllowed = false
        o.version = .current
        var data: Data?
        PHImageManager.default().requestImageDataAndOrientation(for: a, options: o) { d, _, _, _ in data = d }
        guard let d = data, let src = CGImageSourceCreateWithData(d as CFData, nil) else { return false }
        if let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
           let has = props[kCGImagePropertyHasAlpha] as? Bool, !has { return false }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: 96,
            kCGImageSourceCreateThumbnailWithTransform: true,
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return false }
        let w = cg.width, h = cg.height
        var px = [UInt8](repeating: 255, count: w * h * 4)
        guard let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.clear(CGRect(x: 0, y: 0, width: w, height: h))
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        var i = 3
        while i < px.count { if px[i] < 255 { return true }; i += 4 }
        return false
    }

    private func assetHasAlpha(_ a: PHAsset) -> Bool {
        guard a.mediaType == .image else { return false }
        let key = alphaKey(a)
        cacheLock.lock(); let known = alphaCache[key]; cacheLock.unlock()
        if let k = known { return k }
        var result = false
        if let r = photoResource(a), alphaCapableType(r.uniformTypeIdentifier) {
            let isPng = r.uniformTypeIdentifier.lowercased().contains("png")
            let head = isPng ? headBytes(r) : Data()
            let candidate = isPng ? (head.isEmpty ? true : pngHeaderMayHaveAlpha(head)) : true
            result = candidate ? thumbnailHasAlpha(a) : false
        }
        cacheLock.lock(); alphaCache[key] = result; cacheLock.unlock()
        return result
    }

    /// 網頁：這幾張是不是去背圖（只會傳「可能透明」的那些來）
    @objc func alphaFlags(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let ids = call.getArray("ids", String.self) ?? []
        work.async {
            let fetched = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
            var flags: [String: Bool] = [:]
            /* 一般大小的同時查 4 張；很大的（1600 萬像素以上，解碼吃記憶體）一張一張來 */
            var list: [PHAsset] = [], big: [PHAsset] = []; let lock = NSLock()
            fetched.enumerateObjects { a, _, _ in if a.pixelWidth * a.pixelHeight > 16_000_000 { big.append(a) } else { list.append(a) } }
            let look = { (a: PHAsset) in autoreleasepool { let f = self.assetHasAlpha(a); lock.lock(); flags[a.localIdentifier] = f; lock.unlock() } }
            let lanes = min(4, list.count)
            if lanes > 0 { DispatchQueue.concurrentPerform(iterations: lanes) { n in for i in stride(from: n, to: list.count, by: lanes) { look(list[i]) } } }
            big.forEach(look)
            for id in ids where flags[id] == nil { flags[id] = false }
            self.saveAlphaCache()
            call.resolve(["flags": flags])
        }
    }

    /// 預熱：App 打開後在背景先把「最近項目」前 N 張裡、還沒查過的 PNG 類照片查好，
    /// 之後打開相簿時直接用快取（不透明的馬上出現、去背的直接不顯示），不用等。
    /// 低優先度、一張一張做，不搶畫面；沒有相簿權限就什麼都不做（不會跳詢問）。
    private var warming = false
    @objc func warmAlpha(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let limit = max(1, min(3000, call.getInt("limit") ?? 800))
        let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        guard status == .authorized || status == .limited else { call.resolve(["checked": 0]); return }
        cacheLock.lock(); let busy = warming; warming = true; cacheLock.unlock()
        if busy { call.resolve(["checked": 0]); return }
        call.resolve(["started": true])
        DispatchQueue.global(qos: .utility).async {
            self.loadAlphaCache()
            let r = self.fetch(album: "recents", filter: "images")
            let end = min(r.count, limit)
            var checked = 0
            for i in 0..<end {
                autoreleasepool {
                    let a = r.object(at: i)
                    self.cacheLock.lock(); let known = self.alphaCache[self.alphaKey(a)] != nil; self.cacheLock.unlock()
                    if !known, let res = self.photoResource(a), self.alphaCapableType(res.uniformTypeIdentifier) {
                        _ = self.assetHasAlpha(a)
                        checked += 1
                        if checked % 40 == 0 { self.saveAlphaCache() }
                    }
                }
            }
            if checked > 0 { self.saveAlphaCache() }
            self.cacheLock.lock(); self.warming = false; self.cacheLock.unlock()
        }
    }

    // MARK: 縮圖

    private func thumbURL(_ id: String, _ size: Int) -> URL {
        let safe = id.replacingOccurrences(of: "/", with: "_")
        return thumbDir.appendingPathComponent("\(safe)_\(size).jpg")
    }

    /// 導入時會不會拿到 RAW 檔：原始檔是 RAW，而且沒有被編輯過。
    /// 匯出用的是「目前版本」（exportPhoto 的 version = .current）：在「照片」App 編輯過的 RAW，匯出的是編輯後的 JPEG ——
    /// 判斷要跟實際拿到的一致，不然會先顯示「正在解析RAW」、拿到的卻是一般照片
    fileprivate func importsAsRaw(_ a: PHAsset) -> Bool {
        kind(a).raw
    }

    /// rawIds({ ids }) → { raw: [id] }：其中哪幾張導入時是 RAW（只看檔案類型與有沒有編輯過，很快）
    @objc func rawIds(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let ids = (call.getArray("ids") as? [String]) ?? []
        work.async {
            var out: [String] = []
            PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil).enumerateObjects { a, _, _ in
                if self.importsAsRaw(a) { out.append(a.localIdentifier) }
            }
            call.resolve(["raw": out])
        }
    }

    /// rawHero({ id, size }) → { path }：RAW 照片導入過場用的預覽，用編輯器同一套 RAW 引擎沖（無銳化、同樣的明暗），
    /// 飛的時候看到的就是進編輯後的樣子。不用等整張匯出：直接從相簿讀 RAW 檔到暫存、沖長邊 size 的一張。不是 RAW 回 {}
    @objc func rawHero(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let id = call.getString("id") ?? ""
        let size = CGFloat(max(256, min(2048, call.getInt("size") ?? 1024)))
        work.async {
            guard let a = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject,
                  let r = self.photoResource(a), let t = UTType(r.uniformTypeIdentifier), t.conforms(to: .rawImage) else { call.resolve([:]); return }
            let ext = t.preferredFilenameExtension ?? "dng"
            let tmp = ABAIImageCore.newFileURL(ext: ext)
            let o = PHAssetResourceRequestOptions(); o.isNetworkAccessAllowed = true
            PHAssetResourceManager.default().writeData(for: r, toFile: tmp, options: o) { err in
                defer { try? FileManager.default.removeItem(at: tmp) }
                guard err == nil, let s = ABAIRawSession(url: tmp, look: nil, view: nil, longSide: 2048),
                      let out = try? s.previewJPEG(ABAIRawParams(nil), final: true, maxSide: size) else { call.resolve([:]); return }
                call.resolve(["path": out.path])
            }
        }
    }

    /// 系統給的縮圖常常比要的大一倍（每張多佔 3～4 倍記憶體）：縮到短邊剛好是要的大小。導入過場用的大圖不動
    private static func fit(_ img: UIImage, _ size: Int) -> UIImage {
        let w = img.size.width * img.scale, h = img.size.height * img.scale, k = CGFloat(size) / max(1, min(w, h))
        guard size <= 512, k < 0.95 else { return img }
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true; f.preferredRange = .standard
        let s = CGSize(width: (w * k).rounded(), height: (h * k).rounded())
        return UIGraphicsImageRenderer(size: s, format: f).image { c in c.cgContext.interpolationQuality = .high; img.draw(in: CGRect(origin: .zero, size: s)) }
    }
    @objc func thumbs(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let ids = (call.getArray("ids") as? [String]) ?? []
        let size = max(64, min(1024, call.getInt("size") ?? 360))
        /* 導入過場用的大縮圖：RAW 照片不給（Apple 沖的預覽有銳化，跟編輯器裡我們沖的無銳化版本不一樣，換過去會跳一下） */
        let skipRaw = call.getBool("skipRaw") ?? false
        work.async {
            let assets = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
            var byId: [String: PHAsset] = [:]
            assets.enumerateObjects { a, _, _ in byId[a.localIdentifier] = a }
            var out: [[String: Any]] = []
            let lock = NSLock()
            let group = DispatchGroup()
            /* 先只用手機上現成的資料（很快，iCloud 最佳化的照片手機上也一定有縮圖）；
               真的沒有才允許從 iCloud 下載。每一張單獨完成，不會整批等最慢的那張 */
            func request(_ a: PHAsset, network: Bool, done: @escaping (UIImage?) -> Void) {
                let o = PHImageRequestOptions()
                o.deliveryMode = .highQualityFormat
                o.resizeMode = .fast
                o.isNetworkAccessAllowed = network
                o.isSynchronous = false
                self.imageManager.requestImage(for: a, targetSize: CGSize(width: size, height: size), contentMode: .aspectFill, options: o) { img, _ in done(img) }
            }
            for id in ids {
                if skipRaw, let a = byId[id], self.importsAsRaw(a) { continue }
                let url = self.thumbURL(id, size)
                if FileManager.default.fileExists(atPath: url.path) {
                    lock.lock(); out.append(["id": id, "path": url.path]); lock.unlock(); continue
                }
                guard let a = byId[id] else { continue }
                group.enter()
                let finish: (UIImage?) -> Void = { img in
                    defer { group.leave() }
                    guard let img = img, let data = Self.fit(img, size).jpegData(compressionQuality: 0.82) else { return }
                    try? data.write(to: url)
                    lock.lock(); out.append(["id": id, "path": url.path]); lock.unlock()
                    /* 好一張先送一張：同一批裡有張要從 iCloud 下載，別張不用等它 */
                    self.notifyListeners("thumb", data: ["id": id, "path": url.path, "size": size])
                }
                request(a, network: false) { img in
                    if img != nil { finish(img) } else { request(a, network: true, done: finish) }
                }
            }
            group.notify(queue: .global()) { call.resolve(["items": out]) }
        }
    }

    // MARK: 匯出原檔

    @objc func export(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        let ids = (call.getArray("ids") as? [String]) ?? []
        work.async {
            let fetched = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
            var byId: [String: PHAsset] = [:]
            fetched.enumerateObjects { a, _, _ in byId[a.localIdentifier] = a }
            var results = [[String: Any]?](repeating: nil, count: ids.count)
            var lastError = ""
            let group = DispatchGroup()
            let lock = NSLock()
            for (i, id) in ids.enumerated() {
                guard let a = byId[id] else { continue }
                group.enter()
                let finish: ([String: Any]?, String?) -> Void = { item, err in
                    lock.lock()
                    if let item = item { results[i] = item }
                    if let err = err { lastError = err }
                    lock.unlock()
                    group.leave()
                }
                let original = PHAssetResource.assetResources(for: a).first?.originalFilename
                if a.mediaType == .video { self.exportVideo(a, name: original, done: finish) }
                else { self.exportPhoto(a, name: original, done: finish) }
            }
            group.notify(queue: .global()) {
                let items = results.compactMap { $0 }
                if items.isEmpty && !ids.isEmpty { call.reject(lastError.isEmpty ? "照片讀不出來" : lastError); return }
                call.resolve(["items": items])
            }
        }
    }

    private func exportPhoto(_ a: PHAsset, name: String?, done: @escaping ([String: Any]?, String?) -> Void) {
        /* RAW（沒在「照片」App 編輯過）：直接把 RAW 檔本身寫出來，不經過 requestImageData ——
           那條路對某些 RAW（例如 ProRAW、或原檔還在 iCloud 的）會交回系統沖好的 JPEG／HEIC，
           編輯器就不會把它當 RAW（看得到「RAW」標示、進編輯卻不是 RAW）。寫不出來才照原本的方式 */
        if importsAsRaw(a), let r = photoResource(a), let t = UTType(r.uniformTypeIdentifier), t.conforms(to: .rawImage) {
            let ext = t.preferredFilenameExtension ?? "dng"
            let url = ABAIImageCore.newFileURL(ext: ext)
            let ro = PHAssetResourceRequestOptions(); ro.isNetworkAccessAllowed = true
            PHAssetResourceManager.default().writeData(for: r, toFile: url, options: ro) { err in
                if err == nil {
                    let base = ((name ?? "photo") as NSString).deletingPathExtension
                    done(["path": url.path, "name": "\(base).\(ext)", "type": t.preferredMIMEType ?? "image/x-adobe-dng",
                          "assetId": a.localIdentifier, "width": a.pixelWidth, "height": a.pixelHeight], nil)
                } else {
                    try? FileManager.default.removeItem(at: url)
                    self.exportPhotoData(a, name: name, done: done)
                }
            }
            return
        }
        exportPhotoData(a, name: name, done: done)
    }

    private func exportPhotoData(_ a: PHAsset, name: String?, done: @escaping ([String: Any]?, String?) -> Void) {
        let o = PHImageRequestOptions()
        o.version = .current
        o.deliveryMode = .highQualityFormat
        o.isNetworkAccessAllowed = true
        imageManager.requestImageDataAndOrientation(for: a, options: o) { data, uti, _, info in
            guard let data = data else { done(nil, (info?[PHImageErrorKey] as? Error)?.localizedDescription ?? "照片讀不出來"); return }
            let type = uti.flatMap { UTType($0) } ?? .jpeg
            let ext = type.preferredFilenameExtension ?? "jpg"
            let url = ABAIImageCore.newFileURL(ext: ext)
            do { try data.write(to: url) } catch { done(nil, error.localizedDescription); return }
            let base = ((name ?? "photo") as NSString).deletingPathExtension
            done([
                "path": url.path, "name": "\(base).\(ext)",
                "type": type.preferredMIMEType ?? "image/jpeg",
                "assetId": a.localIdentifier, "width": a.pixelWidth, "height": a.pixelHeight,
            ], nil)
        }
    }

    private func exportVideo(_ a: PHAsset, name: String?, done: @escaping ([String: Any]?, String?) -> Void) {
        let o = PHVideoRequestOptions()
        o.version = .current
        o.deliveryMode = .highQualityFormat
        o.isNetworkAccessAllowed = true
        imageManager.requestAVAsset(forVideo: a, options: o) { asset, _, info in
            let base = ((name ?? "video") as NSString).deletingPathExtension
            if let urlAsset = asset as? AVURLAsset {
                let ext = urlAsset.url.pathExtension.isEmpty ? "mov" : urlAsset.url.pathExtension
                let dest = ABAIImageCore.newFileURL(ext: ext)
                do { try FileManager.default.copyItem(at: urlAsset.url, to: dest) } catch { done(nil, error.localizedDescription); return }
                done(["path": dest.path, "name": "\(base).\(ext)", "type": ext.lowercased() == "mp4" ? "video/mp4" : "video/quicktime",
                      "assetId": a.localIdentifier, "width": a.pixelWidth, "height": a.pixelHeight], nil)
                return
            }
            /* 慢動作之類的合成影片：匯出成一般的 MOV */
            guard let asset = asset, let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetHighestQuality) else {
                done(nil, (info?[PHImageErrorKey] as? Error)?.localizedDescription ?? "影片讀不出來"); return
            }
            let dest = ABAIImageCore.newFileURL(ext: "mov")
            session.outputURL = dest
            session.outputFileType = .mov
            session.exportAsynchronously {
                if session.status == .completed {
                    done(["path": dest.path, "name": "\(base).mov", "type": "video/quicktime",
                          "assetId": a.localIdentifier, "width": a.pixelWidth, "height": a.pixelHeight], nil)
                } else { done(nil, session.error?.localizedDescription ?? "影片匯出失敗") }
            }
        }
    }

    // MARK: 權限相關

    @objc func manageLimited(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.resolve(); return }
            self.startObserving()
            PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: vc) { _ in
                self.cacheLock.lock(); self.fetchCache.removeAll(); self.cacheLock.unlock()
                call.resolve()
            }
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }
}
