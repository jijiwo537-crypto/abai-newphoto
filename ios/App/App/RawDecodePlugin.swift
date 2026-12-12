//
//  RawDecodePlugin.swift
//  ABAI — iOS 原生 RAW 解碼
//
//  已經加進 Xcode 專案（App target），由 MainViewController 登記。
//  網頁那邊會自動偵測到（見 utils/rawNative.ts 的 available()），
//  沒有這支（網頁版）就自動走 LibRaw。
//
//  ── 這支在做什麼 ──────────────────────────────────────────────
//  用 Core Image 的 CIRAWFilter 解 RAW。那是 iOS 系統內建的解碼器，
//  「照片」App 打開 RAW 用的就是同一套：Apple 自己維護各家相機的支援，
//  真正的去馬賽克、相機白平衡、亮部處理都在裡面，而且跑在原生程式碼上、
//  吃得到硬體加速 —— 比 WebAssembly 版的 LibRaw 快很多。
//
//  尚未在真機上驗證。照 Apple 的 CIRAWFilter 文件寫的，介面與錯誤處理都留了退路，
//  第一次在 Xcode 執行時先用一張 RAW 測試。
//

import Foundation
import Capacitor
import CryptoKit
import os
import CoreImage
import UIKit
import MetalKit

@objc(RawDecodePlugin)
public class RawDecodePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RawDecodePlugin"
    public let jsName = "RawDecode"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "decode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "decodeFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openEditor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateEditor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setEditorRect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exportEditor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeEditor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dismissEditor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "snapshotEditor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "developPreview", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "developFull", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "developPixels", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "developLinear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "developSize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "developRender", returnType: CAPPluginReturnPromise),
    ]

    // MARK: 即時沖洗（見 ABAIRawDevelop.swift）
    //   openEditor({ path, x, y, w, h, look }) → { asShotTemperature, asShotTint }  原生預覽疊在網頁那一塊透明的位置底下
    //   updateEditor({ params, final })   拖滑桿時每一格送；放手送 final（完整品質）
    //   setEditorRect({ x, y, w, h })  exportEditor({ params }) → { path }  closeEditor()

    /// 系統日誌（Mac 的「系統監視程式」以子系統 com.abai.raw 過濾）：實機驗證 RAW 原生沖洗確實有被呼叫
    private let rawLog = Logger(subsystem: "com.abai.raw", category: "develop")
    private var session: ABAIRawSession?
    private var editorView: ABAIMetalView?
    /// 開沖洗之前網頁是不是本來就透明（相機開著時是）：關掉時還原成原本的樣子，不要把相機的觀景窗蓋掉
    private var webWasTransparent = false

    @objc func openEditor(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        let look: [String: Any]? = call.getObject("look")
        let frame = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("w") ?? 1, height: call.getDouble("h") ?? 1)
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有畫面"); return }
            self.editorView?.removeFromSuperview()
            guard let v = ABAIMetalView.make(frame: frame.offsetBy(dx: web.frame.minX, dy: web.frame.minY)) else { call.reject("這台裝置沒有 Metal"); return }
            v.fill = false
            /* 黑底：第一格還沒畫好之前、照片上下留白的地方都是黑的，不會透出後面還開著的相機畫面 */
            v.backgroundColor = .black
            v.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 1)
            parent.insertSubview(v, belowSubview: web)
            self.editorView = v
            self.webWasTransparent = !web.isOpaque
            NativePreviewPlugin.setWebTransparent(web, true)
            let side = max(frame.width, frame.height) * UIScreen.main.scale
            DispatchQueue.global(qos: .userInitiated).async {
                guard let s = ABAIRawSession(url: url, look: look, view: v, longSide: max(600, side)) else {
                    DispatchQueue.main.async { self.tearDown() }
                    call.reject("系統不認得這個 RAW 格式"); return
                }
                self.session = s
                /* 第一格先畫好才回網頁（網頁收到才挖空），切過去的那一下畫面是連續的 */
                let first = s.renderFirst(ABAIRawParams(call.getObject("params")))
                DispatchQueue.main.async {
                    if let img = first, self.editorView === v { v.source = img; v.draw() }
                    call.resolve(["asShotTemperature": s.asShotTemperature, "asShotTint": s.asShotTint])
                }
            }
        }
    }

    @objc func updateEditor(_ call: CAPPluginCall) {
        session?.update(ABAIRawParams(call.getObject("params")), final: call.getBool("final") ?? false)
        call.resolve()
    }

    @objc func setEditorRect(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let v = self.editorView, let web = self.bridge?.webView {
                v.frame = CGRect(x: web.frame.minX + (call.getDouble("x") ?? 0), y: web.frame.minY + (call.getDouble("y") ?? 0),
                                 width: call.getDouble("w") ?? 1, height: call.getDouble("h") ?? 1)
            }
            call.resolve()
        }
    }

    @objc func exportEditor(_ call: CAPPluginCall) {
        guard let s = session else { call.reject("沒有開沖洗"); return }
        let p = ABAIRawParams(call.getObject("params"))
        DispatchQueue.global(qos: .userInitiated).async {
            autoreleasepool {
                do { call.resolve(["path": try s.export(p, format: call.getString("format") ?? "jpeg").path]) } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func closeEditor(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.tearDown(); call.resolve() }
    }

    /// 與網頁編輯頁的向右退場同步移動 Metal 預覽，避免圖片留在原位。
    @objc func dismissEditor(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let view = self.editorView else { call.resolve(); return }
            UIView.animate(withDuration: 0.36, delay: 0, options: [.curveEaseInOut, .allowUserInteraction]) {
                view.transform = CGAffineTransform(translationX: view.bounds.width + UIScreen.main.bounds.width, y: 0)
            } completion: { _ in
                self.tearDown()
                call.resolve()
            }
        }
    }

    /// 目前畫面上那一格存成 JPEG：退場時網頁用它當定格圖，原生預覽可以先關掉，
    /// 網頁整頁滑走時後面露出來的是相簿，而不是相機畫面。
    // MARK: 一般編輯直接編 RAW（不顯示原生畫面，只出圖給網頁的編輯頁當底圖）

    /// 一般編輯用的沖洗：同一張 RAW 一直用同一個（RAW 那一步的結果有快取，只改光線、白平衡時很快）
    private var headless: (path: String, look: String, session: ABAIRawSession)?
    private let headlessQueue = DispatchQueue(label: "abai.raw.headless", qos: .userInitiated, autoreleaseFrequency: .workItem)
    private func headlessSession(_ path: String, look: [String: Any]?, longSide: CGFloat) -> ABAIRawSession? {
        let key = (try? JSONSerialization.data(withJSONObject: look ?? [:], options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
        if let h = headless, h.path == path, h.look == key { return h.session }
        guard let url = ABAIImageCore.fileURL(from: path), let s = ABAIRawSession(url: url, look: look, view: nil, longSide: longSide) else { return nil }
        headless = (path, key, s)
        return s
    }

    /// developPreview({ path, params, look, maxPixel, final }) → { path, asShotTemperature, asShotTint }
    @objc func developPreview(_ call: CAPPluginCall) {
        do { let q = call.getObject("params") ?? [:]; let d = { (k: String) in String(describing: q[k] ?? "-") }; let msg = "RawDecode developPreview exposure=\(d("exposure")) temp=\(d("temperature")) tint=\(d("tint"))"; rawLog.notice("\(msg, privacy: .public)") }
        let path = call.getString("path") ?? ""
        let look: [String: Any]? = call.getObject("look")
        let p = ABAIRawParams(call.getObject("params"))
        let side = CGFloat(call.getDouble("maxPixel") ?? 2048)
        let final = call.getBool("final") ?? true
        headlessQueue.async {
            /* 沖洗的工作尺寸固定長邊 2048（快取住），拖的時候輸出縮小成 maxPixel */
            guard let s = self.headlessSession(path, look: look, longSide: 2048) else { call.reject("系統不認得這個 RAW 格式"); return }
            do {
                let out = try s.previewJPEG(p, final: final, maxSide: side)
                call.resolve(["path": out.path, "asShotTemperature": s.asShotTemperature, "asShotTint": s.asShotTint])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// developPixels({ path, params, look, w, h, fw, fh }) → { path, fastPath, asShotTemperature, asShotTint }
    /// 編輯頁的預覽（w×h）和拖曳代理（fw×fh）兩份未壓縮像素（RGBA8 sRGB，由上往下）
    @objc func developPixels(_ call: CAPPluginCall) {
        do { let q = call.getObject("params") ?? [:]; let d = { (k: String) in String(describing: q[k] ?? "-") }; let msg = "RawDecode developPixels exposure=\(d("exposure")) temp=\(d("temperature")) tint=\(d("tint"))"; rawLog.notice("\(msg, privacy: .public)") }
        let path = call.getString("path") ?? ""
        let look: [String: Any]? = call.getObject("look")
        let p = ABAIRawParams(call.getObject("params"))
        let w = call.getInt("w") ?? 0, h = call.getInt("h") ?? 0, fw = call.getInt("fw") ?? 0, fh = call.getInt("fh") ?? 0
        headlessQueue.async {
            guard let s = self.headlessSession(path, look: look, longSide: 2048) else { call.reject("系統不認得這個 RAW 格式"); return }
            do {
                let t0 = CFAbsoluteTimeGetCurrent()
                let urls = try s.pixels(p, sizes: [(w, h), (fw, fh)])
                let ms = Int((CFAbsoluteTimeGetCurrent() - t0) * 1000)
                self.rawLog.notice("RawDecode developPixels done \(w, privacy: .public)x\(h, privacy: .public) fast=\(fw, privacy: .public) \(ms, privacy: .public)ms")
                call.resolve(["path": urls.first?.path ?? "", "fastPath": urls.count > 1 ? urls[1].path : "",
                              "asShotTemperature": s.asShotTemperature, "asShotTint": s.asShotTint])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// developLinear({ path, look, w, h, bw, bh }) → { path, basePath, gpu, asShotTemperature, asShotTint }
    /// 網頁 GPU 即時沖洗用的線性資料（見 ABAIRawSession.linear）。gpu＝false：look 有濾鏡、特效，網頁算不了，照舊走 developPixels
    @objc func developLinear(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? ""
        let look: [String: Any]? = call.getObject("look")
        let w = call.getInt("w") ?? 0, h = call.getInt("h") ?? 0, bw = call.getInt("bw") ?? 0, bh = call.getInt("bh") ?? 0
        headlessQueue.async {
            /* 同一張 RAW、同一組設定之前沖過：直接用存下來的結果（不用重新解 RAW），見 RawLinearCache */
            let ckey = RawLinearCache.key(path: path, look: look, w: w, h: h, bw: bw, bh: bh)
            if let k = ckey, let hit = RawLinearCache.load(k) {
                self.rawLog.notice("RawDecode developLinear cache hit")
                call.resolve(hit); return
            }
            guard let s = self.headlessSession(path, look: look, longSide: 2048) else { call.reject("系統不認得這個 RAW 格式"); return }
            guard s.gpuLookOk, w > 0, h > 0, bw > 0, bh > 0 else {
                call.resolve(["gpu": false, "asShotTemperature": s.asShotTemperature, "asShotTint": s.asShotTint]); return
            }
            do {
                let t0 = CFAbsoluteTimeGetCurrent()
                let (a, b) = try s.linear(w: w, h: h, bw: bw, bh: bh)
                let cube = try s.lookCubeFile()
                let ms = Int((CFAbsoluteTimeGetCurrent() - t0) * 1000)
                self.rawLog.notice("RawDecode developLinear \(w, privacy: .public)x\(h, privacy: .public) \(ms, privacy: .public)ms")
                var out: [String: Any] = ["gpu": true, "path": a.path, "basePath": b.path, "asShotTemperature": s.asShotTemperature, "asShotTint": s.asShotTint]
                if let (u, size, amount) = cube { out["cubePath"] = u.path; out["cubeSize"] = size; out["lutAmount"] = amount }
                if let (u, n) = try s.matchCubeFile() { out["matchCubePath"] = u.path; out["matchCubeSize"] = n }
                let fx = try s.lookFx()
                if fx.soft > 0.001 || fx.blur > 0.001 || fx.lowfi > 0.001 {
                    out["fx"] = ["soft": fx.soft, "blur": fx.blur, "lowfi": fx.lowfi]
                    if let u = fx.lowfiCube { out["lowfiCubePath"] = u.path; out["lowfiCubeSize"] = fx.lowfiSize }
                }
                if let k = ckey { RawLinearCache.store(k, out) }
                call.resolve(out)
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// developFull({ path, params, look }) → { path }：原尺寸、完整品質（存檔用）
    @objc func developFull(_ call: CAPPluginCall) {
        do { let q = call.getObject("params") ?? [:]; let d = { (k: String) in String(describing: q[k] ?? "-") }; let msg = "RawDecode developFull exposure=\(d("exposure")) temp=\(d("temperature")) tint=\(d("tint"))"; rawLog.notice("\(msg, privacy: .public)") }
        let path = call.getString("path") ?? ""
        let look: [String: Any]? = call.getObject("look")
        let p = ABAIRawParams(call.getObject("params"))
        headlessQueue.async {
            autoreleasepool {
                guard let s = self.headlessSession(path, look: look, longSide: 2048) else { call.reject("系統不認得這個 RAW 格式"); return }
                do { call.resolve(["path": try s.export(p).path]) } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// developSize({ path, params, look }) → { width, height }：原尺寸沖出來多大（不解碼），網頁算構圖矩陣用
    @objc func developSize(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? ""
        let look: [String: Any]? = call.getObject("look")
        let p = ABAIRawParams(call.getObject("params"))
        headlessQueue.async {
            autoreleasepool {
                guard let s = self.headlessSession(path, look: look, longSide: 2048), let z = s.fullSize(p) else { call.reject("系統不認得這個 RAW 格式"); return }
                call.resolve(["width": Int(z.width.rounded()), "height": Int(z.height.rounded())])
            }
        }
    }

    /// developRender({ path, params, look, srcW, srcH, format, quality, keepGamut, cubePath, cubeSize, basePath,
    ///                 homography, outW, outH, date, preview }) → { path, width, height, previewPath? }
    /// 編輯器存 RAW：沖洗 → 構圖 → 編輯器的調色（色彩表）或網頁算好的成品（補回廣色域）→ 日期 → 編碼 → 拍攝資訊，
    /// 一次在原生做完，中間不寫任何暫存檔、不經過 8 位元。以前要先把 RAW 沖成一張 JPEG、再沖一張給網頁，等於沖兩次。
    /// 任何一步不對（大小對不上、色彩表讀不出來）都直接拒絕，網頁照舊走原本的路，不會存出沒調過的照片
    @objc func developRender(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? ""
        let look: [String: Any]? = call.getObject("look")
        let p = ABAIRawParams(call.getObject("params"))
        let srcW = call.getInt("srcW") ?? 0, srcH = call.getInt("srcH") ?? 0
        let format = ABAIImageCore.Format(rawValue: call.getString("format") ?? "jpeg") ?? .jpeg
        let quality = call.getDouble("quality") ?? 1
        let keepGamut = call.getBool("keepGamut") ?? true
        let cubePath = call.getString("cubePath"), cubeSize = call.getInt("cubeSize") ?? 0
        let basePath = call.getString("basePath")
        let homography = (call.getArray("homography") as? [NSNumber])?.map { $0.doubleValue }
        let outW = call.getInt("outW") ?? 0, outH = call.getInt("outH") ?? 0
        let dateText = call.getString("date").flatMap { $0.isEmpty ? nil : $0 }
        let preview = call.getInt("preview") ?? 0
        /* 12/12：銳化、陰影／亮部、顆粒、彩噪 II、遮色片也在原生做（跟 NativeImagePlugin.render 同一套） */
        let sharpen = call.getDouble("sharpen") ?? 0, grain = call.getDouble("grain") ?? 0, colorNoise2 = call.getDouble("colorNoise2") ?? 0
        let masks = (call.getArray("masks", JSObject.self) ?? []).map { o in o.mapValues { $0 as Any } }
        let localBase = call.getString("localBase").flatMap { Data(base64Encoded: $0) }, localGain = call.getString("localGain").flatMap { Data(base64Encoded: $0) }
        let localBaseW = call.getInt("localBaseW") ?? 0, localBaseH = call.getInt("localBaseH") ?? 0
        /* 12/12：RAW＋單一光學效果／特效：跟一般照片同一條原生分塊（ABAIPipeline.exportTiledColour），柔光／光暈在沖好的 RAW 上先算（glowFirst） */
        let tiledEffects: [String: Any] = call.getObject("tiledEffects") ?? [:]
        let glowFirst = call.getBool("glowFirst") ?? false
        headlessQueue.async {
            autoreleasepool {
                guard let rawURL = ABAIImageCore.fileURL(from: path), let s = self.headlessSession(path, look: look, longSide: 2048) else {
                    call.reject("系統不認得這個 RAW 格式"); return
                }
                guard var img = s.fullImage(p) else { call.reject("沖洗失敗"); return }
                let e = img.extent
                guard !e.isInfinite, Int(e.width.rounded()) == srcW, Int(e.height.rounded()) == srcH else { call.reject("大小對不上"); return }
                img = img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
                if let hm = homography {
                    guard let w = ABAIImageCore.warp(img, homography: hm, outW: outW, outH: outH) else { call.reject("構圖失敗"); return }
                    img = w
                }
                var tiledFx = tiledEffects
                var glowFile: URL? = nil
                defer { if let u = glowFile { try? FileManager.default.removeItem(at: u) } }
                if !tiledEffects.isEmpty {
                    guard masks.isEmpty, basePath == nil else { call.reject("特效分塊匯出需要原本的處理流程"); return }
                    if glowFirst {
                        do { let (g, u) = try ABAIPipeline.shared.glowFirst(img, fx: tiledEffects); img = g; glowFile = u; tiledFx = ABAIPipeline.afterGlow(tiledEffects) }
                        catch { call.reject("發光先算失敗：\(error.localizedDescription)"); return }
                    }
                }
                var cube: ABAIImageCore.Cube?
                if let cp = cubePath {
                    guard cubeSize > 1, let u = ABAIImageCore.fileURL(from: cp), let d = try? Data(contentsOf: u),
                          let c = ABAIImageCore.cube(data: d, size: cubeSize) else { call.reject("色彩表讀不出來"); return }
                    cube = c
                }
                if let bp = basePath {
                    guard let bu = ABAIImageCore.fileURL(from: bp), let base = ABAIImageCore.ciImage(bu) else { call.reject("讀不出成品"); return }
                    img = keepGamut ? ABAIImageCore.keepGamut(edited: base, original: img) : base
                } else if let c = cube {
                    let src0 = img
                    if let lb = localBase, let lg = localGain {
                        guard let l = ABAIImageCore.localTone(img, base: lb, baseW: localBaseW, baseH: localBaseH, gain: lg) else { call.reject("局部陰影亮部失敗"); return }
                        img = l
                    }
                    img = keepGamut ? ABAIImageCore.applyKeepingGamut(cube: c, to: img) : ABAIImageCore.apply(cube: c, to: img)
                    guard let ex = ABAIImageCore.editorExtras(img, source: src0, sharpen: sharpen, grain: grain, colorNoise2: colorNoise2, masks: masks) else { call.reject("遮色片失敗"); return }
                    img = ex
                }
                img = ABAIImageCore.uprightProperties(img)
                let postDate: String? = tiledFx.isEmpty ? nil : dateText   // 有特效：字在特效算完後才加
                if let d = dateText, postDate == nil { img = ABAIDateStamp.stampDate(d, on: img) }
                if !tiledEffects.isEmpty {
                    let tf: ABAIPipeline.TiledFormat
                    switch format {
                    case .jpeg: tf = .jpeg
                    case .heic: tf = .heic
                    case .heic10: tf = .heic10
                    case .png: tf = .png
                    default: call.reject("分塊格式不支援"); return
                    }
                    let target = ABAIImageCore.newFileURL(ext: format == .png ? "png" : (format == .jpeg ? "jpg" : "heic"))
                    do {
                        try ABAIPipeline.shared.exportTiledColour(img, to: target, fx: tiledFx, format: tf, quality: quality, useSRGBEffects: true, date: postDate)
                        let data = try Data(contentsOf: target, options: .mappedIfSafe)
                        try ABAIImageCore.copyMetadata(data, from: rawURL).write(to: target, options: .atomic)
                        var res: [String: Any] = ["path": target.path, "width": Int(img.extent.width), "height": Int(img.extent.height)]
                        if preview > 0, let image = ABAIImageCore.ciImage(target), let pv = ABAIImageCore.writePreview(image, maxPixel: preview, space: nil) { res["previewPath"] = pv.path }
                        call.resolve(res)
                    } catch {
                        try? FileManager.default.removeItem(at: target)
                        call.reject(error.localizedDescription)
                    }
                    return
                }
                var sdr = img
                if cube != nil && format != .heic10 { sdr = ABAIImageCore.dither(sdr) }
                do {
                    var data = try ABAIImageCore.encode(sdr, format: format, quality: quality)
                    data = ABAIImageCore.copyMetadata(data, from: rawURL)
                    let out = ABAIImageCore.newFileURL(ext: format == .png ? "png" : (format == .jpeg ? "jpg" : "heic"))
                    try data.write(to: out)
                    var res: [String: Any] = ["path": out.path, "width": Int(sdr.extent.width), "height": Int(sdr.extent.height)]
                    if preview > 0, let pv = ABAIImageCore.writePreview(sdr, maxPixel: preview, space: nil) { res["previewPath"] = pv.path }
                    call.resolve(res)
                } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func snapshotEditor(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let v = self.editorView else { call.resolve([:]); return }
            let side = max(v.bounds.width, v.bounds.height) * UIScreen.main.scale
            DispatchQueue.global(qos: .userInteractive).async {
                if let url = v.snapshotFile(maxSide: side) { call.resolve(["path": url.path]) } else { call.resolve([:]) }
            }
        }
    }

    private func tearDown() {
        session = nil
        editorView?.removeFromSuperview(); editorView = nil
        if let web = bridge?.webView { NativePreviewPlugin.setWebTransparent(web, webWasTransparent) }
    }

    /// 共用原生影像核心的 context（線性 P3、16 位元浮點）：RAW 的寬色域不會在中間被切掉
    private var ciContext: CIContext { ABAIImageCore.context }

    /// 網頁那邊拿來探「外掛在不在」用的。存在就回 true。
    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": true])
    }

    /// 解一張 RAW。
    /// 參數：data（base64 的原始檔案位元組）、name（檔名，只用來推副檔名）
    /// 回傳：jpeg（base64）、width、height
    @objc func decode(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let raw = Data(base64Encoded: b64) else {
            call.reject("沒有收到檔案資料")
            return
        }
        // 解碼很重，不能佔著主執行緒
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            do {
                let jpeg = try self.decodeRaw(data: raw, name: call.getString("name") ?? "photo.dng")
                call.resolve([
                    "jpeg": jpeg.data.base64EncodedString(),
                    "width": jpeg.width,
                    "height": jpeg.height,
                ])
            } catch {
                call.reject("RAW 解碼失敗：\(error.localizedDescription)")
            }
        }
    }

    /* 色溫拉到很極端時，RAW 解出來的顏色有些會超出 Display P3（負值），亮的地方有些通道會超過 1。
       直接存成 8 位元的話，每個通道各自被切掉 —— 色相就跑掉了（黃變綠、紅變洋紅、亮部一塊死白）。
       專業的 RAW 軟體是「保住色相、讓飽和度和亮度讓步」：
         ① 超出色域（有負值）的顏色往同亮度的灰拉，拉到剛好進色域為止 —— 色相不變，只少一點飽和度
         ② 太亮的：整個顏色一起等比例往下壓（最亮的那個通道走一條柔和的肩部曲線），三個通道的比例不變 = 色相、飽和度都保住
       在線性 P3（工作色域）上算。 */
    private static let gamutKernel = CIColorKernel(source: """
    kernel vec4 abaiRawGamut(__sample s) {
        vec3 c = s.rgb;
        float l = max(dot(c, vec3(0.2290, 0.6917, 0.0793)), 0.0);
        float mn = min(min(c.r, c.g), c.b);
        if (mn < 0.0) { float k = l / max(l - mn, 1e-6); c = vec3(l) + (c - vec3(l)) * k; }
        float mx = max(max(c.r, c.g), c.b);
        float knee = 0.85;
        if (mx > knee) {
            float nm = knee + (1.0 - knee) * (1.0 - exp(-(mx - knee) / (1.0 - knee)));
            c *= nm / mx;
        }
        return vec4(max(c, vec3(0.0)), s.a);
    }
    """)

    /// 讀檔案路徑、寫檔案路徑（不經過 base64）。照片從系統選擇器來的時候走這條；相機「底片模式」的重新沖洗也是這條。
    /// 參數：path、exposure（EV，預設 0）、boost（0＝線性、1＝相機階調）、
    ///      temperature（色溫 K，不給＝拍攝當下的白平衡）、tint（色調，不給＝拍攝當下）、
    ///      maxPixel（長邊最多幾 px，沖洗時的即時預覽用；0＝原尺寸）、draft（快速預覽品質）
    /// 回傳：path、width、height、asShotTemperature、asShotTint（拍攝當下的白平衡，給滑桿當預設值）
    @objc func decodeFile(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        let ev = Float(call.getDouble("exposure") ?? 0), boost = Float(call.getDouble("boost") ?? 1)
        let temperature = call.getDouble("temperature"), tint = call.getDouble("tint")
        let maxPixel = call.getDouble("maxPixel") ?? 0
        let draft = call.getBool("draft") ?? false
        DispatchQueue.global(qos: .userInitiated).async {
            autoreleasepool {
                guard let filter = CIRAWFilter(imageURL: url) else { call.reject(RawError.notRaw.localizedDescription); return }
                let asShotTemp = filter.neutralTemperature, asShotTint = filter.neutralTint
                filter.isDraftModeEnabled = draft
                filter.boostAmount = boost
                filter.exposure = ev
                if let t = temperature { filter.neutralTemperature = Float(t) }
                if let t = tint { filter.neutralTint = Float(t) }
                filter.isGamutMappingEnabled = true
                /* iPhone 拍的 RAW 不銳化（跟相機成品、RAW 存檔同一個起點） */
                if filter.isAppleCameraRaw && filter.isSharpnessSupported { filter.sharpnessAmount = 0 }
                /* 預覽：在解碼時就縮小（比解完整張再縮快很多） */
                let native = filter.nativeSize
                if maxPixel > 0, native.width > 0, native.height > 0 {
                    filter.scaleFactor = Float(min(1, maxPixel / Double(max(native.width, native.height))))
                }
                guard let raw = filter.outputImage, raw.extent.width > 0 else { call.reject(RawError.renderFailed.localizedDescription); return }
                let output = RawDecodePlugin.gamutKernel?.apply(extent: raw.extent, arguments: [raw]) ?? raw
                do {
                    let data = try ABAIImageCore.encode(output, format: .jpeg, quality: draft ? 0.85 : 0.97)
                    let out = ABAIImageCore.newFileURL(ext: "jpg")
                    try data.write(to: out)
                    call.resolve(["path": out.path, "width": Int(output.extent.width), "height": Int(output.extent.height),
                                  "asShotTemperature": Double(asShotTemp), "asShotTint": Double(asShotTint)])
                } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    private enum RawError: LocalizedError {
        case notRaw, renderFailed, encodeFailed
        var errorDescription: String? {
            switch self {
            case .notRaw:        return "系統不認得這個 RAW 格式"
            case .renderFailed:  return "算不出影像"
            case .encodeFailed:  return "編不成 JPEG"
            }
        }
    }

    private func decodeRaw(data: Data, name: String) throws -> (data: Data, width: Int, height: Int) {
        // CIRAWFilter 在 iOS 15 之後是這個 API；更早的用 CIFilter(imageData:options:)
        guard let filter = CIRAWFilter(imageData: data, identifierHint: nil) else {
            throw RawError.notRaw
        }

        /* 這幾項就是「RAW 值錢的地方」——
           相機白平衡照用、亮部盡量救回來、其餘交給系統的預設。
           想接成使用者可調的面板時，改的就是這裡。 */
        filter.isDraftModeEnabled = false          // 要完整畫質，不要草稿模式
        filter.boostAmount = 1.0                   // 1.0 ＝ 照相機的階調，0 ＝ 完全線性
        filter.isGamutMappingEnabled = true        // 超出色域的顏色壓回來，不要斷階
        if filter.isAppleCameraRaw && filter.isSharpnessSupported { filter.sharpnessAmount = 0 }   // iPhone 拍的 RAW 不銳化

        guard let output = filter.outputImage else { throw RawError.renderFailed }
        let extent = output.extent
        guard extent.width > 0, extent.height > 0 else { throw RawError.renderFailed }

        guard let cg = ciContext.createCGImage(output, from: extent, format: .RGBA8, colorSpace: ABAIImageCore.displayP3) else {
            throw RawError.renderFailed
        }
        let image = UIImage(cgImage: cg)
        // 0.95：肉眼上無損，但比 PNG 小非常多 —— 這張還要經過 Capacitor 的
        // JSON 橋接送回網頁層，尺寸直接決定會不會爆記憶體。
        guard let jpeg = image.jpegData(compressionQuality: 0.95) else {
            throw RawError.encodeFailed
        }
        return (jpeg, Int(extent.width), Int(extent.height))
    }
}


/// RAW 沖洗結果的磁碟快取（網頁 GPU 沖洗用的線性資料、色彩表）。
/// 同一張 RAW 再打開（同一個檔案、沒被改過、同一組拍照樣子與尺寸）直接拿存下來的，不用重新解 RAW。
/// ‧ 放在系統的 Caches（空間不夠時系統可以自己清，不會算進使用者的備份）
/// ‧ 總量上限 300MB，超過就從最久沒用的開始刪
/// ‧ 鑰匙包含檔案的修改時間與大小：原檔被改過就自然對不上、重新沖
/// ‧ 回傳的是快取檔的複本（APFS 上複製是瞬間的，不多佔空間）：網頁讀完會刪掉回傳的檔案，快取本身不受影響
enum RawLinearCache {
    static let limit: Int64 = 300 * 1024 * 1024
    static let version = "v1"
    static let dir: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("abai-raw-linear", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }()
    /// 會被存成檔案的欄位（路徑）
    static let fileKeys = ["path", "basePath", "cubePath", "lowfiCubePath", "matchCubePath"]

    static func key(path: String, look: [String: Any]?, w: Int, h: Int, bw: Int, bh: Int) -> String? {
        guard let url = ABAIImageCore.fileURL(from: path),
              let attr = try? FileManager.default.attributesOfItem(atPath: url.path) else { return nil }
        let size = (attr[.size] as? NSNumber)?.int64Value ?? 0
        /* 用檔案內容認（大小＋開頭與結尾各 256KB）：從照片 App 導入的 RAW 每次都是新的暫存檔名，
           相機相簿的 RAW 路徑也可能因 App 更新改變 —— 內容一樣就是同一張；原檔被改過內容就不同、自然重沖 */
        guard let fh = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? fh.close() }
        let chunk = 256 * 1024
        var hasher = SHA256()
        hasher.update(data: fh.readData(ofLength: chunk))
        if size > Int64(chunk * 2) { fh.seek(toFileOffset: UInt64(size - Int64(chunk))); hasher.update(data: fh.readData(ofLength: chunk)) }
        let lookStr = (try? JSONSerialization.data(withJSONObject: look ?? [:], options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
        hasher.update(data: Data("\(version)|\(size)|\(lookStr)|\(w)x\(h)|\(bw)x\(bh)".utf8))
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    static func load(_ k: String) -> [String: Any]? {
        let d = dir.appendingPathComponent(k, isDirectory: true)
        let fm = FileManager.default
        guard let data = try? Data(contentsOf: d.appendingPathComponent("meta.json")),
              var out = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return nil }
        var copies: [URL] = []
        for fk in fileKeys {
            guard let name = out[fk] as? String else { continue }
            let src = d.appendingPathComponent(name)
            let ext = src.pathExtension.isEmpty ? "bin" : src.pathExtension
            let dst = ABAIImageCore.newFileURL(ext: ext)
            do { try fm.copyItem(at: src, to: dst) } catch {
                for c in copies { try? fm.removeItem(at: c) }
                try? fm.removeItem(at: d)   // 不完整的快取：丟掉，下次重沖
                return nil
            }
            copies.append(dst)
            out[fk] = dst.path
        }
        /* 用過：更新時間（清理時最久沒用的先刪） */
        try? fm.setAttributes([.modificationDate: Date()], ofItemAtPath: d.path)
        return out
    }

    static func store(_ k: String, _ result: [String: Any]) {
        let fm = FileManager.default
        let d = dir.appendingPathComponent(k, isDirectory: true)
        let tmp = dir.appendingPathComponent(k + ".tmp-" + UUID().uuidString, isDirectory: true)
        do {
            try fm.createDirectory(at: tmp, withIntermediateDirectories: true)
            var meta = result
            for fk in fileKeys {
                guard let p = result[fk] as? String else { continue }
                let src = URL(fileURLWithPath: p)
                let name = fk + "." + (src.pathExtension.isEmpty ? "bin" : src.pathExtension)
                try fm.copyItem(at: src, to: tmp.appendingPathComponent(name))
                meta[fk] = name
            }
            let json = try JSONSerialization.data(withJSONObject: meta)
            try json.write(to: tmp.appendingPathComponent("meta.json"))
            try? fm.removeItem(at: d)
            try fm.moveItem(at: tmp, to: d)   // 整份寫完才換上：讀的人不會讀到寫一半的
        } catch {
            try? fm.removeItem(at: tmp)
            return
        }
        trim()
    }

    /// 超過上限：從最久沒用的開始刪
    static func trim() {
        let fm = FileManager.default
        guard let entries = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey], options: [.skipsHiddenFiles]) else { return }
        var items: [(url: URL, date: Date, size: Int64)] = []
        var total: Int64 = 0
        for e in entries {
            let date = (try? e.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
            var size: Int64 = 0
            if let files = try? fm.contentsOfDirectory(at: e, includingPropertiesForKeys: [.fileSizeKey]) {
                for f in files { size += Int64((try? f.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
            }
            items.append((e, date, size)); total += size
        }
        guard total > limit else { return }
        for it in items.sorted(by: { $0.date < $1.date }) {
            if total <= limit { break }
            try? fm.removeItem(at: it.url)
            total -= it.size
        }
    }
}
