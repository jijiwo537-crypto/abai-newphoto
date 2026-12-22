/* 修圖預覽：「網頁畫」跟「原生畫」在螢幕上一不一樣（只在 Mac 上跑，不裝到手機）。兩邊都是真的：
   網頁那邊：真的 WebKit 頁面，結構跟修圖頁一樣（放大矩陣那層＋裡面置中的軟體畫布），照片檔照 ImageEditor 的做法畫進長邊 1800 的畫布，截成 3 倍螢幕的像素。
   原生那邊：App 真正的 NativePreviewPlugin.show() 收下網頁算的位置（真正的 screenRectOf），用真正的 draw() 畫，再照它自己定的 frame 由系統合成器上屏。
   比的是眼睛看到的那些像素：清晰度（QAPlugin.screenSharp 同一套算法）、平均差、最大差，另外找出兩邊有沒有整張位移。建置與執行見 run.sh */
import UIKit
import Capacitor
import CoreImage
import ImageIO
import Metal
import MetalKit
import QuartzCore
import WebKit

enum MacHook { static var frame: ((MTLTexture, MTLCommandBuffer) -> Void)?; static var web: WKWebView?; static var scale: CGFloat = 3 }
let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!, dev = MTLCreateSystemDefaultDevice()!, queue = dev.makeCommandQueue()!
let readCtx = CIContext(mtlDevice: dev, options: [.workingColorSpace: ABAIImageCore.linearP3, .workingFormat: CIFormat.RGBAh])
struct Pic { var w: Int, h: Int, px: [UInt8] }
func spin(_ s: Double) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

/// 測試照片：多層雜訊、細線、硬邊、字（有細節才看得出清不清楚）
func photo(_ w: Int, _ h: Int, _ url: URL) {
    var px = [UInt8](repeating: 255, count: w * h * 4), seed: UInt32 = 7
    func rnd() -> Double { seed = seed &* 1664525 &+ 1013904223; return Double(seed >> 8) / Double(1 << 24) }
    let N = 512, noise = (0..<(N * N)).map { _ in rnd() }
    func at(_ x: Double, _ y: Double) -> Double { let xi = Int(x), yi = Int(y), fx = x - Double(xi), fy = y - Double(yi), n = { (a: Int, b: Int) in noise[(b & (N - 1)) * N + (a & (N - 1))] }
        let u = n(xi, yi) * (1 - fx) + n(xi + 1, yi) * fx, v = n(xi, yi + 1) * (1 - fx) + n(xi + 1, yi + 1) * fx; return u * (1 - fy) + v * fy }
    for y in 0..<h { for x in 0..<w {
        let X = Double(x), Y = Double(y); var v = 0.0
        for (s, a) in [(260.0, 0.35), (64, 0.25), (18, 0.18), (6, 0.12), (2.6, 0.10)] { v += at(X / s + 9, Y / s + 5) * a }
        if (x + y) % 640 < 5 || x % 900 < 3 { v = v < 0.5 ? 0.95 : 0.05 }                 // 細線
        if x / 756 % 2 == 1, y / 672 % 2 == 1 { v = ((x / 14) + (y / 14)) % 2 == 0 ? 0.85 : 0.18 }   // 小格子（硬邊）
        let i = (y * w + x) * 4, g = min(1, max(0, v)); px[i] = UInt8(g * 235 + 12); px[i + 1] = UInt8(g * 205 + 20); px[i + 2] = UInt8(g * 170 + 30)
    } }
    px.withUnsafeMutableBytes { b in
        let c = CGContext(data: b.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: sRGB, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
        let d = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)!; CGImageDestinationAddImage(d, c.makeImage()!, nil); CGImageDestinationFinalize(d)
    }
}
func save(_ p: Pic, _ url: URL) { var px = p.px; px.withUnsafeMutableBytes { b in
    let c = CGContext(data: b.baseAddress, width: p.w, height: p.h, bitsPerComponent: 8, bytesPerRow: p.w * 4, space: sRGB, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    let d = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)!; CGImageDestinationAddImage(d, c.makeImage()!, nil); CGImageDestinationFinalize(d) } }
