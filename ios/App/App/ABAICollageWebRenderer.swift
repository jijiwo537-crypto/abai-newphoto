import UIKit
import WebKit
import UniformTypeIdentifiers

/// 原生拼圖的「畫圖引擎」：一個只顯示拼圖畫布的 WKWebView（網頁引擎有 JIT，畫一張只要幾毫秒；
/// App 裡自己開的 JavaScriptCore 沒有 JIT，同一份程式慢約 100 倍 —— 實機量過）。
/// 開的是 App 裡的 collage-renderer.html（utils/collageRendererPage.ts），畫法跟網頁 CollageTool 同一份，所以畫出來一模一樣。
/// 手勢、面板、選取框都是原生的，疊在這個畫面上面。
final class ABAICollageWebRenderer: NSObject, WKScriptMessageHandler, WKURLSchemeHandler {
    let webView: WKWebView
    /// 畫完一張：作品原始尺寸、花了幾毫秒
    var onDrawn: ((CGSize, Int) -> Void)?
    var onError: ((String) -> Void)?
    private(set) var ready = false
    private var pending: String?

    override init() {
        let cfg = WKWebViewConfiguration()
        let holder = WeakHandler()
        cfg.userContentController.add(holder, name: "abai")
        cfg.setURLSchemeHandler(SchemeHandler(), forURLScheme: "abai")
        webView = WKWebView(frame: .zero, configuration: cfg)
        super.init()
        holder.target = self
        webView.isOpaque = false; webView.backgroundColor = .black
        webView.scrollView.isScrollEnabled = false; webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isUserInteractionEnabled = false   // 觸控全部給原生手勢
        webView.load(URLRequest(url: URL(string: "abai://app/collage-renderer.html")!))
    }

    /// 畫一張（JSON 字串直接交給頁面）；頁面還沒好就先記著，好了馬上畫
    func render(_ requestJSON: String) {
        guard ready else { pending = requestJSON; return }
        webView.evaluateJavaScript("window.abaiRender && window.abaiRender(\(requestJSON))", completionHandler: nil)
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any], let type = d["type"] as? String else { return }
        switch type {
        case "ready":
            ready = true
            if let p = pending { pending = nil; render(p) }
        case "drawn":
            let w = (d["w"] as? NSNumber)?.doubleValue ?? 0, h = (d["h"] as? NSNumber)?.doubleValue ?? 0
            onDrawn?(CGSize(width: w, height: h), (d["ms"] as? NSNumber)?.intValue ?? 0)
        case "error": onError?(d["message"] as? String ?? "")
        default: break
        }
    }
    // WKURLSchemeHandler 由下面的 SchemeHandler 處理；這裡只是滿足協定
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {}
    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    /// userContentController 會強引用 handler：用弱引用轉一手，畫面關掉時整個放掉
    private final class WeakHandler: NSObject, WKScriptMessageHandler {
        weak var target: ABAICollageWebRenderer?
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { target?.userContentController(c, didReceive: m) }
    }

    /// abai://app/<路徑> → App 裡的 public/<路徑>（網頁建置的檔案）；abai://file/<百分比編碼的絕對路徑> → 照片檔
    private final class SchemeHandler: NSObject, WKURLSchemeHandler {
        func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
            guard let url = task.request.url else { task.didFailWithError(URLError(.badURL)); return }
            var fileURL: URL?
            if url.host == "app" {
                let rel = url.path.hasPrefix("/") ? String(url.path.dropFirst()) : url.path
                if let base = Bundle.main.url(forResource: "public", withExtension: nil) {
                    let f = base.appendingPathComponent(rel).standardizedFileURL
                    // 只能讀 public 裡面的檔案
                    if f.path.hasPrefix(base.standardizedFileURL.path) { fileURL = f }
                }
            } else if url.host == "file" {
                fileURL = URL(fileURLWithPath: url.path)
            }
            guard let f = fileURL, let data = try? Data(contentsOf: f, options: .mappedIfSafe) else {
                task.didFailWithError(URLError(.fileDoesNotExist)); return
            }
            let mime = UTType(filenameExtension: f.pathExtension)?.preferredMIMEType
                ?? (f.pathExtension == "js" || f.pathExtension == "mjs" ? "text/javascript" : "application/octet-stream")
            let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                       headerFields: ["Content-Type": mime, "Content-Length": "\(data.count)", "Access-Control-Allow-Origin": "*"])!
            task.didReceive(resp); task.didReceive(data); task.didFinish()
        }
        func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    }
}
