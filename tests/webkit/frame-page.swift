// 選取框的真像素檢查（真的頁面）：用 Mac 內建 WebKit（跟 iPhone 同一個核心）打開拼圖頁、照 frame-page.js 的步驟選東西、縮放，
// 每一步截圖，量每個選取框看得到的邊：四邊要一樣粗、不能有半透明的邊。
// 用法：frame-page <網址> <等到這個成立> <步驟程式檔>
import AppKit
import WebKit
final class D: NSObject, WKNavigationDelegate {
  let w: WKWebView, win: NSWindow, ready: String, code: String, until: Date
  var i = 0, bad = 0, n = 0
  override init() {
    let a = CommandLine.arguments, c = WKWebViewConfiguration()
    ready = a[2]; code = try! String(contentsOfFile: a[3], encoding: .utf8); until = Date().addingTimeInterval(90)
    c.userContentController.addUserScript(WKUserScript(source: "window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);window.cancelAnimationFrame=clearTimeout;window.__errs=[];addEventListener('error',e=>__errs.push(e.message))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    w = WKWebView(frame: CGRect(x: 0, y: 0, width: 430, height: 900), configuration: c)
    win = NSWindow(contentRect: w.frame, styleMask: [.borderless], backing: .buffered, defer: false)
    super.init(); win.contentView = w; w.navigationDelegate = self; w.load(URLRequest(url: URL(string: a[1])!)); poll()
  }
  func done(_ s: String, _ code: Int32) { print(s); fflush(stdout); exit(code) }
  func js(_ s: String, _ next: @escaping (Any?) -> Void) { w.callAsyncJavaScript(s, arguments: [:], in: nil, in: .page) { r in
    switch r { case .success(let v): next(v); case .failure(let e): self.done("✗ 執行失敗：\((e as NSError).userInfo)", 3) } } }
  func poll() {
    if Date() > until { return js("return JSON.stringify([window.__errs,document.body.innerText.slice(0,200)])") { self.done("✗ 逾時：\($0 ?? "")", 2) } }
    w.callAsyncJavaScript("try{return !!(\(ready))}catch(e){return false}", arguments: [:], in: nil, in: .page) { r in
      if case .success(let v) = r, (v as? NSNumber)?.boolValue == true { DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self.js(self.code) { _ in self.step() } } }
      else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.poll() } } } }
  func step() { js("return JSON.stringify(await window.__frameStep(\(i)))") { v in
    guard let s = v as? String, let o = try? JSONSerialization.jsonObject(with: s.data(using: .utf8)!) as? [String: Any] else {
      self.done(self.bad == 0 && self.n > 0 ? "✓ 選取框（真的頁面，WebKit）：\(self.n) 個都四邊一樣粗、沒有半透明邊" : "✗ 選取框（真的頁面，WebKit）：\(self.bad)/\(self.n) 個不對", self.bad == 0 && self.n > 0 ? 0 : 1); return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { self.w.takeSnapshot(with: WKSnapshotConfiguration()) { img, _ in self.check(o, img!); self.i += 1
      self.js("window.__frameClean&&window.__frameClean()") { _ in self.step() } } } } }
  func check(_ o: [String: Any], _ img: NSImage) {
    let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil)!, S = Double(cg.width) / 430, name = o["name"] as! String
    if let dir = ProcessInfo.processInfo.environment["SNAP"] { try? NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(dir)/frame-\(i).png")) }
    var px = [UInt8](repeating: 0, count: cg.width * cg.height * 4)
    let g = CGContext(data: &px, width: cg.width, height: cg.height, bitsPerComponent: 8, bytesPerRow: cg.width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    g.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))
    func p(_ x: Int, _ y: Int) -> Int { x < 0 || y < 0 || x >= cg.width || y >= cg.height ? 0 : Int(px[(y * cg.width + x) * 4]) }
    func d(_ r: [String: Any], _ k: String) -> Double { (r[k] as! NSNumber).doubleValue }
    let c = o["clip"] as! [String: Any], cl = d(c, "x") + 5, ct = d(c, "y") + 5, cr = cl + d(c, "w") - 10, cb = ct + d(c, "h") - 10, frames = o["frames"] as! [[String: Any]]
    if frames.isEmpty { bad += 1; n += 1; print("✗ \(name)：沒有選取框") }
    for r in frames { let x = d(r, "x"), y = d(r, "y"), X = x + d(r, "w"), Y = y + d(r, "h"), my = (max(y, ct) + min(Y, cb)) / 2, mx = (max(x, cl) + min(X, cr)) / 2
      func prof(_ v: Bool, _ at: Double) -> String { let a = Int((at * S).rounded()), m = Int(((v ? my : mx) * S).rounded()); return (-4...4).map { v ? p(a + $0, m) : p(m, a + $0) }.filter { $0 > 20 }.map(String.init).joined(separator: "/") }
      var s: [String] = []; if x > cl { s.append(prof(true, x)) }; if X < cr { s.append(prof(true, X)) }; if y > ct { s.append(prof(false, y)) }; if Y < cb { s.append(prof(false, Y)) }
      if s.isEmpty { print("–", name, r["name"] ?? "", "（四邊都在畫面外）"); continue }
      n += 1; let ok = Set(s).count == 1 && !s[0].isEmpty && !s[0].split(separator: "/").contains { $0 != "255" }
      if !ok { bad += 1 }; print(ok ? "✓" : "✗", name, r["name"] ?? "", s) }
  }
  func webView(_ webView: WKWebView, didFail n: WKNavigation!, withError e: Error) { done("打不開：\(e)", 4) }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { done("打不開：\(e)", 4) }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); let d = D(); app.run()
