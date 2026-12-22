// 修圖頁那種軟體畫布真正畫在哪裡：用 Mac 內建 WebKit（跟 iPhone 同一個核心）截圖，量每張畫布四個邊的位置，跟 App 算的比
import AppKit
import WebKit
final class D: NSObject, WKNavigationDelegate {
  let w: WKWebView, win: NSWindow
  override init() { w = WKWebView(frame: CGRect(x: 0, y: 0, width: 420, height: 700)); win = NSWindow(contentRect: w.frame, styleMask: [.borderless], backing: .buffered, defer: false); super.init(); win.contentView = w; w.navigationDelegate = self
    let u = URL(fileURLWithPath: CommandLine.arguments[1]); w.loadFileURL(u, allowingReadAccessTo: u.deletingLastPathComponent()) }
  func webView(_ v: WKWebView, didFinish n: WKNavigation!) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { v.evaluateJavaScript("JSON.stringify(R)") { s, _ in v.takeSnapshot(with: WKSnapshotConfiguration()) { img, e in
    guard let cg = img?.cgImage(forProposedRect: nil, context: nil, hints: nil), let R = (try? JSONSerialization.jsonObject(with: ((s as? String) ?? "").data(using: .utf8)!)) as? [[String: Any]] else { print("沒截到", e as Any); exit(1) }
    let S = Double(cg.width) / 420; var px = [UInt8](repeating: 0, count: cg.width * cg.height * 4)
    let g = CGContext(data: &px, width: cg.width, height: cg.height, bitsPerComponent: 8, bytesPerRow: cg.width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!; g.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))
    func p(_ x: Int, _ y: Int) -> Double { x < 0 || y < 0 || x >= cg.width || y >= cg.height ? 0 : Double(px[(y * cg.width + x) * 4]) / 255 }
    var n = 0, bad = 0, naive = 0.0
    for r in R { func d(_ k: String) -> Double { (r[k] as! NSNumber).doubleValue }
      let x = d("x") * S, y = d("y") * S, X = x + d("w") * S, Y = y + d("h") * S, mx = Int((x + X) / 2), my = Int((y + Y) / 2); if X > Double(cg.width) - 2 || x < 1 || y < 1 { continue }   // 超出畫面的量不到
      var a = mx, b = mx, t = my, e = my; while p(a, my) > 0 { a -= 1 }; while p(b, my) > 0 { b += 1 }; while p(mx, t) > 0 { t -= 1 }; while p(mx, e) > 0 { e += 1 }   // 半透明的那格算小數
      let m = [Double(a + 2) - p(a + 1, my), Double(t + 2) - p(mx, t + 1), Double(b - 1) + p(b - 1, my), Double(e - 1) + p(mx, e - 1)], want = [x, y, X, Y], off = zip(m, want).map { abs($0 - $1) }.max()!
      n += 1; naive = max(naive, abs(d("rx") * S - m[0]), abs(d("ry") * S - m[1]))
      if off > 0.06 { bad += 1; print("✗ 倍率 \(d("k")) 小數 \(d("f"))：量到 \(m)，算的 \(want)") } }
    print(bad == 0 && n > 30 ? "✓ 畫布真正畫的位置跟 App 算的一樣：\(n) 種位置與倍率（WebKit）；直接用版面位置最多會差 \(String(format: "%.1f", naive)) 個像素" : "✗ \(bad)/\(n) 種對不上"); exit(bad == 0 && n > 30 ? 0 : 1) } } } }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); let d = D(); app.run()
