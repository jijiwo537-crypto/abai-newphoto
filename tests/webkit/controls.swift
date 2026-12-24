// 原生畫的工具列、滑桿 vs WebKit（跟 iPhone 同一個核心）畫的同一塊：逐像素比。
// 網頁那邊是真正的拼圖頁；形狀由 App 自己的 utils/nativeControls.ts 讀出來，原生用 App 自己的 ABAIControlArt.swift 畫。
import AppKit
import WebKit
@main final class D: NSObject, WKNavigationDelegate {
  static var keep: D?
  static func main() { let a = NSApplication.shared; a.setActivationPolicy(.prohibited); keep = D(CommandLine.arguments[1]); a.run() }
  let w: WKWebView, win: NSWindow, until = Date().addingTimeInterval(90); var bad = 0
  init(_ url: String) {
    let c = WKWebViewConfiguration()
    c.userContentController.addUserScript(WKUserScript(source: "window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);window.cancelAnimationFrame=clearTimeout;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    w = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: c)
    win = NSWindow(contentRect: w.frame, styleMask: [.borderless], backing: .buffered, defer: false)
    super.init(); win.contentView = w; w.load(URLRequest(url: URL(string: url)!)); Task { @MainActor in await self.run() }
  }
  func js(_ s: String) async -> Any? { try? await w.callAsyncJavaScript(s, arguments: [:], in: nil, contentWorld: .page) }
  @MainActor func run() async {
    while (await js("return !!document.querySelector('[data-main-tools] svg')") as? NSNumber)?.boolValue != true { if Date() > until { print("✗ 逾時：工具列沒出現"); exit(2) }; try? await Task.sleep(nanoseconds: 300_000_000) }
    try? await Task.sleep(nanoseconds: 1_500_000_000)
    for (name, pre, sel) in [("主工具列（版面）", "", "[data-main-tools]"), ("主工具列（新增）", "document.querySelector('[data-creative-tab=add]').click()", "[data-main-tools]"),
                             ("主工具列（動畫）", "document.querySelector('[data-creative-tab=motion]').click()", "[data-main-tools]"),
                             ("滑桿 0%", Self.sliders(0), "#qa-s"), ("滑桿 37%", Self.sliders(37), "#qa-s"), ("滑桿 100%", Self.sliders(100), "#qa-s")] {
      _ = await js(pre); try? await Task.sleep(nanoseconds: 1_200_000_000)
      let q = "const M=await import('/utils/nativeControls.ts'),e=document.querySelector('\(sel)');e?.scrollIntoView({block:'end'});const s=e&&M.readControls(e);if(!s)return '';const r=e.getBoundingClientRect();return JSON.stringify({s,x:r.left,y:r.top})"
      guard let t = await js(q) as? String, let o = try? JSONSerialization.jsonObject(with: Data(t.utf8)) as? [String: Any], let spec = o["s"] as? [String: Any] else { print("✗ \(name)：讀不出形狀"); bad += 1; continue }
      let x = ABAIControlArt.num(o["x"]), y = ABAIControlArt.num(o["y"]), W = ABAIControlArt.num(spec["w"]), H = ABAIControlArt.num(spec["h"])
      let cfg = WKSnapshotConfiguration(); cfg.rect = CGRect(x: 0, y: 0, width: 390, height: 844)
      guard let img = try? await w.takeSnapshot(configuration: cfg), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { print("✗ \(name)：截不到"); bad += 1; continue }
      let S = Double(cg.width) / 390, pw = Int((W * S).rounded()), ph = Int((H * S).rounded())
      func ctx() -> CGContext { CGContext(data: nil, width: pw, height: ph, bitsPerComponent: 8, bytesPerRow: pw * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)! }
      let a = ctx(), b = ctx()
      a.draw(cg, in: CGRect(x: -(x * S).rounded(), y: -(Double(cg.height) - (y * S).rounded() - Double(ph)), width: Double(cg.width), height: Double(cg.height)))
      b.translateBy(x: 0, y: Double(ph)); b.scaleBy(x: S, y: -S); ABAIControlArt.draw(spec, scale: S, in: b)
      let p = a.data!.assumingMemoryBound(to: UInt8.self), r = b.data!.assumingMemoryBound(to: UInt8.self); var m = 0, n = 0, lit = 0
      for i in 0..<(pw * ph) { let d = (0..<3).map { abs(Int(p[i * 4 + $0]) - Int(r[i * 4 + $0])) }.max()!; m = max(m, d); if d > 4 { n += 1 }; if p[i * 4] > 40 { lit += 1 } }
      let ok = m <= 4 && lit > 30; if !ok { bad += 1 }
      print("\(ok ? "✓" : "✗") \(name)（位置 \(x),\(y) \(W)×\(H)）：最大差 \(m)、差超過 4 的 \(n) 點（\(pw)×\(ph)，有內容 \(lit) 點）")
      if !ok, let dir = ProcessInfo.processInfo.environment["KEEP"] { for (k, c) in [("web", a), ("nat", b)] { let u = URL(fileURLWithPath: dir).appendingPathComponent("\(name)-\(k).png"); try? NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])!.write(to: u) } }
    }
    print(bad == 0 ? "原生控制項：都過" : "原生控制項：\(bad) 項沒過"); exit(bad == 0 ? 0 : 1)
  }
  static func sliders(_ v: Int) -> String { "let d=document.getElementById('qa-s');if(!d){d=document.createElement('div');d.id='qa-s';d.style.cssText='position:fixed;left:0;top:0;width:390px;height:60px;background:#0a0a0a;z-index:99999;padding:20px 24px';document.body.append(d);}d.innerHTML='<div class=\"slider-wrap\" style=\"height:16px\"><input type=\"range\" min=\"0\" max=\"100\" class=\"premium-slider w-full\"></div>';d.querySelector('input').value=\(v)" }
}
