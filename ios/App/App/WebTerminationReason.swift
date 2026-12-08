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
            /* WebKit 對 App 一律回報「當機」，但系統日誌寫得出真正原因：jetsam memory-highwater＝超過網頁程序自己的記憶體上限 */
            if lines.contains(where: { $0.contains("jetsam") }) {
                let hw = lines.contains(where: { $0.contains("highwater") })
                UserDefaults.standard.set("記憶體超過網頁程序上限（系統 jetsam\(hw ? " memory-highwater" : "")；WebKit 回報成當機）", forKey: key)
            }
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
