//
//  NativeCameraPlugin.swift
//  ABAI — 原生相機（專業模式）
//
//  網頁版相機（getUserMedia）拿不到的東西，這裡都有：
//    ‧ 4800 萬像素（iOS 16 起的 maxPhotoDimensions）
//    ‧ Apple ProRAW（支援的機型：iPhone 12 Pro 以後的 Pro 機型）；其他機型不開放 RAW
//    ‧ 零快門延遲、快速連拍優先、反應式拍攝（iOS 17 起）
//    ‧ 相機控制按鈕（iPhone 16 起）：滑動調變焦、曝光；音量鍵與相機控制按鈕都能當快門
//  觀景窗用原生 Metal 畫，濾鏡（同一批 LUT）直接在觀景窗上即時套用。
//
//  網頁那邊的對應：utils/nativeCamera.ts
//    start({ position, x, y, w, h, lut, amount, proRAW, rawMode, uiZoom })   stop()
//    capture({ flash, raw, turns, opticalZoom, id, plan })
//      有給 plan（這張要怎麼沖）：檔案落地就回 { id, path, rawPath?, zoomApplied?, location? }，沖洗、套濾鏡由網頁排隊做（utils/cameraShots.ts）
//      沒給：沖好不銳化的成品才回 { path, width, height, rawPath?, unsharpened? }
//    develop({ path, rawPath })  從 RAW 沖不銳化的成品；pendingShots() 還沒做完的；shotDone({ id }) 做完了，原始檔可以刪
//    setZoom({ uiZoom, glide })  focus({ x, y, lock })  setExposureBias({ ev })  setLut({ lut, amount })
//    setDate({ date, zoom })   日期戳記（見 ABAIDateStamp.swift）
//    snapshot({ max, turns, zoom }) → { path }  觀景窗現在這一格。帶 turns＝拍完先放的小圖（構圖、方向跟成品一樣）；不帶＝離開相機的定格
//    setLevel({ on })  setLocation({ on })  showMenu({ anchor, items })   水平儀、位置、原生設定選單
//    事件 level { roll, flat }、menu { id, value }、menuClosed
//    事件 orientation { turns }：手機怎麼拿（0 直拿、1 頂端朝左、3 頂端朝右），介面圖示跟著轉、橫拿拍出橫的照片
//    事件：shutter（實體按鈕按下）、zoom { factor, ui }、bias { ev }（相機控制按鈕改了變焦、曝光）、
//          ready { ready }（現在按快門能不能馬上拍）、state { state, reason }（相機被系統中斷、恢復、救不回來）
//
//  不用「延後處理」（deferred photo delivery）：那種照片只能直接進相簿，
//  拿不到像素就沒辦法再套 ABAI 的濾鏡。改用零快門延遲＋反應式拍攝，按下去的速度差不多。
//

import Foundation
import Capacitor
import AVFoundation
import AVKit
import CoreImage
import CoreMotion
import CoreLocation
import AudioToolbox
import ImageIO
import UIKit
import WebKit

