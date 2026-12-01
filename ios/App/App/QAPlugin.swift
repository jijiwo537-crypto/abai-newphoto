//
//  QAPlugin.swift
//  ABAI — 自動測試用（GitHub 上的 iOS 模擬器測試）
//
//  平常完全不做事：只有用「-abaiQA 情境名稱」這個啟動參數打開 App 時，網頁那邊（utils/nativeQA.ts）
//  才會照情境自己點按鈕、開相簿、輸出影片，每一步寫一行「ABAIQA …」到系統紀錄，給 CI 收集。
//

#if DEBUG
import Foundation
import Capacitor
import UIKit
import ImageIO
import os

@objc(QAPlugin)
public class QAPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QAPlugin"
    public let jsName = "ABAIQA"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scenario", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "log", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "makePhoto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "assets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "nativeRender", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openNativeCollage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "parityPrepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "parityPaint", returnType: CAPPluginReturnPromise),
    ]

    /// 同一份紀錄也寫進 App 的 Documents/abaiqa.log，CI 從模擬器裡直接拿檔案（不靠系統紀錄）
    private static func write(_ line: String) {
        NSLog("ABAIQA %@", line)
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("abaiqa.log")
        let data = Data("\(Date().timeIntervalSince1970) \(line)\n".utf8)
        if let h = try? FileHandle(forWritingTo: url) { h.seekToEndOfFile(); h.write(data); try? h.close() }
        else { try? data.write(to: url) }
    }

    private static var scenarioName: String {
        if let v = UserDefaults.standard.string(forKey: "abaiQA"), !v.isEmpty { return v }
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-abaiQA"), i + 1 < args.count { return args[i + 1] }
        return ProcessInfo.processInfo.environment["ABAI_QA"] ?? ""
    }

    private var asked = false

    public override func load() {
        let s = Self.scenarioName
        guard !s.isEmpty else { return }
        Self.write("native loaded scenario=\(s) args=\(ProcessInfo.processInfo.arguments.dropFirst().joined(separator: " "))")
        /* App 切到背景、收到記憶體警告、網頁的處理程序被系統收掉：都記下來 */
        let nc = NotificationCenter.default
        nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in Self.write("native: did enter background") }
        nc.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { _ in Self.write("native: will enter foreground") }
        nc.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { _ in
            Self.write("native: MEMORY WARNING available=\(os_proc_available_memory() / 1_048_576)MB")
        }
        nc.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: .main) { _ in Self.write("native: will terminate") }
        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { _ in
            Self.write("native: alive, available memory \(os_proc_available_memory() / 1_048_576)MB")
        }
        /* 不完全靠網頁來問：過幾秒原生自己看網頁的狀態，必要時直接叫網頁開始，
           之後每秒把網頁攢下來的紀錄（window.__abaiQALog）收過來 */
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in
            guard let self = self, let web = self.bridge?.webView else { Self.write("native: no webView"); return }
            let diag = "JSON.stringify({ href: location.href, cap: !!window.Capacitor, native: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()), headers: ((window.Capacitor && window.Capacitor.PluginHeaders) || []).map(function(h){ return h.name; }), hook: typeof window.__abaiQA, root: (document.getElementById('root')||{}).childElementCount })"
            web.evaluateJavaScript(diag) { r, e in
                Self.write("native diag: \(r ?? "nil") \(e?.localizedDescription ?? "")")
                if !self.asked {
                    web.evaluateJavaScript("typeof window.__abaiQA === 'function' ? (window.__abaiQA('\(s)'), 'kicked') : 'no hook'") { r2, e2 in
                        Self.write("native kick: \(r2 ?? "nil") \(e2?.localizedDescription ?? "")")
                    }
                }
            }
            Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
                web.evaluateJavaScript("(window.__abaiQALog || []).splice(0).join('\\n')") { r, _ in
                    if let t = r as? String, !t.isEmpty { t.split(separator: "\n").forEach { Self.write("web: " + $0) } }
                }
            }
        }
    }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }

    /// 真實測試素材：Mac 上的測試腳本把「桌面／ABAI測試素材」裡的 RAW、影片、照片複製到 App 的 Documents/qa-assets，
    /// 這裡列出來（檔名、完整路徑、大小），網頁那邊就能照 App 平常匯入的方式（原生檔案路徑）拿去用
    @objc func assets(_ call: CAPPluginCall) {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-assets", isDirectory: true)
        let items = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey])) ?? []
        let list: [[String: Any]] = items.compactMap { u in
            let v = try? u.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
            guard v?.isRegularFile == true, !u.lastPathComponent.hasPrefix(".") else { return nil }
            return ["name": u.lastPathComponent, "path": u.path, "size": v?.fileSize ?? 0]
        }.sorted { ($0["name"] as? String ?? "") < ($1["name"] as? String ?? "") }
        call.resolve(["items": list])
    }

    /// 原生化比對（tests/native-parity）：用原生整條照片處理（ABAIPipeline）算一張圖，結果寫成 PNG。
    /// path：輸入圖（PNG／JPEG）；fx：跟網頁 PhotoFx 同一個物件。回傳 path、ms、w、h
    /// 比對沒過的圖留下來（Documents/qa-parity/，CI 會一起收）：path 複製成 name
    /// 開原生創意拼圖畫面：state＝作品狀態 JSON（照片用 {__img: 代號}）、images＝[{key, path}]、regionSrc＝照片區 src → 代號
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

    /// 開原生創意拼圖。兩種給法：
    /// ‧ state：已經是作品狀態（照片用 {__img: 代號}）
    /// ‧ draft：網頁草稿（toolDraft 'collage' 的 state）＋ baseKey：底圖是 images 裡哪一張 —— 由共用核心 draftToSceneJSON 轉換（規則跟網頁讀草稿同一份）
    /// images：[{key, path}]；regionSrc：照片區 src → 代號。讀不到的照片略過（該格空著），不會閃退
    @objc func openNativeCollage(_ call: CAPPluginCall) {
        let stateStr = call.getString("state"), draftStr = call.getString("draft")
        let items = call.getArray("images") as? [[String: Any]] ?? []
        let region = call.getObject("regionSrc") as? [String: String] ?? [:]
        let baseKey = call.getString("baseKey") ?? "base"
        DispatchQueue.global(qos: .userInitiated).async {
            var images: [String: CGImage] = [:], dims: [String: (Int, Int)] = [:], paths: [String: String] = [:]
            for item in items {
                guard let key = item["key"] as? String, let path = item["path"] as? String, let r = Self.loadCollagePhoto(path) else { continue }
                images[key] = r.img; dims[key] = (r.w, r.h); paths[key] = path.hasPrefix("file://") ? (URL(string: path)?.path ?? path) : path
            }
            var json = stateStr
            if json == nil, let draft = draftStr {
                guard let (bw, bh) = dims[baseKey] else { call.reject("base photo"); return }
                let out: String?? = ABAICore.shared.run { ctx, _ in
                    ctx.setObject(draft, forKeyedSubscript: "__draft" as NSString)
                    return ctx.evaluateScript("ABAICore.draftToSceneJSON(__draft, \(bw), \(bh))")?.toString()
                }
                json = out ?? nil
            }
            guard let str = json, let d = str.data(using: .utf8), let state = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { call.reject("state"); return }
            DispatchQueue.main.async {
                let doc = ABAICollageDocument(state: state, images: images, paths: paths, regionSrc: region)
                let vc = ABAICollageViewController(document: doc)
                vc.modalPresentationStyle = .fullScreen
                self.bridge?.viewController?.present(vc, animated: true) { call.resolve(["opened": true]) }
            }
        }
    }

    // MARK: 實機比對（文字／符號／物件）：場景由 public/native/qa-scenes.js（跟 Mac 比對同一份程式）在原生核心畫
    /// 準備：載入比對場景、下載用到的網頁字體（跟原生拼圖畫面同一個 ensureFonts）
    @objc func parityPrepare(_ call: CAPPluginCall) {
        let families = (call.getArray("families") as? [String]) ?? []
        DispatchQueue.global(qos: .userInitiated).async {
            let core = ABAICore.shared
            guard let url = Bundle.main.url(forResource: "qa-scenes", withExtension: "js", subdirectory: "public/native"),
                  let code = try? String(contentsOf: url, encoding: .utf8) else { call.reject("找不到 qa-scenes.js"); return }
            _ = core.evaluate(code)
            let ok = core.evaluate("typeof ABAIQAScenes === 'object'")?.toBool() ?? false
            guard ok else { call.reject("比對場景載入失敗：\(core.lastError ?? "")"); return }
            core.ensureFonts(families + core.defaultFonts) { call.resolve(["ok": true]) }
        }
    }
    /// 畫一組：kind＝text（tests/native-parity/text 的場景 id）或 obj（物件場景規格 JSON）。回傳 RGBA（base64）
    @objc func parityPaint(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "text", id = call.getString("id") ?? "", spec = call.getString("spec") ?? "{}"
        let W = call.getInt("W") ?? 0, H = call.getInt("H") ?? 0
        guard W > 0, H > 0, W * H <= 4_000_000 else { call.reject("尺寸"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let core = ABAICore.shared
            let px: [UInt8]?? = core.run { ctx, _ in
                ctx.setObject(id, forKeyedSubscript: "__pid" as NSString)
                ctx.setObject(spec, forKeyedSubscript: "__pspec" as NSString)
                let js = kind == "obj"
                    ? "ABAIQAScenes.obj.paintObjectScene(JSON.parse(__pspec), document.createElement('canvas'))._id"
                    : "ABAIQAScenes.text.paintScene(__pid, \(W), \(H), document.createElement('canvas'))._id"
                guard let cid = ctx.evaluateScript(js)?.toNumber()?.intValue, let cv = core.host.canvas(cid) else { return nil }
                return cv.getImageData()
            }
            core.collectGarbage()
            guard let p = px ?? nil, p.count == W * H * 4 else { call.reject("原生沒有畫出來：\(core.lastError ?? "")"); return }
            call.resolve(["px": Data(p).base64EncodedString()])
        }
    }

    @objc func keepFile(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), let name = call.getString("name") else { call.reject("缺 path／name"); return }
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-parity", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let dest = dir.appendingPathComponent(name)
        try? FileManager.default.removeItem(at: dest)
        do { try FileManager.default.copyItem(at: URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path), to: dest); call.resolve(["path": dest.path]) }
        catch { call.reject(error.localizedDescription) }
    }

    @objc func nativeRender(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), let fx = call.getObject("fx") else { call.reject("缺 path／fx"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
            guard let src = CGImageSourceCreateWithURL(url as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { call.reject("讀不到輸入圖"); return }
            let w = img.width, h = img.height
            var px = [UInt8](repeating: 0, count: w * h * 4)
            guard let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { call.reject("畫布"); return }
            ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
            let t0 = CFAbsoluteTimeGetCurrent()
            guard var out = ABAIPipeline.shared.render(px, w, h, fx as [String: Any]) else { call.reject(ABAIPipeline.shared.lastError ?? "原生處理失敗"); return }
            let ms = (CFAbsoluteTimeGetCurrent() - t0) * 1000
            let dest = FileManager.default.temporaryDirectory.appendingPathComponent("native-\(UUID().uuidString).png")
            guard let octx = CGContext(data: &out, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
                  let oimg = octx.makeImage(), let d = CGImageDestinationCreateWithURL(dest as CFURL, "public.png" as CFString, 1, nil) else { call.reject("寫檔"); return }
            CGImageDestinationAddImage(d, oimg, nil); CGImageDestinationFinalize(d)
            call.resolve(["path": dest.path, "ms": ms, "w": w, "h": h])
        }
    }

    /// 這次開 App 已經交出過情境了嗎：網頁程序被 iOS 關掉、自己重新載入後又來問，就不要再從頭跑一次
    /// （以前會一直從頭重跑、一直被關掉，看起來像無限循環）
    private static var answered = false

    @objc func scenario(_ call: CAPPluginCall) {
        let s = Self.scenarioName
        /* 專業測試（pro-…）自己記得做到哪一項：網頁程序被收掉、重新載入後要接著做（並把那一項記成閃退），所以照樣交出情境 */
        if !s.isEmpty && Self.answered && s.hasPrefix("pro-") {
            Self.write("web reloaded (WebContent process was killed); resuming \(s)")
            StabilityPlugin.write("⚠️ 專業測試中：網頁程序被 iOS 關掉後重新載入，接著做下一項")
            call.resolve(["scenario": s]); return
        }
        if !s.isEmpty && Self.answered {
            Self.write("web asked again after a reload: not restarting \(s)")
            StabilityPlugin.write("⚠️ 自動測試中斷：網頁程序被 iOS 關掉了（上面那一行「開始」就是當時在做的那一項），不從頭重跑")
            call.resolve(["scenario": ""]); return
        }
        if !s.isEmpty { asked = true; Self.answered = true; Self.write("web asked scenario=\(s)") }
        call.resolve(["scenario": s])
    }

    /// makePhoto({ w, h, i, png }) → { path }：測試用的大照片直接在原生做（跟從相簿選的照片一樣是原生檔），
    /// 不在網頁開一張幾千萬像素的畫布（那樣網頁程序自己就會被 iOS 關掉，測到的是測試本身的問題）
    @objc func makePhoto(_ call: CAPPluginCall) {
        let w = max(16, call.getInt("w") ?? 1600), h = max(16, call.getInt("h") ?? 1200), i = call.getInt("i") ?? 0
        let png = call.getBool("png") ?? false
        DispatchQueue.global(qos: .userInitiated).async {
            autoreleasepool {
                let fmt = UIGraphicsImageRendererFormat(); fmt.scale = 1; fmt.opaque = !png
                let img = UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: fmt).image { ctx in
                    let cg = ctx.cgContext
                    let c1 = UIColor(hue: CGFloat((i * 70) % 360) / 360, saturation: 0.7, brightness: 0.55, alpha: 1)
                    let c2 = UIColor(hue: CGFloat((i * 70 + 50) % 360) / 360, saturation: 0.7, brightness: 0.8, alpha: 1)
                    if let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [c1.cgColor, c2.cgColor] as CFArray, locations: [0, 1]) {
                        if png { cg.addEllipse(in: CGRect(x: w / 10, y: h / 10, width: w * 8 / 10, height: h * 8 / 10)); cg.clip() }
                        cg.drawLinearGradient(g, start: .zero, end: CGPoint(x: w, y: h), options: [])
                    }
                    for k in 0..<400 {
                        UIColor(hue: CGFloat((i * 70 + k * 17) % 360) / 360, saturation: 0.6, brightness: CGFloat(30 + k % 50) / 100, alpha: 0.35).setFill()
                        cg.fill(CGRect(x: (k * 397) % w, y: (k * 613) % h, width: w / 25, height: h / 25))
                    }
                }
                guard let data = png ? img.pngData() : img.jpegData(compressionQuality: 0.9) else { call.reject("做不出測試照片"); return }
                let url = ABAIImageCore.newFileURL(ext: png ? "png" : "jpg")
                do { try data.write(to: url); call.resolve(["path": url.path]) } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func log(_ call: CAPPluginCall) {
        Self.write(call.getString("msg") ?? "")
        call.resolve()
    }
}
#endif
