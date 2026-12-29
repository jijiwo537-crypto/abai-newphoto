//
//  NativePhotosPlugin.swift
//  ABAI — 系統照片選擇器、存回相簿、可還原的編輯紀錄
//
//  網頁那邊的對應：utils/nativePhotos.ts
//    ‧ pick：系統的照片選擇器（PHPicker）。不需要相簿權限，使用者只把選的那幾張交給 App。
//      原檔直接複製到 App 的暫存資料夾（HEIC 就是 HEIC，不轉檔），網頁用路徑讀。
//    ‧ save：存進相簿。帶 assetId＋adjustment 時，是「改原本那一張」：
//      Photos 會保留原圖，使用者在「照片」App 裡隨時可以按「回復」，
//      之後回到 ABAI 也能從原圖、照上次的編輯清單接著改（像 Lightroom 的可逆編輯）。
//    ‧ readAdjustment：讀回某張照片上次在 ABAI 的編輯清單和原圖。
//

import Foundation
import Capacitor
import Photos
import PhotosUI
import UniformTypeIdentifiers
import UIKit
import StoreKit

@objc(NativePhotosPlugin)
public class NativePhotosPlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    public let identifier = "NativePhotosPlugin"
    public let jsName = "NativePhotos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickLutFiles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickMediaDocuments", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepareMediaDocuments", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readAdjustment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise),
    ]

    private var pickCall: CAPPluginCall?
    private weak var activePhotoPicker: PHPickerViewController?
    private var lutPickCall: CAPPluginCall?
    private var mediaDocumentCall: CAPPluginCall?

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }

    // MARK: 請使用者評分

    /// 跳出系統的評分視窗。要不要真的顯示由 iOS 決定：已經評過分的人不會再看到，
    /// 一年最多出現三次，使用者也可以在「設定」裡整個關掉 —— App 不會知道結果。
    @objc func requestReview(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let scene = self.bridge?.viewController?.view.window?.windowScene
                ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
            if let scene = scene { SKStoreReviewController.requestReview(in: scene) }
            call.resolve(["asked": scene != nil])
        }
    }

    // MARK: 選照片

    /// LUT 一律用「檔案」選擇器，避免照片／拍照選單攔住 .cube 檔。
    @objc func pickLutFiles(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.lutPickCall == nil, self.mediaDocumentCall == nil else { call.reject("檔案選擇器已開啟"); return }
            // 只列出編輯器真正能讀的 LUT；.data 會讓整個檔案庫都被搜尋，
            // 在大量 iCloud 檔案的裝置上，輸入搜尋字時會卡住。
            let cube = UTType(filenameExtension: "cube") ?? .data
            let webp = UTType(filenameExtension: "webp") ?? .image
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [cube, .png, webp], asCopy: true)
            picker.allowsMultipleSelection = true
            picker.delegate = self
            // 鍵盤只調整檔案瀏覽器，不讓底下的 WKWebView 跟著 page sheet 改變尺寸。
            picker.modalPresentationStyle = .fullScreen
            self.lutPickCall = call
            self.bridge?.viewController?.present(picker, animated: true)
        }
    }

    /// Real iOS Files browser. Only user-selected, supported media is copied into the sandbox.
    /// 系統的檔案選擇器第一次建立要等一下（型別查詢、連上系統的檔案服務）。媒體欄位一打開就先備一個，點「檔案」時直接用。
    private var readyDocuments: (key: String, picker: UIDocumentPickerViewController)?
    private func documentPicker(_ exts: [String]) -> UIDocumentPickerViewController {
        let key = exts.joined(separator: ",")
        if let ready = readyDocuments, ready.key == key { readyDocuments = nil; return ready.picker }
        let types = Array(Set([UTType.image, .movie] + exts.compactMap { UTType(filenameExtension: $0) }))
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
        picker.allowsMultipleSelection = true
        picker.modalPresentationStyle = .fullScreen
        return picker
    }
    @objc func prepareMediaDocuments(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.readyDocument(call.getArray("extensions", String.self) ?? [])
            call.resolve()
        }
    }
    private func readyDocument(_ exts: [String]) {
        let key = exts.joined(separator: ","); guard readyDocuments?.key != key else { return }
        readyDocuments = nil; let picker = documentPicker(exts); readyDocuments = (key, picker); documentExts = exts
        /* 檔案選擇器的畫面由系統另一個程式畫：先把畫面載入，第一次點下去才不用等它啟動 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self, weak picker] in if let p = picker, self?.readyDocuments?.picker === p { p.loadViewIfNeeded() } }
    }
    private var documentExts: [String]?
    /// 用掉一個就馬上再備一個（等它收完，不跟收起的動畫搶）：連續點兩次「檔案」，第二次一樣快
    private func readyNextDocument() {
        guard let exts = documentExts else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { [weak self] in if let s = self, s.mediaDocumentCall == nil { s.readyDocument(exts) } }
    }

    @objc func pickMediaDocuments(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.lutPickCall == nil, self.mediaDocumentCall == nil,
                  let host = self.bridge?.viewController, host.presentedViewController == nil else {
                call.reject("檔案選擇器目前無法開啟"); return
            }
            let exts = call.getArray("extensions", String.self) ?? []
            let picker = self.documentPicker(exts)
            picker.delegate = self
            self.mediaDocumentCall = call
            host.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        if let call = mediaDocumentCall {
            mediaDocumentCall = nil; readyNextDocument()
            if urls.isEmpty { call.resolve(["cancelled": true]); return }
            DispatchQueue.global(qos: .userInitiated).async {
                var items: [[String: Any]] = []
                var copied: [URL] = []
                do {
                    for source in urls {
                        let scoped = source.startAccessingSecurityScopedResource()
                        defer { if scoped { source.stopAccessingSecurityScopedResource() } }
                        let ext = source.pathExtension.lowercased()
                        let type = UTType(filenameExtension: ext)
                        let dest = ABAIImageCore.newFileURL(ext: ext.isEmpty ? "bin" : ext)
                        try FileManager.default.copyItem(at: source, to: dest)
                        copied.append(dest)
                        let size = (try FileManager.default.attributesOfItem(atPath: dest.path)[.size] as? Int) ?? 0
                        items.append(["path": dest.path, "name": source.lastPathComponent, "size": size, "type": type?.preferredMIMEType ?? "application/octet-stream"])
                    }
                    let result = items
                    DispatchQueue.main.async { call.resolve(["items": result]) }
                } catch {
                    copied.forEach { try? FileManager.default.removeItem(at: $0) }
                    let message = "無法讀取檔案：" + error.localizedDescription
                    DispatchQueue.main.async { call.reject(message) }
                }
            }
            return
        }
        guard let call = lutPickCall else { return }
        lutPickCall = nil
        guard !urls.isEmpty else { call.resolve(["cancelled": true]); return }
        guard urls.count <= 9 else { call.reject("一次最多可以匯入 9 個濾鏡檔"); return }
        // iCloud 檔案複製不在主執行緒做，避免選完一批檔案後整個選擇器卡住。
        DispatchQueue.global(qos: .userInitiated).async {
            var items: [[String: String]] = []
            var copied: [URL] = []
            do {
                for source in urls {
                    let scoped = source.startAccessingSecurityScopedResource()
                    defer { if scoped { source.stopAccessingSecurityScopedResource() } }
                    let size = (try FileManager.default.attributesOfItem(atPath: source.path)[.size] as? Int) ?? 0
                    if size > 32 * 1024 * 1024 { throw NSError(domain: "ABAILUT", code: 1, userInfo: [NSLocalizedDescriptionKey: "濾鏡檔超過 32 MB"]) }
                    let ext = source.pathExtension.isEmpty ? "cube" : source.pathExtension
                    let dest = ABAIImageCore.newFileURL(ext: ext)
                    try FileManager.default.copyItem(at: source, to: dest)
                    copied.append(dest)
                    items.append(["path": dest.path, "name": source.lastPathComponent])
                }
                let resultItems = items
                DispatchQueue.main.async { call.resolve(["items": resultItems]) }
            } catch {
                for file in copied { try? FileManager.default.removeItem(at: file) }
                let message = "無法讀取濾鏡檔：\(error.localizedDescription)"
                DispatchQueue.main.async { call.reject(message) }
            }
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        if mediaDocumentCall != nil { mediaDocumentCall?.resolve(["cancelled": true]); mediaDocumentCall = nil; readyNextDocument() }
        lutPickCall?.resolve(["cancelled": true])
        lutPickCall = nil
    }

    /// 參數：limit（0＝不限）、filter（images／videos／any）
    @objc func pick(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.reject(ABAIVariant.noPhotos); return }
        DispatchQueue.main.async {
            guard self.pickCall == nil, let host = self.bridge?.viewController,
                  host.viewIfLoaded?.window != nil, host.presentedViewController == nil else {
                call.reject("相簿目前無法開啟")
                return
            }
            var config = PHPickerConfiguration(photoLibrary: .shared())
            config.selectionLimit = call.getInt("limit") ?? 1
            config.preferredAssetRepresentationMode = .current   // 原檔原格式，不讓系統轉成 JPEG
            if #available(iOS 15.0, *) { config.selection = .ordered }
            switch call.getString("filter") ?? "images" {
            case "videos": config.filter = .videos
            case "any": config.filter = .any(of: [.images, .videos])
            default: config.filter = .images
            }
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            self.pickCall = call
            self.activePhotoPicker = picker
            picker.presentationController?.delegate = self
            host.present(picker, animated: true)
            picker.presentationController?.delegate = self
        }
    }

    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        guard activePhotoPicker === picker, let call = pickCall else { return }
        self.pickCall = nil
        activePhotoPicker = nil
        if results.isEmpty {
            picker.dismiss(animated: true) { call.resolve(["items": []]) }
            return
        }
        var items = [[String: Any]?](repeating: nil, count: results.count)
        let lock = NSLock()
        let group = DispatchGroup()
        group.enter()
        picker.dismiss(animated: true) { group.leave() }
        for (i, r) in results.enumerated() {
            let provider = r.itemProvider
            let isMovie = provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier)
            /* 優先拿原檔的那個格式（HEIC／RAW／PNG），拿不到才退回通用的 public.image */
            let type = provider.registeredTypeIdentifiers.first { id in
                guard let t = UTType(id) else { return false }
                return isMovie ? t.conforms(to: .movie) : t.conforms(to: .image)
            } ?? (isMovie ? UTType.movie.identifier : UTType.image.identifier)
            group.enter()
            provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                defer { group.leave() }
                guard let url = url else { return }
                /* 這個檔案只在回呼裡有效，要先複製出來 */
                let ext = url.pathExtension.isEmpty ? (UTType(type)?.preferredFilenameExtension ?? "bin") : url.pathExtension
                let dest = ABAIImageCore.newFileURL(ext: ext)
                do { try FileManager.default.copyItem(at: url, to: dest) } catch { return }
                var item: [String: Any] = [
                    "path": dest.path,
                    "name": provider.suggestedName.map { "\($0).\(ext)" } ?? url.lastPathComponent,
                    "type": UTType(filenameExtension: ext)?.preferredMIMEType ?? (isMovie ? "video/quicktime" : "image/jpeg"),
                    "size": (try? FileManager.default.attributesOfItem(atPath: dest.path)[.size] as? Int) ?? 0,
                ]
                if let id = r.assetIdentifier { item["assetId"] = id }
                if !isMovie, let s = ABAIImageCore.pixelSize(of: dest) {
                    item["width"] = Int(s.width); item["height"] = Int(s.height)
                }
                lock.lock(); items[i] = item; lock.unlock()
            }
        }
        group.notify(queue: .main) { call.resolve(["items": items.compactMap { $0 }]) }
    }

    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        // An interactive dismissal is only final after UIKit fully dismisses it.
        guard let picker = activePhotoPicker, presentationController.presentedViewController === picker,
              let call = pickCall else { return }
        activePhotoPicker = nil
        pickCall = nil
        call.resolve(["items": []])
    }

    // MARK: 權限

    /// level：addOnly（只存新照片）或 readWrite（改原本那張需要）
    @objc func authorize(_ call: CAPPluginCall) {
        /* 測試 App 存檔不進相簿（見 save），所以「只存」當成可以，「讀寫」一律拒絕 */
        guard ABAIVariant.photos else { call.resolve(["status": call.getString("level") == "readWrite" ? "denied" : "authorized"]); return }
        let level: PHAccessLevel = (call.getString("level") == "readWrite") ? .readWrite : .addOnly
        PHPhotoLibrary.requestAuthorization(for: level) { status in
            let s: String
            switch status {
            case .authorized: s = "authorized"
            case .limited: s = "limited"
            case .denied: s = "denied"
            case .restricted: s = "restricted"
            default: s = "notDetermined"
            }
            call.resolve(["status": s])
        }
    }

    // MARK: 存檔

    /// 參數：path、kind（photo／video）、assetId（選擇性）、adjustment（編輯清單 JSON，選擇性）
    @objc func save(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        if ABAIVariant.isQA {
            do { call.resolve(["saved": true, "mode": "created", "rawMode": 0, "assetId": try ABAIVariant.keep(url)]) } catch { call.reject(error.localizedDescription) }
            return
        }
        let isVideo = call.getString("kind") == "video"
        let assetId = call.getString("assetId")
        let adjustment = call.getString("adjustment")
        /* 相機 RAW：DNG 是原始檔（真正的 RAW），成品（套好濾鏡、日期）存成附屬檔案（見 createNew） */
        let rawURL = call.getString("rawPath").flatMap { ABAIImageCore.fileURL(from: $0) }

        /* 存檔途中切到背景也要做完 */
        var task: UIBackgroundTaskIdentifier = .invalid
        let begin = { task = UIApplication.shared.beginBackgroundTask(withName: "abai-save") { UIApplication.shared.endBackgroundTask(task) } }
        if Thread.isMainThread { begin() } else { DispatchQueue.main.sync(execute: begin) }
        let finish: (Result<[String: Any], Error>) -> Void = { result in
            switch result {
            case .success(let data): call.resolve(data)
            case .failure(let e): call.reject(e.localizedDescription)
            }
            DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(task) }
        }

        if !isVideo, let id = assetId, let adj = adjustment, PHPhotoLibrary.authorizationStatus(for: .readWrite) == .authorized,
           let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject, asset.canPerform(.content) {
            editOriginal(asset: asset, rendered: url, adjustment: adj, finish: finish)
            return
        }
        createNew(url: url, isVideo: isVideo, raw: rawURL, finish: finish)
    }

    /// rawMode：0＝成品主檔＋DNG 附屬，1＝只存成品。前一種被系統拒絕才退到下一種
    private func createNew(url: URL, isVideo: Bool, raw: URL? = nil, rawMode: Int = 0, attempt: Int = 0, finish: @escaping (Result<[String: Any], Error>) -> Void) {
        guard ABAIVariant.photos else { finish(.failure(NSError(domain: "abai", code: 1, userInfo: [NSLocalizedDescriptionKey: ABAIVariant.noPhotos]))); return }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                finish(.failure(NSError(domain: "abai", code: 1, userInfo: [NSLocalizedDescriptionKey: "沒有存到相簿的權限"]))); return
            }
            var placeholder: String?
            PHPhotoLibrary.shared().performChanges({
                let req = PHAssetCreationRequest.forAsset()
                let opts = PHAssetResourceCreationOptions()
                /* 相機 RAW：套好濾鏡、日期的成品當主檔（相簿裡看到的就是成品，一般亮度），DNG 附在同一張照片裡保留。
                   以前是 DNG 當主檔：「照片」App 顯示 ProRAW 時可能用 HDR 的超亮亮部 —— 使用者規定成品不能出現 HDR 超亮，所以改成成品為主。
                   rawMode：0＝成品主檔＋DNG 附屬；1＝只存成品（系統不接受附屬檔時的退路） */
                if !isVideo, let r = raw, FileManager.default.fileExists(atPath: r.path) {
                    req.addResource(with: .photo, fileURL: url, options: opts)
                    if rawMode == 0 { req.addResource(with: .alternatePhoto, fileURL: r, options: PHAssetResourceCreationOptions()) }
                } else {
                    req.addResource(with: isVideo ? .video : .photo, fileURL: url, options: opts)
                }
                placeholder = req.placeholderForCreatedAsset?.localIdentifier
            }) { ok, err in
                if ok { finish(.success(["saved": true, "mode": "created", "rawMode": rawMode, "assetId": placeholder ?? ""])); return }
                /* 3301（操作被中斷）、3142／3143（相簿正在交接）：一次存很多張大檔時系統偶爾會打斷，
                   等一下用同一種方式再存一次就好（最多再試 3 次） */
                if let e = err as NSError?, e.domain == PHPhotosErrorDomain, [3301, 3142, 3143].contains(e.code), attempt < 3 {
                    DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + 0.6 * Double(attempt + 1)) {
                        self.createNew(url: url, isVideo: isVideo, raw: raw, rawMode: rawMode, attempt: attempt + 1, finish: finish)
                    }
                    return
                }
                if !isVideo, raw != nil, rawMode < 1 {
                    self.createNew(url: url, isVideo: isVideo, raw: raw, rawMode: rawMode + 1, finish: finish); return
                }
                finish(.failure(err ?? NSError(domain: "abai", code: 2, userInfo: [NSLocalizedDescriptionKey: "存檔失敗"])))
            }
        }
    }

    /// 改原本那一張：Photos 保留原圖，加上我們的成品和編輯清單
    private func editOriginal(asset: PHAsset, rendered: URL, adjustment: String,
                              finish: @escaping (Result<[String: Any], Error>) -> Void) {
        guard ABAIVariant.photos else { finish(.failure(NSError(domain: "abai", code: 1, userInfo: [NSLocalizedDescriptionKey: ABAIVariant.noPhotos]))); return }
        let opts = PHContentEditingInputRequestOptions()
        opts.isNetworkAccessAllowed = true
        opts.canHandleAdjustmentData = { _ in false }
        asset.requestContentEditingInput(with: opts) { input, _ in
            guard let input = input else {
                self.createNew(url: rendered, isVideo: false, finish: finish); return
            }
            let output = PHContentEditingOutput(contentEditingInput: input)
            output.adjustmentData = PHAdjustmentData(formatIdentifier: ABAIAdjustment.formatIdentifier,
                                                     formatVersion: ABAIAdjustment.formatVersion,
                                                     data: Data(adjustment.utf8))
            do {
                /* renderedContentURL 規定是 JPEG（iOS 17 起也可以用 defaultRenderedContentType 指定 HEIC） */
                let target = output.renderedContentURL
                if let img = ABAIImageCore.ciImage(rendered) {
                    let data = try ABAIImageCore.encode(img, format: .jpeg, quality: 0.97)
                    try data.write(to: target)
                } else {
                    try FileManager.default.copyItem(at: rendered, to: target)
                }
            } catch {
                self.createNew(url: rendered, isVideo: false, finish: finish); return
            }
            PHPhotoLibrary.shared().performChanges({
                let req = PHAssetChangeRequest(for: asset)
                req.contentEditingOutput = output
            }) { ok, err in
                if ok { finish(.success(["saved": true, "mode": "edited", "assetId": asset.localIdentifier])) }
                else { self.createNew(url: rendered, isVideo: false, finish: finish); _ = err }
            }
        }
    }

    // MARK: 讀回編輯清單

    /// 回傳 adjustment（上次在 ABAI 的編輯清單 JSON）和 originalPath（原圖的複本）
    @objc func readAdjustment(_ call: CAPPluginCall) {
        guard ABAIVariant.photos else { call.resolve([:]); return }
        guard let id = call.getString("assetId"),
              let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject else {
            call.resolve([:]); return
        }
        let opts = PHContentEditingInputRequestOptions()
        opts.isNetworkAccessAllowed = true
        /* 回答「看得懂」，Photos 才會給原圖而不是上次編輯過的成品 */
        opts.canHandleAdjustmentData = { $0.formatIdentifier == ABAIAdjustment.formatIdentifier }
        asset.requestContentEditingInput(with: opts) { input, _ in
            guard let input = input else { call.resolve([:]); return }
            var out: [String: Any] = [:]
            if let adj = input.adjustmentData, adj.formatIdentifier == ABAIAdjustment.formatIdentifier {
                out["adjustment"] = String(data: adj.data, encoding: .utf8) ?? ""
                out["formatVersion"] = adj.formatVersion
            }
            if let src = input.fullSizeImageURL {
                let dest = ABAIImageCore.newFileURL(ext: src.pathExtension.isEmpty ? "jpg" : src.pathExtension)
                if (try? FileManager.default.copyItem(at: src, to: dest)) != nil { out["originalPath"] = dest.path }
            }
            call.resolve(out)
        }
    }
}
