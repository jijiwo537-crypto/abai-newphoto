// 用 Mac 內建的 WebKit（跟 iPhone 同一個核心）打開測試頁，等條件成立後執行一段程式、印出結果。
// 用法：page-run <網址> <等到這個成立> <要執行的程式（可以用 await，要 return）> [逾時秒數]
// 視窗不顯示在螢幕上；這種情況 WebKit 會停掉 requestAnimationFrame，所以換成計時器。
import AppKit
import WebKit
final class D: NSObject, WKNavigationDelegate {
  let w: WKWebView, win: NSWindow, ready: String, code: String, until: Date
  override init() {
    let a = CommandLine.arguments, c = WKWebViewConfiguration()
    ready = a[2]; code = a[3]; until = Date().addingTimeInterval(a.count > 4 ? Double(a[4]) ?? 60 : 60)
    c.userContentController.addUserScript(WKUserScript(source: "window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);window.cancelAnimationFrame=clearTimeout;window.__errs=[];addEventListener('error',e=>__errs.push(e.message));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    w = WKWebView(frame: CGRect(x: 0, y: 0, width: 430, height: 900), configuration: c)
    win = NSWindow(contentRect: w.frame, styleMask: [.borderless], backing: .buffered, defer: false)
    super.init(); win.contentView = w; w.navigationDelegate = self; w.load(URLRequest(url: URL(string: a[1])!)); poll()
  }
  func done(_ s: String, _ code: Int32) { print(s); fflush(stdout); exit(code) }
  func poll() {
    if Date() > until { return w.evaluateJavaScript("JSON.stringify({errs:window.__errs,why:window.__abaiLayerWhy||'',title:document.title,body:document.body?document.body.innerText.slice(0,200):''})") { v, _ in self.done("逾時：\(v ?? "")", 2) } }
    w.callAsyncJavaScript("try{return !!(await (async()=>{return (\(ready))})())}catch(e){return false}", arguments: [:], in: nil, in: .page) { r in
      if case .success(let v) = r, (v as? NSNumber)?.boolValue == true { self.go() } else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.poll() } } }
  }
  func go() { DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { self.w.callAsyncJavaScript(self.code, arguments: [:], in: nil, in: .page) { r in
    switch r { case .success(let v): self.done("\(v ?? "")", 0); case .failure(let e): self.done("執行失敗：\(e)", 3) } } } }
  func webView(_ webView: WKWebView, didFail n: WKNavigation!, withError e: Error) { done("打不開：\(e)", 4) }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { done("打不開：\(e)", 4) }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); let d = D(); app.run()