func cg(_ t: MTLTexture) -> CGImage { readCtx.createCGImage(CIImage(mtlTexture: t, options: [.colorSpace: ABAIImageCore.linearP3])!.oriented(.downMirrored), from: CGRect(x: 0, y: 0, width: t.width, height: t.height), format: .RGBA8, colorSpace: sRGB)! }

/// 系統合成器：contents 放在 frame（點），螢幕 k 倍，截出 crop（點）那一塊的實體像素
func screen(_ contents: CGImage, _ frame: CGRect, _ k: CGFloat, _ full: CGSize, linear: Bool = true) -> Pic {
    let W = Int((full.width * k).rounded()), H = Int((full.height * k).rounded())
    let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: W, height: H, mipmapped: false); d.usage = [.renderTarget, .shaderRead]; d.storageMode = .shared
    let t = dev.makeTexture(descriptor: d)!, root = CALayer(), scaled = CALayer(), l = CALayer()
    CATransaction.begin(); CATransaction.setDisableActions(true)
    root.frame = CGRect(x: 0, y: 0, width: W, height: H); root.backgroundColor = UIColor.black.cgColor;
    scaled.anchorPoint = .zero; scaled.position = .zero; scaled.bounds = CGRect(origin: .zero, size: full); scaled.transform = CATransform3DMakeScale(k, k, 1)
    l.contents = contents; l.contentsGravity = .resize; l.frame = CGRect(x: frame.minX, y: full.height - frame.maxY, width: frame.width, height: frame.height)   // 合成器的 y 朝上
    scaled.addSublayer(l); root.addSublayer(scaled); CATransaction.commit(); CATransaction.flush()
    let r = CARenderer(mtlTexture: t, options: [kCARendererColorSpace: sRGB, kCARendererMetalCommandQueue: queue]); r.layer = root; r.bounds = CGRect(x: 0, y: 0, width: W, height: H); spin(0.2)   // 圖層樹要等訊息迴圈跑過才交給合成器
    r.beginFrame(atTime: CACurrentMediaTime(), timeStamp: nil); r.addUpdate(r.bounds); r.render(); r.endFrame()
    let b = queue.makeCommandBuffer()!; b.commit(); b.waitUntilCompleted()
    var px = [UInt8](repeating: 0, count: W * H * 4); px.withUnsafeMutableBytes { t.getBytes($0.baseAddress!, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0) }
    for i in stride(from: 0, to: px.count, by: 4) { px.swapAt(i, i + 2) }
    var up = [UInt8](); up.reserveCapacity(px.count); for y in (0..<H).reversed() { up += px[(y * W * 4)..<((y + 1) * W * 4)] }
    return Pic(w: W, h: H, px: up)
}
func crop(_ p: Pic, _ r: CGRect) -> Pic { let x0 = max(0, Int(r.minX)), y0 = max(0, Int(r.minY)), x1 = min(p.w, Int(r.maxX)), y1 = min(p.h, Int(r.maxY)); var o = [UInt8](); o.reserveCapacity((x1 - x0) * (y1 - y0) * 4)
    for y in y0..<y1 { o += p.px[((y * p.w + x0) * 4)..<((y * p.w + x1) * 4)] }; return Pic(w: x1 - x0, h: y1 - y0, px: o) }
/// QAPlugin.screenSharp 同一套：每 48×48 一塊的細節量，回傳 a÷b 的中位數
func sharp(_ A: Pic, _ B: Pic) -> (Double, Int) {
    let w = A.w, h = A.h, T = 48
    func detail(_ g: [UInt8]) -> [Double] { func lum(_ x: Int, _ y: Int) -> Int { let i = (y * w + x) * 4; return (Int(g[i]) * 54 + Int(g[i + 1]) * 183 + Int(g[i + 2]) * 19) >> 8 }
        var out: [Double] = []
        for ty in stride(from: 1, to: h - 1 - T, by: T) { for tx in stride(from: 1, to: w - 1 - T, by: T) { var s = 0
            for y in ty..<(ty + T) { for x in tx..<(tx + T) { s += abs(4 * lum(x, y) - lum(x - 1, y) - lum(x + 1, y) - lum(x, y - 1) - lum(x, y + 1)) } }; out.append(Double(s) / Double(T * T)) } }
        return out }
    let r = zip(detail(A.px), detail(B.px)).filter { max($0, $1) > 1.2 }.map { $0 / max(0.01, $1) }.sorted(); return (r.isEmpty ? 0 : r[r.count / 2], r.count)
}
func diff(_ a: Pic, _ b: Pic) -> (max: Int, mean: Double) { var m = 0, s = 0; for i in stride(from: 0, to: a.px.count, by: 4) { var d = 0; for c in 0..<3 { d = max(d, abs(Int(a.px[i + c]) - Int(b.px[i + c]))) }; m = max(m, d); s += d }; return (m, Double(s) / Double(a.w * a.h)) }

