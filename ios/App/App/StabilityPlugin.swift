//
//  StabilityPlugin.swift
//  ABAI — 穩定性紀錄（正式版也開著，只存在手機裡，不外傳）
//
//  記錄：
//    ‧ 網頁程序被 iOS 關掉（App 最常見的「閃退」）：網頁每 5 秒回報一次「在哪個工具、剩多少記憶體」，只放在記憶體裡；
//      網頁被關掉、自己重新載入時會再打一次招呼，原生這邊就知道剛剛發生了什麼，把最後一次回報寫進紀錄
//    ‧ App 上次怎麼結束的（下次打開時記一筆）：在前景當掉＝⚠️閃退；在背景被系統收掉＝ℹ️（iOS 正常回收，不算閃退）；正常結束不記
//    ‧ 系統記憶體警告
//    ‧ Apple MetricKit 的正式診斷（當掉、卡死、被系統終止的原因；系統最晚隔天才交給 App）
//    ‧ 網頁的程式錯誤（網頁那邊有限制次數）
//  使用者在「設定」裡按「複製穩定性紀錄」貼給開發者。紀錄檔最多約 200KB，超過就輪替。
//

import Foundation
import Capacitor
import UIKit
import MetricKit
import os

@objc(StabilityPlugin)
public class StabilityPlugin: CAPPlugin, CAPBridgedPlugin, MXMetricManagerSubscriber {
    public let identifier = "StabilityPlugin"
    public let jsName = "Stability"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hello", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "beat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "log", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "report", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyReport", returnType: CAPPluginReturnPromise),
    ]

    private static let queue = DispatchQueue(label: "abai.stability")
    private static var url: URL { FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("stability.log") }
    /* 上限 5MB（一輪專業測試約 35KB）。專業測試跑的時候不輪替：桌面的啟動檔是用「跑之前有幾行、之後從那行往後取」
       切出這次的紀錄，跑到一半檔案被砍掉前半，行數變少，這次的紀錄就取成空白（12/4 拿到空白檔的真正原因） */
    private static let maxBytes = 5_000_000
    private static let qaLaunch = ProcessInfo.processInfo.arguments.contains("-abaiQA")
    /// 三種狀態：fg＝在前景執行中、bg＝在背景（可能被系統回收）、clean＝正常結束
    private static let stateKey = "abai.stability.state"

    private static func stamp() -> String {
        let f = DateFormatter(); f.dateFormat = "MM/dd HH:mm:ss"; return f.string(from: Date())
    }
    private static var memMB: Int { Int(os_proc_available_memory() / 1_048_576) }
    /// 留檔尾一半，切在換行後；中文字一定完整
    private static func trimmedTail(_ d: Data) -> Data {
        let tail = d.suffix(maxBytes / 2)
        if let nl = tail.firstIndex(of: 0x0A) { return Data(tail[tail.index(after: nl)...]) }
        return Data(String(decoding: tail, as: UTF8.self).utf8)
    }
    /// 讀紀錄：遇到壞掉的字元就換成替代符號，不會整份讀不出來
    private static func readText() -> String? {
        guard let d = try? Data(contentsOf: url) else { return nil }
        return String(decoding: d, as: UTF8.self)
    }
    /// 啟動時修好以前輪替切壞的檔案（開頭半個字）：重寫成合法的 UTF-8，桌面腳本和其他工具才讀得到
    private static func repairIfNeeded() {
        guard let d = try? Data(contentsOf: url), String(data: d, encoding: .utf8) == nil else { return }
        var fixed = d
        if let nl = d.firstIndex(of: 0x0A), String(data: d[d.index(after: nl)...], encoding: .utf8) != nil { fixed = Data(d[d.index(after: nl)...]) }
        else { fixed = Data(String(decoding: d, as: UTF8.self).utf8) }
        try? fixed.write(to: url, options: .atomic)
    }
    static func write(_ line: String) {
        let text = "\(stamp()) \(line)\n"
        queue.async {
            let fm = FileManager.default
            if !qaLaunch, let size = (try? fm.attributesOfItem(atPath: url.path)[.size]) as? Int, size > maxBytes {
                // 輪替：只留後半段，從換行之後開始切（照位元組切會把中文字切成半個，整份檔案就讀不出來 —— 12/4 使用者拿到空白紀錄就是這個）
                if let d = try? Data(contentsOf: url) { try? trimmedTail(d).write(to: url) }
            }
            let data = Data(text.utf8)
            if let h = try? FileHandle(forWritingTo: url) { h.seekToEndOfFile(); h.write(data); try? h.close() }
            else { try? data.write(to: url) }
        }
    }

    /// 網頁這一次「活著」期間打過幾次招呼：超過一次＝網頁程序被關掉、自己重新載入了
    private var hellos = 0
    /// 網頁最後一次回報（只放記憶體，不寫檔）
    private var lastBeat = ""

    public override func load() {
        Self.queue.async { Self.repairIfNeeded() }
        WebFootprint.start { [weak self] in self?.bridge?.webView }   // 只在 Debug 版真的量
        let d = UserDefaults.standard
        switch d.string(forKey: Self.stateKey) {
        case "fg":
            // 專業測試的啟動程式每次都用「先關掉再開」的方式開 App：這次是被測試程式開的，上次被關掉多半是它關的，不是閃退
            //（測試中途真的閃退，專業測試會另外記成 💥）
            if ProcessInfo.processInfo.arguments.contains("-abaiQA") { Self.write("ℹ️ 測試程式重開 App（上次在前景被關掉，多半是測試程式自己關的；測試中真的閃退會另外記成 💥）") }
            else { Self.write("⚠️ 上次 App 在前景執行時被關掉（閃退、或記憶體不足被系統終止）") }
        case "bg": Self.write("ℹ️ 上次 App 在背景時被系統回收（iOS 正常行為，不是閃退）")
        default: break
        }
        d.set("fg", forKey: Self.stateKey)
        let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        Self.write("啟動 App \(v)，iOS \(UIDevice.current.systemVersion)，可用記憶體 \(Self.memMB)MB")
        let nc = NotificationCenter.default
        nc.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in
            Self.write("記憶體警告：可用 \(Self.memMB)MB；最後回報：\(self?.lastBeat ?? "")")
        }
        // 切到背景標 bg（之後被回收只記 ℹ️），回前景標回 fg；willTerminate 才是正常結束
        nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in d.set("bg", forKey: Self.stateKey) }
        nc.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { _ in d.set("fg", forKey: Self.stateKey) }
        nc.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: .main) { _ in d.set("clean", forKey: Self.stateKey) }
        if #available(iOS 14.0, *) { MXMetricManager.shared.add(self) }
    }

    /// 網頁端（utils/nativeBridge 的 nativePlugin）先呼叫這支確認外掛存在，才會用其他方法
    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }

    @objc func hello(_ call: CAPPluginCall) {
        hellos += 1
        if hellos > 1 {
            let why = WebTermination.take().map { "（原因：\($0)）" } ?? ""
            Self.write("⚠️ 網頁程序被 iOS 關掉後重新載入（第 \(hellos - 1) 次）\(why)；被關掉前最後回報：\(lastBeat.isEmpty ? "無" : lastBeat)；現在可用記憶體 \(Self.memMB)MB")
            if WebFootprint.lastMB != nil { Self.write("🧾 網頁程序被收掉前：\(WebFootprint.text)") }
            if let l = WebTermination.takeLog() { Self.write("🧾 網頁程序被終止前的 WebKit 日誌：\(l)") }
        }
        call.resolve(["reloads": hellos - 1])
    }

    @objc func beat(_ call: CAPPluginCall) {
        lastBeat = "\(Self.stamp()) \(call.getString("where") ?? "?")，可用記憶體 \(Self.memMB)MB \(WebFootprint.text) \(call.getString("extra") ?? "")"
        /* 12/8 晚：專業測試取樣時（peak）一併拿網頁程序實際用量的最高值（拿完歸零，下一次取樣重新算） */
        if call.getBool("peak") == true { call.resolve(["availableMB": Self.memMB, "webMB": WebFootprint.takeMax(), "webWhy": WebFootprint.why]); return }
        call.resolve(["availableMB": Self.memMB])
    }

    @objc func log(_ call: CAPPluginCall) {
        Self.write(String((call.getString("msg") ?? "").prefix(500)))
        call.resolve()
    }

    @objc func report(_ call: CAPPluginCall) {
        Self.queue.async {
            let text = Self.readText() ?? "（還沒有紀錄）"
            call.resolve(["text": text + "\n目前可用記憶體 \(Self.memMB)MB；最後回報：\(self.lastBeat)"])
        }
    }

    /// 直接寫進 iPhone 的剪貼簿（不靠網頁的剪貼簿權限）
    @objc func copyReport(_ call: CAPPluginCall) {
        Self.queue.async {
            let text = (Self.readText() ?? "（還沒有紀錄）") + "\n目前可用記憶體 \(Self.memMB)MB；最後回報：\(self.lastBeat)"
            DispatchQueue.main.async { UIPasteboard.general.string = "ABAI 穩定性紀錄\n" + text; call.resolve(["ok": true]) }
        }
    }

    // ── MetricKit：系統的正式診斷 ──────────────────────────────
    @available(iOS 14.0, *)
    public func didReceive(_ payloads: [MXDiagnosticPayload]) {
        for p in payloads {
            for c in p.crashDiagnostics ?? [] {
                Self.write("🧾 系統診斷：App 當掉 type=\(c.exceptionType?.stringValue ?? "-") code=\(c.exceptionCode?.stringValue ?? "-") signal=\(c.signal?.stringValue ?? "-") reason=\(c.terminationReason ?? "-") 版本=\(c.metaData.applicationBuildVersion)")
            }
            for h in p.hangDiagnostics ?? [] {
                Self.write("🧾 系統診斷：畫面卡住 \(h.hangDuration.formatted())")
            }
            if #available(iOS 16.0, *) {
                for a in p.appLaunchDiagnostics ?? [] { Self.write("🧾 系統診斷：啟動太慢 \(a.launchDuration.formatted())") }
            }
            for r in p.cpuExceptionDiagnostics ?? [] { Self.write("🧾 系統診斷：CPU 用太多 \(r.totalCPUTime.formatted())") }
            for r in p.diskWriteExceptionDiagnostics ?? [] { Self.write("🧾 系統診斷：寫入太多 \(r.totalWritesCaused.formatted())") }
        }
    }
    @available(iOS 14.0, *)
    public func didReceive(_ payloads: [MXMetricPayload]) {
        for p in payloads {
            if let exits = p.applicationExitMetrics {
                let bg = exits.backgroundExitData, fg = exits.foregroundExitData
                Self.write("🧾 系統統計（\(p.timeStampBegin.formatted(date: .numeric, time: .omitted))）：前景 記憶體不足被關 \(fg.cumulativeMemoryResourceLimitExitCount)、當掉 \(fg.cumulativeBadAccessExitCount + fg.cumulativeIllegalInstructionExitCount + fg.cumulativeAbnormalExitCount)、卡死被關 \(fg.cumulativeAppWatchdogExitCount)；背景 記憶體壓力被關 \(bg.cumulativeMemoryPressureExitCount)、記憶體超量被關 \(bg.cumulativeMemoryResourceLimitExitCount)")
            }
            if let m = p.memoryMetrics { Self.write("🧾 系統統計：記憶體高峰 \(m.peakMemoryUsage.formatted())") }
        }
    }
}