@objc(NativeCameraPlugin)
public class NativeCameraPlugin: CAPPlugin, CAPBridgedPlugin, AVCaptureVideoDataOutputSampleBufferDelegate, AVCapturePhotoCaptureDelegate, CLLocationManagerDelegate {
    public let identifier = "NativeCameraPlugin"
    public let jsName = "NativeCamera"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "develop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pendingShots", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shotDone", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setZoom", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "focus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setExposureBias", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRawMode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWhiteBalance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFx", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLut", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setDate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "snapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSessionPaused", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLevel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLocation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showMenu", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPreviewHidden", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rehearse", returnType: CAPPluginReturnPromise),
    ]

    override public func load() { ABAIForeground.watch() }

    private let session = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "abai.camera.session")
    private let videoQueue = DispatchQueue(label: "abai.camera.video", qos: .userInteractive)
    private let photoOutput = AVCapturePhotoOutput()
    private let videoOutput = AVCaptureVideoDataOutput()
    private var device: AVCaptureDevice?
    private var position: AVCaptureDevice.Position = .back
    private var view: ABAIMetalView?
    private var cube: ABAIImageCore.Cube?
    private var amount: Double = 1
    private var configured = false
    private var proRAW = false
    /* 拍照中的每一張各自一份紀錄。以前整台相機只有一格：前一張還在合成、沖洗、套濾鏡（約 2～3 秒）時再按快門會被丟掉。
       現在曝光可以一張接一張，後製另外排隊、一次一張，記憶體尖峰不疊加 */
    private final class Shot {
        let call: CAPPluginCall
        /// 這一張使用者有沒有要 RAW（沒要的話，沖完不銳化的成品就把 RAW 刪掉）
        let keepRaw: Bool
        /// 待沖洗資料夾的名字；nil＝沒給 plan，沖好才一起回
        let folder: String?
        let plan: String
        let at = Date().timeIntervalSince1970
        var captured: [String: Any] = [:]
        /// 診斷：哪個時間點的畫面（秒）、尺寸
        var diag: [String: (Double, String)] = [:]
        /// 這一張拍的時候鏡頭暫時變焦過（小框構圖）
        var zoomed = false
        /// 檔案寫不進去的原因（手機空間不足…）
        var trouble: Error?
        /// 按完快門馬上鎖屏、切走：跟系統多要一點時間把檔案寫完（只在主執行緒上改）
        var task = UIBackgroundTaskIdentifier.invalid
        func endTask() {
            DispatchQueue.main.async {
                guard self.task != .invalid else { return }
                UIApplication.shared.endBackgroundTask(self.task); self.task = .invalid
            }
        }
        init(_ call: CAPPluginCall, keepRaw: Bool, folder: String?, plan: String) { self.call = call; self.keepRaw = keepRaw; self.folder = folder; self.plan = plan }
    }
    private var shots: [Int64: Shot] = [:]
    private let shotLock = NSLock()
    /// 還沒交出檔案的那幾張；換鏡頭、關相機前先等它們拍完，不然會被系統中斷、照片就沒了
    private let exposing = DispatchGroup()
    /// 同時最多幾張在路上（每張相機系統都要留一份未壓縮的 RAW，再多就是在賭記憶體）
    private static let maxShots = 3
    private let developQueue = DispatchQueue(label: "abai.camera.develop", qos: .userInitiated)
    private func shot(_ id: Int64) -> Shot? { shotLock.lock(); defer { shotLock.unlock() }; return shots[id] }
    private var shotCount: Int { shotLock.lock(); defer { shotLock.unlock() }; return shots.count }
    /// 按下快門、還在等相機那條線接手的張數。12/24 實機連拍：名額以前等相機接手才扣，前一張還在準備時快門看起來仍然能按，按了卻被拒絕、少一張
    private var asked = 0
    private var hasRoom: Bool { shotLock.lock(); defer { shotLock.unlock() }; return shots.count + asked < Self.maxShots && asked == 0 && launching.isEmpty }
    /// 已經交給系統、系統還沒開始曝光的那一張。12/24 實機：上一張還沒開始就再交一張，系統會默默丟掉、永遠不回覆（連按間隔 0.08 秒，5 張少 2 張）
    private var launching = Set<Int64>()
    private func setLaunching(_ id: Int64, _ on: Bool) { shotLock.lock(); if on { launching.insert(id) } else { launching.remove(id) }; shotLock.unlock(); tellReady() }
    /// 在 sessionQueue 上等到系統真的能收下一張（上一張已經開始曝光、而且系統說可以拍）。按下去的這張不會丟，只會晚一點點；等的時候快門是暗的
    private func waitTurn(_ seconds: Double = 5) -> Bool {
        let end = CACurrentMediaTime() + seconds
        while CACurrentMediaTime() < end {
            shotLock.lock(); let clear = launching.isEmpty; shotLock.unlock()
            var ok = clear && canShoot
            if ok, #available(iOS 17.0, *) { ok = photoOutput.captureReadiness == .ready }
            if ok { return true }
            Thread.sleep(forTimeInterval: 0.004)
        }
        return false
    }
    private func takeSlot() -> Bool { shotLock.lock(); defer { shotLock.unlock() }; guard shots.count + asked < Self.maxShots else { return false }; asked += 1; return true }
    /// 沒拍成：名額還回去、快門亮回來
    private func giveBack() { shotLock.lock(); asked -= 1; shotLock.unlock(); tellReady() }
    private func isExposing(_ folder: String) -> Bool { shotLock.lock(); defer { shotLock.unlock() }; return shots.values.contains { $0.folder == folder } }
    /// 在 sessionQueue 上等還在路上的照片拿到檔案（最多等這麼久；檔案的通知走系統自己的佇列，不會互相卡住）
    private func waitForShots(_ seconds: Double = 4) { if shotCount > 0 { _ = exposing.wait(timeout: .now() + seconds) } }
    /// 這一張結束了（拍好、失敗、逾時）：只有第一個來收的拿得到，其他都回 nil
    private func close(_ id: Int64) -> Shot? {
        shotLock.lock(); let taken = shots.removeValue(forKey: id); launching.remove(id); shotLock.unlock()
        guard let mine = taken else { return nil }
        exposing.leave()
        endScreenFlash()
        if mine.zoomed { sessionQueue.async { self.zoomShotDone() } }
        if #unavailable(iOS 17.0) { notifyListeners("ready", data: ["ready": true]) } else { tellReady() }
        return mine
    }
    private var interaction: UIInteraction?
    private var lastFrame = CFAbsoluteTimeGetCurrent()

    @objc func available(_ call: CAPPluginCall) {
        let ok = AVCaptureDevice.default(for: .video) != nil
        var proRAWSupported = false
        if ok {
            let probe = AVCapturePhotoOutput()
            proRAWSupported = probe.isAppleProRAWSupported
        }
        call.resolve(["available": ok, "proRAW": proRAWSupported, "raw": proRAWSupported])
    }

    // MARK: 開啟、關閉

    /* 開、關相機的順序號碼：關掉之後，還在路上的「開相機」就作廢 ——
       不然它晚一步把網頁設成透明，離開相機後網頁就一直是透明的（狀態列透出白色） */
    private var generation = 0
    private let genLock = NSLock()
    private func nextGeneration() -> Int { genLock.lock(); defer { genLock.unlock() }; generation += 1; return generation }
    private func currentGeneration() -> Int { genLock.lock(); defer { genLock.unlock() }; return generation }

    private func reportCameraStart(_ state: String, detail: String? = nil) {
        #if DEBUG
        guard Bundle.main.bundleIdentifier == "com.abai.photo.quality",
              let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        let record: [String: Any] = ["state": state, "detail": detail ?? "", "at": Date().timeIntervalSince1970]
        if let bytes = try? JSONSerialization.data(withJSONObject: record) {
            try? bytes.write(to: docs.appendingPathComponent("abai-camera-start-check.json"), options: .atomic)
        }
        #endif
    }

    @objc func start(_ call: CAPPluginCall) {
        /* 號碼在收到呼叫的當下就拿（照網頁呼叫的先後），不是排到主執行緒才拿：
           翻轉鏡頭是「先關、再開」，關的號碼晚一步生效的話，會把剛開的相機誤判成作廢 */
        let gen = nextGeneration()
        position = call.getString("position") == "front" ? .front : .back
        proRAW = call.getBool("proRAW") ?? false
        /* 一開始就用對的拍攝設定：開好之後才切，相機要整條重新設定一次（觀景窗會頓一下） */
        if let r = call.getBool("rawMode") { rawMode = r }
        startZoom = CGFloat(call.getDouble("uiZoom") ?? 1)
        amount = call.getDouble("amount") ?? 1
        if let name = call.getString("lut"), !name.isEmpty, let u = ABAIImageCore.bundledLut(name) { cube = ABAIImageCore.cube(fromAtlas: u) } else { cube = nil }
        AVCaptureDevice.requestAccess(for: .video) { granted in
            guard granted else { self.reportCameraStart("permission-denied"); call.reject("沒有相機權限", "camera_permission"); return }
            DispatchQueue.main.async {
                guard gen == self.currentGeneration() else { call.reject("superseded"); return }
                guard let web = self.bridge?.webView, let parent = web.superview else { self.reportCameraStart("preview-host-missing"); call.reject("沒有 WebView", "camera_preview_host"); return }
                if self.view == nil {
                    guard let v = ABAIMetalView.make(frame: .zero) else { self.reportCameraStart("preview-renderer-unavailable"); call.reject("這台裝置沒有 Metal", "camera_preview_renderer"); return }
                    v.fill = true
                    v.isHidden = self.previewHidden   // 相簿還開著時重開相機：照樣藏著
                    parent.insertSubview(v, belowSubview: web)
                    self.view = v
                }
                self.view?.cube = self.cube
                self.view?.amount = self.amount
                self.view?.fx = self.fx
                self.view?.kelvin = self.kelvin
                self.place(call, web: web)
                self.startMotion()
                if self.locationOn { self.locationManager.startUpdatingLocation() }   // 關相機時停掉的定位，這裡接著開
                self.watchReadiness()
                NativePreviewPlugin.setWebTransparent(web, true)
                self.installHardwareShutter(on: web)
                self.sessionQueue.async {
                    guard gen == self.currentGeneration() else { call.reject("superseded"); return }
                    do {
                        ABAICameraFx.prewarm()
                        self.watchSession()
                        self.waitForShots()   // 剛按完快門就翻轉鏡頭：先讓那張拍完，不要被重新設定打斷
                        func configureAndRun(_ overrideDevice: AVCaptureDevice? = nil) throws {
                            try self.configure(overrideDevice: overrideDevice)
                            if let d = self.device { self.lockViewfinderFrameRate(d) }
                            if !self.session.isRunning { self.session.startRunning() }
                            guard self.session.isRunning else { throw ABAIImageCore.CoreError.unsupported("相機未啟動") }
                            self.wantRunning = true; self.recoverTries = 0
                        }
                        let selectedDevice = self.bestDevice(self.position)
                        var usingStandardLens = false
                        do {
                            try configureAndRun(selectedDevice)
                        } catch {
                            self.reportCameraStart("preferred-lens-failed", detail: error.localizedDescription)
                            guard gen == self.currentGeneration(),
                                  let wide = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: self.position),
                                  wide.uniqueID != selectedDevice?.uniqueID else { throw error }
                            if self.session.isRunning { self.session.stopRunning() }
                            try configureAndRun(wide)
                            usingStandardLens = true
                        }
                        guard gen == self.currentGeneration() else { call.reject("superseded"); return }
                        self.reportCameraStart(usingStandardLens ? "ready-standard-lens" : "ready")
                        self.prepareShots()
                        /* 後鏡頭：真的閃光燈；前鏡頭：螢幕補光（跟內建相機一樣把整個螢幕打亮） */
                        let ledFlash = self.photoOutput.supportedFlashModes.contains(.on)
                        /* 介面倍率的範圍（1＝主鏡頭）：0.5 以下＝有超廣角；最大到多少倍 */
                        let base = self.device.map { Self.mainLens($0) } ?? 1
                        let minUI = Double((self.device?.minAvailableVideoZoomFactor ?? 1) / base)
                        let maxUI = Double((self.device?.maxAvailableVideoZoomFactor ?? 1) / base)
                        call.resolve(["proRAW": self.photoOutput.isAppleProRAWEnabled, "turns": self.turns,
                                      "minZoom": minUI, "maxZoom": maxUI,
                                      "raw": self.rawFormat() != nil,
                                      "maxWidth": self.maxDimensions.width, "maxHeight": self.maxDimensions.height,
                                      "flash": ledFlash || self.position == .front,
                                      "screenFlash": !ledFlash && self.position == .front])
                    } catch {
                        self.reportCameraStart("start-failed", detail: error.localizedDescription)
                        call.reject(error.localizedDescription, "camera_start_failed")
                    }
                }
            }
        }
    }

    /// 相簿、RAW 沖洗蓋在相機上面時，把觀景窗整個藏起來：網頁哪裡挖空都不會透出相機畫面。
    /// 相機本身繼續開著（回到相機時不用重新啟動）
    private var previewHidden = false
    @objc func setPreviewHidden(_ call: CAPPluginCall) {
        let hidden = call.getBool("hidden") ?? false
        DispatchQueue.main.async {
            self.previewHidden = hidden
            self.view?.isHidden = hidden
            call.resolve()
        }
    }

    /// 相簿完全蓋住相機時暫停鏡頭（省電、不發熱、隱私指示燈熄掉）；回到相機時恢復。
    /// 只停「拍攝工作階段」：觀景窗、設定、濾鏡都留著，恢復時不用重新設定，幾格內就有畫面。
    /// 這段期間相機被關掉（stop）或重開（start）都以那邊為準：恢復只在同一次開啟的相機上做
    private var pausedGeneration: Int? = nil
    @objc func setSessionPaused(_ call: CAPPluginCall) {
        let paused = call.getBool("paused") ?? false
        let gen = currentGeneration()
        sessionQueue.async {
            if paused {
                if self.session.isRunning { self.waitForShots(); self.wantRunning = false; self.session.stopRunning(); self.pausedGeneration = gen }
            } else if self.pausedGeneration == gen, gen == self.currentGeneration() {
                self.pausedGeneration = nil
                self.wantRunning = true; self.recoverTries = 0
                if !self.session.isRunning { self.session.startRunning() }
            }
            call.resolve(["running": self.session.isRunning])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        let stopGeneration = nextGeneration()
        sessionQueue.async {
            guard stopGeneration == self.currentGeneration() else { call.resolve(); return }
            self.wantRunning = false
            /* 畫面先收掉，鏡頭等還在路上的那張拍完才關（拍完馬上離開相機，那張不能不見） */
            DispatchQueue.main.async {
                guard stopGeneration == self.currentGeneration() else { call.resolve(); return }
                self.view?.removeFromSuperview(); self.view = nil
                self.stopMotion()
                /* 離開相機就不再定位（以前開過「位置」之後，整個 App 開著的期間都在定位、耗電） */
                if self.locationOn { self.locationManager.stopUpdatingLocation() }
                if let i = self.interaction, let web = self.bridge?.webView { web.removeInteraction(i) }
                self.interaction = nil
                if let web = self.bridge?.webView { NativePreviewPlugin.setWebTransparent(web, false) }
                self.sessionQueue.async {
                    defer { call.resolve() }
                    guard stopGeneration == self.currentGeneration() else { return }
                    self.waitForShots()
                    guard stopGeneration == self.currentGeneration() else { return }   // 等的時候相機又開了：不要把它關掉
                    if self.session.isRunning { self.session.stopRunning() }
                }
            }
        }
    }

    @objc func setRect(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let web = self.bridge?.webView { self.place(call, web: web) }
            call.resolve()
        }
    }

    private func place(_ call: CAPPluginCall, web: WKWebView) {
        guard let v = view, let x = call.getDouble("x"), let y = call.getDouble("y"),
              let w = call.getDouble("w"), let h = call.getDouble("h") else { return }
        v.frame = CGRect(x: web.frame.minX + x, y: web.frame.minY + y, width: w, height: h)
        /* 跟網頁的觀景窗外框一樣的圓角 */
        let r = CGFloat(call.getDouble("radius") ?? 0)
        v.layer.cornerRadius = r
        v.layer.cornerCurve = .continuous
        v.layer.masksToBounds = r > 0
    }

    private var maxDimensions: CMVideoDimensions {
        if #available(iOS 16.0, *) { return photoOutput.maxPhotoDimensions }
        return CMVideoDimensions(width: 0, height: 0)
    }

    private func bestDevice(_ pos: AVCaptureDevice.Position) -> AVCaptureDevice? {
        let types: [AVCaptureDevice.DeviceType] = pos == .back
            ? [.builtInTripleCamera, .builtInDualWideCamera, .builtInDualCamera, .builtInWideAngleCamera]
            : [.builtInTrueDepthCamera, .builtInWideAngleCamera]
        return AVCaptureDevice.DiscoverySession(deviceTypes: types, mediaType: .video, position: pos).devices.first
    }

    private var startZoom: CGFloat = 1
    /// 使用者開著 RAW 開關：見 applyRawMode
    private var rawMode = false
    /* 觀景窗至少每秒 30 格：光線暗時系統預設會把每一格曝光拉長、觀景窗掉到每秒 15 格（實機量到 15fps），看起來一頓一頓。
       專業相機 App 都把觀景窗鎖在 30 格：暗的時候靠提高感光度補亮（觀景窗雜訊多一點）。
       只影響觀景窗的影格；拍照另外用照片輸出自己的曝光與多張合成，成品的亮度、雜訊不受影響 */
    private func lockViewfinderFrameRate(_ dev: AVCaptureDevice) {
        let target = CMTime(value: 1, timescale: 30)
        let ok = dev.activeFormat.videoSupportedFrameRateRanges.contains { $0.maxFrameRate >= 30 && $0.minFrameRate <= 30 }
        guard ok, (try? dev.lockForConfiguration()) != nil else { return }
        dev.activeVideoMaxFrameDuration = target   // 每一格最長 1/30 秒＝至少 30 格
        dev.unlockForConfiguration()
    }

    /* RAW：跟原相機一樣每一張都完整多張合成。會為了速度自動降低合成品質的只有「快速拍攝優先」（蘋果標頭檔
       AVCapturePhotoOutput.h 寫明），開 RAW 時關掉它；「回應式拍攝」只是讓下一張不用等上一張處理完、品質不變，一直開著
       （12/22 以前兩個一起關，RAW 連拍時每一張都要等上一張整個處理完才能再按） */
    private var rawActive: Bool { rawMode && photoOutput.isAppleProRAWEnabled }
    private func applyRawMode() {
        if #available(iOS 17.0, *) {
            /* 「快速拍攝優先」要在「回應式拍攝」開著時才能動：先開回應式（順序錯了系統會丟例外） */
            if photoOutput.isResponsiveCaptureSupported { photoOutput.isResponsiveCaptureEnabled = true }
            if photoOutput.isFastCapturePrioritizationSupported { photoOutput.isFastCapturePrioritizationEnabled = !rawActive }
        }
    }
    /// setRawMode({ on })：RAW 開關切換時呼叫
    @objc func setRawMode(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        sessionQueue.async {
            let was = self.rawActive
            self.rawMode = on
            /* 實際上沒有變（例如這顆鏡頭本來就不支援 RAW）就不要重新設定相機：每設定一次觀景窗都會頓一下 */
            if self.configured, self.rawActive != was {
                self.session.beginConfiguration()
                self.applyRawMode()
                self.session.commitConfiguration()
                self.prepareShots()
            }
            call.resolve()
        }
    }

    private func configure(overrideDevice: AVCaptureDevice? = nil) throws {
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        session.sessionPreset = .photo
        for input in session.inputs { session.removeInput(input) }
        guard let dev = overrideDevice ?? bestDevice(position) else { throw ABAIImageCore.CoreError.unsupported("相機") }
        /* 換鏡頭：上一顆鏡頭預先備好的拍照資源先還掉（前鏡頭沒有 RAW，留著不適用） */
        if configured, device?.uniqueID != dev.uniqueID { photoOutput.setPreparedPhotoSettingsArray([], completionHandler: nil) }
        let input = try AVCaptureDeviceInput(device: dev)
        guard session.canAddInput(input) else { throw ABAIImageCore.CoreError.unsupported("相機輸入") }
        session.addInput(input)
        device = dev
        /* 虛擬鏡頭預設倍率 1 是超廣角；一打開要停在主鏡頭（介面上的 1x）。
           從編輯回來重開相機：停在介面上原本的倍率（以前按鈕亮著 2×，鏡頭其實回到 1×，拍出來是 1× 的） */
        if (try? dev.lockForConfiguration()) != nil {
            dev.videoZoomFactor = max(dev.minAvailableVideoZoomFactor, min(dev.maxAvailableVideoZoomFactor, Self.mainLens(dev) * startZoom))
            dev.unlockForConfiguration()
        }

        if !configured {
            guard session.canAddOutput(photoOutput), session.canAddOutput(videoOutput) else { throw ABAIImageCore.CoreError.unsupported("相機輸出") }
            session.addOutput(photoOutput)
            videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
            videoOutput.alwaysDiscardsLateVideoFrames = true
            videoOutput.setSampleBufferDelegate(self, queue: videoQueue)
            session.addOutput(videoOutput)
            configured = true
        }

        /* 最大解析度：這顆鏡頭目前格式支援的最大尺寸（4800 萬像素的機型就是 48MP） */
        if #available(iOS 16.0, *) {
            let dims = dev.activeFormat.supportedMaxPhotoDimensions
            /* 最多約 2400 萬像素：4800 萬像素的照片在原生端套濾鏡、特效時要好幾百 MB，
               系統會直接把 App 收掉（拍照時重啟就是這個原因）。2400 萬像素已經是內建相機的預設解析度 */
            let cap = 24_500_000
            let fit = dims.filter { Int($0.width) * Int($0.height) <= cap }
            if let best = (fit.isEmpty ? dims : fit).max(by: { Int($0.width) * Int($0.height) < Int($1.width) * Int($1.height) }) {
                photoOutput.maxPhotoDimensions = best
            }
        }
        photoOutput.maxPhotoQualityPrioritization = .quality
        photoOutput.isAppleProRAWEnabled = proRAW && photoOutput.isAppleProRAWSupported
        if #available(iOS 17.0, *) {
            if photoOutput.isZeroShutterLagSupported { photoOutput.isZeroShutterLagEnabled = true }
            applyRawMode()
        }

        for conn in [videoOutput.connection(with: .video), photoOutput.connection(with: .video)].compactMap({ $0 }) {
            if #available(iOS 17.0, *) {
                if conn.isVideoRotationAngleSupported(90) { conn.videoRotationAngle = 90 }
            } else if conn.isVideoOrientationSupported {
                conn.videoOrientation = .portrait
            }
        }
        if let c = videoOutput.connection(with: .video), c.isVideoMirroringSupported {
            c.automaticallyAdjustsVideoMirroring = false
            c.isVideoMirrored = position == .front
        }
        /* 拍出來的照片不鏡像（跟 iPhone 原相機預設「前置鏡頭鏡像」關閉一樣：觀景窗像照鏡子，成品是別人看到的樣子）。
           照片輸出的連線預設會自動跟著前鏡頭鏡像，要明確關掉；RAW 本來就不鏡像，兩者一致 */
        if let c = photoOutput.connection(with: .video), c.isVideoMirroringSupported {
            c.automaticallyAdjustsVideoMirroring = false
            c.isVideoMirrored = false
        }
        installSystemControls(dev)
        followScene(dev)
        watchPressure(dev)
    }

    // MARK: 對焦測光跟著場景、中斷後自己恢復、過熱保護（iPhone 原相機、蘋果範例 AVCam 都是這樣做）

    /// 整張畫面連續對焦、連續測光：剛開相機、或點過對焦之後手機已經拿去拍別的東西
    private func followScene(_ d: AVCaptureDevice) {
        guard (try? d.lockForConfiguration()) != nil else { return }
        defer { d.unlockForConfiguration() }
        let mid = CGPoint(x: 0.5, y: 0.5)
        /* 每一項都先確認這顆鏡頭支援，不支援的設定會讓系統丟例外 */
        if d.isFocusModeSupported(.continuousAutoFocus) {
            if d.isFocusPointOfInterestSupported { d.focusPointOfInterest = mid }
            d.focusMode = .continuousAutoFocus
        }
        if d.isExposureModeSupported(.continuousAutoExposure) {
            if d.isExposurePointOfInterestSupported { d.exposurePointOfInterest = mid }
            d.exposureMode = .continuousAutoExposure
        }
        d.isSubjectAreaChangeMonitoringEnabled = false
    }

    private var watching = false
    /// 相機該開著嗎（開成功＝要；暫停、關掉＝不要）。只在 sessionQueue 上改
    private var wantRunning = false
    private var recoverTries = 0
    private func watchSession() {
        guard !watching else { return }
        watching = true
        let nc = NotificationCenter.default
        /* 點過對焦之後，手機移去拍別的東西（畫面大幅改變）：回到連續對焦、連續測光。
           12/22 以前點一下就一直鎖在那個距離和亮度，之後拍的都可能沒對到焦、過亮或過暗 */
        nc.addObserver(forName: AVCaptureDevice.subjectAreaDidChangeNotification, object: nil, queue: nil) { [weak self] n in
            let id = (n.object as? AVCaptureDevice)?.uniqueID
            self?.sessionQueue.async {
                guard let self = self, let d = self.device, id == nil || id == d.uniqueID else { return }
                guard d.isSubjectAreaChangeMonitoringEnabled else { return }   // 長按鎖定中：晚到的通知也不能把鎖打開
                self.followScene(d)
            }
        }
        /* 系統的媒體服務重啟、鏡頭出錯：觀景窗會整個停住，要自己重新開 */
        nc.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: nil) { [weak self] n in
            let e = n.userInfo?[AVCaptureSessionErrorKey] as? NSError
            self?.reviveSession("error \(e?.code ?? 0)")
        }
        nc.addObserver(forName: AVCaptureSession.wasInterruptedNotification, object: session, queue: nil) { [weak self] n in
            let r = (n.userInfo?[AVCaptureSessionInterruptionReasonKey] as? NSNumber)?.intValue ?? 0
            self?.notifyListeners("state", data: ["state": "interrupted", "reason": Self.interruption(r)])
        }
        nc.addObserver(forName: AVCaptureSession.interruptionEndedNotification, object: session, queue: nil) { [weak self] _ in self?.reviveSession("interruption ended") }
        nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { [weak self] _ in self?.reviveSession("active") }
    }
    private static func interruption(_ r: Int) -> String {
        switch AVCaptureSession.InterruptionReason(rawValue: r) {
        case .videoDeviceNotAvailableInBackground: return "background"
        case .videoDeviceInUseByAnotherClient, .audioDeviceInUseByAnotherClient: return "in-use"
        case .videoDeviceNotAvailableWithMultipleForegroundApps: return "split-view"
        case .videoDeviceNotAvailableDueToSystemPressure: return "hot"
        default: return "other"
        }
    }
    /// 該開著卻停了：重新開。連續失敗就隔久一點再試，四次都不行才告訴網頁（不會無止盡地重試）
    private func reviveSession(_ why: String) {
        sessionQueue.async {
            guard self.wantRunning else { return }
            if !self.session.isRunning { self.session.startRunning() }
            if self.session.isRunning {
                self.recoverTries = 0
                self.notifyListeners("state", data: ["state": "running", "reason": why]); return
            }
            if self.session.isInterrupted { return }   // 鏡頭還在別的 App 手上：結束時系統會再通知一次
            self.recoverTries += 1
            StabilityPlugin.write("相機：停住了（\(why)），第 \(self.recoverTries) 次重新開沒成功")
            guard self.recoverTries < 4 else { self.notifyListeners("state", data: ["state": "stopped", "reason": why]); return }
            self.sessionQueue.asyncAfter(deadline: .now() + 0.4 * Double(self.recoverTries)) { self.reviveSession(why) }
        }
    }

    /* 手機很燙時系統會直接把相機關掉。蘋果範例的做法：先把觀景窗降到每秒 15～20 格（拍出來的照片不受影響），涼下來再恢復 */
    private var pressure: NSKeyValueObservation?
    private var cooled = false
    private func watchPressure(_ d: AVCaptureDevice) {
        cooled = false   // 剛接上的鏡頭，格數是預設的
        pressure = d.observe(\.systemPressureState, options: [.initial, .new]) { [weak self] dev, _ in
            let level = dev.systemPressureState.level
            self?.sessionQueue.async { self?.coolDown(dev, level == .serious || level == .critical || level == .shutdown) }
        }
    }
    private func coolDown(_ d: AVCaptureDevice, _ hot: Bool) {
        guard hot != cooled, d.uniqueID == device?.uniqueID else { return }
        if hot {
            guard d.activeFormat.videoSupportedFrameRateRanges.contains(where: { $0.minFrameRate <= 15 && $0.maxFrameRate >= 20 }),
                  (try? d.lockForConfiguration()) != nil else { return }
            cooled = true
            /* 先放寬「一格最長多久」、再拉長「一格最短多久」：最短不能比最長還長 */
            d.activeVideoMaxFrameDuration = CMTime(value: 1, timescale: 15)
            d.activeVideoMinFrameDuration = CMTime(value: 1, timescale: 20)
            d.unlockForConfiguration()
            StabilityPlugin.write("相機：手機太燙，觀景窗先降到每秒 20 格")
        } else {
            cooled = false
            if (try? d.lockForConfiguration()) != nil { d.activeVideoMinFrameDuration = .invalid; d.unlockForConfiguration() }   // .invalid＝回到預設
            lockViewfinderFrameRate(d)
        }
    }

    /* 現在按快門能不能馬上拍（蘋果建議的做法）：不能的時候網頁把快門鍵變暗，不收按下去卻晚一秒才拍的那種照片。
       iOS 17 起由系統判斷；舊系統一次只能拍一張 */
    private var readiness: AnyObject?
    /* 12/23 實機連拍：系統說「可以再拍」，但我們同時最多只處理 maxShots 張（顧記憶體），第 4 下按下去沒有反應。
       → 快門鍵亮不亮要兩個條件都成立：系統可以、而且我們還有空位。滿了立刻變暗，一有空位馬上亮回來 */
    private var systemReady = true
    private func tellReady() { notifyListeners("ready", data: ["ready": systemReady && hasRoom]) }
    private func watchReadiness() {
        if #available(iOS 17.0, *), readiness == nil {
            readiness = ReadinessWatch(photoOutput) { [weak self] ok in self?.systemReady = ok; self?.tellReady() }
        }
    }

    // MARK: 觀景窗

    public func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard let pb = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        statFrames += 1   // 量測（專業測試）：只在 videoQueue 上改
        noteGap(sampleBuffer)
        if previewFrozen { return }   // 小框構圖拍照的那一下（見 capture）
        let img = CIImage(cvPixelBuffer: pb)
        let t = CACurrentMediaTime()
        DispatchQueue.main.async {
            // 鏡頭給畫面 → 主執行緒換上觀景窗的延遲（主執行緒被卡住時會變大＝觀景窗會頓）
            let lag = CACurrentMediaTime() - t
            self.statLagSum += lag; self.statLagN += 1; if lag > self.statLagMax { self.statLagMax = lag }
            if lag > 0.05 { self.statLagSlow += 1 }
            self.view?.source = img
        }
    }

    /// 鏡頭來不及處理而丟掉的畫面（觀景窗掉格）
    public func captureOutput(_ output: AVCaptureOutput, didDrop sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        statDropped += 1
        #if DEBUG
        let why = CMGetAttachment(sampleBuffer, key: kCMSampleBufferAttachmentKey_DroppedFrameReason, attachmentModeOut: nil) as? String ?? "?"
        statWhy[why, default: 0] += 1
        #endif
        noteGap(sampleBuffer)
    }
    /// 專業測試用：鏡頭自己標的時間有沒有斷（斷了＝系統那段時間根本沒給畫面，不是我們來不及）。[離上次按快門幾毫秒, 斷了幾毫秒]
    private func noteGap(_ b: CMSampleBuffer) {
        #if DEBUG
        let p = CMSampleBufferGetPresentationTimeStamp(b).seconds
        if statLastPTS > 0, p - statLastPTS > 0.05, statGaps.count < 60 { statGaps.append([((CACurrentMediaTime() - statShotAt) * 1000).rounded(), ((p - statLastPTS) * 1000).rounded()]) }
        statLastPTS = p
        #endif
    }
    private var statLastPTS = 0.0, statGaps: [[Double]] = [], statWhy: [String: Int] = [:]   // videoQueue 上改
    private var statShotAt = 0.0   // 專業測試用：上一張交給系統的時刻

    // MARK: 量測（專業測試用，不影響畫面）
    private var statFrames = 0, statDropped = 0            // videoQueue 上改
    private var statLagSum = 0.0, statLagMax = 0.0, statLagN = 0, statLagSlow = 0   // 主執行緒上改
    private var statSince = CACurrentMediaTime()

    /// 從上次呼叫到現在：鏡頭給了幾格、丟了幾格、換上觀景窗的平均／最大延遲、超過 50ms 的次數；讀完歸零
    @objc func stats(_ call: CAPPluginCall) {
        videoQueue.async {
            let frames = self.statFrames, dropped = self.statDropped
            let gaps = self.statGaps, why = self.statWhy
            self.statFrames = 0; self.statDropped = 0; self.statGaps = []; self.statWhy = [:]; self.statLastPTS = 0
            DispatchQueue.main.async {
                let now = CACurrentMediaTime(), sec = max(0.001, now - self.statSince)
                call.resolve(["seconds": sec, "frames": frames, "dropped": dropped, "fps": Double(frames) / sec,
                              "lagAvgMs": self.statLagN > 0 ? self.statLagSum / Double(self.statLagN) * 1000 : 0,
                              "lagMaxMs": self.statLagMax * 1000, "lagSlow": self.statLagSlow, "gaps": gaps, "why": why,
                              "running": self.session.isRunning])
                self.statSince = now; self.statLagSum = 0; self.statLagMax = 0; self.statLagN = 0; self.statLagSlow = 0
            }
        }
    }

    /// 專業測試用（正式版沒有）：看對焦、變焦、連拍設定；event 假裝發生：scene＝畫面大幅改變、stall＝相機突然停住
    @objc func rehearse(_ call: CAPPluginCall) {
        #if DEBUG
        let event = call.getString("event") ?? ""
        sessionQueue.async {
            if event == "stall" {
                if self.session.isRunning { self.session.stopRunning() }
                NotificationCenter.default.post(name: AVCaptureSession.runtimeErrorNotification, object: self.session)
            } else if event == "scene", let d = self.device {
                NotificationCenter.default.post(name: AVCaptureDevice.subjectAreaDidChangeNotification, object: d)
            }
            /* 上面兩件事都是排進同一個佇列處理的：再排一次，回的就是處理完的狀態 */
            self.sessionQueue.async {
                var o: [String: Any] = ["running": self.session.isRunning, "exposing": self.shotCount, "cooled": self.cooled, "raw": self.rawActive]
                if let d = self.device {
                    o["focus"] = d.focusMode.rawValue; o["exposure"] = d.exposureMode.rawValue   // 1＝對一次就鎖住、2＝連續
                    o["watching"] = d.isSubjectAreaChangeMonitoringEnabled
                    o["zoom"] = Double(d.videoZoomFactor / Self.mainLens(d)); o["gliding"] = d.isRampingVideoZoom
                    o["fps"] = 1 / max(0.001, CMTimeGetSeconds(d.activeVideoMaxFrameDuration))
                }
                o["buffer"] = (self.videoOutput.videoSettings?[kCVPixelBufferWidthKey as String] as? NSNumber)?.intValue ?? 0
                if #available(iOS 27.0, *) {
                    /* 橫拿的旋轉角度：跟系統給的標準答案比（手機不用真的轉過去） */
                    var angles: [[String: Any]] = []
                    for pos in [AVCaptureDevice.Position.back, .front] {
                        guard let d = self.bestDevice(pos) else { continue }
                        let c = AVCaptureDevice.RotationCoordinator(device: d, previewLayer: nil)
                        for (t, way) in [(0, AVCaptureVideoOrientation.portrait), (1, .landscapeRight), (3, .landscapeLeft)] {
                            angles.append(["front": pos == .front, "turns": t, "ours": Double(Self.captureAngle(t, front: pos == .front)),
                                           "apple": Double(c.videoRotationAngleRelative(toDeviceOrientation: way))])
                        }
                    }
                    o["angles"] = angles
                }
                if #available(iOS 17.0, *) {
                    o["zsl"] = self.photoOutput.isZeroShutterLagEnabled; o["responsive"] = self.photoOutput.isResponsiveCaptureEnabled
                    o["fast"] = self.photoOutput.isFastCapturePrioritizationEnabled; o["readiness"] = self.photoOutput.captureReadiness.rawValue
                }
                call.resolve(o)
            }
        }
        #else
        call.reject("這個版本沒有")
        #endif
    }

    // MARK: 日期戳記

    /// date：日期字（null／空字串＝不印）；zoom：小框構圖的倍率。跟拍出來的照片同一個位置、同樣大小
    @objc func setDate(_ call: CAPPluginCall) {
        let date = call.getString("date").flatMap { $0.isEmpty ? nil : $0 }
        let zoom = CGFloat(max(1, call.getDouble("zoom") ?? 1))
        DispatchQueue.main.async {
            self.view?.dateText = date; self.view?.dateZoom = zoom; self.view?.dateTurns = self.turns
            call.resolve()
        }
    }

    // MARK: 手機方向（介面鎖在直的，用重力感應判斷手機實際怎麼拿）

    private let motion = CMMotionManager()
    /// 0＝直拿、1＝頂端朝左（逆時針轉了 90°）、3＝頂端朝右。倒過來拿不算（跟內建相機一樣）
    private var turns = 0

    /// 水平儀開著沒（開著才把傾斜角度送給網頁）
    private var levelOn = false
    private var lastLevelSent = 0.0

    /* 用 CMDeviceMotion 的重力向量（比原始加速度乾淨，手晃的時候不抖）：判斷手機怎麼拿、水平儀的角度 */
    private func startMotion() {
        guard !motion.isDeviceMotionActive, !motion.isAccelerometerActive else { return }
        if motion.isDeviceMotionAvailable {
            motion.deviceMotionUpdateInterval = 1.0 / 30
            motion.startDeviceMotionUpdates(to: .main) { [weak self] data, _ in
                guard let self = self, let g = data?.gravity else { return }
                self.handleGravity(x: g.x, y: g.y, z: g.z)
            }
        } else if motion.isAccelerometerAvailable {
            motion.accelerometerUpdateInterval = 0.1
            motion.startAccelerometerUpdates(to: .main) { [weak self] data, _ in
                guard let self = self, let a = data?.acceleration else { return }
                self.handleGravity(x: a.x, y: a.y, z: a.z)
            }
        }
    }

    private func handleGravity(x: Double, y: Double, z: Double) {
        /* 手機方向：平放在桌上時不判斷（重力幾乎都在 z）；兩軸要差夠多才換，在 45° 附近不會一直跳來跳去 */
        if abs(z) <= 0.85 {
            var t = turns
            if y < -0.55 && abs(y) > abs(x) + 0.2 { t = 0 }
            else if abs(x) > 0.55 && abs(x) > abs(y) + 0.2 { t = x < 0 ? 1 : 3 }
            if t != turns {
                turns = t
                view?.dateTurns = t
                notifyListeners("orientation", data: ["turns": t])
            }
        }
        /* 水平儀：畫面（直拿時）的傾斜角度，度。0＝跟地平線平行；平放時沒有意義 → 不送 */
        if levelOn {
            let now = CFAbsoluteTimeGetCurrent()
            if now - lastLevelSent >= 1.0 / 30 {
                lastLevelSent = now
                let flat = abs(z) > 0.9
                let roll = atan2(x, -y) * 180 / .pi
                notifyListeners("level", data: ["roll": roll, "flat": flat])
            }
        }
    }

    private func stopMotion() {
        if motion.isDeviceMotionActive { motion.stopDeviceMotionUpdates() }
        if motion.isAccelerometerActive { motion.stopAccelerometerUpdates() }
    }

    /// 水平儀開關：on＝開始送傾斜角度（事件 level { roll, flat }）
    @objc func setLevel(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async { self.levelOn = on; call.resolve() }
    }

    // MARK: 位置（拍照時把地點記在照片裡）

    private lazy var locationManager: CLLocationManager = {
        let m = CLLocationManager()
        m.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        m.delegate = self
        return m
    }()
    private var lastLocation: CLLocation?
    private var locationOn = false

    @objc func setLocation(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.locationOn = on
            if on {
                if self.locationManager.authorizationStatus == .notDetermined { self.locationManager.requestWhenInUseAuthorization() }
                self.locationManager.startUpdatingLocation()
            } else {
                self.locationManager.stopUpdatingLocation()
                self.lastLocation = nil
            }
            call.resolve(["authorized": self.locationManager.authorizationStatus == .authorizedWhenInUse || self.locationManager.authorizationStatus == .authorizedAlways,
                          "denied": self.locationManager.authorizationStatus == .denied || self.locationManager.authorizationStatus == .restricted])
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        if let l = locations.last, l.horizontalAccuracy >= 0 { lastLocation = l }
    }
    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if locationOn, manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways { manager.startUpdatingLocation() }
    }

    /// 拍照那一刻的位置（給網頁轉交 NativeImage.render 寫進照片的 GPS）
    private func locationPayload() -> [String: Any]? {
        guard locationOn, let l = lastLocation, abs(l.timestamp.timeIntervalSinceNow) < 120 else { return nil }
        return ["lat": l.coordinate.latitude, "lon": l.coordinate.longitude, "alt": l.altitude,
                "time": l.timestamp.timeIntervalSince1970, "accuracy": l.horizontalAccuracy]
    }

    // MARK: 設定選單（原生的玻璃面板：iOS 26 起是液態玻璃＋原生開關、分段按鈕）

    private weak var settingsPanel: ABAISettingsPanel?

    /// anchor：網頁那顆按鈕的位置；bounds：觀景窗的範圍（面板貼在它的右上角裡面）（CSS px）
    /// items：[{ id, type: 'toggle'|'choice', title, symbol, value, options? }]。改了就送 menu { id, value }，關掉送 menuClosed
    @objc func showMenu(_ call: CAPPluginCall) {
        let items = (call.getArray("items") ?? []).compactMap { $0 as? [String: Any] }
        func rect(_ o: JSObject?) -> CGRect {
            CGRect(x: (o?["x"] as? NSNumber)?.doubleValue ?? 0, y: (o?["y"] as? NSNumber)?.doubleValue ?? 0,
                   width: (o?["w"] as? NSNumber)?.doubleValue ?? 1, height: (o?["h"] as? NSNumber)?.doubleValue ?? 1)
        }
        let anchor = rect(call.getObject("anchor"))
        let bounds = call.getObject("bounds") != nil ? rect(call.getObject("bounds")) : .infinite
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有畫面"); return }
            if let open = self.settingsPanel { open.dismiss(); call.resolve(); return }   // 再按一次＝收起來
            let p = ABAISettingsPanel(frame: web.frame, items: items, anchor: anchor, bounds: bounds.isInfinite ? web.bounds : bounds)
            p.onChange = { [weak self] id, value in self?.notifyListeners("menu", data: ["id": id, "value": value]) }
            p.onClose = { [weak self] in self?.notifyListeners("menuClosed", data: [:]) }
            parent.insertSubview(p, aboveSubview: web)
            self.settingsPanel = p
            p.present()
            call.resolve()
        }
    }

    /// 感光元件的畫面要順時針轉幾度才是正的。直拿兩個鏡頭都是 90；橫拿時前後相反 ——
    /// 前鏡頭朝著人看，手機往左轉，在它看來是往右轉（12/22 以前兩個鏡頭用同一個角度，橫拿自拍會上下顛倒）
    static func captureAngle(_ t: Int, front: Bool) -> CGFloat { t == 0 ? 90 : (t == 1) != front ? 0 : 180 }

    /// 拍照的方向：橫拿拍出來就是橫的照片（照片檔本身擺正）
    private func applyCaptureRotation(_ t: Int) {
        guard let c = photoOutput.connection(with: .video) else { return }
        if #available(iOS 17.0, *) {
            let angle = Self.captureAngle(t, front: position == .front)
            if c.isVideoRotationAngleSupported(angle) { c.videoRotationAngle = angle }
        } else if c.isVideoOrientationSupported {
            c.videoOrientation = t == 1 ? .landscapeRight : t == 3 ? .landscapeLeft : .portrait
        }
    }

    /// 不要快門聲：系統要播快門音效之前把它丟掉。
    /// （日本、韓國等地區法規強制快門聲的機型，系統還是會播，這是硬體層級的，沒辦法關）
    /// 系統開始處理這一張了：可以送下一張
    public func photoOutput(_ output: AVCapturePhotoOutput, willBeginCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings) { setLaunching(resolvedSettings.uniqueID, false) }

    public func photoOutput(_ output: AVCapturePhotoOutput, willCapturePhotoFor resolvedSettings: AVCaptureResolvedPhotoSettings) {
        AudioServicesDisposeSystemSoundID(1108)
    }

    /// 觀景窗現在這一格 → { path }。離開相機的過場用（網頁拿它蓋住觀景窗，再整頁滑走）；
    /// max：長邊最多幾像素（按快門時先放到左下角的小圖，不用等沖洗）
    @objc func snapshot(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let v = self.view else { call.reject("相機沒開"); return }
            let side = min(max(v.bounds.width, v.bounds.height) * v.contentScaleFactor, call.getDouble("max").map { CGFloat($0) } ?? .infinity)
            /* 有帶 turns＝拍完先放的小圖：照成品的方向（橫拿轉正、自拍翻正）；沒帶＝離開相機的定格，跟畫面一模一樣 */
            let turns = call.getInt("turns"), zoom = CGFloat(call.getDouble("zoom") ?? 1), mirrored = turns != nil && self.position == .front
            DispatchQueue.global(qos: .userInteractive).async {
                if let url = v.snapshotFile(maxSide: max(64, side), zoom: zoom, turns: turns ?? 0, mirrored: mirrored) { call.resolve(["path": url.path]) }
                else { call.reject("沒有畫面") }
            }
        }
    }

    // MARK: 拍照

    /// 這一張的拍攝設定。預先準備（prepareShots）跟真的拍用同一套，系統才會留對的資源
    private func photoSettings(wantRaw: Bool, flash: String) -> AVCapturePhotoSettings {
        let hevc = photoOutput.availablePhotoCodecTypes.contains(.hevc)
        let processed: [String: Any] = [AVVideoCodecKey: hevc ? AVVideoCodecType.hevc : AVVideoCodecType.jpeg]
        let settings: AVCapturePhotoSettings
        /* 不銳化的成品：系統處理好的照片（HEIC／JPEG）一定經過相機晶片的銳化，而且沒有 API 可以關。
           所以只要這顆鏡頭能拍 ProRAW，就一律同時拍一張 RAW，成品改由 RAW 沖出來、銳化設成 0
           （降噪、Smart HDR 的多張合成、色調都照蘋果的預設）。使用者沒開 RAW 時，沖完就把 RAW 刪掉 */
        if let raw = rawFormat() {
            settings = AVCapturePhotoSettings(rawPixelFormatType: raw, processedFormat: processed)
        } else {
            settings = AVCapturePhotoSettings(format: processed)
        }
        if #available(iOS 16.0, *) { settings.maxPhotoDimensions = photoOutput.maxPhotoDimensions }
        /* RAW 檔裡內嵌一張「跟照片一樣大」的 JPEG 預覽（Apple WWDC21〈Capture and process ProRAW images〉的官方做法，
           原相機、專業相機 App 都這樣）：「照片」App 打開立刻清楚，不會灰一下、也不會一直顯示小縮圖。
           以前只指定格式、尺寸交給系統，給的是很小的一張，「照片」App 就一直拿它顯示（看起來很糊、像不同張）。
           尺寸用這一次拍照實際的照片尺寸（相機自己回報支援的），拿不到就不內嵌（照片 App 自己沖，最多先灰一下） */
        if wantRaw, settings.rawPhotoPixelFormatType != 0, let codec = settings.availableRawEmbeddedThumbnailPhotoCodecTypes.first {
            var w = 0, h = 0
            if #available(iOS 16.0, *) { w = Int(settings.maxPhotoDimensions.width); h = Int(settings.maxPhotoDimensions.height) }
            if w <= 0 || h <= 0, let d = device {
                let hr = d.activeFormat.highResolutionStillImageDimensions
                w = Int(hr.width); h = Int(hr.height)
            }
            if w > 0 && h > 0 {
                settings.rawEmbeddedThumbnailPhotoFormat = [AVVideoCodecKey: codec, AVVideoWidthKey: w, AVVideoHeightKey: h]
            }
        }
        /* RAW 跟原相機一樣用「品質優先」：ProRAW 會多張合成（Smart HDR／Deep Fusion），雜訊低、寬容度大很多。
           「平衡」合成得少，拉亮暗部、救亮部時就差很多（看起來像假的 RAW） */
        settings.photoQualityPrioritization = (wantRaw && rawFormat() != nil) ? .quality : .balanced
        switch flash {
        case "on": if photoOutput.supportedFlashModes.contains(.on) { settings.flashMode = .on }
        case "auto": if photoOutput.supportedFlashModes.contains(.auto) { settings.flashMode = .auto }
        default: settings.flashMode = .off
        }
        return settings
    }

    /// 相機一開好就請系統先把拍照要用的記憶體、多張合成備好：RAW 的資源不先備，第一張要等它現場配置，比後面幾張慢
    private func prepareShots() {
        photoOutput.setPreparedPhotoSettingsArray([photoSettings(wantRaw: rawMode, flash: "off")], completionHandler: nil)
    }

    @objc func capture(_ call: CAPPluginCall) {
        let flash = call.getString("flash") ?? "off", wantRaw = call.getBool("raw") ?? false
        /* 有給 plan：檔案直接寫進「待沖洗」（App 被關掉也還在），一落地就回網頁。名字只收英數和 - */
        let plan = call.getString("plan")
        let folder = plan == nil ? nil : (Self.folderName(call) ?? UUID().uuidString)
        /* 按下的這一刻就佔名額，滿了馬上讓快門變暗（不等相機那條線有空） */
        guard takeSlot() else { call.reject("上一張還在處理", "camera_busy"); return }
        tellReady()
        sessionQueue.async {
            /* 相機還沒開好（或剛關掉）就按快門：capturePhoto 會丟例外讓 App 閃退，先擋下來 */
            guard self.canShoot else { self.giveBack(); call.reject("相機還沒準備好", "camera_not_ready"); return }
            /* 開閃光燈也照樣拍 RAW（ProRAW 支援閃光燈；閃光燈模式會先確認這個設定支援才開） */
            let settings = self.photoSettings(wantRaw: wantRaw, flash: flash)
            /* 前鏡頭沒有閃光燈：螢幕整片打白、亮度拉滿，等一下下讓測光跟上，再拍 */
            let screenFlash = flash == "on" && settings.flashMode == .off && self.position == .front
            if screenFlash { self.waitForShots() }   // 前一張結束會把補光收掉，所以要等它先結束
            self.applyCaptureRotation(call.getInt("turns") ?? self.turns)
            let mine = Shot(call, keepRaw: wantRaw, folder: folder, plan: plan ?? "")
            if let l = self.locationPayload() { mine.captured["location"] = l }   // 只讀最後一筆位置（主執行緒寫、這裡讀，讀到上一筆也沒關係）
            let id = settings.uniqueID
            self.shotLock.lock(); self.asked -= 1; self.shots[id] = mine; self.shotLock.unlock()
            self.exposing.enter()
            DispatchQueue.main.async { mine.task = UIApplication.shared.beginBackgroundTask(withName: "abai-shot") { mine.endTask() } }
            if let f = folder {
                try? FileManager.default.createDirectory(at: Self.pendingDir.appendingPathComponent(f), withIntermediateDirectories: true)
                Self.writeJob(f, mine)
            }
            if #unavailable(iOS 17.0) { self.notifyListeners("ready", data: ["ready": false]) } else { self.tellReady() }
            /* 系統一直沒有回覆（極少見）：放掉這一格，不然換鏡頭、關相機都會卡著等它 */
            DispatchQueue.global().asyncAfter(deadline: .now() + 20) { [weak self] in
                guard let self = self, let stuck = self.close(id) else { return }
                StabilityPlugin.write("相機：這一張等了 20 秒，系統都沒有交出照片")
                self.deliver(stuck, error: ABAIImageCore.CoreError.unsupported("相機沒有回應"))
            }
            /* 小框構圖（線框）：不是拍完再從 1x 的照片裁一小塊（那樣解析度只剩幾分之一，照片和日期都會糊），
               而是拍的那一下讓鏡頭真的變焦到框的倍率 —— 到 3x 會自動換成長焦鏡頭，超過的部分系統用超解析變焦補。
               變焦那一瞬間觀景窗停在上一格，不會看到畫面跳；拍完再變回來 */
            guard self.waitTurn() else {
                if let lost = self.close(id) { StabilityPlugin.write("相機：等了 5 秒系統都不能拍下一張"); self.deliver(lost, error: ABAIImageCore.CoreError.unsupported("相機還沒準備好")) }
                return
            }
            if let want = call.getDouble("opticalZoom") { self.zoomForShot(mine, CGFloat(want)) }
            if screenFlash {
                let lit = DispatchSemaphore(value: 0)
                DispatchQueue.main.async { self.beginScreenFlash(); lit.signal() }
                _ = lit.wait(timeout: .now() + 1)
                Thread.sleep(forTimeInterval: 0.28)
            }
            /* 上面可能等過（補光、變焦），這段期間相機被系統中斷的話 capturePhoto 會丟例外，要再確認一次 */
            guard self.canShoot else {
                if let lost = self.close(id) { self.deliver(lost, error: ABAIImageCore.CoreError.unsupported("相機還沒準備好")) }
                return
            }
            self.setLaunching(id, true); self.statShotAt = CACurrentMediaTime()
            self.photoOutput.capturePhoto(with: settings, delegate: self)
        }
    }
    private static func folderName(_ call: CAPPluginCall) -> String? {
        let s = (call.getString("id") ?? "").filter { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
        return s.isEmpty ? nil : String(s.prefix(64))
    }
    private var canShoot: Bool {
        guard session.isRunning, let c = photoOutput.connection(with: .video) else { return false }
        return c.isEnabled && c.isActive
    }

    /// 小框構圖拍照時鏡頭暫時變焦：記著原本的倍率和是哪顆鏡頭；同時有好幾張在路上時，最後一張拍完才變回去。只在 sessionQueue 上用
    private var zoomBack: (device: AVCaptureDevice, factor: CGFloat)?
    private var zoomShots = 0
    /// 按倍率鈕正在滑過去的目的地：滑到一半拍小框，拍完要回到目的地，不是停在半路
    private var glideTo: CGFloat = 1
    private var previewFrozen = false
    private func zoomForShot(_ mine: Shot, _ want: CGFloat) {
        guard let d = device else { return }
        let base = Self.mainLens(d)
        let target = max(d.minAvailableVideoZoomFactor, min(d.maxAvailableVideoZoomFactor, want * base))
        let now = d.isRampingVideoZoom ? glideTo : d.videoZoomFactor
        let home = zoomBack?.factor ?? now
        guard target > home * 1.01, (try? d.lockForConfiguration()) != nil else { return }
        let moves = abs(d.videoZoomFactor - target) > target * 0.002
        if zoomBack == nil { zoomBack = (d, now) }
        previewFrozen = true
        if moves { d.videoZoomFactor = target }
        d.unlockForConfiguration()
        zoomShots += 1; mine.zoomed = true
        mine.captured["zoomApplied"] = Double(target / base)
        if moves { Thread.sleep(forTimeInterval: 0.4) }   // 等鏡頭切換、對焦測光跟上
    }
    private func zoomShotDone() {
        zoomShots = max(0, zoomShots - 1)
        guard zoomShots == 0, let back = zoomBack else { return }
        zoomBack = nil
        /* 只還給當時那顆鏡頭：拍完馬上翻轉的話，後鏡頭的倍率可能超出前鏡頭的範圍（系統會丟例外） */
        if back.device.uniqueID == device?.uniqueID, (try? back.device.lockForConfiguration()) != nil {
            back.device.videoZoomFactor = max(back.device.minAvailableVideoZoomFactor, min(back.device.maxAvailableVideoZoomFactor, back.factor))
            back.device.unlockForConfiguration()
        }
        /* 等鏡頭變回來、畫面穩了再放開觀景窗 */
        sessionQueue.asyncAfter(deadline: .now() + 0.35) { if self.zoomBack == nil { self.previewFrozen = false } }
    }
    /// 三鏡頭／雙廣角的虛擬鏡頭：倍率 1 是超廣角，主鏡頭（介面上的 1x）在第一個切換點
    private static func mainLens(_ d: AVCaptureDevice) -> CGFloat { d.virtualDeviceSwitchOverVideoZoomFactors.first.map { CGFloat(truncating: $0) } ?? 1 }

    /// 現在這顆鏡頭能拍的 ProRAW 格式（沒開 ProRAW、或這顆鏡頭不支援就回 nil）
    private func rawFormat() -> OSType? {
        guard photoOutput.isAppleProRAWEnabled else { return nil }
        return photoOutput.availableRawPhotoPixelFormatTypes.first(where: { AVCapturePhotoOutput.isAppleProRAWPixelFormat($0) })
    }

    private var flashView: UIView?
    private var savedBrightness: CGFloat?

    private func beginScreenFlash() {
        guard flashView == nil, let window = bridge?.webView?.window else { return }
        let v = UIView(frame: window.bounds)
        v.backgroundColor = UIColor(red: 1, green: 0.97, blue: 0.92, alpha: 1)   // 偏暖一點的白，膚色比較好看
        v.isUserInteractionEnabled = false
        window.addSubview(v)
        flashView = v
        savedBrightness = UIScreen.main.brightness
        UIScreen.main.brightness = 1
    }

    private func endScreenFlash() {
        DispatchQueue.main.async {
            guard let v = self.flashView else { return }
            self.flashView = nil
            if let b = self.savedBrightness { UIScreen.main.brightness = b }
            self.savedBrightness = nil
            UIView.animate(withDuration: 0.18, animations: { v.alpha = 0 }, completion: { _ in v.removeFromSuperview() })
        }
    }

    public func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        guard let mine = shot(photo.resolvedSettings.uniqueID) else { return }
        guard error == nil, let data = photo.fileDataRepresentation() else { if mine.trouble == nil { mine.trouble = error }; return }
        let isRaw = photo.isRawPhoto
        let ext = isRaw ? "dng" : (output.availablePhotoCodecTypes.contains(.hevc) ? "heic" : "jpg")
        let url = mine.folder.map { Self.pendingDir.appendingPathComponent($0).appendingPathComponent((isRaw ? "raw." : "photo.") + ext) } ?? ABAIImageCore.newFileURL(ext: ext)
        /* atomic：寫到一半被關掉，不會留下一個壞的檔案 */
        do { try data.write(to: url, options: .atomic) } catch { mine.trouble = error; return }
        /* 診斷（寫進穩定性紀錄）：這一張是哪個時間點的畫面、多大 —— 用來確認 RAW 跟成品是不是同一瞬間、RAW 有沒有比較小 */
        let t = CMTimeGetSeconds(photo.timestamp), r = photo.resolvedSettings
        mine.diag[isRaw ? "raw" : "processed"] = (t, isRaw ? "\(r.rawPhotoDimensions.width)×\(r.rawPhotoDimensions.height)" : "\(r.photoDimensions.width)×\(r.photoDimensions.height)")
        mine.captured[isRaw ? "rawPath" : "path"] = url.path
    }

    public func photoOutput(_ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings, error: Error?) {
        guard let mine = close(resolvedSettings.uniqueID) else { return }
        if let r = mine.diag["raw"], let p = mine.diag["processed"] {
            var zsl = "?"
            if #available(iOS 17.0, *) { zsl = output.isZeroShutterLagEnabled ? "開" : "關" }
            StabilityPlugin.write("拍照：成品 \(p.1)、RAW \(r.1)，兩張畫面相差 \(Int(((r.0 - p.0) * 1000).rounded())) 毫秒（正數＝RAW 比較晚），零延遲快門\(zsl)，鏡頭倍率 \(String(format: "%.2f", Double(self.device?.videoZoomFactor ?? 0)))")
        }
        deliver(mine, error: error)
    }

    /// 把這一張交回網頁。只要有拿到任何一個檔案就算拍到了（RAW 沒寫成、成品有拿到，照片就還在）
    private func deliver(_ mine: Shot, error: Error?) {
        defer { mine.endTask() }
        guard mine.captured["path"] != nil || mine.captured["rawPath"] != nil else {
            if let f = mine.folder { try? FileManager.default.removeItem(at: Self.pendingDir.appendingPathComponent(f)) }
            let full = ABAIImageCore.isDiskFull(mine.trouble)
            mine.call.reject(full ? "手機空間不足" : ((mine.trouble ?? error)?.localizedDescription ?? "相機沒有交出照片"), full ? "disk_full" : "capture_failed"); return
        }
        if let f = mine.folder {
            Self.writeJob(f, mine)
            if let o = Self.pending(f) { mine.call.resolve(o) } else { mine.call.reject("相機沒有交出照片", "capture_failed") }
            return
        }
        developQueue.async { mine.call.resolve(Self.finish(mine.captured, keepRaw: mine.keepRaw)) }
    }

    // MARK: 待沖洗：拍下來、還沒沖好的照片

    /* 一張一個資料夾：照片檔、RAW 檔、job.json（這張要怎麼沖：濾鏡、比例、日期…）。放在 Application Support：
       App 被系統關掉、手機重開機都還在，下次進相機接著做完。成品進了相機相簿、存進手機相簿之後才刪（shotDone） */
    private static let pendingDir: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        var dir = base.appendingPathComponent("abai-camera-pending", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var v = URLResourceValues(); v.isExcludedFromBackup = true   // 只是中途檔，不要備份到 iCloud
        try? dir.setResourceValues(v)
        return dir
    }()
    private static func writeJob(_ folder: String, _ mine: Shot) {
        var job: [String: Any] = ["plan": mine.plan, "keepRaw": mine.keepRaw, "at": mine.at]
        for k in ["zoomApplied", "location"] { if let v = mine.captured[k] { job[k] = v } }
        guard let d = try? JSONSerialization.data(withJSONObject: job) else { return }
        try? d.write(to: pendingDir.appendingPathComponent(folder).appendingPathComponent("job.json"), options: .atomic)
    }
    private static func job(_ folder: String) -> [String: Any]? {
        guard let d = try? Data(contentsOf: pendingDir.appendingPathComponent(folder).appendingPathComponent("job.json")) else { return nil }
        return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
    }
    /// 這個資料夾裡的照片（路徑每次現查：App 更新後整個資料夾會換位置）；沒有照片回 nil
    private static func pending(_ folder: String) -> [String: Any]? {
        guard let j = job(folder) else { return nil }
        let dir = pendingDir.appendingPathComponent(folder)
        func file(_ names: [String]) -> URL? { names.map { dir.appendingPathComponent($0) }.first { FileManager.default.fileExists(atPath: $0.path) } }
        let photo = file(["photo.heic", "photo.jpg"]), raw = file(["raw.dng"])
        guard let main = photo ?? raw else { return nil }
        var o: [String: Any] = ["id": folder, "path": main.path]
        for k in ["plan", "keepRaw", "zoomApplied", "location"] { if let v = j[k] { o[k] = v } }
        if let r = raw { o["rawPath"] = r.path }
        if let s = ABAIImageCore.pixelSize(of: main) { o["width"] = Int(s.width); o["height"] = Int(s.height) }
        return o
    }
    /// 還沒做完的照片，照拍的先後（正在曝光的不算）→ { shots }
    @objc func pendingShots(_ call: CAPPluginCall) {
        developQueue.async {
            var list: [(at: Double, shot: [String: Any])] = []
            for f in (try? FileManager.default.contentsOfDirectory(atPath: Self.pendingDir.path)) ?? [] where !self.isExposing(f) {
                if let o = Self.pending(f) { list.append(((Self.job(f)?["at"] as? NSNumber)?.doubleValue ?? 0, o)) }
                else { try? FileManager.default.removeItem(at: Self.pendingDir.appendingPathComponent(f)) }   // 按了但沒拍成的空資料夾
            }
            call.resolve(["shots": list.sorted { $0.at < $1.at }.map { $0.shot }])
        }
    }
    /// 這張做完了：原始檔可以刪
    @objc func shotDone(_ call: CAPPluginCall) {
        let f = Self.folderName(call)
        developQueue.async {
            if let f = f { try? FileManager.default.removeItem(at: Self.pendingDir.appendingPathComponent(f)) }
            call.resolve()
        }
    }

    /// develop({ path, rawPath })：從 RAW 沖不銳化的成品（約 1 秒），一次只沖一張 → { path, unsharpened }。
    /// 沖不出來就把系統處理好的那張（path）原樣交回；原始檔都不動。App 在背景不能用圖形處理器：回 background，網頁等回到前景再叫一次
    @objc func develop(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), FileManager.default.fileExists(atPath: path) else { call.reject("照片檔不在了", "gone"); return }
        let raw = call.getString("rawPath")
        developQueue.async {
            autoreleasepool {
                guard let mark = ABAIForeground.mark else { call.reject("App 在背景", "background"); return }
                var made: URL?
                if let r = raw, r != path {
                    let t0 = CACurrentMediaTime()
                    made = Self.developUnsharpened(raw: URL(fileURLWithPath: r), processed: URL(fileURLWithPath: path))
                    StabilityPlugin.write(made == nil ? "拍照：RAW 沖不出不銳化成品，改用系統處理好的那張" : "拍照：成品由 RAW 沖出（不銳化），\(Int((CACurrentMediaTime() - t0) * 1000))ms")
                }
                guard ABAIForeground.mark == mark else {
                    if let m = made { try? FileManager.default.removeItem(at: m) }
                    call.reject("App 切到背景", "background"); return
                }
                call.resolve(["path": made?.path ?? path, "unsharpened": made != nil])
            }
        }
    }

    /// 沒給 plan 的拍法（專業測試用）：沖好不銳化的成品、把用不到的檔案刪掉再回
    private static func finish(_ shot: [String: Any], keepRaw: Bool) -> [String: Any] {
        var result = shot
        autoreleasepool {
            if let rawPath = result["rawPath"] as? String, let procPath = result["path"] as? String {
                if let out = developUnsharpened(raw: URL(fileURLWithPath: rawPath), processed: URL(fileURLWithPath: procPath)) {
                    try? FileManager.default.removeItem(atPath: procPath)
                    result["path"] = out.path
                    result["unsharpened"] = true
                }
                if !keepRaw { try? FileManager.default.removeItem(atPath: rawPath); result["rawPath"] = nil }
            }
            if result["path"] == nil, let raw = result["rawPath"] { result["path"] = raw }
            if let p = result["path"] as? String, let s = ABAIImageCore.pixelSize(of: URL(fileURLWithPath: p)) { result["width"] = Int(s.width); result["height"] = Int(s.height) }
        }
        return result
    }

    /// 從 ProRAW 沖出「不銳化」的成品：銳化 0，其他（降噪、色調、多張合成、鏡頭校正）照蘋果預設；
    /// 一般亮度（SDR，不留 HDR 亮部、不寫增益圖）；尺寸、方向、拍攝資訊跟系統那張一樣。
    /// 任何一項對不上就回 nil，呼叫端改用系統處理好的那張
    static func developUnsharpened(raw: URL, processed: URL) -> URL? {
        guard let f = CIRAWFilter(imageURL: raw), let target = ABAIImageCore.pixelSize(of: processed),
              target.width > 0, target.height > 0 else { return nil }
        if f.isSharpnessSupported { f.sharpnessAmount = 0 }
        /* 12/5 使用者：不銳化之後「好糊」。糊的主因是系統預設的亮度降噪把細紋理抹平（以前靠銳化補回來）。
           亮度降噪減到預設的 35%，保留細微顆粒（接近 iPhone 7 那種有質感的細節）；色彩降噪照預設，避免暗處彩色雜點 */
        if f.isLuminanceNoiseReductionSupported { f.luminanceNoiseReductionAmount = f.luminanceNoiseReductionAmount * 0.35 }
        f.extendedDynamicRangeAmount = 0
        let native = f.nativeSize
        let longNative = max(native.width, native.height), longTarget = max(target.width, target.height)
        /* RAW 比成品小（例如成品是超解析變焦放大的）：不要把照片變小，用系統那張 */
        guard longNative >= longTarget * 0.99 else { return nil }
        f.scaleFactor = Float(min(1, longTarget / longNative))
        guard var image = f.outputImage, image.extent.width > 1, image.extent.height > 1 else { return nil }
        /* 方向要跟系統那張一致（RAW 引擎已經照拍攝方向轉正）；比例差太多代表裁切不同，不用 */
        let a = image.extent.width / image.extent.height, b = target.width / target.height
        guard abs(a - b) / b < 0.02 else { return nil }
        image = image.transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY))
        if abs(image.extent.width - target.width) >= 1 || abs(image.extent.height - target.height) >= 1 {
            image = image.transformed(by: CGAffineTransform(scaleX: target.width / image.extent.width, y: target.height / image.extent.height))
                .cropped(to: CGRect(x: 0, y: 0, width: target.width, height: target.height))
        }
        /* 拍攝資訊（時間、鏡頭、位置…）照抄系統那張；像素已經轉正，方向標成 1 */
        if let src = CGImageSourceCreateWithURL(processed as CFURL, nil),
           var props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [String: Any] {
            props[kCGImagePropertyOrientation as String] = 1
            if var tiff = props[kCGImagePropertyTIFFDictionary as String] as? [String: Any] {
                tiff[kCGImagePropertyTIFFOrientation as String] = 1; props[kCGImagePropertyTIFFDictionary as String] = tiff
            }
            for k in [kCGImagePropertyPixelWidth, kCGImagePropertyPixelHeight, kCGImagePropertyDepth] { props[k as String] = nil }
            image = image.settingProperties(props)
        }
        let heic = processed.pathExtension.lowercased() == "heic"
        guard let data = try? ABAIImageCore.encode(image, format: heic ? .heic : .jpeg, quality: 0.92) else { return nil }
        let out = ABAIImageCore.newFileURL(ext: heic ? "heic" : "jpg")
        /* 沖完把 Core Image 留著的 GPU 暫存還回去：12/5 實機在相機測試之後下一項網頁程序就被系統收掉（App 程序佔的記憶體也算在整台手機上） */
        ABAIImageCore.context.clearCaches()
        do { try data.write(to: out) } catch { return nil }
        return out
    }

    // MARK: 變焦、對焦、曝光、濾鏡

    /// factor：鏡頭本身的倍率；或 uiZoom：介面上的倍率（1＝主鏡頭、0.5＝超廣角），自動換算。
    /// glide：滑過去（按鏡頭按鈕時，跟 iPhone 原相機一樣約 0.25 秒）；不給就直接到（捏合時跟著手指）
    @objc func setZoom(_ call: CAPPluginCall) {
        sessionQueue.async {
            guard let d = self.device, (try? d.lockForConfiguration()) != nil else { call.resolve(); return }
            defer { d.unlockForConfiguration() }
            let f: CGFloat = call.getDouble("uiZoom").map { CGFloat($0) * Self.mainLens(d) } ?? CGFloat(call.getDouble("factor") ?? 1)
            let to = max(d.minAvailableVideoZoomFactor, min(d.maxAvailableVideoZoomFactor, f))
            if self.zoomBack != nil { self.zoomBack?.factor = to }   // 小框構圖正在拍：拍完再變到這個倍率
            else if call.getBool("glide") ?? false, self.session.isRunning, d.videoZoomFactor > 0 {
                self.glideTo = to
                /* 速度的單位是「每秒幾個兩倍」：不管 0.5→1 還是 1→3，都在 0.25 秒左右滑完 */
                d.ramp(toVideoZoomFactor: to, withRate: Float(max(4, abs(log2(to / d.videoZoomFactor)) / 0.25)))
            } else { d.videoZoomFactor = to }
            call.resolve(["factor": Double(to)])
        }
    }

    /// x、y：觀景窗裡的位置，0～1（左上角是 0,0）。對好就停在那裡，畫面大幅改變時回到自動（見 watchSession）；
    /// lock：長按鎖住，換了構圖也不放（跟 iPhone 原相機的 AE/AF 鎖定一樣），下一次點畫面才解除
    @objc func focus(_ call: CAPPluginCall) {
        let x = call.getDouble("x") ?? 0.5, y = call.getDouble("y") ?? 0.5, lock = call.getBool("lock") ?? false
        sessionQueue.async {
            guard let d = self.device, (try? d.lockForConfiguration()) != nil else { call.resolve(); return }
            /* 感光元件的座標是橫的：直拿時畫面的 (x, y) 對應到 (y, 1 - x) */
            let p = CGPoint(x: y, y: self.position == .front ? x : 1 - x)
            /* 每一項都先確認這顆鏡頭支援，不支援的設定會讓系統丟例外 */
            if d.isFocusPointOfInterestSupported && d.isFocusModeSupported(.autoFocus) { d.focusPointOfInterest = p; d.focusMode = .autoFocus }
            if d.isExposurePointOfInterestSupported && d.isExposureModeSupported(.autoExpose) { d.exposurePointOfInterest = p; d.exposureMode = .autoExpose }
            d.isSubjectAreaChangeMonitoringEnabled = !lock
            d.unlockForConfiguration()
            call.resolve()
        }
    }

    @objc func setExposureBias(_ call: CAPPluginCall) {
        let ev = Float(call.getDouble("ev") ?? 0)
        sessionQueue.async {
            guard let d = self.device, (try? d.lockForConfiguration()) != nil else { call.resolve(); return }
            d.setExposureTargetBias(max(d.minExposureTargetBias, min(d.maxExposureTargetBias, ev)), completionHandler: nil)
            d.unlockForConfiguration()
            call.resolve()
        }
    }

    /// 即時特效（柔光、朦朧、低保真，0～1）：直接畫在原生觀景窗上，切換不用重開相機
    private var fx = ABAICameraFx()
    @objc func setFx(_ call: CAPPluginCall) {
        let f = ABAICameraFx(call.options as? [String: Any])
        DispatchQueue.main.async { self.fx = f; self.view?.fx = f; call.resolve() }
    }

    /// kelvin：色溫（2500～9000）。照網頁觀景窗同一條公式算 R、B 增益，套在畫面上（觀景窗、拍出來的照片都一樣）。
    /// 不鎖鏡頭本身的白平衡：三鏡頭這類組合鏡頭大多不支援自訂增益，鎖不住就等於沒反應
    private var kelvin: Double = 5500
    @objc func setWhiteBalance(_ call: CAPPluginCall) {
        let k = (call.getBool("auto") ?? false) ? 5500 : (call.getDouble("kelvin") ?? 5500)
        DispatchQueue.main.async { self.kelvin = k; self.view?.kelvin = k; call.resolve() }
    }

    @objc func setLut(_ call: CAPPluginCall) {
        let name = call.getString("lut") ?? ""
        let a = call.getDouble("amount") ?? 1
        let c = name.isEmpty ? nil : ABAIImageCore.bundledLut(name).flatMap { ABAIImageCore.cube(fromAtlas: $0) }
        DispatchQueue.main.async {
            self.cube = c; self.amount = a
            self.view?.cube = c; self.view?.amount = a
            call.resolve()
        }
    }

    // MARK: 實體按鈕

    /// 音量鍵、相機控制按鈕按下時通知網頁（iOS 17.2 起）。網頁決定要不要拍。
    private func installHardwareShutter(on web: WKWebView) {
        guard interaction == nil else { return }
        if #available(iOS 17.2, *) {
            let i = AVCaptureEventInteraction { [weak self] event in
                if event.phase == .began { self?.notifyListeners("shutter", data: [:]) }
            }
            web.addInteraction(i)
            interaction = i
        }
    }

    /// 相機控制按鈕（iOS 18 起）：系統內建的變焦和曝光滑桿
    private func installSystemControls(_ dev: AVCaptureDevice) {
        guard #available(iOS 18.0, *), session.supportsControls else { return }
        for c in session.controls { session.removeControl(c) }
        let base = Self.mainLens(dev)
        let zoom = AVCaptureSystemZoomSlider(device: dev) { [weak self] factor in
            self?.notifyListeners("zoom", data: ["factor": Double(factor), "ui": Double(CGFloat(factor) / base)])
        }
        let exposure = AVCaptureSystemExposureBiasSlider(device: dev) { [weak self] ev in
            self?.notifyListeners("bias", data: ["ev": Double(ev)])
        }
        for c in [zoom, exposure] as [AVCaptureControl] where session.canAddControl(c) { session.addControl(c) }
        session.setControlsDelegate(ControlsDelegate.shared, queue: sessionQueue)
    }
}