let out = URL(fileURLWithPath: CommandLine.arguments[1]), dump = ProcessInfo.processInfo.environment["DUMP"].map { URL(fileURLWithPath: $0) }
let K: CGFloat = 3, page = CGSize(width: 390, height: 844)
let parent = UIView(frame: CGRect(origin: .zero, size: page)), web = WKWebView(frame: parent.bounds); parent.addSubview(web); MacHook.web = web
var bad = 0, seq = 0
let plugin = NativePreviewPlugin()
var last: MTLTexture?, lastAt = Date.distantPast
MacHook.frame = { tex, buffer in
    let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: tex.pixelFormat, width: tex.width, height: tex.height, mipmapped: false); d.usage = [.shaderRead]; d.storageMode = .shared
    guard let copy = tex.device.makeTexture(descriptor: d), let b = buffer.makeBlitCommandEncoder() else { return }
    b.copy(from: tex, to: copy); b.endEncoding(); buffer.addCompletedHandler { _ in DispatchQueue.main.async { last = copy; lastAt = Date() } }
}
/// 像網頁那樣送一次，回傳原生畫出來的那張與它在畫面上的位置
func native(_ o: [String: Any]) -> (CGImage, CGRect)? {
    seq += 1; last = nil; var p = o; p["seq"] = seq; p["amount"] = 1; p["hdr"] = false
    guard let call = CAPPluginCall(callbackId: "mac", options: JSTypes.coerceDictionaryToJSObject(p as NSDictionary, formattingDatesAsStrings: false) ?? [:], success: { _, _ in }, error: { e in print("  錯誤 \(e?.message ?? "")") }) else { return nil }
    plugin.show(call); spin(0.05)
    let end = Date().addingTimeInterval(20)
    while Date() < end { if let v = plugin.view { v.contentScaleFactor = K; v.setNeedsLayout(); v.layoutIfNeeded(); if !v.loading { autoreleasepool { v.draw() } } }; spin(0.05); if let v = plugin.view, !v.loading, last != nil { break } }
    spin(0.1); if let v = plugin.view, !v.loading { last = nil; autoreleasepool { v.draw() }; let e2 = Date().addingTimeInterval(3); while last == nil, Date() < e2 { spin(0.03) } }
    guard let v = plugin.view, let t = last else { return nil }
    return (cg(t), v.frame)
}
/* 網頁那邊：page.html 由 run.sh 產生（裡面有 utils/nativeEditPreview.ts 真正的 screenRectOf） */
var loaded = false
final class Nav: NSObject, WKNavigationDelegate { func webView(_ w: WKWebView, didFinish n: WKNavigation!) { loaded = true } }
let nav = Nav(); web.navigationDelegate = nav
web.loadFileURL(out.appendingPathComponent("page.html"), allowingReadAccessTo: out); do { let e = Date().addingTimeInterval(20); while !loaded, Date() < e { spin(0.05) } }
func js(_ code: String, _ args: [String: Any]) -> Any? { var res: Any?, done = false; web.callAsyncJavaScript(code, arguments: args, in: nil, in: .page) { r in switch r { case .success(let v): res = v; case .failure(let e): print("  網頁：\((e as NSError).userInfo)") }; done = true }; let e = Date().addingTimeInterval(60); while !done, Date() < e { spin(0.03) }; return res }
/// 把網頁現在的樣子截成 3 倍螢幕
func shot() -> Pic? { let c = WKSnapshotConfiguration(); c.snapshotWidth = NSNumber(value: Double(page.width * K / UIScreen.main.scale)); var img: UIImage?, done = false; web.takeSnapshot(with: c) { i, e in img = i; done = true; if let e = e { print("  截圖：\(e)") } }
    let e = Date().addingTimeInterval(30); while !done, Date() < e { spin(0.03) }; guard let g = img?.cgImage else { return nil }; return pic(g) }
