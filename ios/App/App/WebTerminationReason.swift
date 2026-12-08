import Foundation
import WebKit
import Capacitor
import OSLog

/// 網頁程序被 iOS 關掉時的原因（12/7：連按柔光時被關掉，手機上卻沒有任何記憶體或當機報告，要知道是哪一種）。
/// WebKit 有一個附原因的通知（0 記憶體超量、1 CPU 超量、2 App 自己要求、3 當機、其他是較新系統的原因）。
/// 只編進測試用的 Debug 版：正式版完全不含這段。記下原因後，照原本的方式交回 Capacitor 重新載入。
enum WebTermination {
    static let key = "abai.webTerminationReason"
    static func text(_ reason: Int) -> String {
        switch reason {
        case 0: return "記憶體超過上限"
        case 1: return "CPU 用量超過上限"
        case 2: return "App 自己要求"
        case 3: return "網頁程序當機"
        default: return "其他原因（代碼 \(reason)）"
        }
    }
    static let logKey = "abai.webTerminationLog"
    /// 12/8 晚：手機上沒有網頁程序的當機報告（被 WebKit 自己終止的不會留），系統日誌要 root 才抓得到。
    /// WebKit 管網頁程序的那一端就在 App 程序裡，它記下的日誌（為什麼終止、GPU 程序回報了什麼）用 OSLogStore 讀得到：
    /// 讀這個 App 程序最近 20 秒、跟網頁／GPU 程序有關的幾行，存起來，重新載入後寫進穩定性紀錄。只在 Debug 版
    static func captureLog() {
        guard #available(iOS 15.0, *) else { return }
        do {
            let store = try OSLogStore(scope: .currentProcessIdentifier)
            let pos = store.position(date: Date().addingTimeInterval(-20))
            let keys = ["WebProcess", "WebContent", "GPUProcess", "GPU process", "terminat", "invalid", "Invalid", "crash", "Crash", "WebGL", "MESSAGE_CHECK", "didClose", "jetsam", "memory"]
            var lines: [String] = []
            for e in try store.getEntries(at: pos) {
                guard let m = e as? OSLogEntryLog else { continue }
                let msg = m.composedMessage
                guard m.subsystem.hasPrefix("com.apple.WebKit") || keys.contains(where: { msg.contains($0) }) else { continue }
                lines.append("[\(m.category)] \(msg.prefix(220))")
            }
            UserDefaults.standard.set(lines.suffix(15).joined(separator: " ¦ "), forKey: logKey)
        } catch {
            UserDefaults.standard.set("讀不到日誌：\(error)", forKey: logKey)
        }
    }
    static func takeLog() -> String? {
        let d = UserDefaults.standard
        guard let s = d.string(forKey: logKey), !s.isEmpty else { return nil }
        d.removeObject(forKey: logKey)
        return s
    }
    /// 讀出上一次的原因並清掉（只報一次）
    static func take() -> String? {
        let d = UserDefaults.standard
        guard let s = d.string(forKey: key) else { return nil }
        d.removeObject(forKey: key)
        return s
    }
}

#if DEBUG
extension WebViewDelegationHandler {
    @objc(_webView:webContentProcessDidTerminateWithReason:)
    func abai_webView(_ webView: WKWebView, webContentProcessDidTerminateWithReason reason: Int) {
        UserDefaults.standard.set(WebTermination.text(reason), forKey: WebTermination.key)
        WebTermination.captureLog()
        webViewWebContentProcessDidTerminate(webView)
    }
}
#endif

/// 12/8 晚：網頁程序真正用了多少記憶體（系統用來判斷要不要收掉它的那個數字：phys_footprint）。
/// 實機 WebKit 日誌證實「網頁程序當機」其實是 jetsam memory-highwater（超過網頁程序自己的記憶體上限），
/// 但網頁端自己量到的畫布＋貼圖只有三百多 MB，要知道其餘是什麼、在哪一步衝上去。只在 Debug 版：
/// 每 0.25 秒讀一次（讀不到就是 nil，不影響任何東西）
enum WebFootprint {
    private(set) static var lastMB: Int?
    private(set) static var maxMB = 0
    /// 量不到時的原因（給測試報告看）
    private(set) static var why = ""

    private static var timer: Timer?
    private typealias Rusage = @convention(c) (Int32, Int32, UnsafeMutableRawPointer) -> Int32
    private static let rusage: Rusage? = {
        guard let p = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "proc_pid_rusage") else { return nil }   // RTLD_DEFAULT
        return unsafeBitCast(p, to: Rusage.self)
    }()
    static func pid(_ web: WKWebView?) -> Int32? {
        let sel = NSSelectorFromString("_webProcessIdentifier")
        guard let w = web, w.responds(to: sel), let n = w.value(forKey: "_webProcessIdentifier") as? NSNumber, n.int32Value > 0 else { return nil }
        return n.int32Value
    }
    static func readMB(_ pid: Int32) -> Int? {
        guard let f = rusage else { return nil }
        let buf = UnsafeMutableRawPointer.allocate(byteCount: 1024, alignment: 8); defer { buf.deallocate() }
        memset(buf, 0, 1024)
        guard f(pid, 4 /* RUSAGE_INFO_V4 */, buf) == 0 else { why = "讀取被拒（errno \(errno)）"; return nil }
        return Int(buf.load(fromByteOffset: 72, as: UInt64.self) / 1_048_576)   // ri_phys_footprint
    }
    static func start(_ web: @escaping () -> WKWebView?) {
        #if DEBUG
        guard Thread.isMainThread else { DispatchQueue.main.async { start(web) }; return }   // 計時器要在有 run loop 的主執行緒
        guard timer == nil else { return }
        why = "還沒量"
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { _ in
            guard let p = pid(web()) else { why = rusage == nil ? "找不到 proc_pid_rusage" : "拿不到網頁程序代號"; return }
            guard let mb = readMB(p) else { return }
            why = ""
            lastMB = mb; maxMB = max(maxMB, mb)
        }
        #endif
    }
    /// 拿出到現在為止的最高值並歸零（每段測試各自看）
    static func takeMax() -> Int { let m = maxMB; maxMB = lastMB ?? 0; return m }
    static var text: String { lastMB.map { "網頁程序實際 \($0)MB（最高 \(maxMB)MB）" } ?? (why.isEmpty ? "" : "網頁程序用量量不到：\(why)") }
}
