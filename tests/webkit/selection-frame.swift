// 選取框的真像素檢查：用 Mac 內建 WebKit（跟 iPhone 同一個核心）截圖，量四邊的像素
import AppKit
import WebKit
final class D: NSObject, WKNavigationDelegate {
  let w: WKWebView; let win: NSWindow
  override init() { w = WKWebView(frame: CGRect(x: 0, y: 0, width: 420, height: 700)); win = NSWindow(contentRect: w.frame, styleMask: [.borderless], backing: .buffered, defer: false); super.init(); win.contentView = w; w.navigationDelegate = self
    let u = URL(fileURLWithPath: CommandLine.arguments[1]); w.loadFileURL(u, allowingReadAccessTo: u.deletingLastPathComponent()) }
  func webView(_ webView: WKWebView, didFinish n: WKNavigation!) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { webView.evaluateJavaScript("JSON.stringify([devicePixelRatio,R])") { v, _ in
    let c = WKSnapshotConfiguration(); webView.takeSnapshot(with: c) { img, e in
      guard let img = img, let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { print("沒截到", e as Any); exit(1) }
      let S = Double(cg.width) / 420; print("截圖倍率", S, "dpr", (v as! String).prefix(6))
      let o = try! JSONSerialization.jsonObject(with: (v as! String).data(using: .utf8)!) as! [Any]; let R = o[1] as! [[String: Any]]
      var px = [UInt8](repeating: 0, count: cg.width * cg.height * 4); let g = CGContext(data: &px, width: cg.width, height: cg.height, bitsPerComponent: 8, bytesPerRow: cg.width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!; g.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))
      func p(_ x: Int, _ y: Int) -> Int { x < 0 || y < 0 || x >= cg.width || y >= cg.height ? 0 : Int(px[(y * cg.width + x) * 4]) }
      var bad = 0, n = 0
      for r in R { func d(_ k: String) -> Double { (r[k] as! NSNumber).doubleValue }
        let x = d("x"), y = d("y"), w = d("w"), h = d("h"), mx = Int((x + w / 2) * S), my = Int((y + h / 2) * S)
        func prof(_ v: Bool, _ at: Double) -> String { let a = Int((at * S).rounded()); return (-3...3).map { v ? p(a + $0, my) : p(mx, a + $0) }.filter { $0 > 6 }.map(String.init).joined(separator: "/") }
        if (r["kind"] as! String) == "old" { continue }   // 舊寫法只當對照
        let s = [prof(true, x), prof(true, x + w), prof(false, y), prof(false, y + h)]; n += 1
        if Set(s).count != 1 || s[0].isEmpty || s[0].split(separator: "/").contains(where: { $0 != "255" }) { bad += 1; print("✗", r["kind"]!, "倍率", d("z"), s) } }
      print(bad == 0 && n > 0 ? "✓ 選取框四邊一樣粗、沒有半透明邊：\(n) 種位置與倍率（WebKit）" : "✗ \(bad)/\(n) 種不一致"); exit(bad == 0 && n > 0 ? 0 : 1) } } } }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); let d = D(); app.run()