/// 相機控制按鈕的生命週期回呼（規定一定要有，目前不需要做事）
@available(iOS 18.0, *)
final class ControlsDelegate: NSObject, AVCaptureSessionControlsDelegate {
    static let shared = ControlsDelegate()
    func sessionControlsDidBecomeActive(_ session: AVCaptureSession) {}
    func sessionControlsWillEnterFullscreenAppearance(_ session: AVCaptureSession) {}
    func sessionControlsWillExitFullscreenAppearance(_ session: AVCaptureSession) {}
    func sessionControlsDidBecomeInactive(_ session: AVCaptureSession) {}
}

/// 系統判斷「現在按快門能不能馬上拍」的回報（iOS 17 起，回呼都在主執行緒）。
/// 短暫的還沒好（連按時的一瞬間）照蘋果的建議不算忙，不然快門鍵會一直閃
@available(iOS 17.0, *)
private final class ReadinessWatch: NSObject, AVCapturePhotoOutputReadinessCoordinatorDelegate {
    private let coordinator: AVCapturePhotoOutputReadinessCoordinator
    private let changed: (Bool) -> Void
    init(_ output: AVCapturePhotoOutput, _ changed: @escaping (Bool) -> Void) {
        coordinator = AVCapturePhotoOutputReadinessCoordinator(photoOutput: output)
        self.changed = changed
        super.init()
        coordinator.delegate = self
    }
    func readinessCoordinator(_ coordinator: AVCapturePhotoOutputReadinessCoordinator, captureReadinessDidChange captureReadiness: AVCapturePhotoOutput.CaptureReadiness) {
        changed(captureReadiness != .notReadyWaitingForCapture && captureReadiness != .notReadyWaitingForProcessing)
    }
}