func pic(_ c: CGImage) -> Pic { var px = [UInt8](repeating: 0, count: c.width * c.height * 4); px.withUnsafeMutableBytes { b in let g = CGContext(data: b.baseAddress, width: c.width, height: c.height, bitsPerComponent: 8, bytesPerRow: c.width * 4, space: sRGB, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!; g.interpolationQuality = .none; g.draw(c, in: CGRect(x: 0, y: 0, width: c.width, height: c.height)) }; return Pic(w: c.width, h: c.height, px: px) }
func high(_ c: CGImage, _ W: Int, _ H: Int) -> CGImage { let g = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: sRGB, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!; g.interpolationQuality = .high; g.draw(c, in: CGRect(x: 0, y: 0, width: W, height: H)); return g.makeImage()! }
/// 整張有沒有位移：把原生往上下左右各挪 1、2 個像素，看是不是反而比較像
func drift(_ a: Pic, _ b: Pic) -> (Int, Int) { var best = (0, 0), low = Int.max
    for dy in -2...2 { for dx in -2...2 { var s = 0; for y in stride(from: 8, to: a.h - 8, by: 5) { for x in stride(from: 8, to: a.w - 8, by: 5) { s += abs(Int(a.px[(y * a.w + x) * 4 + 1]) - Int(b.px[((y + dy) * a.w + x + dx) * 4 + 1])) } }; if s < low { low = s; best = (dx, dy) } } }
    return best }

/* 真的修圖頁量到的版面（390×844）：放大那層在 (0,56) 390×542，照片框置中 → 直式照片上緣常落在半個點 */
let area = CGRect(x: 0, y: 56, width: 390, height: 542)
func box(_ w: Int, _ h: Int) -> CGSize { let W = 358.0, k = min(W / Double(w), 510.0 / Double(h)); return CGSize(width: (Double(w) * k).rounded(.down), height: (Double(h) * k).rounded(.down)) }
var kinds: [(String, Int, Int, String, CGFloat, CGPoint)] = []
for kind in ["png", "jpeg", "heic"] { for (w, h) in [(3024, 4032), (4032, 3024)] { kinds.append(("沒放大", w, h, kind, 1, .zero)) } }
for (w, h) in [(3000, 3000), (1125, 2436)] { kinds.append(("沒放大", w, h, "png", 1, .zero)) }
for (k, t) in [(CGFloat(3), CGPoint(x: -430, y: -572)), (1.37, CGPoint(x: -71.3, y: -99.77)), (2.2, CGPoint(x: -300.41, y: -120.2)), (0.86, CGPoint(x: 27.3, y: 37.9))] { kinds.append(("放大 \(k) 倍", 3024, 4032, "png", k, t)) }
var shownWork = ""
for (name, w, h, kind, k, t) in kinds { autoreleasepool {
    let png = out.appendingPathComponent("preview-\(w)x\(h).png"); if !FileManager.default.fileExists(atPath: png.path) { photo(w, h, png) }
    var file = png
    if kind != "png" { file = out.appendingPathComponent("preview-\(w)x\(h).\(kind)"); let d = CGImageDestinationCreateWithURL(file as CFURL, "public.\(kind)" as CFString, 1, nil)!; CGImageDestinationAddImage(d, CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(png as CFURL, nil)!, 0, nil)!, [kCGImageDestinationLossyCompressionQuality: 0.95] as CFDictionary); CGImageDestinationFinalize(d) }
    let b = box(w, h)
    guard let r = js("return await setup(f,w,h,k,tx,ty)", ["f": shownWork == file.path ? "" : file.lastPathComponent, "w": Double(b.width), "h": Double(b.height), "k": Double(k), "tx": Double(t.x), "ty": Double(t.y)]) as? [Double], r.count == 8, let whole = shot() else { print("✗ \(name) \(kind) \(w)x\(h)：網頁沒畫出來"); bad += 1; return }
    shownWork = file.path
    let R = CGRect(x: r[0], y: r[1], width: r[2], height: r[3]), raw = CGRect(x: r[4], y: r[5], width: r[6], height: r[7]), vis = R.intersection(area)
    guard let (img, at) = native(["path": file.path, "x": vis.minX, "y": vis.minY, "w": vis.width, "h": vis.height, "maxSide": 1800, "photo": [R.minX, R.minY, R.width, R.height]]) else { print("✗ \(name) \(kind) \(w)x\(h)：原生沒畫出來"); bad += 1; return }
    let nat = screen(img, at, K, page), z = CGRect(x: (vis.minX * K).rounded(.up) + 3, y: (vis.minY * K).rounded(.up) + 3, width: (vis.width * K).rounded(.down) - 7, height: (vis.height * K).rounded(.down) - 7)
    let A = crop(whole, z), B = crop(nat, z), s = sharp(A, B), d = diff(A, B), m = drift(A, B)
    /* 截圖走的是 Core Graphics 的 CPU 縮放（權重比較粗，細節量會多 7～9%；放大時多出來的是很淡的階梯，跟原生最多差 5 階）；手機上是 GPU 縮放。
       所以沒放大時清晰度給到 120%，放大時不看清晰度，只看平均差；位移一律要是 0 */
    let ok = (k != 1 || (s.0 >= 0.9 && s.0 <= 1.2)) && d.mean < 4 && m == (0, 0); if !ok { bad += 1 }
    print("\(ok ? "✓" : "✗") \(kind) \(w)x\(h) \(name)：網頁的清晰度是原生的 \(Int((s.0 * 100).rounded()))%（比了 \(s.1) 塊），平均差 \(String(format: "%.2f", d.mean))、最大差 \(d.max)\(m == (0, 0) ? "，沒有位移" : "，整張位移 \(m)")；版面 \(String(format: "%.2f,%.2f", raw.minX, raw.minY)) → 上屏 \(String(format: "%.2f,%.2f", R.minX, R.minY))，原生放在像素 \(String(format: "%.2f,%.2f", at.minX * K, at.minY * K))")
    if let u = dump { save(A, u.appendingPathComponent("\(kind)-\(w)-\(k)-web.png")); save(B, u.appendingPathComponent("\(kind)-\(w)-\(k)-native.png")) }
} }
/* 轉向：手機拍的照片都靠 EXIF 記方向，8 種都要跟系統縮圖轉得一樣；寬高不整除時照網頁的無條件捨去 */
do { let png = CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(out.appendingPathComponent("preview-3000x3000.png") as CFURL, nil)!, 0, nil)!.cropping(to: CGRect(x: 120, y: 90, width: 2430, height: 1601))!
    for kind in ["heic", "jpeg"] { var worst = 0.0, sizes = true
        for o in 1...8 { autoreleasepool {
            let u = out.appendingPathComponent("orient\(o).\(kind)"), d = CGImageDestinationCreateWithURL(u as CFURL, "public.\(kind)" as CFString, 1, nil)!
            CGImageDestinationAddImage(d, png, [kCGImageDestinationLossyCompressionQuality: 0.95, kCGImagePropertyOrientation: o] as CFDictionary); CGImageDestinationFinalize(d)
            let mine = ABAIImageCore.downsample(u, maxPixel: 600, likeWeb: true)!, sys = CGImageSourceCreateThumbnailAtIndex(CGImageSourceCreateWithURL(u as CFURL, nil)!, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 600] as CFDictionary)!
            let long = 600, short = Int(1601.0 * 600 / 2430); if (mine.width, mine.height) != (o >= 5 ? (short, long) : (long, short)) { sizes = false; print("  方向 \(o)：大小 \(mine.width)x\(mine.height)") }
            worst = max(worst, diff(pic(high(mine, 60, 60)), pic(high(sys, 60, 60))).mean); try? FileManager.default.removeItem(at: u)
        } }
        let ok = worst < 6 && sizes; if !ok { bad += 1 }; print("\(ok ? "✓" : "✗") \(kind) 8 種拍照方向都轉對（跟系統縮圖比，平均差最大 \(String(format: "%.2f", worst))），寬高跟網頁一樣取整數") }
}
print(bad == 0 ? "修圖預覽：網頁和原生一樣清楚" : "✗ 修圖預覽：\(bad) 項沒過"); exit(bad == 0 ? 0 : 1)
