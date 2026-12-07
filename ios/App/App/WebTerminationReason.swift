import Foundation
import WebKit
import Capacitor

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
        webViewWebContentProcessDidTerminate(webView)
    }
}
#endif
