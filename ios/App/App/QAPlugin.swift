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
import CoreImage
import AVFoundation
import ImageIO
import os
import ReplayKit

@objc(QAPlugin)
public class QAPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QAPlugin"
    public let jsName = "ABAIQA"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "whiteWatch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "whitePause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "glassTitles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sampleAlert", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "realPanel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scenario", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "log", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "makePhoto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hdrClip", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hdrReads", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "health", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "assets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearFormats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "eyeStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "eyeStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "nativeRender", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "screenGrab", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "screenDiff", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "screenSharp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "overlayWhere", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "filmStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recHost", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "filmStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "killWeb", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "glassPress", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "killReport", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "knob", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "loopSlider", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bigCube", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openNativeCollage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "parityPrepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "parityPaint", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pageMenu", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "presented", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pace", returnType: CAPPluginReturnPromise),
    ]

    /// 同一份紀錄也寫進 App 的 Documents/abaiqa.log，CI 從模擬器裡直接拿檔案（不靠系統紀錄）
    private static var trimmed = false
    private static func write(_ line: String) {
        NSLog("ABAIQA %@", line)
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("abaiqa.log")
        let data = Data("\(Date().timeIntervalSince1970) \(line)\n".utf8)
        /* 12/13：紀錄檔長到 15MB，Mac 每次讀超過 60 秒 → 測試誤判「App 不見了／卡住」。每次啟動第一次寫時，超過 2MB 就只留最後 1MB */
        if !trimmed { trimmed = true
            if let sz = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.intValue, sz > 2_000_000,
               let h = try? FileHandle(forReadingFrom: url) {
                try? h.seek(toOffset: UInt64(sz - 1_000_000)); let tail = (try? h.readToEnd()) ?? Data(); try? h.close()
                try? tail.write(to: url, options: .atomic)
            }
        }
        if let h = try? FileHandle(forWritingTo: url) { h.seekToEndOfFile(); h.write(data); try? h.close() }
        else { try? data.write(to: url) }
    }

    private static var mainPing: CFTimeInterval = 0
    private static var stuckReported = false
    private static var watchdog: DispatchSourceTimer?
    private static let scenarioName: String = {
        let s = launchArgument()
        guard !s.isEmpty, ABAIVariant.isQA else { return s }
        let args = ProcessInfo.processInfo.arguments, i = args.firstIndex(of: "-abaiSHA")
        if ABAIVariant.allows(s, commit: i.flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil } ?? "") { return s }
        write("QA REFUSED scenario=\(s) commit=\(ABAIVariant.commit)"); return ""
    }()
    private static func launchArgument() -> String {
        if let v = UserDefaults.standard.string(forKey: "abaiQA"), !v.isEmpty { return v }
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-abaiQA"), i + 1 < args.count { return args[i + 1] }
        return ProcessInfo.processInfo.environment["ABAI_QA"] ?? ""
    }

    private var asked = false

    public override func load() {
        let s = Self.scenarioName
        /* 測試期間（和兩輪測試之間的等待）手機不要自動鎖：鎖了之後沒有人在旁邊就接不下去。只有電腦帶這兩個參數打開時才算，平常開 App 不受影響 */
        if !s.isEmpty || ProcessInfo.processInfo.arguments.contains("-abaiAwake") { DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = true } }
        guard !s.isEmpty else { return }
        if ABAIVariant.isQA { Self.write("QA IDENTITY bundle=\(Bundle.main.bundleIdentifier ?? "") commit=\(ABAIVariant.commit) scenario=\(s)") }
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
        /* 12/8 主執行緒卡住偵測：主執行緒每 0.5 秒報到一次；背景每秒看，超過 3 秒沒報到就記下卡在哪（原生照片層最後一步） */
        Self.mainPing = CACurrentMediaTime()
        Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in
            if Self.stuckReported { Self.write("native: 主執行緒恢復"); Self.stuckReported = false }
            Self.mainPing = CACurrentMediaTime()
        }
        let watch = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .utility))
        watch.schedule(deadline: .now() + 1, repeating: 1)
        watch.setEventHandler {
            let gap = CACurrentMediaTime() - Self.mainPing
            if gap > 3 && !Self.stuckReported { Self.stuckReported = true; Self.write("native: 💥 主執行緒卡住 \(Int(gap)) 秒；最後在：\(ABAIStage.value)") }
        }
        watch.resume(); Self.watchdog = watch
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
            .appendingPathComponent(call.getString("folder") == "formats" ? "formats" : "", isDirectory: true)   // formats：各種影片格式，只給 videoFormats 用
        let items = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey])) ?? []
        let list: [[String: Any]] = items.compactMap { u in
            let v = try? u.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
            guard v?.isRegularFile == true, !u.lastPathComponent.hasPrefix(".") else { return nil }
            return ["name": u.lastPathComponent, "path": u.path, "size": v?.fileSize ?? 0]
        }.sorted { ($0["name"] as? String ?? "") < ($1["name"] as? String ?? "") }
        call.resolve(["items": list])
    }

    /* 12/26 使用者：導入影片時連旁邊的色塊遮罩都慢出來。網頁裡讀畫布會逼顯示晶片當場畫完，等於把問題蓋掉 ——
       所以從原生看「螢幕現在真正顯示的樣子」，網頁那邊一個像素都不碰。每 0.05 秒一張小圖（視窗的 1/4） */
    private static var eyeTimer: Timer?
    private static var eyeShots: [(Double, [UInt8])] = []
    private static var eyeSize = (0, 0)
    @objc func eyeStart(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            Self.eyeTimer?.invalidate(); Self.eyeShots = []
            guard let win = self.bridge?.webView?.window else { call.reject("沒有視窗"); return }
            let W = Int(win.bounds.width / 4), H = Int(win.bounds.height / 4); Self.eyeSize = (W, H)
            Self.eyeTimer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { _ in
                guard Self.eyeShots.count < 500 else { return }
                var px = [UInt8](repeating: 0, count: W * H * 4)
                guard let c = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
                let at = Date().timeIntervalSince1970 * 1000
                c.translateBy(x: 0, y: CGFloat(H)); c.scaleBy(x: 0.25, y: -0.25)
                UIGraphicsPushContext(c); win.drawHierarchy(in: win.bounds, afterScreenUpdates: false); UIGraphicsPopContext()
                Self.eyeShots.append((at, px))
            }
            call.resolve()
        }
    }
    /// rects：要看的幾塊（視窗座標，點）。每一張回：時間、每一塊「黑點佔幾 %」、「跟最後一張差多少」
    @objc func eyeStop(_ call: CAPPluginCall) {
        let rects = (call.getArray("rects") as? [[Double]]) ?? []
        DispatchQueue.main.async {
            Self.eyeTimer?.invalidate(); Self.eyeTimer = nil
            let shots = Self.eyeShots, (W, H) = Self.eyeSize; Self.eyeShots = []
            guard let last = shots.last?.1 else { call.resolve(["shots": []]); return }
            let list: [[Any]] = shots.map { at, px in
                var row: [Any] = [at]
                for r in rects where r.count == 4 {
                    let x0 = max(0, Int(r[0] / 4) + 1), y0 = max(0, Int(r[1] / 4) + 1), x1 = min(W, Int((r[0] + r[2]) / 4) - 1), y1 = min(H, Int((r[1] + r[3]) / 4) - 1)
                    var dark = 0, n = 0, off = 0
                    if x1 > x0, y1 > y0 { for y in y0..<y1 { for x in x0..<x1 { let i = (y * W + x) * 4; n += 1
                        if Int(px[i]) + Int(px[i + 1]) + Int(px[i + 2]) <= 90 { dark += 1 }
                        off += abs(Int(px[i]) - Int(last[i])) + abs(Int(px[i + 1]) - Int(last[i + 1])) + abs(Int(px[i + 2]) - Int(last[i + 2])) } } }
                    row.append(n > 0 ? dark * 100 / n : -1); row.append(n > 0 ? off / (n * 3) : -1)
                }
                return row
            }
            call.resolve(["shots": list])
        }
    }

    /// 測完刪掉「各種影片格式」那個子資料夾（只刪這一個，其他測試素材不動）
    @objc func clearFormats(_ call: CAPPluginCall) {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-assets/formats", isDirectory: true)
        let had = ((try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []).count
        try? FileManager.default.removeItem(at: dir)
        call.resolve(["removed": had, "left": FileManager.default.fileExists(atPath: dir.path)])
    }

    /// 原生化比對（tests/native-parity）：用原生整條照片處理（ABAIPipeline）算一張圖，結果寫成 PNG。
    /// path：輸入圖（PNG／JPEG）；fx：跟網頁 PhotoFx 同一個物件。回傳 path、ms、w、h
    /// 比對沒過的圖留下來（Documents/qa-parity/，CI 會一起收）：path 複製成 name
    /// 開原生創意拼圖畫面：state＝作品狀態 JSON（照片用 {__img: 代號}）、images＝[{key, path}]、regionSrc＝照片區 src → 代號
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
                guard let key = item["key"] as? String, let path = item["path"] as? String, let r = ABAIImageCore.loadCollagePhoto(path) else { continue }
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

    /* 手勢「按著時」vs「放手後」自動比對（12/6 總計畫 P1）：
       screenGrab({key, x, y, w, h}) 把整個視窗（網頁＋底下的原生 Metal 預覽層，跟眼睛看到的一樣）截下指定範圍，
       縮到長邊 ≤360 存成 RGBA；screenDiff({a, b, name}) 比兩張：平均差、8×8 區塊平均差的最大值與 p99，並存兩張 PNG 到 Documents/qa-held。 */
    private static var grabs: [String: (w: Int, h: Int, px: [UInt8])] = [:]

    /* 12/9 逐格錄影（使用者實測：放大縮小時照片被裁掉、拖滑桿時照片閃一下消失、滑桿順但畫面不跟）。
       之前只比「按著的最後一張」和「放手後」，過程中的每一格沒人看 → 測試全過、使用者一用就看到。
       這裡每一個螢幕更新（60 次／秒）把指定範圍（含原生層）縮成約 72 點寬存下來，停止時回傳每格的統計：
       dark＝接近全黑的比例（挖了洞原生卻沒畫 → 透出底下的黑），diff＝跟上一格平均差（畫面有沒有在動），
       spike＝閃一下的格子數（某幾小塊這一格突然變、下一格又變回來），t＝時間（ms）。 */
    private var filmLink: CADisplayLink?
    private var filmRect = CGRect.zero
    private var filmCost: [Double] = []
    private static var filmSeq = 0
    /* 12/15：App 被 iOS 關掉重開後編號從 1 重來、舊的被清掉（re79 對不上哪一段是哪個測試）→ 檔名前面加這次啟動的時間 */
    private static let filmTag: String = { let f = DateFormatter(); f.dateFormat = "HHmmss"; return f.string(from: Date()) + "-" }()
    private var film: [(t: Double, w: Int, h: Int, px: [UInt8])] = []
    /// 每一格用到的原生小圖（閃一下的格子要一起存出來，判斷是原生真的沒畫還是錄影誤判）
    private var filmNat: [CGImage?] = []
    /// 12/13：存檔用的大張（寬 216，前 240 格；判定照舊用寬 72 的小圖，數字不變）
    private var filmBig: [CGImage] = []
    /* 12/16 真螢幕錄影（ReplayKit App 內錄影）：抓的是手機真正顯示的每一格（網頁那層＋原生照片已經合成好），
       不是分開截圖再疊 → 用來驗收捏合時照片跟網頁那層是否同一格。每格縮成寬 216 存到 Documents/qa-film/rec-標籤-序號-毫秒.png */
    private var recFrames: [(Double, CGImage)] = []
    private var recT0: Double = 0
    /// 第一格真正顯示時的世界時間（毫秒），用來對上網頁記的時段
    private var recWall: Double = 0
    private let recCtx = CIContext(options: [.useSoftwareRenderer: false])
    private let recLock = NSLock()
    /// recLive＝系統的錄影開著；recArmed＝現在要記畫格。錄影的項目接連跑時中間不真的停（recStop 帶 keep），整輪只跳一次「允許錄製螢幕」
    private var recLive = false, recArmed = false
    /// 12/24：最新一格真正送到螢幕的原尺寸畫面。「按著 vs 放手」「網頁 vs 原生」比清晰度和位置用它裁（見 grabOnce）——
    /// 系統快照（drawHierarchy）拍網頁那層會變糊、差一個像素，連對齊好的對照線都糊，不能當真的
    private var recPixels: CVPixelBuffer? = nil
    /* 12/24（使用者：不要每次都在手機上按「錄製螢幕」、睡覺時也要能測）：手機接著線時由 Mac 用 Xcode 內建的截圖指令一直拍真螢幕（原尺寸，手機不會跳詢問）。
       iPhone 13 Pro 不支援同一組的錄影指令，所以只判「停著的畫面」：要比清晰度、位置時畫面停 3.4 秒讓 Mac 拍到，並把哪個框、什麼時間寫進 Documents/qa-hostrec.jsonl */
    private static var hostRec = false
    private static let hostQueue = DispatchQueue(label: "abai.qa.hostrec")
    private static var hostFile: URL { FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-hostrec.jsonl") }
    static func hostNote(_ o: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(o), var d = try? JSONSerialization.data(withJSONObject: o) else { return }
        d.append(10)
        hostQueue.async {
            if let h = try? FileHandle(forWritingTo: hostFile) { h.seekToEndOfFile(); h.write(d); try? h.close() } else { try? d.write(to: hostFile) }
        }
    }
    @objc func recHost(_ call: CAPPluginCall) {
        /* 對時：網頁把整個畫面變成洋紅色的那一刻（Mac 從影片裡找到它，兩邊的時間就對上了） */
        if let t = call.getDouble("cal") { Self.hostNote(["kind": "cal", "t": t, "to": call.getDouble("to") ?? t]); call.resolve(["ok": true]); return }
        Self.hostRec = call.getBool("on") ?? false
        if Self.hostRec { Self.hostQueue.sync { try? FileManager.default.removeItem(at: Self.hostFile) } }
        call.resolve(["ok": true])
    }
    @objc func recStart(_ call: CAPPluginCall) {
        if Self.hostRec { call.resolve(["ok": false, "why": "沒有人在手機旁邊按允許，這輪不錄影"]); return }
        let r = RPScreenRecorder.shared()
        recLock.lock(); recFrames = []; recT0 = 0; recArmed = call.getBool("quiet") != true; let live = recLive; recLock.unlock()   // quiet：只留最新一格原尺寸，不記整段
        /* 舊的真螢幕錄影畫格先刪掉（檔名沒有時間標記，不刪會跟上一次混在一起）；同一輪後面的項目帶 keepOld，前面項目的畫格留著 */
        let rd = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-film", isDirectory: true)
        if call.getBool("keepOld") != true { for f in (try? FileManager.default.contentsOfDirectory(atPath: rd.path)) ?? [] where f.hasPrefix("rec-") { try? FileManager.default.removeItem(at: rd.appendingPathComponent(f)) } }
        if live && r.isRecording { call.resolve(["ok": true, "kept": true]); return }
        guard r.isAvailable else { call.resolve(["ok": false, "why": "這台不能錄螢幕"]); return }
        r.isMicrophoneEnabled = false
        r.startCapture(handler: { [weak self] sb, type, err in
            guard let self = self, type == .video, err == nil, let pb = CMSampleBufferGetImageBuffer(sb) else { return }
            self.recLock.lock(); let armed = self.recArmed; self.recPixels = pb; self.recLock.unlock(); guard armed else { return }
            let t = CMSampleBufferGetPresentationTimeStamp(sb).seconds * 1000
            let ci = CIImage(cvPixelBuffer: pb); let sc = 216 / max(1, ci.extent.width)
            guard let cg = self.recCtx.createCGImage(ci.transformed(by: CGAffineTransform(scaleX: sc, y: sc)), from: CGRect(x: 0, y: 0, width: 216, height: (ci.extent.height * sc).rounded()), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)) else { return }
            self.recLock.lock(); guard self.recArmed else { self.recLock.unlock(); return }; if self.recT0 == 0 { self.recT0 = t; self.recWall = Date().timeIntervalSince1970 * 1000 - (CACurrentMediaTime() * 1000 - t) }; if self.recFrames.count < 900 { self.recFrames.append((t - self.recT0, cg)) }; self.recLock.unlock()
        }, completionHandler: { [weak self] err in
            if let s = self { s.recLock.lock(); s.recLive = err == nil; s.recLock.unlock() }
            call.resolve(["ok": err == nil, "why": err.map { "\($0)" } ?? ""]) })
    }
    /* R29 實機測項：模擬「網頁程序被 iOS 關掉」。整個檔案只編進測試用的 Debug 版；用 WebKit 測試用的關閉方法，
       沒有這個方法就回報 ok:false、什麼都不做（不會閃退）。關掉後由 Capacitor 照平常的方式重新載入一次 */
    @objc func killWeb(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let wv = self.bridge?.webView else { call.resolve(["ok": false, "why": "沒有網頁"]); return }
            let sel = NSSelectorFromString("_killWebContentProcess")
            guard wv.responds(to: sel) else { call.resolve(["ok": false, "why": "這版 WebKit 沒有測試用的關閉方法"]); return }
            call.resolve(["ok": true])
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                /* 關掉的前後，每 1/60 秒數一次網頁旁邊還掛著幾塊原生按鈕：網頁一重來就要是 0，等新的首頁自己要才回來 */
                let t0 = CACurrentMediaTime(), was = MainViewController.restarts; self.killBefore = NativeGlassPlugin.qaLeft; self.killRows = []; self.killLeft = -1
                Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { t in
                    let n = NativeGlassPlugin.qaLeft, ms = Int((CACurrentMediaTime() - t0) * 1000)
                    if MainViewController.restarts > was && self.killLeft < 0 { self.killLeft = n }
                    if self.killRows.last?.1 != n { self.killRows.append((ms, n)) }
                    if ms > 15000 { t.invalidate() }
                }
                _ = wv.perform(sel)
            }
        }
    }
    private var killRows: [(Int, Int)] = [], killBefore = 0, killLeft = -1
    /// 測試用：在暫存資料夾寫一份 129 階、約 80MB 的濾鏡檔（顏色有公式，讀回來可以對）
    @objc func bigCube(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            let u = FileManager.default.temporaryDirectory.appendingPathComponent("abai-qa-big.cube"), n = 129
            FileManager.default.createFile(atPath: u.path, contents: Data("TITLE \"qa\"\nLUT_3D_SIZE \(n)\n".utf8))
            guard let h = try? FileHandle(forWritingTo: u) else { call.reject("寫不了"); return }
            h.seekToEndOfFile(); let v = (0..<n).map { i -> (String, String) in let x = Double(i) / Double(n - 1); return (String(format: "%.10f", x * x), String(format: "%.10f", 1 - x)) }
            for b in 0..<n { autoreleasepool { var s = ""; s.reserveCapacity(n * n * 40); for g in 0..<n { for r in 0..<n { s += v[r].0; s += " "; s += v[g].1; s += " "; s += v[b].0; s += "\n" } }; h.write(Data(s.utf8)) } }
            try? h.close(); call.resolve(["path": u.path, "bytes": (try? FileManager.default.attributesOfItem(atPath: u.path)[.size] as? Int) ?? 0])
        }
    }
    /// 跨頁拼圖動畫頁的循環間隔：按住、推到 t、放開（不送值給網頁），回報線和鈕的位置
    @objc func loopSlider(_ call: CAPPluginCall) { let t = call.getDouble("t") ?? 0.5
        DispatchQueue.main.async {
            func find(_ v: UIView) -> ABAILoopSlider? { if v.isHidden { return nil }; if let s = v as? ABAILoopSlider { return s }; for c in v.subviews { if let s = find(c) { return s } }; return nil }
            guard let root = self.bridge?.webView?.window, let s = find(root) else { call.resolve(["found": false]); return }
            s.qaHold(t) { call.resolve($0) }
        }
    }
    @objc func knob(_ call: CAPPluginCall) { DispatchQueue.main.async { var o: [String: Any] = ABAISliderKnob.qa; if call.getBool("reset") == true { ABAISliderKnob.qaReset() }; if let web = self.bridge?.webView, let k = web.superview?.subviews.last(where: { $0 is ABAISliderKnob }) { let c = web.convert(k.center, from: web.superview); o["x"] = c.x; o["y"] = c.y }; call.resolve(o) } }
    @objc func glassPress(_ call: CAPPluginCall) { let g = call.getString("group") ?? "", id = call.getString("id") ?? ""; DispatchQueue.main.async { call.resolve(["ok": NativeGlassPlugin.qaPress(g, id)]) } }
    @objc func killReport(_ call: CAPPluginCall) { DispatchQueue.main.async { call.resolve(["before": self.killBefore, "left": self.killLeft, "rows": self.killRows.map { [$0.0, $0.1] }, "restarts": MainViewController.restarts]) } }
    @objc func recStop(_ call: CAPPluginCall) {
        let label = call.getString("label") ?? "rec"
        /* 12/21 第十八輪（使用者：創意拼圖正常縮放，上方遮罩、圖案時不時閃一下）：網頁給幾段「畫面應該完全不動」的時間
           （兩指按著不動 → 放手 → 之後），錄到的每一格跟前一格比，切成小方塊看最大差 → 抓得到只有局部、半透明的一閃 */
        let still = (call.getArray("still") as? [[String: Any]]) ?? []
        func num(_ o: [String: Any], _ k: String) -> Double { (o[k] as? NSNumber)?.doubleValue ?? 0 }
        recLock.lock(); recArmed = false; let live = recLive; recLock.unlock()
        let done: (Error?) -> Void = { [weak self] _ in
            guard let self = self else { call.resolve(["n": 0]); return }
            self.recLock.lock(); let fr = self.recFrames; let wall = self.recWall; self.recFrames = []; self.recLock.unlock()
            DispatchQueue.global(qos: .utility).async {
                let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-film", isDirectory: true)
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                for (i, f) in fr.enumerated() {
                    let u = dir.appendingPathComponent(String(format: "rec-%@-%03d-%04dms.png", label, i, Int(f.0)))
                    if let d = CGImageDestinationCreateWithURL(u as CFURL, "public.png" as CFString, 1, nil) { CGImageDestinationAddImage(d, f.1, nil); CGImageDestinationFinalize(d) }
                }
                /* 12/17：真錄影當判準 —— 每格縮成 54×117 比像素，某一格跟前後兩格都差很多、前後兩格彼此卻很像 → 單格異常（閃一下／跳一格） */
                let small: [[UInt8]] = fr.map { f in
                    let w = 54, h = 117; var px = [UInt8](repeating: 0, count: w * h * 4)
                    if let c = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) { c.draw(f.1, in: CGRect(x: 0, y: 0, width: w, height: h)) }
                    return px }
                func dist(_ a: [UInt8], _ b: [UInt8]) -> Double { var t = 0; var i = 0; while i < a.count { t += abs(Int(a[i]) - Int(b[i])) + abs(Int(a[i+1]) - Int(b[i+1])) + abs(Int(a[i+2]) - Int(b[i+2])); i += 4 }; return Double(t) / Double(a.count) }
                /* 12/28：單格異常只有平均值，看不出是哪裡 → 9×13 的小地圖（每塊 6×9 點）：越後面的字母差越多（每級 6 階），點是沒變，大寫 A～I 是變亮、小寫 a～i 是變暗 */
                func diffMap(_ p: [UInt8], _ q: [UInt8]) -> String {
                    var rows: [String] = []
                    for by in 0..<13 { var row = ""
                        for bx in 0..<9 { var t = 0, sg = 0
                            for y in (by * 9)..<(by * 9 + 9) { for x in (bx * 6)..<(bx * 6 + 6) { let i = (y * 54 + x) * 4; for k in 0..<3 { let d = Int(q[i + k]) - Int(p[i + k]); t += abs(d); sg += d } } }
                            let lv = min(9, t / 162 / 6)
                            row += lv == 0 ? "." : String(UnicodeScalar(UInt8((sg >= 0 ? 64 : 96) + lv))) }
                        rows.append(row) }
                    return rows.joined(separator: "/")
                }
                var spikes: [[String: Any]] = []
                if small.count > 2 { for i in 1..<(small.count - 1) {
                    let a = dist(small[i-1], small[i]), b = dist(small[i], small[i+1]), c = dist(small[i-1], small[i+1])
                    if a > 5 && b > 5 && c < 0.5 * min(a, b) { spikes.append(["i": i, "ms": Int(fr[i].0), "a": (a * 10).rounded() / 10, "b": (b * 10).rounded() / 10, "c": (c * 10).rounded() / 10,
                        "map": diffMap(small[i-1], small[i]), "gap": [Int(fr[i].0 - fr[i-1].0), Int(fr[i+1].0 - fr[i].0)]]) }
                } }
                /* 12/16：縮放中畫面本來就一直變，單格比對抓不到「突然黑一大塊、下一格又回來」→ 另外看全黑比例：比前一格多 15 點以上、下一格又少 5 點以上 = 閃黑 */
                func black(_ a: [UInt8]) -> Double { var n = 0; var i = 0; while i < a.count { if a[i] < 20 && a[i+1] < 20 && a[i+2] < 20 { n += 1 }; i += 4 }; return Double(n) * 400 / Double(a.count) }
                let bk = small.map(black)
                if bk.count > 2 { for i in 1..<(bk.count - 1) where bk[i] - bk[i-1] > 15 && bk[i] - bk[i+1] > 5 {
                    spikes.append(["i": i, "ms": Int(fr[i].0), "a": (bk[i-1] * 10).rounded() / 10, "b": (bk[i+1] * 10).rounded() / 10, "c": (bk[i] * 10).rounded() / 10, "black": true])
                } }
                /* 12/22（使用者：進出動畫頁，上面的東西閃一下）：只有局部、半透明的一閃，整張平均看不出來。
                   給了預覽框（area，網頁座標）就把框裡縮成 36 格寬的小方塊，找「只有這一格（或連續 2～8 格）不一樣、前後又一樣」的方塊；
                   同一格有 2 塊以上才算（排除雜訊）。moving＝前後兩格本來就在動（過場中），這時網點、條紋剛好移半格也會像一閃 → 由網頁看佔多少塊再判；
                   連續幾格的只在畫面本來靜止時算（移動中東西經過一塊再離開，也會連續幾格不同） */
                var flashes: [[String: Any]] = []
                /* 12/29（使用者影片：切換比例時圖片出現兩張）：畫面上的拼圖一定是一個完整的長方形。
                   照片跟色塊大小差一格時，外框會變成十字形 → 四個角有兩個以上是背景色，就是疊了兩張 */
                var doubles: [[String: Any]] = [], boxed = 0
                if call.getBool("oneBox") == true, let ar = call.getObject("area"), num(ar, "sw") > 0, fr.count > 0 {
                    let q = Double(fr[0].1.width) / num(ar, "sw"), box = CGRect(x: num(ar, "x") * q, y: num(ar, "y") * q, width: num(ar, "w") * q, height: num(ar, "h") * q).integral
                    for (i, f) in fr.enumerated() { autoreleasepool {
                        guard let cut = f.1.cropping(to: box) else { return }
                        let w = cut.width, h = cut.height; var px = [UInt8](repeating: 0, count: w * h * 4)
                        guard w > 20, h > 20, let g = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return }
                        g.interpolationQuality = .none; g.draw(cut, in: CGRect(x: 0, y: 0, width: w, height: h))
                        let bg = (Int(px[(w + 1) * 4]), Int(px[(w + 1) * 4 + 1]), Int(px[(w + 1) * 4 + 2]))
                        func fg(_ x: Int, _ y: Int) -> Bool { let k = (y * w + x) * 4; return max(abs(Int(px[k]) - bg.0), abs(Int(px[k + 1]) - bg.1), abs(Int(px[k + 2]) - bg.2)) > 22 }
                        var col = [Int](repeating: 0, count: w), row = [Int](repeating: 0, count: h)
                        for y in 0..<h { for x in 0..<w where fg(x, y) { col[x] += 1; row[y] += 1 } }
                        /* 邊條要夠長才算（排除畫面角落的小按鈕） */
                        let cm = (col.max() ?? 0) * 2 / 5, rm = (row.max() ?? 0) * 2 / 5
                        guard cm > 10, rm > 10, let x0 = col.firstIndex(where: { $0 > cm }), let x1 = col.lastIndex(where: { $0 > cm }), let y0 = row.firstIndex(where: { $0 > rm }), let y1 = row.lastIndex(where: { $0 > rm }), x1 - x0 > 12, y1 - y0 > 12 else { return }
                        boxed += 1
                        let empty = [(x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1)].filter { !fg($0.0, $0.1) }.count
                        if empty >= 2 { let c4 = [(x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1)].map { p -> String in let k = (p.1 * w + p.0) * 4; return "\(px[k]).\(px[k + 1]).\(px[k + 2])" }; doubles.append(["i": i, "ms": Int(f.0), "empty": empty, "box": [x0, y0, x1, y1], "size": [w, h], "bg": "\(bg.0).\(bg.1).\(bg.2)", "corners": c4.joined(separator: " "), "rows": [row[y0], row[y0 + 2], row[y0 + 6], row[y1 - 6], row[y1 - 2], row[y1]], "cols": [col[x0], col[x0 + 2], col[x0 + 6], col[x1 - 6], col[x1 - 2], col[x1]]]) }
                    } }
                }
                if let ar = call.getObject("area"), num(ar, "sw") > 0, num(ar, "w") > 1, num(ar, "h") > 1, fr.count > 3 {
                    let q = Double(fr[0].1.width) / num(ar, "sw"), box = CGRect(x: num(ar, "x") * q, y: num(ar, "y") * q, width: num(ar, "w") * q, height: num(ar, "h") * q).integral
                    let gw = 36, gh = max(4, Int((36 * box.height / max(1, box.width)).rounded())), size = gw * gh
                    let grid: [[UInt8]] = fr.map { f in autoreleasepool { () -> [UInt8] in
                        var px = [UInt8](repeating: 0, count: size * 4)
                        if let cut = f.1.cropping(to: box), let g = CGContext(data: &px, width: gw, height: gh, bitsPerComponent: 8, bytesPerRow: gw * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) {
                            g.interpolationQuality = .high; g.draw(cut, in: CGRect(x: 0, y: 0, width: gw, height: gh))
                        }
                        return px
                    } }
                    func off(_ a: [UInt8], _ b: [UInt8], _ k: Int) -> Int { let o = k * 4; return abs(Int(a[o]) - Int(b[o])) + abs(Int(a[o + 1]) - Int(b[o + 1])) + abs(Int(a[o + 2]) - Int(b[o + 2])) }
                    /* 先記每一格跟前一格有沒有哪一塊跳很大；一閃一定是「跳出去、跳回來」兩次 */
                    var jump = [Bool](repeating: false, count: grid.count)
                    for i in 1..<grid.count { for k in 0..<size where off(grid[i], grid[i - 1], k) > 24 { jump[i] = true; break } }
                    var i = 1
                    while i < grid.count - 1 {
                        var len = 0
                        if jump[i] { for m in 1...8 where len == 0 && i + m < grid.count && jump[i + m] {
                            let p = grid[i - 1], n = grid[i + m]; var hit = 0, worst = 0, wx = 0, wy = 0, drift = 0; var cols = Set<Int>(), rows = Set<Int>()
                            for k in 0..<size {
                                let c = off(n, p, k); drift += c; var lo = Int.max
                                for j in i..<(i + m) { lo = min(lo, off(grid[j], p, k), off(grid[j], n, k)); if lo <= 24 { break } }
                                if lo > 24 && Double(c) < 0.3 * Double(lo) { hit += 1; cols.insert(k % gw); rows.insert(k / gw); if lo > worst { worst = lo; wx = k % gw; wy = k / gw } }
                            }
                            let moving = Double(drift) / Double(size * 3) > 1
                            if hit >= 2 && (m == 1 || !moving) { len = m
                                flashes.append(["i": i, "ms": Int(fr[i].0), "len": m, "hold": Int(fr[i + m].0 - fr[i].0), "blocks": hit, "share": Double(hit) / Double(size), "moving": moving, "cols": cols.count, "rows": rows.count, "worst": worst / 3, "x": Double(wx) / Double(gw), "y": Double(wy) / Double(gh)]) }
                        } }
                        i += max(1, len)
                    }
                }
                /* 12/26 第六十四輪：編輯裡的拼圖捏合量到 1 格異常，但畫面被後面的測項清掉、沒辦法親眼看。
                   異常那格前後共 5 格另存成 hit-標籤-序號（不會被下一項清掉，只有同一個標籤重錄才換新的） */
                for f in (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? [] where f.hasPrefix("hit-\(label)-") { try? FileManager.default.removeItem(at: dir.appendingPathComponent(f)) }
                for s in spikes.prefix(8) { if let i = s["i"] as? Int { for j in max(0, i - 2)...min(fr.count - 1, i + 2) {
                    let from = dir.appendingPathComponent(String(format: "rec-%@-%03d-%04dms.png", label, j, Int(fr[j].0)))
                    try? FileManager.default.copyItem(at: from, to: dir.appendingPathComponent(String(format: "hit-%@-%03d-%04dms.png", label, j, Int(fr[j].0))))
                } } }
                var stills: [[String: Any]] = []
                for o in still {
                    let from = num(o, "from") - wall, to = num(o, "to") - wall, sw = num(o, "sw"); guard sw > 0 else { continue }
                    let idx = fr.indices.filter { fr[$0].0 >= from && fr[$0].0 <= to }
                    var changed = 0, worst = 0.0, at = 0; var prev: [UInt8]? = nil; var bw = 0, bh = 0
                    for i in idx {
                        autoreleasepool {
                            let cg = fr[i].1, q = Double(cg.width) / sw
                            let box = CGRect(x: num(o, "x") * q, y: num(o, "y") * q, width: num(o, "w") * q, height: num(o, "h") * q).integral
                            guard let c = cg.cropping(to: box) else { return }
                            bw = c.width; bh = c.height; var px = [UInt8](repeating: 0, count: bw * bh * 4)
                            if let g = CGContext(data: &px, width: bw, height: bh, bitsPerComponent: 8, bytesPerRow: bw * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) { g.draw(c, in: CGRect(x: 0, y: 0, width: bw, height: bh)) }
                            if let p = prev, p.count == px.count {
                                var m = 0.0; let T = 6
                                var ty = 0; while ty + T <= bh { var tx = 0; while tx + T <= bw {
                                    var s = 0; for y in ty..<(ty + T) { for x in tx..<(tx + T) { let k = (y * bw + x) * 4; s += abs(Int(px[k]) - Int(p[k])) + abs(Int(px[k + 1]) - Int(p[k + 1])) + abs(Int(px[k + 2]) - Int(p[k + 2])) } }
                                    m = max(m, Double(s) / Double(T * T * 3)); tx += T }; ty += T }
                                if m > 2.5 { changed += 1; if m > worst { worst = m; at = Int(fr[i].0 - from) } } else { worst = max(worst, m) }
                            }
                            prev = px
                        }
                    }
                    stills.append(["name": (o["name"] as? String) ?? "", "frames": idx.count, "changed": changed, "worst": (worst * 10).rounded() / 10, "at": at])
                }
                call.resolve(["n": fr.count, "ms": fr.last?.0 ?? 0, "wall": wall, "spikes": spikes, "flashes": flashes, "still": stills, "doubles": doubles, "boxed": boxed])
            }
        }
        if live && call.getBool("keep") == true && RPScreenRecorder.shared().isRecording { done(nil); return }
        recLock.lock(); recLive = false; recPixels = nil; recLock.unlock()
        RPScreenRecorder.shared().stopCapture(handler: done)
    }
    /// 12/16：找原生拼圖圖層（逐格錄影要照它現在的合成器變形畫）
    private func compositorView() -> ABAICollageLayerView? {
        guard let parent = bridge?.webView?.superview else { return nil }
        return parent.subviews.compactMap { $0 as? ABAICollageLayerView }.first
    }
    @objc func filmStart(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let win = self.bridge?.webView?.window, let wv = self.bridge?.webView else { call.reject("沒有視窗"); return }
            let r = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("w") ?? 100, height: call.getDouble("h") ?? 100)
            self.filmRect = wv.convert(r, to: win).intersection(win.bounds)
            self.film.removeAll(keepingCapacity: true); self.filmNat.removeAll(); self.filmBig.removeAll()
            self.filmLink?.invalidate()
            ABAICollageLayerView.timingLock.lock(); ABAICollageLayerView.presentLog = []; ABAICollageLayerView.presentDropped = 0; ABAICollageLayerView.dbg = [:]; ABAICollageLayerView.presentLogOn = true; ABAICollageLayerView.timingLock.unlock()
            /* 12/10：原生畫面在錄影開始後才會被抓成小圖；靜止時原生不重畫 → 開頭幾格只能靠系統截圖（抓不準 Metal，出現假閃格）。
               錄影一開始就請原生層重畫一張，第一格起都用原生真正上屏的畫面 */
            for v in wv.superview?.subviews ?? [] where v is ABAICollageLayerView { v.setNeedsDisplay() }
            let link = CADisplayLink(target: self, selector: #selector(self.filmTick))
            link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 60, preferred: 60)
            link.add(to: .main, forMode: .common); self.filmLink = link
            call.resolve()
        }
    }
    /// 錄影除錯：最後一次用的原生整張小圖＋裁切數字（存到 qa-film 對照）
    private var filmNatDebug: (CGImage, String)? = nil
    /// 原生顯示的那張上層圖（圖案、文字、遮罩）照它在原生畫面裡的位置畫上去
    private static func drawOverlay(_ lv: ABAICollageLayerView, _ V: CGRect, _ g: CGContext) {
        guard !lv.overlayLayer.isHidden, lv.overlayLayer.superlayer != nil, let c = lv.overlayLayer.contents, CFGetTypeID(c as CFTypeRef) == CGImage.typeID else { return }
        let f = lv.overlayLayer.frame
        g.saveGState(); g.translateBy(x: V.minX + f.minX, y: V.minY + f.maxY); g.scaleBy(x: 1, y: -1)
        g.draw(c as! CGImage, in: CGRect(x: 0, y: 0, width: f.width, height: f.height)); g.restoreGState()
    }
    @objc private func filmTick() {
        guard film.count < 900, let win = bridge?.webView?.window, filmRect.width >= 4, filmRect.height >= 4 else { return }
        let c0 = CACurrentMediaTime(); defer { filmCost.append((CACurrentMediaTime() - c0) * 1000) }
        let r = filmRect, full = win.bounds
        let w = 72, h = max(4, Int((r.height * 72 / r.width).rounded()))
        /* 12/13：畫成寬 216 的大張（存檔看得清楚），判定用的小圖從大張縮（同一格） */
        let BW = 216, BH = max(12, Int((r.height * CGFloat(BW) / r.width).rounded()))
        let scale = CGFloat(BW) / r.width
        let fmt = UIGraphicsImageRendererFormat(); fmt.scale = 1; fmt.opaque = true; fmt.preferredRange = .standard
        /* 12/10：原生拼圖層開著時不靠系統截圖抓 Metal（會抓到整片黑的假閃格）：
           底下畫「原生最後真正上屏的那一張」，上面疊網頁那層（網頁透明的地方就看到原生） */
        ABAICollageLayerView.timingLock.lock(); let nat = ABAICollageLayerView.presentLogOn ? ABAICollageLayerView.filmFrame : nil
        let fc = ABAICollageLayerView.filmCanvas
        ABAICollageLayerView.timingLock.unlock()
        var natCG: CGImage? = nil
        /* 原生這格一張照片都沒拿到（網頁自己在畫照片）：實際螢幕網頁在上面，不能把原生底色疊上去蓋掉 */
        if let nf = nat, nf.cells > 0, bridge?.webView?.superview != nil {
            /* 小圖是整個原生畫面縮到寬 300（CGImage 由上往下）：切出錄影那一塊 */
            let vr = r.offsetBy(dx: -nf.viewFrame.minX, dy: -nf.viewFrame.minY)
            let sc = CGFloat(nf.image.width) / max(1, nf.size.width) * nf.k
            let cropR = CGRect(x: vr.minX * sc, y: vr.minY * sc, width: vr.width * sc, height: vr.height * sc).integral
            natCG = nf.image.cropping(to: cropR)
            filmNatDebug = (nf.image, "img\(nf.image.width)x\(nf.image.height) ds\(Int(nf.size.width))x\(Int(nf.size.height)) k\(nf.k) vf\(Int(nf.viewFrame.minX)),\(Int(nf.viewFrame.minY)),\(Int(nf.viewFrame.width))x\(Int(nf.viewFrame.height)) r\(Int(r.minX)),\(Int(r.minY)),\(Int(r.width))x\(Int(r.height)) crop\(Int(cropR.minX)),\(Int(cropR.minY)),\(Int(cropR.width))x\(Int(cropR.height))")
        }
        let img = UIGraphicsImageRenderer(size: CGSize(width: BW, height: BH), format: fmt).image { rc in
            /* 12/10：先截整個視窗（含網頁介面），再把原生真正上屏的那張（透明處保留）疊上去。
               不能反過來疊網頁：WKWebView 截圖會把透明處畫成不透明底色，整片蓋掉原生 → 假全黑 */
            win.drawHierarchy(in: CGRect(x: -r.minX * scale, y: -r.minY * scale, width: full.width * scale, height: full.height * scale), afterScreenUpdates: false)
            if let lv = compositorView(), lv.compositorOn, let nf = nat, nf.cells > 0 {
                /* 12/16：原生圖層正套著合成器變形（捏合中跟手）：照螢幕上真正的樣子畫 —— 整張原生畫面套同一個變形、裁在 viewClip */
                let g = rc.cgContext, V = nf.viewFrame, c = CGPoint(x: V.midX, y: V.midY)
                /* 錄影這張自己的畫布框 → 網頁現在的畫布框（螢幕上合成器對任何一張都是這樣對）；不用圖層當下的變形（那是對上屏那張的，不一定是這張） */
                /* 12/21 第十八輪：一張圖模式（camT）整張套鏡頭；停著和縮放時上層圖都由原生那張顯示，要一起畫進來 */
                let cam = lv.camT
                let target = cam != nil && fc != nil ? fc!.applying(cam!) : lv.sceneRect ?? lv.canvasRect
                var A = (lv.layer.presentation() ?? lv.layer).affineTransform()
                if let f = fc, let t = target, f.width > 0, t.width > 0 {
                    A = lv.presentationTransform(from: f, to: t)
                }
                g.saveGState(); g.scaleBy(x: scale, y: scale); g.translateBy(x: -r.minX, y: -r.minY)
                if let vc = cam != nil ? (lv.screenClip ?? lv.viewClip) : lv.viewClip {
                    let visible = cam != nil ? vc.intersection((lv.viewClip ?? vc).applying(cam!)) : lv.constrainsPresentation ? vc.intersection(target ?? vc) : vc
                    g.clip(to: visible.offsetBy(dx: V.minX, dy: V.minY))
                }
                g.translateBy(x: c.x, y: c.y); g.concatenate(A); g.translateBy(x: -c.x, y: -c.y)
                g.saveGState(); g.translateBy(x: V.minX, y: V.maxY); g.scaleBy(x: 1, y: -1)
                g.draw(nf.image, in: CGRect(x: 0, y: 0, width: V.width, height: V.height)); g.restoreGState()
                Self.drawOverlay(lv, V, g); g.restoreGState()
            } else if let nc = natCG {
                rc.cgContext.saveGState(); rc.cgContext.translateBy(x: 0, y: CGFloat(BH)); rc.cgContext.scaleBy(x: 1, y: -1)
                rc.cgContext.draw(nc, in: CGRect(x: 0, y: 0, width: BW, height: BH)); rc.cgContext.restoreGState()
                if let lv = compositorView(), let nf = nat {
                    let g = rc.cgContext; g.saveGState(); g.scaleBy(x: scale, y: scale); g.translateBy(x: -r.minX, y: -r.minY)
                    Self.drawOverlay(lv, nf.viewFrame, g); g.restoreGState()
                }
            }
        }
        guard let cg = img.cgImage else { return }
        var px = [UInt8](repeating: 0, count: w * h * 4)
        let ok: Bool = px.withUnsafeMutableBytes { buf in
            guard let ctx = CGContext(data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
            ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h)); return true
        }
        if ok { film.append((CACurrentMediaTime() * 1000, w, h, px)); filmNat.append(natCG); if filmBig.count < 240 && filmBig.count == film.count - 1 { filmBig.append(cg) } }
    }
    @objc func filmStop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.filmLink?.invalidate(); self.filmLink = nil
            let frames = self.film; self.film = []; let nats = self.filmNat; self.filmNat = []; let bigs = self.filmBig; self.filmBig = []
            let cost = self.filmCost.sorted(); self.filmCost = []
            ABAICollageLayerView.timingLock.lock(); let plog = ABAICollageLayerView.presentLog; ABAICollageLayerView.presentLog = []; let pDrop = ABAICollageLayerView.presentDropped; ABAICollageLayerView.presentDropped = 0; ABAICollageLayerView.presentLogOn = false; ABAICollageLayerView.filmFrame = nil
            let natDbg = ABAICollageLayerView.dbg.sorted { $0.key < $1.key }.map { "\($0.key)\($0.value)" }.joined(separator: " ") + " 合成器\(self.compositorView()?.compositorOn == true ? "開" : "關") 最後\(ABAICollageLayerView.lastComp)"; ABAICollageLayerView.dbg = [:]
            ABAICollageLayerView.timingLock.unlock()
            var pChg = 0, pGap = 0.0, pPrev = "", pLast = plog.first?.0 ?? 0
            /* 色表比較只看「|」後面；前面是這一格畫了幾張、缺什麼 */
            /* 12/14：第 1 次「換」是錄影開始那格本身、第 2 次是滑桿開始動後第一張新色表 —— 兩者之間是「錄影開始→手指開始拖→第一張色表烤好」的等待，
               不是拖動中卡住（以前把它算進最久間隔，拖曝光 15 項全部 150～230ms 誤判）。只量拖動中相鄰兩次換色表的間隔 */
            for (t, sg0) in plog { let sg = sg0.split(separator: "|", maxSplits: 1).last.map(String.init) ?? sg0; if sg != pPrev { pChg += 1; if pChg >= 3 { pGap = max(pGap, t - pLast) }; pLast = t; pPrev = sg } }
            let t0p = plog.first?.0 ?? 0
            let odd = plog.filter { p in let h = p.1.split(separator: "|").first.map(String.init) ?? ""; return h.contains("缺") && !h.contains("缺圖0 缺色表0") || h.hasPrefix("畫0/") || h.contains("縫") }
            let oddText = odd.prefix(6).map { "\(Int($0.0 - t0p))ms \($0.1.split(separator: "|").first ?? "")" }.joined(separator: "；")
            guard let f0 = frames.first else { call.resolve(["n": 0]); return }
            let w = f0.w, h = f0.h, gx = 6, gy = max(2, h * 6 / w)
            var lum: [[Double]] = [], dark: [Double] = [], diff: [Double] = [], t: [Double] = []
            var prev: [UInt8]? = nil, boxes: [(x: Int, y: Int, w: Int, h: Int)?] = []
            for f in frames {
                guard f.w == w, f.h == h else { continue }
                var cells = [Double](repeating: 0, count: gx * gy), cnt = [Double](repeating: 0, count: gx * gy)
                var dk = 0, d = 0
                /* 12/21 258ae9f4 實機：「突然黑一塊」兩次都是拼圖外框那一條 1 像素的純黑細線（擷取看不到 Metal 那一條），
                   縮小成判定用的小圖時剛好落在同一列就被算成一塊。全黑要「連著一片」（自己跟上下左右都黑）才算，
                   細線不算；真的少一張照片、整塊變黑照樣抓得到 */
                var isDark = [Bool](repeating: false, count: w * h)
                for y in 0..<h { for x in 0..<w {
                    let i = (y * w + x) * 4; let l = (Int(f.px[i]) * 3 + Int(f.px[i + 1]) * 6 + Int(f.px[i + 2])) / 10
                    if l < 10 { isDark[y * w + x] = true }
                    let c = min(gy - 1, y * gy / h) * gx + min(gx - 1, x * gx / w); cells[c] += Double(l); cnt[c] += 1
                    if let p = prev { d += abs(Int(f.px[i]) - Int(p[i])) + abs(Int(f.px[i + 1]) - Int(p[i + 1])) + abs(Int(f.px[i + 2]) - Int(p[i + 2])) }
                } }
                /* 這一格的內容佔哪個框（比預覽區的深色底亮）：一整欄、一整列有兩成以上才算，角落的小按鈕不算 */
                var cols = [Int](repeating: 0, count: w), rows = [Int](repeating: 0, count: h)
                for y in 0..<h { for x in 0..<w { let i = (y * w + x) * 4; if (Int(f.px[i]) * 3 + Int(f.px[i + 1]) * 6 + Int(f.px[i + 2])) / 10 >= 24 { cols[x] += 1; rows[y] += 1 } } }
                if let x0 = cols.firstIndex(where: { $0 * 5 > h }), let x1 = cols.lastIndex(where: { $0 * 5 > h }), let y0 = rows.firstIndex(where: { $0 * 5 > w }), let y1 = rows.lastIndex(where: { $0 * 5 > w }) { boxes.append((x0, y0, x1 - x0 + 1, y1 - y0 + 1)) } else { boxes.append(nil) }
                for y in 0..<h { for x in 0..<w where isDark[y * w + x] {
                    let up = y == 0 || isDark[(y - 1) * w + x], dn = y == h - 1 || isDark[(y + 1) * w + x]
                    let lf = x == 0 || isDark[y * w + x - 1], rt = x == w - 1 || isDark[y * w + x + 1]
                    if up && dn && lf && rt { dk += 1 }
                } }
                lum.append(zip(cells, cnt).map { $0 / max(1, $1) }); dark.append(Double(dk) / Double(w * h))
                diff.append(prev == nil ? 0 : Double(d) / Double(w * h * 3)); t.append(f.t - f0.t); prev = f.px
            }
            /* 閃一下：這一格（或連續兩格）跟前後差很多，但前後兩格彼此很像 */
            var spike = [Int](repeating: 0, count: lum.count)
            /* 12/10：原生層有在畫時，原生交出第一張之前的格子只能靠系統截圖（抓不準 Metal 剛開始畫的那一格）→ 不判閃 */
            let firstNat = nats.firstIndex { $0 != nil } ?? -1
            /* 12/21 a35f1d09 實機：快速縮回（3 步從 2.1 倍到 1 倍）每格整張都換，前後兩格只有零星幾小塊剛好相像，
               中間那格（正確的 1.25 倍）被當成「閃一下」。親眼逐格看過是對的中間畫面。
               「閃一下」的前提是前後兩格整體很像（畫面本來就停著／慢慢動）：前後兩格相像的小塊不到六成時不判這一格
               （整個畫面每格大變的快速捏合，另外有畫框單格跳、網頁蓋滿、真螢幕錄影在判） */
            func alike(_ p: [Double], _ q: [Double]) -> Double { var k = 0; for c in 0..<min(p.count, q.count) where abs(p[c] - q[c]) < 12 { k += 1 }; return Double(k) / Double(max(1, p.count)) }
            /* 12/26 第六十輪：縮過頭彈回來時整張先小一點再變大，邊上那一小塊「亮→暗→亮」被當成閃一下（逐格看過每一格內容都對）。
               內容的框跟前後兩格比是等比例縮放（寬、高差同樣倍數）＝在動，不是閃；真的少一塊、整塊變黑、只有一邊縮進去照樣算 */
            func scaled(_ i: Int, _ j: Int) -> Bool {
                guard let a = boxes[i], let b = boxes[j], a.w >= 12, a.h >= 12, b.w >= 12, b.h >= 12 else { return false }
                let kx = Double(a.w) / Double(b.w), ky = Double(a.h) / Double(b.h)
                return abs(kx - 1) > 0.015 && abs(ky - 1) > 0.015 && abs(kx - ky) < 0.045 && kx > 0.8 && kx < 1.25
            }
            if lum.count >= 4 { for i in 1..<(lum.count - 2) {
                if i <= firstNat { continue }
                let one = alike(lum[i - 1], lum[i + 1]) >= 0.6 && !(scaled(i, i - 1) && scaled(i, i + 1)), two = alike(lum[i - 1], lum[i + 2]) >= 0.6 && !(scaled(i, i - 1) && scaled(i + 1, i + 2))
                for c in 0..<(gx * gy) {
                let a = lum[i - 1][c], b = lum[i][c], n1 = lum[i + 1][c], n2 = lum[i + 2][c]
                if one && abs(b - a) > 30 && abs(b - n1) > 30 && abs(n1 - a) < 12 { spike[i] += 1 }
                else if two && abs(b - a) > 30 && abs(n1 - a) > 30 && abs(n2 - a) < 12 && abs(b - n1) < 20 { spike[i] += 1 }
            } } }
            /* 12/9：閃的那幾格前後各兩格存成圖（Documents/qa-film/第幾次-格.png），測試完拉回 Mac 親眼看是真閃還是錄影誤判 */
            Self.filmSeq += 1
            if let doc = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                let dir = doc.appendingPathComponent("qa-film")
                /* 12/13：這次 App 啟動的第一段錄影先清掉舊的（以前新舊混在一起，同名覆蓋、對不上是哪一輪） */
                /* 只清 6 小時以前的（同一輪測試中途重開的不清） */
                if Self.filmSeq == 1, let olds = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey]) {
                    for u in olds { if let d = (try? u.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate, Date().timeIntervalSince(d) > 6 * 3600 { try? FileManager.default.removeItem(at: u) } } }
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                var saved = Set<Int>()
                if let (dimg, dtxt) = self.filmNatDebug, let png = UIImage(cgImage: dimg).pngData() {
                    try? png.write(to: dir.appendingPathComponent(Self.filmTag + String(format: "%02d-native.png", Self.filmSeq)))
                    try? dtxt.write(to: dir.appendingPathComponent(Self.filmTag + String(format: "%02d-native.txt", Self.filmSeq)), atomically: true, encoding: .utf8)
                }
                self.filmNatDebug = nil
                /* 12/10：除了閃的格子，也存「最黑的那一格」和最後一格（看被裁切／露出底色長什麼樣） */
                var marks = spike
                if let mi = dark.indices.max(by: { dark[$0] < dark[$1] }), mi < marks.count, dark[mi] > (dark.first ?? 0) + 0.01 { marks[mi] = max(marks[mi], 1) }
                if !marks.isEmpty { marks[marks.count - 1] = max(marks[marks.count - 1], 1) }
                /* 12/13：「突然黑一塊」的格子（比前後兩格都暗 1% 以上）也存 */
                if dark.count >= 3 { for i in 1..<(dark.count - 1) where i < marks.count && dark[i] - max(dark[i - 1], dark[i + 1]) > 0.01 { marks[i] = max(marks[i], 1) } }
                /* 12/14：all＝每一格都存（逐格親眼看整段動作，不只閃的那幾格） */
                let all = call.getBool("all") ?? false
                if all { marks = [Int](repeating: 1, count: marks.count) }
                let cap = all ? 240 : 15
                for (i, sp) in marks.enumerated() where sp > 0 && saved.count < cap {
                    for j in max(0, i - 2)...min(frames.count - 1, i + 2) where !saved.contains(j) {
                        saved.insert(j); let f = frames[j]
                        if j < nats.count, let nc = nats[j], let np = UIImage(cgImage: nc).pngData() {
                            try? np.write(to: dir.appendingPathComponent(Self.filmTag + String(format: "%02d-%03d-nat.png", Self.filmSeq, j)))
                        }
                        if j < bigs.count, let png = UIImage(cgImage: bigs[j]).pngData() {
                            try? png.write(to: dir.appendingPathComponent(Self.filmTag + String(format: "%02d-%03d-%04dms.png", Self.filmSeq, j, Int(f.t - f0.t)))); continue
                        }
                        var px = f.px
                        guard let ctx = CGContext(data: &px, width: f.w, height: f.h, bitsPerComponent: 8, bytesPerRow: f.w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue), let cg = ctx.makeImage(),
                              let png = UIImage(cgImage: cg).pngData() else { continue }
                        try? png.write(to: dir.appendingPathComponent(Self.filmTag + String(format: "%02d-%03d-%04dms.png", Self.filmSeq, j, Int(f.t - f0.t))))
                    }
                }
            }
            call.resolve(["film": Self.filmTag + String(format: "%02d", Self.filmSeq), "natDbg": natDbg, "n": t.count, "t": t, "dark": dark, "diff": diff, "spike": spike, "costMed": cost.isEmpty ? 0 : cost[cost.count / 2], "costMax": cost.last ?? 0, "natPresents": plog.count, "natChanges": pChg, "natGap": pGap, "natOdd": oddText, "flat": lum.map { c in (c.max() ?? 0) - (c.min() ?? 0) < 6 }, "firstNat": firstNat, "natDropped": pDrop, "natEmpty": plog.filter { $0.1.hasPrefix("畫0/") && !$0.1.hasPrefix("畫0/0") }.count, "natFirst": plog.prefix(3).map { "\(Int($0.0 - t0p))ms \($0.1.split(separator: "|").first ?? "")" }.joined(separator: "；")])
        }
    }

    /* 12/8：白屏監看。on=true 開始：每 50ms 截一次畫面頂部那一條（狀態列＋頂欄，h 點高），平均亮度 > 200 算「變白」；
       on=false 結束並回報 {samples, white, firstAt(ms), maxLuma, transparent(當下網頁是否透明)} */
    private static var watchTimer: Timer?
    private static var watch = (samples: 0, white: 0, firstAt: -1, maxLuma: 0, transparentWhite: 0, started: Date())
    @objc func whiteWatch(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false, h = CGFloat(call.getDouble("h") ?? 60)
        DispatchQueue.main.async {
            Self.watchTimer?.invalidate(); Self.watchTimer = nil
            if !on {
                let w = Self.watch
                call.resolve(["samples": w.samples, "white": w.white, "firstAt": w.firstAt, "maxLuma": w.maxLuma, "transparentWhite": w.transparentWhite]); return
            }
            Self.watch = (0, 0, -1, 0, 0, Date())
            /* 12/8 時間分析器實測：每 50ms 在主執行緒截整個視窗（每次約 40ms），App 主執行緒 80% 都在截圖，
               量出來的每格時間被拖到 50ms（不是 App 慢，是測試工具自己）。改成 0.1 秒一次、量流暢度的那幾秒暫停（whitePause） */
            Self.watchTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
                guard !Self.watchPaused, let web = self?.bridge?.webView, let win = web.window else { return }
                let r = CGRect(x: 0, y: 0, width: win.bounds.width, height: h)
                let fmt = UIGraphicsImageRendererFormat(); fmt.scale = 0.25
                let img = UIGraphicsImageRenderer(bounds: r, format: fmt).image { _ in win.drawHierarchy(in: win.bounds, afterScreenUpdates: false) }
                guard let cg = img.cgImage, let data = cg.dataProvider?.data, let p = CFDataGetBytePtr(data) else { return }
                let n = CFDataGetLength(data) / 4; var sum = 0
                for i in 0..<n { sum += (Int(p[i*4]) + Int(p[i*4+1]) + Int(p[i*4+2])) / 3 }
                let luma = n > 0 ? sum / n : 0
                Self.watch.samples += 1; Self.watch.maxLuma = max(Self.watch.maxLuma, luma)
                if luma > 200 {
                    Self.watch.white += 1
                    if !web.isOpaque { Self.watch.transparentWhite += 1 }
                    if Self.watch.firstAt < 0 {
                        Self.watch.firstAt = Int(Date().timeIntervalSince(Self.watch.started) * 1000)
                        /* 第一次變白：整個畫面存一張（Documents/qa-held/white-時間.png），之後從手機抓回來看是哪裡白 */
                        let full = UIGraphicsImageRenderer(bounds: win.bounds).image { _ in win.drawHierarchy(in: win.bounds, afterScreenUpdates: false) }
                        if let png = full.pngData(), let doc = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                            let dir = doc.appendingPathComponent("qa-held"); try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                            try? png.write(to: dir.appendingPathComponent("white-\(Int(Date().timeIntervalSince1970)).png"))
                        }
                    }
                }
            }
            call.resolve()
        }
    }

    /// 某一組原生玻璃按鈕現在真正的字（網頁那邊對、原生沒跟上的情況，只有看這裡才知道）
    @objc func glassTitles(_ call: CAPPluginCall) { let g = call.getString("group") ?? ""; DispatchQueue.main.async { call.resolve(["titles": NativeGlassPlugin.qaTitles(g)]) } }
    private static var watchPaused = false
    /// 量流暢度時暫停白屏監看（截圖會佔住主執行緒，讓量到的每格時間失真）
    @objc func whitePause(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async { Self.watchPaused = on; call.resolve() }
    }

    /// 真的叫網頁跳一次 alert／confirm，讀按鈕的字，替使用者按（pick＝好／取消；drop＝框直接被收掉），回傳網頁收到的答案
    @objc func realPanel(_ call: CAPPluginCall) {
        let js = call.getBool("confirm") ?? true ? "String(confirm('測試'))" : "((window.__abaiRawAlert||alert)('測試'),'完')", yes = call.getBool("yes") ?? true, drop = call.getBool("drop") ?? false
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let host = self.bridge?.viewController else { call.reject("沒有網頁"); return }
            var words: [String] = []
            web.evaluateJavaScript(js) { v, _ in call.resolve(["words": words, "answer": v as? String ?? ""]) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) {
                let a = host.presentedViewController as? UIAlertController; words = a?.actions.map { $0.title ?? "" } ?? []
                if !drop { WebPanels.open?.give(yes) }; a?.dismiss(animated: false)
            }
        }
    }

    /// 拍照用：用跟網頁提示完全一樣的系統框顯示一段字（網頁自己跳的會把程式停住，沒辦法拍）；沒給 text＝收起來
    @objc func sampleAlert(_ call: CAPPluginCall) {
        let text = call.getString("text"), confirm = call.getBool("confirm") ?? false
        DispatchQueue.main.async {
            guard var top = self.bridge?.viewController else { call.reject("沒有視窗"); return }
            if let p = top.presentedViewController, !p.isBeingDismissed { top = p }
            guard let text else { if top is UIAlertController { top.dismiss(animated: false) { call.resolve() } } else { call.resolve() }; return }
            let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
            if confirm { a.addAction(UIAlertAction(title: WebPanels.cancel, style: .default)) }
            a.addAction(UIAlertAction(title: WebPanels.ok, style: .default))
            top.present(a, animated: false) { call.resolve() }
        }
    }

    /// pageMenu({ id, pick? })：真的打開某一頁「⋯」的系統選單，量它開在哪裡、由上到下的順序、分成幾段，再收起來。
    /// pick＝選單項目的標題：收起來後真的執行那一項
    /// 現在蓋在 App 上面的系統畫面（例如檔案選擇器）；cancel＝當成使用者按取消，關掉它
    /// 每一格記：離開始幾毫秒、欄位真正畫在哪個高度。off＝停下來把紀錄交出去
    private final class Pace { var link: CADisplayLink?, t0: CFTimeInterval = 0, rows: [[Double]] = []
        @objc func tick(_ l: CADisplayLink) { rows.append([(CACurrentMediaTime() - t0) * 1000, Double(NativeGlassPlugin.qaPanelTop ?? -1), (l.targetTimestamp - t0) * 1000]) } }
    private static let pacer = Pace()
    @objc func pace(_ call: CAPPluginCall) {
        let off = call.getBool("off") ?? false
        DispatchQueue.main.async {
            let p = Self.pacer; p.link?.invalidate(); p.link = nil
            if off { call.resolve(["rows": p.rows]); return }
            p.rows = []; p.t0 = CACurrentMediaTime(); let l = CADisplayLink(target: p, selector: #selector(Pace.tick(_:))); l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120); l.add(to: .main, forMode: .common); p.link = l; call.resolve()
        }
    }
    @objc func presented(_ call: CAPPluginCall) {
        let cancel = call.getBool("cancel") ?? false
        DispatchQueue.main.async {
            guard let top = self.bridge?.viewController?.presentedViewController, !top.isBeingDismissed else { call.resolve([:]); return }
            let name = String(describing: type(of: top))
            guard cancel, let picker = top as? UIDocumentPickerViewController else { call.resolve(["name": name]); return }
            picker.delegate?.documentPickerWasCancelled?(picker)
            picker.dismiss(animated: true) { call.resolve(["name": name]) }
        }
    }

    @objc func pageMenu(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? "", pick = call.getString("pick")
        DispatchQueue.main.async {
            guard let win = self.bridge?.webView?.window, let web = self.bridge?.webView else { call.reject("沒有視窗"); return }
            func walk(_ v: UIView, _ f: (UIView) -> Void) { f(v); v.subviews.forEach { walk($0, f) } }
            var found: ABAIPageMenuButton?
            walk(win) { if let b = $0 as? ABAIPageMenuButton, b.accessibilityIdentifier == "crosspage-native-" + id { found = b } }
            guard let button = found, let menu = button.menu, #available(iOS 17.4, *) else { call.reject("找不到那一頁的選單按鈕"); return }
            let sections = menu.children.compactMap { ($0 as? UIMenu)?.children.compactMap { $0 as? UIAction } }
            let titles = sections.flatMap { $0 }.map(\.title), b = web.convert(button.bounds, from: button)
            let before = button.shown; button.performPrimaryAction()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.9) {
                var rows: [(String, CGFloat)] = [], box: CGRect = .null, tree: [String] = []
                let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
                for w in windows { walk(w) { v in
                    let kind = NSStringFromClass(type(of: v))
                    if tree.count < 60, kind.contains("Menu") || (v.accessibilityLabel.map { titles.contains($0) } ?? false), !v.isDescendant(of: web) { let f = v.convert(v.bounds, to: nil); tree.append("\(kind) \(Int(f.minX)),\(Int(f.minY)),\(Int(f.width))x\(Int(f.height)) \(v.accessibilityLabel ?? "")") }
                    guard let l = v as? UILabel, let t = l.text, titles.contains(t), l.window != nil, !l.isDescendant(of: web) else { return }
                    var p: UIView? = l; while let q = p, !(q is UICollectionView) { p = q.superview }
                    guard let list = p else { return }
                    rows.append((t, l.convert(l.bounds, to: nil).midY)); box = box.union(list.convert(list.bounds, to: nil))
                } }
                rows.sort { $0.1 < $1.1 }
                let close = { button.contextMenuInteraction?.dismissMenu() }
                let done = {
                    if let pick, let action = sections.flatMap({ $0 }).first(where: { $0.title == pick }) { action.performWithSender(button, target: nil) }
                    let r = box.isNull ? CGRect.zero : web.convert(box, from: nil)
                    call.resolve(["rows": rows.map(\.0), "ys": rows.map { Double($0.1) }, "sections": sections.map(\.count), "opened": !box.isNull, "shown": button.shown - before, "enabled": button.isEnabled && button.isContextMenuInteractionEnabled, "windows": windows.map { NSStringFromClass(type(of: $0)) }, "tree": tree,
                                  "button": [b.minX, b.minY, b.maxX, b.maxY].map(Double.init), "menu": [r.minX, r.minY, r.maxX, r.maxY].map(Double.init)])
                }
                close(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.6, execute: done)
            }
        }
    }

    @objc func screenGrab(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { call.reject("缺 key"); return }
        /* stable：每 150ms 截一次，直到連續兩張幾乎一樣（畫面追上手指了）或 4 秒到。模擬器一格可能要 1 秒，不等的話「按著」那張還是舊畫面 */
        let stable = call.getBool("stable") ?? false
        /* pixels：把截到的 RGBA 像素（長邊 ≤360）用 base64 一起回傳，給「成品 vs 眼睛看到的畫面」比對（12/12） */
        let wantPx = call.getBool("pixels") ?? false
        func out(_ waited: Int) -> [String: Any] {
            var o: [String: Any] = ["w": Self.grabs[key]?.w ?? 0, "h": Self.grabs[key]?.h ?? 0, "waited": waited]
            if wantPx, let g = Self.grabs[key] { o["px"] = Data(g.px).base64EncodedString() }
            o["real"] = realGrab
            return o
        }
        let started = Date(); var realGrab = false
        func attempt(_ prev: [UInt8]?) {
            grabOnce(call, key, { realGrab = $0 }) { px in
                guard let px = px else { return }   // 已經 reject
                guard stable else { call.resolve(out(0)); return }
                var same = false
                if let p = prev, p.count == px.count {
                    var d = 0; for i in stride(from: 0, to: px.count, by: 4) { d += abs(Int(px[i]) - Int(p[i])) + abs(Int(px[i+1]) - Int(p[i+1])) + abs(Int(px[i+2]) - Int(p[i+2])) }
                    same = Double(d) / Double(px.count / 4 * 3) < 0.05
                }
                let waited = Date().timeIntervalSince(started)
                if same || waited > 4 { call.resolve(out(Int(waited * 1000))); return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { attempt(px) }
            }
        }
        attempt(nil)
    }

    private func grabOnce(_ call: CAPPluginCall, _ key: String, _ real: @escaping (Bool) -> Void = { _ in }, _ done: @escaping ([UInt8]?) -> Void) {
        DispatchQueue.main.async {
            guard let win = self.bridge?.webView?.window else { call.reject("沒有視窗"); done(nil); return }
            let full = win.bounds
            var r = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("w") ?? Double(full.width), height: call.getDouble("h") ?? Double(full.height))
            // 網頁座標（CSS px）以 webView 為原點
            if let wv = self.bridge?.webView { r = wv.convert(r, to: win) }
            r = r.intersection(full)
            guard r.width >= 4, r.height >= 4 else { call.reject("範圍太小"); done(nil); return }
            let scale = call.getBool("hd") == true ? win.screen.scale : min(1, 360 / max(r.width, r.height)) * 1.0   // hd：螢幕原本的像素（比清晰度用，只截小塊）
            let w = max(4, Int((r.width * scale).rounded())), h = max(4, Int((r.height * scale).rounded()))
            /* 真螢幕：從系統錄到的最新一格裁（1 比 1，不經過系統快照）。錄影沒開、還沒有畫面就照舊用快照 */
            self.recLock.lock(); let shown = call.getBool("real") == true && self.recLive ? self.recPixels : nil; self.recLock.unlock()
            if let pb = shown {
                let ci = CIImage(cvPixelBuffer: pb), e = ci.extent, q = e.width / full.width, s = CGFloat(w) / (r.width * q)
                let cut = ci.cropped(to: CGRect(x: e.minX + (r.minX * q).rounded(), y: e.maxY - (r.maxY * q).rounded(), width: (r.width * q).rounded(), height: (r.height * q).rounded()))
                let moved = cut.transformed(by: CGAffineTransform(translationX: -cut.extent.minX, y: -cut.extent.minY)), sized = abs(s - 1) < 0.002 ? moved : moved.transformed(by: CGAffineTransform(scaleX: s, y: s), highQualityDownsample: true)
                var px = [UInt8](repeating: 0, count: w * h * 4)
                px.withUnsafeMutableBytes { buf in self.recCtx.render(sized, toBitmap: buf.baseAddress!, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)) }
                Self.grabs[key] = (w, h, px); real(true); done(px); return
            }
            real(false)
            let fmt = UIGraphicsImageRendererFormat(); fmt.scale = 1; fmt.opaque = true; fmt.preferredRange = .standard
            let img = UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: fmt).image { _ in
                let s = CGFloat(w) / r.width
                win.drawHierarchy(in: CGRect(x: -r.minX * s, y: -r.minY * s, width: full.width * s, height: full.height * s), afterScreenUpdates: false)
            }
            guard let cg = img.cgImage else { call.reject("截圖失敗"); done(nil); return }
            var px = [UInt8](repeating: 0, count: w * h * 4)
            let ok: Bool = px.withUnsafeMutableBytes { buf in
                guard let ctx = CGContext(data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                          space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
                ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h)); return true
            }
            guard ok else { call.reject("轉換失敗"); done(nil); return }
            Self.grabs[key] = (w, h, px)
            /* 停 3.4 秒：Mac 一張約 1.4 秒，一定有一張從頭到尾落在這段裡。「剛停手那一刻」不能停（停了就變清楚），不交給 Mac */
            if Self.hostRec, call.getBool("hd") == true, key.hasSuffix("~hd"), !key.contains("-stop-") {
                let t = Date().timeIntervalSince1970 * 1000
                Self.hostNote(["kind": "grab", "key": key, "t": t, "to": t + 3400, "sw": Double(full.width), "x": Double(r.minX), "y": Double(r.minY), "w": Double(r.width), "h": Double(r.height)])
                DispatchQueue.main.asyncAfter(deadline: .now() + 3.4) { done(px) }
            } else { done(px) }
        }
    }

    /// 第十六輪：兩張原尺寸截圖比清晰度。每 48×48 像素一塊算細節量（拉普拉斯平均），只看有紋理的塊，回傳 a÷b 的中位數（1＝一樣清楚、<1＝a 比較糊）。
    /// 用中位數：選取框、把手那幾塊不會影響結果。
    /// 12/22：另外量「整張錯開幾個像素」（dx、dy；−3～3）：把 b 挪一挪，挪到哪裡跟 a 最像。要比不挪明顯更像（差少三成以上）才算真的錯開，沒紋理的畫面不會誤報
    @objc func screenSharp(_ call: CAPPluginCall) {
        guard let a = call.getString("a"), let b = call.getString("b") else { call.reject("缺 a／b"); return }
        DispatchQueue.main.async {
            guard let A = Self.grabs[a], let B = Self.grabs[b] else { call.reject("找不到截圖"); return }
            Self.grabs[a] = nil; Self.grabs[b] = nil
            guard A.w == B.w, A.h == B.h else { call.reject("尺寸不同"); return }
            DispatchQueue.global(qos: .userInitiated).async {
                let w = A.w, h = A.h, T = 48
                func detail(_ g: [UInt8]) -> [Double] {
                    func lum(_ x: Int, _ y: Int) -> Int { let i = (y * w + x) * 4; return (Int(g[i]) * 54 + Int(g[i + 1]) * 183 + Int(g[i + 2]) * 19) >> 8 }
                    var out: [Double] = []
                    for ty in stride(from: 1, to: h - 1 - T, by: T) { for tx in stride(from: 1, to: w - 1 - T, by: T) {
                        var s = 0
                        for y in ty..<(ty + T) { for x in tx..<(tx + T) { s += abs(4 * lum(x, y) - lum(x - 1, y) - lum(x + 1, y) - lum(x, y - 1) - lum(x, y + 1)) } }
                        out.append(Double(s) / Double(T * T))
                    } }
                    return out
                }
                let da = detail(A.px), db = detail(B.px)
                let r = zip(da, db).filter { max($0, $1) > 1.2 }.map { $0 / max(0.01, $1) }.sorted()
                let sh = Self.wholeShift(A.px, B.px, w, h)
                if sh.dx != 0 || sh.dy != 0 {
                    let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-held", isDirectory: true)
                    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                    for (n, g) in [(a, A.px), (b, B.px)] {
                        if let pr = CGDataProvider(data: Data(g) as CFData),
                           let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: pr, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
                           let png = UIImage(cgImage: cg).pngData() { try? png.write(to: dir.appendingPathComponent(n.replacingOccurrences(of: "~", with: "-") + ".png")) }
                    }
                }
                /* 不一樣清楚時直接把數字帶回來（那一塊正中間連續 14 點的紅、綠、藍），不用另外拿圖 */
                var why = ""
                if let m = r.isEmpty ? nil : Optional(r[r.count / 2]), m < 0.9 || m > 1.11 {
                    var at = 0
                    for i in 0..<Swift.min(da.count, db.count) where abs(da[i] - db[i]) > abs(da[at] - db[at]) { at = i }
                    let cols = Swift.max(1, (w - 2 - T + T - 1) / T)
                    let y = 1 + (at / cols) * T + T / 2, x0 = 1 + (at % cols) * T + 16
                    func row(_ g: [UInt8], _ yy: Int) -> String {
                        var o: [String] = []
                        for i in 0..<14 { let p = (yy * w + x0 + i) * 4; o.append("\(g[p]).\(g[p + 1]).\(g[p + 2])") }
                        return o.joined(separator: " ")
                    }
                    why = String(format: "細節 %.2f/%.2f、第 %d 塊 %.2f/%.2f", da.reduce(0, +) / Double(da.count), db.reduce(0, +) / Double(db.count), at, da[at], db[at]) + "；按 \(row(A.px, y)) | \(row(A.px, y + 1))；放 \(row(B.px, y)) | \(row(B.px, y + 1))"
                }
                call.resolve(["why": why, "ratio": r.isEmpty ? 0 : r[r.count / 2], "tiles": r.count, "all": da.count, "dx": sh.dx, "dy": sh.dy, "gain": sh.gain, "mean": sh.mean])
            }
        }
    }

    /// 兩張同尺寸截圖整張錯開幾個像素。回傳 b 相對 a 的位移、挪過去後差少了幾成、不挪的平均差（亮度 0～255）
    static func wholeShift(_ a: [UInt8], _ b: [UInt8], _ w: Int, _ h: Int, reach R: Int = 3) -> (dx: Int, dy: Int, gain: Double, mean: Double) {
        guard w > 4 * R + 8, h > 4 * R + 8 else { return (0, 0, 0, 0) }
        func lum(_ g: [UInt8]) -> [Int32] { var o = [Int32](repeating: 0, count: w * h); g.withUnsafeBufferPointer { p in for i in 0..<(w * h) { o[i] = (Int32(p[i * 4]) * 54 + Int32(p[i * 4 + 1]) * 183 + Int32(p[i * 4 + 2]) * 19) >> 8 } }; return o }
        let la = lum(a), lb = lum(b)
        func diff(_ dx: Int, _ dy: Int) -> Double {
            la.withUnsafeBufferPointer { p in lb.withUnsafeBufferPointer { q in
                var s: Int64 = 0, n: Int64 = 0
                for y in stride(from: R, to: h - R, by: 2) { for x in stride(from: R, to: w - R, by: 2) { s += Int64(abs(p[y * w + x] - q[(y + dy) * w + x + dx])); n += 1 } }
                return Double(s) / Double(max(1, n))
            } }
        }
        let zero = diff(0, 0); var best = (dx: 0, dy: 0, v: zero)
        for dy in -R...R { for dx in -R...R where dx != 0 || dy != 0 { let v = diff(dx, dy); if v < best.v { best = (dx, dy, v) } } }
        let gain = zero > 0.4 ? 1 - best.v / zero : 0
        return gain >= 0.3 ? (best.dx, best.dy, gain, zero) : (0, 0, gain, zero)
    }

    /// 12/24：很多物件時「按著 vs 放手」上層整個差 1 像素 → 記下當下上層圖（原生顯示的貼圖、文字）擺在螢幕第幾像素、網頁捲了多少（只讀不改）
    @objc func overlayWhere(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let s = UIScreen.main.scale
            func p(_ r: CGRect) -> String { String(format: "%.2f,%.2f %.2f×%.2f", r.minX * s, r.minY * s, r.width * s, r.height * s) }
            var o: [String: Any] = [:]
            if let w = self.bridge?.webView { let c = w.scrollView.contentOffset; o["web"] = p(w.convert(w.bounds, to: nil)); o["scroll"] = String(format: "%.2f,%.2f", c.x * s, c.y * s) }
            if let v = self.compositorView() {
                o["native"] = p(v.convert(v.bounds, to: nil)); o["overlay"] = p(v.overlayLayer.frame); o["home"] = p(v.overlayHome); o["shown"] = v.shownCanvas.map(p) ?? "-"
                /* 手指縮放中整層由系統變形：把變形算進去＝螢幕上現在真正的框 */
                if let f = v.shownCanvas { let c = CGPoint(x: v.bounds.midX, y: v.bounds.midY), a = (v.layer.presentation() ?? v.layer).affineTransform()
                    o["live"] = p(CGRect(x: c.x + (f.minX - c.x) * a.a + a.tx, y: c.y + (f.minY - c.y) * a.d + a.ty, width: f.width * a.a, height: f.height * a.d)) }
                o["hidden"] = v.overlayLayer.isHidden; o["moved"] = v.compositorOn
                if let c = v.overlayLayer.contents { let g = c as! CGImage; o["image"] = "\(g.width)×\(g.height)" }
            }
            self.recLock.lock(); let pb = self.recPixels; self.recLock.unlock()
            if let pb = pb { o["rec"] = "\(CVPixelBufferGetWidth(pb))×\(CVPixelBufferGetHeight(pb))" }
            call.resolve(o)
        }
    }

    @objc func screenDiff(_ call: CAPPluginCall) {
        guard let a = call.getString("a"), let b = call.getString("b") else { call.reject("缺 a／b"); return }
        let name = call.getString("name") ?? "diff"
        DispatchQueue.main.async {
        guard let A = Self.grabs[a], let B = Self.grabs[b] else { call.reject("找不到截圖"); return }
        if call.getBool("keepA") != true { Self.grabs[a] = nil }; if call.getBool("keepB") != true { Self.grabs[b] = nil }   // keepA：同一張基準要跟好幾張比（12/8 繼續編輯連拍）
        guard A.w == B.w, A.h == B.h else { call.reject("尺寸不同"); return }
        let blurR = call.getInt("blur") ?? 0
        DispatchQueue.global(qos: .userInitiated).async {
            let w = A.w, h = A.h
            /* 12/14：blur＝比之前兩張都做 3×3 平均（消掉兩種縮放演算法在硬邊上那 1 像素的混色差；顏色、位置錯照樣抓得到） */
            func soften(_ g: (w: Int, h: Int, px: [UInt8])) -> (w: Int, h: Int, px: [UInt8]) {
                guard blurR > 0 else { return g }
                var o = g.px
                for y in 0..<h { for x in 0..<w { for c in 0..<3 {
                    var s = 0, n = 0
                    for dy in -blurR...blurR { for dx in -blurR...blurR { let X = x + dx, Y = y + dy; if X >= 0, Y >= 0, X < w, Y < h { s += Int(g.px[(Y * w + X) * 4 + c]); n += 1 } } }
                    o[(y * w + x) * 4 + c] = UInt8(s / n)
                } } }
                return (g.w, g.h, o)
            }
            let A = soften(A), B = soften(B)
            var total = 0.0, maxPx = 0
            let bw = (w + 7) / 8, bh = (h + 7) / 8
            var blocks = [Double](repeating: 0, count: bw * bh), counts = [Int](repeating: 0, count: bw * bh)
            for y in 0..<h { for x in 0..<w {
                let i = (y * w + x) * 4
                let d = (abs(Int(A.px[i]) - Int(B.px[i])) + abs(Int(A.px[i+1]) - Int(B.px[i+1])) + abs(Int(A.px[i+2]) - Int(B.px[i+2])))
                total += Double(d) / 3; maxPx = max(maxPx, d / 3)
                let k = (y / 8) * bw + x / 8; blocks[k] += Double(d) / 3; counts[k] += 1
            } }
            /* 九宮格各自的平均顏色（R,G,B），比對沒過時看得出是整片偏色、偏暗，還是某幾塊變黑 */
            func grid(_ g: (w: Int, h: Int, px: [UInt8])) -> String {
                var cells: [String] = []
                for gy in 0..<3 { for gx in 0..<3 {
                    var r = 0, gg = 0, b = 0, n = 0
                    for y in (gy * h / 3)..<((gy + 1) * h / 3) { for x in stride(from: gx * w / 3, to: (gx + 1) * w / 3, by: 2) {
                        let i = (y * w + x) * 4; r += Int(g.px[i]); gg += Int(g.px[i+1]); b += Int(g.px[i+2]); n += 1 } }
                    n = max(1, n); cells.append("\(r / n),\(gg / n),\(b / n)")
                } }
                return cells.joined(separator: " ")
            }
            let gridA = grid((A.w, A.h, A.px)), gridB = grid((B.w, B.h, B.px))
            /* 12/21 第七輪：邊緣一圈（外圍兩格區塊）跟裡面分開算最大：分得出「螢幕邊、照片邊一條線」還是「整張內容不一樣」 */
            var edgeMax = 0.0, innerMax = 0.0
            for by in 0..<bh { for bx in 0..<bw {
                let v = blocks[by * bw + bx] / Double(max(1, counts[by * bw + bx]))
                if bx < 2 || by < 2 || bx >= bw - 2 || by >= bh - 2 { edgeMax = max(edgeMax, v) } else { innerMax = max(innerMax, v) }
            } }
            var bm = zip(blocks, counts).map { $0 / Double(max(1, $1)) }; bm.sort()
            let mean = total / Double(w * h)
            let p99 = bm[min(bm.count - 1, Int(Double(bm.count) * 0.99))], bmax = bm.last ?? 0
            /* 12/21 第七輪：兩張錯開幾個像素最像（±2，只看裡面；區塊最大超過 6 才算）：最像的不是 (0,0) 而且差明顯變小＝位置對不齊，不是顏色或清晰度 */
            var bestDx = 0, bestDy = 0, best = Double.infinity, zero = 0.0
            let m = 4
            if bmax > 6, w > 2 * m + 4, h > 2 * m + 4 {   // 只有差得多時才找（每張約 25 倍的比對量）
                for dy in -2...2 { for dx in -2...2 {
                    var t = 0.0
                    for y in stride(from: m, to: h - m, by: 2) { for x in stride(from: m, to: w - m, by: 2) {
                        let i = (y * w + x) * 4, j = ((y + dy) * w + x + dx) * 4
                        t += Double(abs(Int(A.px[i]) - Int(B.px[j])) + abs(Int(A.px[i+1]) - Int(B.px[j+1])) + abs(Int(A.px[i+2]) - Int(B.px[j+2])))
                    } }
                    if dx == 0, dy == 0 { zero = t }
                    if t < best { best = t; bestDx = dx; bestDy = dy }
                } }
            }
            let shiftGain = zero > 0 ? 1 - best / zero : 0
            let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-held", isDirectory: true)
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            for (tag, g) in [("held", A), ("settled", B)] {
                let data = Data(g.px) as CFData
                if let prov = CGDataProvider(data: data),
                   let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                    bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: prov, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
                   let png = UIImage(cgImage: cg).pngData() {
                    try? png.write(to: dir.appendingPathComponent("\(name)-\(tag).png"))
                }
            }
            call.resolve(["mean": mean, "p99": p99, "blockMax": bmax, "pxMax": maxPx, "w": w, "h": h, "gridA": gridA, "gridB": gridB,
                          "edgeMax": edgeMax, "innerMax": innerMax, "shiftDx": bestDx, "shiftDy": bestDy, "shiftGain": shiftGain])
        }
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
    private static var answered = false, coldAgain = false

    @objc func scenario(_ call: CAPPluginCall) {
        let s = Self.scenarioName
        /* 專業測試（pro-…）自己記得做到哪一項：網頁程序被收掉、重新載入後要接著做（並把那一項記成閃退），所以照樣交出情境 */
        if !s.isEmpty && Self.answered && s.hasPrefix("pro-") {
            Self.write("web reloaded (WebContent process was killed); resuming \(s)")
            StabilityPlugin.write("⚠️ 專業測試中：網頁程序被 iOS 關掉後重新載入，接著做下一項")
            call.resolve(["scenario": s]); return
        }
        /* 冷啟動範本自己會重新載入網頁一次（驗「不會重開同一份」）：只多交這一次 */
        if s == "templatecold" && Self.answered && !Self.coldAgain { Self.coldAgain = true; call.resolve(["scenario": s]); return }
        if !s.isEmpty && Self.answered {
            Self.write("web asked again after a reload: not restarting \(s)")
            StabilityPlugin.write("⚠️ 自動測試中斷：網頁程序被 iOS 關掉了（上面那一行「開始」就是當時在做的那一項），不從頭重跑")
            call.resolve(["scenario": ""]); return
        }
        if !s.isEmpty { asked = true; Self.answered = true; Self.write("web asked scenario=\(s)") }
        call.resolve(["scenario": s])
    }

    /// makePhoto({ w, h, i, png, heic, detail }) → { path }：heic＝存成 HEIC（iPhone 相機的格式）、detail＝加很多細線和小點（比清晰度、量位移要有紋理）。測試用的大照片直接在原生做（跟從相簿選的照片一樣是原生檔），
    /// 不在網頁開一張幾千萬像素的畫布（那樣網頁程序自己就會被 iOS 關掉，測到的是測試本身的問題）
    @objc func makePhoto(_ call: CAPPluginCall) {
        let w = max(16, call.getInt("w") ?? 1600), h = max(16, call.getInt("h") ?? 1200), i = call.getInt("i") ?? 0
        let png = call.getBool("png") ?? false, heic = call.getBool("heic") ?? false, detail = call.getBool("detail") ?? false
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
                    if detail {
                        var seed: UInt64 = 20261222 &+ UInt64(i); func rnd() -> CGFloat { seed = seed &* 6364136223846793005 &+ 1442695040888963407; return CGFloat((seed >> 33) & 0xffff) / 65535 }
                        for k in 0..<9000 {
                            let x = rnd() * CGFloat(w), y = rnd() * CGFloat(h), t = rnd() * 6.283, l = 12 + rnd() * 110
                            cg.setStrokeColor(UIColor(hue: rnd(), saturation: 0.15 + rnd() * 0.5, brightness: k % 2 == 0 ? 0.08 + rnd() * 0.25 : 0.7 + rnd() * 0.3, alpha: 0.75).cgColor)
                            cg.setLineWidth(1.5 + rnd() * 5); cg.move(to: CGPoint(x: x, y: y)); cg.addLine(to: CGPoint(x: x + cos(t) * l, y: y + sin(t) * l)); cg.strokePath()
                        }
                    }
                }
                if heic {
                    let url = ABAIImageCore.newFileURL(ext: "heic")
                    guard let cg = img.cgImage, let d = CGImageDestinationCreateWithURL(url as CFURL, "public.heic" as CFString, 1, nil) else { call.reject("做不出 HEIC"); return }
                    CGImageDestinationAddImage(d, cg, [kCGImageDestinationLossyCompressionQuality: 0.95] as CFDictionary)
                    if CGImageDestinationFinalize(d) { call.resolve(["path": url.path]) } else { call.reject("HEIC 寫檔失敗") }
                    return
                }
                guard let data = png ? img.pngData() : img.jpegData(compressionQuality: 0.9) else { call.reject("做不出測試照片"); return }
                let url = ABAIImageCore.newFileURL(ext: png ? "png" : "jpg")
                do { try data.write(to: url); call.resolve(["path": url.path]) } catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// 做一支 HDR 測試影片（10 位元 HLG、直拍轉 90 度，跟 iPhone 預設錄的同一種），放在暫存資料夾
    /// 看縮小清不清楚用的影片（SDR、BT.709、1920×1080）：左半是 7 點一組的細條紋（縮小後理想是均勻的灰）、右半是 240 點一組的粗條紋（縮小後還要看得清楚）；
    /// 最上面 60 列有一塊亮的往前走，看得出有沒有在播
    private func stripeClip(_ secs: Double, _ call: CAPPluginCall) {
        let W = 1920, H = 1080
        DispatchQueue.global(qos: .userInitiated).async {
            let out = ABAIImageCore.newFileURL(ext: "mp4")
            guard let w = try? AVAssetWriter(outputURL: out, fileType: .mp4) else { call.reject("開不了檔"); return }
            let v = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
                AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
                AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 30_000_000]])
            let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: v, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H, kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()])
            w.add(v); guard w.startWriting() else { call.reject("寫不了"); return }; w.startSession(atSourceTime: .zero)
            let row: [UInt8] = (0..<W).map { q in UInt8(125.0 + 80.0 * cos(2 * Double.pi * Double(q) / (q < W / 2 ? 7.0 : 240.0))) }, dark = [UInt8](repeating: 60, count: W), lit = [UInt8](repeating: 220, count: 200)
            for i in 0..<Int(secs * 30) {
                while !v.isReadyForMoreMediaData && w.status == .writing { usleep(500) }
                var pb: CVPixelBuffer?
                guard let pool = ad.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb) == kCVReturnSuccess, let b = pb else { break }
                CVPixelBufferLockBaseAddress(b, [])
                if let y = CVPixelBufferGetBaseAddressOfPlane(b, 0), let c = CVPixelBufferGetBaseAddressOfPlane(b, 1) {
                    let ys = CVPixelBufferGetBytesPerRowOfPlane(b, 0), cs = CVPixelBufferGetBytesPerRowOfPlane(b, 1), x = (i * 23) % (W - 200)
                    for r in 0..<H { memcpy(y + r * ys, r < 60 ? dark : row, W); if r < 60 { memcpy(y + r * ys + x, lit, 200) } }
                    for r in 0..<H / 2 { memset(c + r * cs, 128, W) }
                }
                CVPixelBufferUnlockBaseAddress(b, [])
                if !ad.append(b, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: 30)) { break }
            }
            v.markAsFinished(); w.finishWriting { if w.status == .completed { call.resolve(["path": out.path]) } else { call.reject("條紋影片沒做好") } }
        }
    }
    @objc func hdrClip(_ call: CAPPluginCall) {
        if call.getBool("stripes") == true { stripeClip(max(1, min(10, call.getDouble("seconds") ?? 3)), call); return }
        let secs = max(1, min(10, call.getDouble("seconds") ?? 5)), shift = call.getInt("shift") ?? 0, W = 1920, H = 1080
        DispatchQueue.global(qos: .userInitiated).async {
            let out = ABAIImageCore.newFileURL(ext: "mp4")
            guard let w = try? AVAssetWriter(outputURL: out, fileType: .mp4) else { call.reject("開不了檔"); return }
            let v = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.hevc, AVVideoWidthKey: W, AVVideoHeightKey: H,
                AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_2020, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_2100_HLG, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_2020],
                AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 12_000_000, AVVideoProfileLevelKey: "HEVC_Main10_AutoLevel"]])
            v.transform = CGAffineTransform(a: 0, b: 1, c: -1, d: 0, tx: 1080, ty: 0)
            let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: v, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange,
                kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H, kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()])
            w.add(v)
            guard w.startWriting() else { call.reject("寫不了：\(w.error?.localizedDescription ?? "")"); return }
            w.startSession(atSourceTime: .zero)
            /* 底是亮度漸層（一列做好、每列照抄），上面一塊亮的往前走；顏色每 60 列換一段 */
            let row: [UInt16] = (0..<W).map { (q: Int) -> UInt16 in UInt16(200 + q * 450 / W) << 6 }, white = [UInt16](repeating: 900 << 6, count: 240)
            var tint: [[UInt16]] = []
            for k in 0..<9 {
                var line = [UInt16](repeating: 0, count: W)
                for q in 0..<W / 2 { let cb = 420 + k * 22 + shift, cr = 620 - q * 200 / W - shift; line[q * 2] = UInt16(cb) << 6; line[q * 2 + 1] = UInt16(cr) << 6 }
                tint.append(line)
            }
            for i in 0..<Int(secs * 30) {
                while !v.isReadyForMoreMediaData && w.status == .writing { usleep(500) }
                var pb: CVPixelBuffer?
                guard let pool = ad.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb) == kCVReturnSuccess, let b = pb else { break }
                CVPixelBufferLockBaseAddress(b, [])
                if let y = CVPixelBufferGetBaseAddressOfPlane(b, 0), let c = CVPixelBufferGetBaseAddressOfPlane(b, 1) {
                    let ys = CVPixelBufferGetBytesPerRowOfPlane(b, 0), cs = CVPixelBufferGetBytesPerRowOfPlane(b, 1), x = (200 + i * 9) % (W - 240)
                    for r in 0..<H { memcpy(y + r * ys, row, W * 2); if abs(r - 540) < 120 { memcpy(y + r * ys + x * 2, white, 480) } }
                    for r in 0..<H / 2 { memcpy(c + r * cs, tint[min(8, r / 60)], W * 2) }
                }
                CVPixelBufferUnlockBaseAddress(b, [])
                if !ad.append(b, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: 30)) { break }
            }
            v.markAsFinished()
            w.finishWriting { if w.status == .completed { call.resolve(["path": out.path]) } else { call.reject("HDR 測試影片沒做好：\(w.error?.localizedDescription ?? "")") } }
        }
    }

    /// 手機現在熱不熱、有沒有開省電：畫面變慢時用來分辨是 App 還是系統降速
    @objc func health(_ call: CAPPluginCall) {
        call.resolve(["thermal": ProcessInfo.processInfo.thermalState.rawValue, "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled])
    }

    /// 同一支 HDR 影片的第一格，用幾種讀法各讀一次，回報 6×10 格的平均顏色：找出預覽檔跟存檔的顏色差是哪一種讀法造成的
    @objc func hdrReads(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? "") else { call.reject("沒有路徑"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let asset = AVURLAsset(url: url); var out: [[String: Any]] = []
            guard let t = asset.tracks(withMediaType: .video).first else { call.reject("沒有畫面軌"); return }
            let kinds: [(String, OSType, Bool)] = [("存檔用", kCVPixelFormatType_32BGRA, false), ("舊預覽", kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, true), ("YUV 不指定尺寸", kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, false), ("存檔用＋指定尺寸", kCVPixelFormatType_32BGRA, true)]
            for (name, kind, sized) in kinds {
                autoreleasepool {
                    var set: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kind, AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2]]
                    if sized { set[kCVPixelBufferWidthKey as String] = Int(t.naturalSize.width); set[kCVPixelBufferHeightKey as String] = Int(t.naturalSize.height) }
                    let o = AVAssetReaderTrackOutput(track: t, outputSettings: set)
                    guard let r = try? AVAssetReader(asset: asset), r.canAdd(o) else { return }
                    r.add(o); guard r.startReading(), let b = o.copyNextSampleBuffer(), let pb = CMSampleBufferGetImageBuffer(b) else { return }
                    let im = CIImage(cvPixelBuffer: pb), W = 10, H = 6; var px = [UInt8](repeating: 0, count: W * H * 4)
                    let small = im.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: CGFloat(H) / im.extent.height, kCIInputAspectRatioKey: (CGFloat(W) / im.extent.width) / (CGFloat(H) / im.extent.height)])
                    ABAIImageCore.context.render(small, toBitmap: &px, rowBytes: W * 4, bounds: CGRect(x: 0, y: 0, width: W, height: H), format: .RGBA8, colorSpace: ABAIImageCore.sRGB)
                    let tag = (CVBufferCopyAttachment(pb, kCVImageBufferTransferFunctionKey, nil) as? String) ?? "沒標"
                    out.append(["name": name, "tag": tag, "px": px.enumerated().filter { $0.offset % 4 != 3 }.map { Int($0.element) }]); r.cancelReading()
                }
            }
            call.resolve(["reads": out])
        }
    }

    @objc func log(_ call: CAPPluginCall) {
        Self.write(call.getString("msg") ?? "")
        call.resolve()
    }
}
#endif
