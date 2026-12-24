/* 拼圖原生照片層的比對（只在 Mac 上跑，不裝到手機）：
   用 App 真正的 NativeCollageLayerPlugin.update() 收下瀏覽器測試存出來的資料、用真正的 draw() 畫一張，
   疊上網頁那層，跟「網頁自己畫整張」比。建置與執行見同資料夾的 run.sh。

   layer <資料夾> <作品…>            每種作品比一次
   檢查：① 位置、順序、顏色（容許縮圖演算法不同造成的細微差） ② 照片邊、遮罩邊有沒有縫（底色換成洋紅，一個像素都不能露）
         ③ 放大著送同一份資料，換回一倍後位置一點都不能變、畫出來一模一樣（有整體特效時：光暈、雜訊也要留在照片上）
         ④ 有整體特效時：照片格子外（底色、間隔）一個像素都不能被特效動到 */
import UIKit
import Capacitor
import CoreImage
import ImageIO
import Metal
import MetalKit

enum MacHook { static var frame: ((MTLTexture, MTLCommandBuffer) -> Void)? }

let P3 = CGColorSpace(name: CGColorSpace.displayP3)!
struct Pic { var w: Int, h: Int, px: [UInt8] }   // 顯示 P3、RGBA8、已乘透明度

func load(_ url: URL) -> Pic? {
    guard let s = CGImageSourceCreateWithURL(url as CFURL, nil), let cg = CGImageSourceCreateImageAtIndex(s, 0, nil) else { return nil }
    var px = [UInt8](repeating: 0, count: cg.width * cg.height * 4)
    let ok = px.withUnsafeMutableBytes { b -> Bool in
        guard let c = CGContext(data: b.baseAddress, width: cg.width, height: cg.height, bitsPerComponent: 8, bytesPerRow: cg.width * 4, space: P3, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        c.setBlendMode(.copy); c.interpolationQuality = .none
        c.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height)); return true
    }
    return ok ? Pic(w: cg.width, h: cg.height, px: px) : nil
}
func save(_ p: Pic, _ url: URL) {
    var px = p.px
    px.withUnsafeMutableBytes { b in
        guard let c = CGContext(data: b.baseAddress, width: p.w, height: p.h, bitsPerComponent: 8, bytesPerRow: p.w * 4, space: P3, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
              let cg = c.makeImage(), let d = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { return }
        CGImageDestinationAddImage(d, cg, nil); CGImageDestinationFinalize(d)
    }
}
/// 網頁那層疊到原生畫面上（螢幕合成：顯示色域的編碼值、已乘透明度）
func over(_ top: Pic, _ base: Pic) -> Pic {
    var o = base
    for i in stride(from: 0, to: o.px.count, by: 4) {
        let a = Int(top.px[i + 3]); if a == 0 { continue }
        for k in 0..<4 { o.px[i + k] = UInt8(min(255, Int(top.px[i + k]) + (Int(base.px[i + k]) * (255 - a) + 127) / 255)) }
    }
    return o
}
struct Diff { var maxd = 0, at = "", mean = 0.0, over8 = 0, over24 = 0 }
func diff(_ a: Pic, _ b: Pic) -> Diff {
    var r = Diff(), sum = 0
    guard a.w == b.w, a.h == b.h else { r.maxd = 999; r.at = "大小不同 \(a.w)x\(a.h)／\(b.w)x\(b.h)"; return r }
    for i in stride(from: 0, to: a.px.count, by: 4) {
        var d = 0; for k in 0..<3 { d = max(d, abs(Int(a.px[i + k]) - Int(b.px[i + k]))) }
        sum += d; if d > 8 { r.over8 += 1 }; if d > 24 { r.over24 += 1 }
        if d > r.maxd { r.maxd = d; r.at = "\((i / 4) % a.w),\(i / 4 / a.w)" }
    }
    r.mean = Double(sum) / Double(a.w * a.h); return r
}
/// 清楚程度：相鄰像素差的總和（差 4 階以內不算，那是防止色階斷層的細微抖動）；16×16 一塊的平均色差多少（看整片顏色、光暈位置）
func sharpness(_ p: Pic) -> Double {
    var s = 0
    for y in 1..<p.h { for x in 1..<p.w { let i = (y * p.w + x) * 4 + 1, v = Int(p.px[i]); s += max(0, abs(v - Int(p.px[i - 4])) - 4) + max(0, abs(v - Int(p.px[i - p.w * 4])) - 4) } }
    return Double(s)
}
func blockDiff(_ a: Pic, _ b: Pic) -> (Double, String) {
    var mx = 0.0, at = ""
    for y in stride(from: 0, through: a.h - 16, by: 16) { for x in stride(from: 0, through: a.w - 16, by: 16) { for k in 0..<3 {
        var s = 0
        for j in 0..<16 { for i in 0..<16 { let q = ((y + j) * a.w + x + i) * 4 + k; s += Int(a.px[q]) - Int(b.px[q]) } }
        let v = abs(Double(s)) / 256; if v > mx { mx = v; at = "\(x),\(y)" }
    } } }
    return (mx, at)
}
func diffPic(_ a: Pic, _ b: Pic, _ gain: Int) -> Pic {
    var o = a; for i in 0..<o.px.count { o.px[i] = i % 4 == 3 ? 255 : UInt8(min(255, abs(Int(a.px[i]) - Int(b.px[i])) * gain)) }; return o
}

let readCtx = CIContext(mtlDevice: MTLCreateSystemDefaultDevice()!, options: [.workingColorSpace: ABAIImageCore.linearP3, .workingFormat: CIFormat.RGBAh])
func spin(_ s: Double) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }

final class Stage {
    let plugin = NativeCollageLayerPlugin(), v = ABAICollageLayerView.make()!
    var drawn = -1, errors: [String] = [], last: MTLTexture?, missing: [String] = [], frames = 0, asked = false
    init(size: CGSize, k: CGFloat, px: CGSize) {
        plugin.view = v
        v.onDrawn = { [weak self] g in self?.drawn = g }
        v.onError = { [weak self] g, e in self?.errors.append("\(g)：\(e)") }
        v.bounds = CGRect(origin: .zero, size: size); v.center = CGPoint(x: size.width / 2, y: size.height / 2)
        v.autoResizeDrawable = false; v.contentScaleFactor = k; v.drawableSize = px
    }
    /// 送一份資料，只在原生自己說要畫的時候才畫（跟手機一樣）：多久回報畫好（nil＝一直沒回報）
    func quietly(_ payload: [String: Any], timeout: Double = 3) -> Double? {
        let gen = (payload["generation"] as? NSNumber)?.intValue ?? 0
        drawn = -1; asked = false
        guard let call = CAPPluginCall(callbackId: "mac", options: JSTypes.coerceDictionaryToJSObject(payload as NSDictionary, formattingDatesAsStrings: false) ?? [:], success: { [weak self] r, _ in
            if r?.data?["needWork"] as? Bool == true { self?.asked = true }
        }, error: { _ in }) else { return nil }
        plugin.update(call)
        let t0 = Date()
        while Date().timeIntervalSince(t0) < timeout {
            if v.drawQueued { autoreleasepool { v.draw() } }
            spin(0.02)
            if drawn == gen { return Date().timeIntervalSince(t0) }
        }
        return nil
    }
    /// 送一份資料、等原生回報畫好，拿最後那一格
    func show(_ payload: [String: Any], timeout: Double = 12) -> Pic? {
        let gen = (payload["generation"] as? NSNumber)?.intValue ?? 0
        drawn = -1; last = nil
        MacHook.frame = { [weak self] tex, buffer in
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: tex.pixelFormat, width: tex.width, height: tex.height, mipmapped: false)
            d.usage = [.shaderRead]; d.storageMode = .shared
            guard let copy = tex.device.makeTexture(descriptor: d), let b = buffer.makeBlitCommandEncoder() else { return }
            b.copy(from: tex, to: copy); b.endEncoding()
            buffer.addCompletedHandler { _ in DispatchQueue.main.async { self?.last = copy; self?.frames += 1 } }
        }
        let call = CAPPluginCall(callbackId: "mac", options: JSTypes.coerceDictionaryToJSObject(payload as NSDictionary, formattingDatesAsStrings: false) ?? [:], success: { [weak self] r, _ in
            if let m = r?.data?["missing"] as? [String] { self?.missing += m }
            if r?.data?["needWork"] as? Bool == true { self?.asked = true }
        }, error: { [weak self] e in self?.errors.append("update：\(e?.message ?? "不明")") })
        guard let call = call else { return nil }
        plugin.update(call)
        let end = Date().addingTimeInterval(timeout)
        spin(0.05)
        while Date() < end {
            autoreleasepool { v.draw() }
            spin(0.08)
            if drawn == gen, v.lastDrawReady, v.inFlight == 0 { break }
        }
        if ProcessInfo.processInfo.environment["WHY"] != nil { print("  回報 \(drawn)／要 \(gen)／手上 \(v.generation)，格子 \(v.cells.count)，畫好 \(v.lastDrawReady)，在途 \(v.inFlight)，缺色表 \(missing)，有圖 \(last != nil)，畫布 \(String(describing: v.sceneRect))，照片 \(v.cells.first.map { $0.path } ?? "")，讀得到 \(v.cells.first.map { ABAIImageCore.fileURL(from: $0.path) != nil } ?? false)") }
        spin(0.1)
        guard drawn == gen, let t = last, let im = CIImage(mtlTexture: t, options: [.colorSpace: ABAIImageCore.linearP3]) else { return nil }
        var px = [UInt8](repeating: 0, count: t.width * t.height * 4)
        let up = im.transformed(by: CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(t.height)))
        px.withUnsafeMutableBytes { readCtx.render(up, toBitmap: $0.baseAddress!, rowBytes: t.width * 4, bounds: CGRect(x: 0, y: 0, width: t.width, height: t.height), format: .RGBA8, colorSpace: P3) }
        return Pic(w: t.width, h: t.height, px: px)
    }
}

func num(_ o: Any?) -> CGFloat { CGFloat((o as? NSNumber)?.doubleValue ?? 0) }
func mapBox(_ o: [String: Any], _ xs: [String], _ ys: [String], _ fx: (CGFloat) -> CGFloat, _ fy: (CGFloat) -> CGFloat) -> [String: Any] {
    var m = o; for k in xs where o[k] != nil { m[k] = NSNumber(value: Double(fx(num(o[k])))) }; for k in ys where o[k] != nil { m[k] = NSNumber(value: Double(fy(num(o[k])))) }; return m
}
/// 整份資料的位置套一個「放大＋平移」（網頁放大時送的就是螢幕上的位置）
func mapped(_ p: [String: Any], _ t: CGAffineTransform) -> [String: Any] {
    let fx = { (x: CGFloat) in x * t.a + t.tx }, fy = { (y: CGFloat) in y * t.d + t.ty }, s = t.a, sc = { (v: CGFloat) in v * s }
    var o = p
    o["cells"] = (p["cells"] as? [[String: Any]] ?? []).map { c -> [String: Any] in
        var m = mapBox(c, ["l", "r", "ix"], ["t", "b", "iy"], fx, fy); m = mapBox(m, ["iw"], ["ih"], sc, sc)
        if let q = c["seam"] as? [String: Any] { m["seam"] = mapBox(mapBox(q, ["ex"], ["ey"], fx, fy), ["ew", "el", "er"], ["eh", "et", "eb"], sc, sc) }
        return m
    }
    for k in ["fills", "backs"] { if let a = p[k] as? [[String: Any]] { o[k] = a.map { mapBox($0, ["l", "r"], ["t", "b"], fx, fy) } } }
    for k in ["solid", "canvas"] { if let a = p[k] as? [String: Any] { o[k] = mapBox(a, ["l", "r"], ["t", "b"], fx, fy) } }
    if let a = p["bleed"] as? [String: Any] { o["bleed"] = mapBox(a, ["l", "r", "fl", "fr"], ["t", "b", "ft", "fb"], fx, fy) }
    if let a = p["scene"] as? [String: Any] { o["scene"] = mapBox(mapBox(a, ["l"], ["t"], fx, fy), ["w"], ["h"], sc, sc) }
    if let a = p["spatial"] as? [String: Any] { o["spatial"] = mapBox(a, ["l", "r"], ["t", "b"], fx, fy) }   // w、h 是工作複本的像素數，不是位置
    return o
}
func recolour(_ p: [String: Any]) -> [String: Any] {
    var o = p
    func m(_ q: [String: Any]) -> [String: Any] { var z = q; z["cr"] = 255; z["cg"] = 0; z["cb"] = 255; return z }
    if let s = p["solid"] as? [String: Any] { o["solid"] = m(s) }
    if let f = p["fills"] as? [[String: Any]] { o["fills"] = f.map(m) }
    if let f = p["backs"] as? [[String: Any]] { o["backs"] = f.map(m) }
    return o
}

/// 網頁那層照瀏覽器的做法貼到螢幕像素：位置對齊整數像素、縮到那個大小
func onScreen(_ web: Pic, _ r: CGRect, _ W: Int, _ H: Int) -> Pic {
    var px = web.px, out = [UInt8](repeating: 0, count: W * H * 4)
    px.withUnsafeMutableBytes { b in
        guard let s = CGContext(data: b.baseAddress, width: web.w, height: web.h, bitsPerComponent: 8, bytesPerRow: web.w * 4, space: P3, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue), let cg = s.makeImage() else { return }
        out.withUnsafeMutableBytes { o in
            guard let c = CGContext(data: o.baseAddress, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: P3, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            c.interpolationQuality = .medium
            c.draw(cg, in: CGRect(x: r.minX, y: CGFloat(H) - r.maxY, width: r.width, height: r.height))
        }
    }
    return Pic(w: W, h: H, px: out)
}
/// 看得到底色（洋紅）的像素：紅、藍都比綠高很多才算。inside 以外不看
func gaps(_ got: Pic, _ ref: Pic, _ inside: CGRect) -> (n: Int, at: String) {
    var n = 0, at = ""
    for y in max(0, Int(inside.minY))..<min(got.h, Int(inside.maxY)) { for x in max(0, Int(inside.minX))..<min(got.w, Int(inside.maxX)) {
        let i = (y * got.w + x) * 4
        /* 換底色前後不一樣的像素＝這裡看得到底色 */
        let d = max(abs(Int(got.px[i]) - Int(ref.px[i])), abs(Int(got.px[i + 1]) - Int(ref.px[i + 1])), abs(Int(got.px[i + 2]) - Int(ref.px[i + 2])))
        if d > 2 { n += 1; if at.isEmpty { at = "\(x),\(y)" } }
    } }
    return (n, at)
}
let q64 = { (v: CGFloat) -> CGFloat in (v * 64).rounded() / 64 }   // WebKit 量出來的位置是 1/64 點一格
func quantised(_ p: [String: Any]) -> [String: Any] {
    var o = p
    o["cells"] = (p["cells"] as? [[String: Any]] ?? []).map { c -> [String: Any] in
        var m = mapBox(c, ["l", "r", "ix", "iw"], ["t", "b", "iy", "ih"], q64, q64)
        if let q = c["seam"] as? [String: Any] { m["seam"] = mapBox(q, ["ex", "ew", "el", "er"], ["ey", "eh", "et", "eb"], q64, q64) }
        return m
    }
    for k in ["fills", "backs"] { if let a = p[k] as? [[String: Any]] { o[k] = a.map { mapBox($0, ["l", "r"], ["t", "b"], q64, q64) } } }
    for k in ["solid", "canvas"] { if let a = p[k] as? [String: Any] { o[k] = mapBox(a, ["l", "r"], ["t", "b"], q64, q64) } }
    if let a = p["bleed"] as? [String: Any] { o["bleed"] = mapBox(a, ["l", "r", "fl", "fr"], ["t", "b", "ft", "fb"], q64, q64) }
    if let a = p["scene"] as? [String: Any] { o["scene"] = mapBox(a, ["l", "w"], ["t", "h"], q64, q64) }
    if let a = p["spatial"] as? [String: Any] { o["spatial"] = mapBox(a, ["l", "r"], ["t", "b"], q64, q64) }
    return o
}

let args = CommandLine.arguments
guard args.count >= 3 else { print("用法：layer <資料夾> <作品…>"); exit(2) }
let dir = URL(fileURLWithPath: args[1]), dump = ProcessInfo.processInfo.environment["DUMP"].map { URL(fileURLWithPath: $0) }
var bad = 0
/* 拖滑桿（DRAG=1）：12/25 使用者回報「單張編輯時滑桿拖到 1 就是 100 的效果，回到 0 才正常」。
   每 16 毫秒送一個新強度（跟手指拖動一樣），收下每一格真的上屏的畫面：
   ① 停在 1 跟沒有特效差不多（不能像 100） ② 100 → 1 拖動中畫面要一直跟著變 ③ 從 0 往上拖，一格都不能跳到很強的效果 */
func dragCheck(_ name: String, _ payload: [String: Any], _ st: Stage) -> Bool {
    let main = ["soft": "soft", "fringe": "fringeIntensity", "blur": "blur", "leak": "leakOpacity", "noise": "colorNoise"], id = String(name.split(separator: "-").last ?? ""), key = main[id] ?? id, all = payload["spatial"] != nil
    var gen = 100
    func at(_ s: Double) -> [String: Any] {
        gen += 1; var p = payload; p["generation"] = gen
        if all, var sp = p["spatial"] as? [String: Any], var fx = sp["fx"] as? [String: Any] {
            fx[key] = NSNumber(value: s); sp["fx"] = fx; sp["fxKey"] = "drag\(s)"; p["spatial"] = sp
            if s == 0 { p["spatial"] = nil; p["spatialOff"] = true }
        }
        if var cs = p["cells"] as? [[String: Any]] {
            for i in cs.indices { if var o = cs[i]["optics"] as? [String: Any], o[key] != nil { o[key] = NSNumber(value: s); cs[i]["optics"] = s == 0 ? nil : o } }
            p["cells"] = cs
        }
        return p
    }
    guard let none = st.show(at(0)), let low = st.show(at(1)), let full = st.show(at(100)) else { print("✗ \(name)｜拖滑桿：沒有畫好 \(st.errors)"); return false }
    let F = diff(full, none).mean, L = diff(low, none).mean
    /* 上屏的每一格縮成 1/8 存起來（只比強弱，不比細節） */
    var shots: [(t: Double, px: [UInt8])] = []; let t0 = Date(); let W = none.w / 8, H = none.h / 8
    func small(_ q: Pic) -> [UInt8] { var o = [UInt8](repeating: 0, count: W * H * 3); for y in 0..<H { for x in 0..<W { for c in 0..<3 { o[(y * W + x) * 3 + c] = q.px[((y * 8 + 4) * q.w + x * 8 + 4) * 4 + c] } } }; return o }
    func gap(_ a: [UInt8], _ b: [UInt8]) -> Double { var t = 0; for i in a.indices { t += abs(Int(a[i]) - Int(b[i])) }; return Double(t) / Double(max(1, a.count)) }
    let film: (MTLTexture, MTLCommandBuffer) -> Void = { tex, buffer in
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: tex.pixelFormat, width: tex.width, height: tex.height, mipmapped: false); d.usage = [.shaderRead]; d.storageMode = .shared
        guard let copy = tex.device.makeTexture(descriptor: d), let b = buffer.makeBlitCommandEncoder() else { return }
        b.copy(from: tex, to: copy); b.endEncoding()
        buffer.addCompletedHandler { _ in DispatchQueue.main.async {
            guard let im = CIImage(mtlTexture: copy, options: [.colorSpace: ABAIImageCore.linearP3]) else { return }
            var px = [UInt8](repeating: 0, count: copy.width * copy.height * 4)
            let up = im.transformed(by: CGAffineTransform(scaleX: 1, y: -1).translatedBy(x: 0, y: -CGFloat(copy.height)))
            px.withUnsafeMutableBytes { readCtx.render(up, toBitmap: $0.baseAddress!, rowBytes: copy.width * 4, bounds: CGRect(x: 0, y: 0, width: copy.width, height: copy.height), format: .RGBA8, colorSpace: P3) }
            shots.append((Date().timeIntervalSince(t0), small(Pic(w: copy.width, h: copy.height, px: px))))
        } }
    }
    func drag(_ v: [Double]) -> [Double] {   // 回傳拖動中每一格離「沒有特效」多遠（0＝沒有、1＝拉滿）
        shots = []; MacHook.frame = film; defer { MacHook.frame = nil }
        for s in v {
            guard let call = CAPPluginCall(callbackId: "mac", options: JSTypes.coerceDictionaryToJSObject(at(s) as NSDictionary, formattingDatesAsStrings: false) ?? [:], success: { _, _ in }, error: { _ in }) else { continue }
            st.plugin.update(call); let end = Date().addingTimeInterval(0.016)
            repeat { if st.v.drawQueued { autoreleasepool { st.v.draw() } }; spin(0.002) } while Date() < end
        }
        spin(0.4)
        let n0 = small(none), f = max(0.001, gap(small(full), n0)); return shots.map { gap($0.px, n0) / f }
    }
    _ = st.show(at(100))
    let down = drag(stride(from: 98.0, through: 1, by: -2).map { $0 } + [1, 1, 1, 1, 1, 1])
    let steps = zip(down, down.dropFirst()).filter { abs($0 - $1) > 0.004 }.count
    _ = st.show(at(100)); _ = st.show(at(0))
    let up = drag((1...12).map(Double.init)), jump = up.max() ?? 0
    /* 測試照片很平滑，有些特效本來就只差不到 1 級：停在 1 差不到 0.6 級＝看不出來也算對；拉滿都不到 0.3 級的不看「有沒有跟著變」 */
    let near = L < F * 0.25 || L < 0.6, moves = steps >= 6 || F < 0.3, calm = jump < 0.6
    print("\(near && moves && calm ? "✓" : "✗") \(name)｜拖滑桿：停在 1 差 \(String(format: "%.2f", L)) 級、拉滿差 \(String(format: "%.2f", F)) 級；100→1 拖動中畫面換了 \(steps) 次（上屏 \(down.count) 格）；0→12 拖動中最強到拉滿的 \(Int(jump * 100))%（上屏 \(up.count) 格）")
    return near && moves && calm
}
let dragOnly = ProcessInfo.processInfo.environment["DRAG"] != nil
for name in args.dropFirst(2) { autoreleasepool {
    guard let d = try? Data(contentsOf: dir.appendingPathComponent(name + ".json")), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any], var payload = j["payload"] as? [String: Any],
          let web = load(dir.appendingPathComponent(name + "-web.png")), let want = load(dir.appendingPathComponent(name + "-b.png")) else { print("✗ \(name)：讀不到資料"); bad += 1; return }
    let W = Int(num(j["W"])), H = Int(num(j["H"])), k = num(j["kx"])
    let size = CGSize(width: CGFloat(W) / k, height: CGFloat(H) / k), px = CGSize(width: W, height: H)
    payload["generation"] = 11
    /* 自我檢查（確定這支測試抓得到問題）：BREAK=bleed 拿掉多畫的那圈、BREAK=cell 讓第一格少半點 → 都應該要失敗 */
    if ProcessInfo.processInfo.environment["BREAK"] == "bleed" { payload["bleed"] = nil }
    if ProcessInfo.processInfo.environment["BREAK"] == "cell", var cs = payload["cells"] as? [[String: Any]] {
        for i in cs.indices { cs[i]["r"] = NSNumber(value: Double(num(cs[i]["r"])) - 0.5) }; payload["cells"] = cs; payload["bleed"] = nil
    }
    let st = Stage(size: size, k: k, px: px)
    if dragOnly { if !dragCheck(name, payload, st) { bad += 1 }; return }
    guard let nat = st.show(payload) else { print("✗ \(name)：原生沒有畫好（\(st.errors.joined(separator: "；"))，畫了 \(st.frames) 格）"); bad += 1; return }
    let got = over(web, nat), r = diff(got, want), n = Double(W * H)
    /* 特效（作品名稱 fx- 開頭，見 scene/fx.cjs）：看平均、一塊一塊的顏色、清楚程度（按著＝放手＝這一張，原生只有一套畫法）。
       單張照片的特效網頁和原生各自在不同解析度算，雜訊粗細不同 → 只比顏色；柔光ll 的亮部門檻看整張亮度分布，邊界會挪一點 → 容許多一點 */
    let effect = name.hasPrefix("fx-"), all = payload["spatial"] != nil, own = (payload["cells"] as? [[String: Any]] ?? []).contains { $0["optics"] != nil }
    let bk = effect ? blockDiff(got, want) : (0, ""), clear = effect ? sharpness(got) / max(1, sharpness(want)) : 1
    if effect { print("  \(name)：一塊最多差 \(String(format: "%.1f", bk.0))（\(bk.1)）、清楚程度 \(String(format: "%.0f", clear * 100))%\(all ? "" : "（整體沒有特效）")") }
    /* 噪點圖樣每次開 App 重新亂數（網頁也是），逐點一定不同 → 只比一塊一塊的顏色和清楚程度；馬賽克、切片的一塊邊界會差一個像素 */
    let grain = name.contains("noise"), blocky = name.contains("Mosaic") || name.contains("Slice")
    let ok = (effect ? r.mean < (grain ? 20 : 2.5) && bk.0 < (blocky ? 26 : name.contains("ExposureSpill") || grain ? 14 : 8) && (own || (clear > 0.9 && clear < 1.11)) : r.mean < 1.2 && Double(r.over24) < n * 0.002) && st.errors.isEmpty && st.missing.isEmpty
    print("\(ok ? "✓" : "✗") \(name)：\(W)x\(H) 平均差 \(String(format: "%.3f", r.mean))，差超過 8 的 \(String(format: "%.3f", Double(r.over8) / n * 100))%、超過 24 的 \(String(format: "%.4f", Double(r.over24) / n * 100))%，最大 \(r.maxd)（\(r.at)）\(st.errors.isEmpty ? "" : "，錯誤 \(st.errors.prefix(2))")")
    if !ok { bad += 1 }
    /* 空格子、滿版沒有照片的地方本來就看得到底色：只比「換底色前後」有沒有不一樣 */
    let emptyCells = name.contains("empty")
    /* ④ 特效只能動照片那幾格：把同一份資料的整體特效拿掉再畫一次，照片格子外要一模一樣 */
    if all, let cells = payload["cells"] as? [[String: Any]] {
        var bare = payload; bare["spatial"] = nil; bare["spatialOff"] = true; bare["generation"] = 12
        if let plain = st.show(bare) {
            var inside = [Bool](repeating: false, count: W * H)
            let e = { (v: CGFloat) -> Int in Int((v * k + 0.001).rounded()) }
            for c in cells { for y in max(0, e(num(c["t"])))..<min(H, e(num(c["b"]))) { for x in max(0, e(num(c["l"])))..<min(W, e(num(c["r"]))) { inside[y * W + x] = true } } }
            var outN = 0, changed = 0, at = ""
            for i in 0..<(W * H) {
                let d = max(abs(Int(plain.px[i * 4]) - Int(nat.px[i * 4])), abs(Int(plain.px[i * 4 + 1]) - Int(nat.px[i * 4 + 1])), abs(Int(plain.px[i * 4 + 2]) - Int(nat.px[i * 4 + 2])))
                if inside[i] { if d > 2 { changed += 1 } } else if d > 0 { outN += 1; if at.isEmpty { at = "\(i % W),\(i / W)" } }
            }
            let ok4 = outN == 0 && changed > 0   // 平滑的測試照片上朦朧、VHS 變化很小，有變就算
            print("\(ok4 ? "✓" : "✗") \(name)｜特效只動照片：格子外變了 \(outN) 個像素\(at.isEmpty ? "" : "（\(at)）")，格子裡變了 \(changed * 100 / (W * H))%")
            if !ok4 { bad += 1 }
        } else { print("✗ \(name)：拿掉特效後沒有畫好 \(st.errors)"); bad += 1 }
        payload["generation"] = 13
        guard let again = st.show(payload) else { print("✗ \(name)：特效加回來沒有畫好 \(st.errors)"); bad += 1; return }
        let back = diff(again, nat); if back.maxd > 0 { print("✗ \(name)：特效拿掉再加回來畫面差 \(back.maxd)（\(back.at)）"); bad += 1 }
    }
    /* ⑤ 12/24 手機上「全部照片」套柔光後一直沒回報畫好：同一份再送一次要回報；換了內容卻沒帶工作複本要跟網頁要；補送後要畫好 */
    if all, let sp = payload["spatial"] as? [String: Any] {
        var light = sp; for q in ["data", "w", "h"] { light[q] = nil }
        var p = payload; p["spatial"] = light; p["cubes"] = [[String: Any]](); p["generation"] = 14
        let same = st.quietly(p)
        var ok5 = same != nil && !st.asked, note = "同一份再送 \(same.map { String(format: "%.2f 秒回報", $0) } ?? "沒有回報")"
        if sp["series"] as? Bool != true, let wk = sp["work"] as? String {
            light["work"] = wk + "x"; p["spatial"] = light; p["generation"] = 15
            let early = st.quietly(p, timeout: 0.6), asked = st.asked
            var full = sp; full["work"] = wk + "x"; p["spatial"] = full; p["generation"] = 16
            let later = st.quietly(p)
            ok5 = ok5 && early == nil && asked && later != nil
            note += "；沒帶工作複本：\(asked ? "有要求補送" : "沒有要求補送")\(early == nil ? "" : "、卻先回報畫好")，補送後 \(later.map { String(format: "%.2f 秒回報", $0) } ?? "沒有回報")"
        }
        print("\(ok5 ? "✓" : "✗") \(name)｜不會停在半路：\(note)")
        if !ok5 { bad += 1 }
        payload["generation"] = 17
        guard let again = st.show(payload) else { print("✗ \(name)：換回原本那份沒有畫好 \(st.errors)"); bad += 1; return }
        let back = diff(again, nat); if back.maxd > 0 { print("✗ \(name)：繞一圈回來畫面差 \(back.maxd)（\(back.at)）"); bad += 1 }
    }
    /* ② 縫：真正的螢幕倍率（3 倍、2 倍）、畫面左上角在小數位置，底色換成洋紅再畫一次，拼圖範圍內一個像素都不能露 */
    if !emptyCells, !all {   // 有整體特效時底色也是特效的來源（光、雜訊會取到旁邊的底色），換底色本來就會變；沒有特效的同一種版面已經查過縫
        for (scale, left, top) in [(CGFloat(3), CGFloat(16), CGFloat(195.328125)), (3, 15.671875, 79.25), (2, 16.328125, 129.40625)] {
            let sw = Int((size.width + left * 2) * scale), sh = Int((size.height + top + 40) * scale), full = CGSize(width: CGFloat(sw) / scale, height: CGFloat(sh) / scale)
            var moved = mapped(payload, CGAffineTransform(translationX: left, y: top))
            for q in ["view", "workspace"] { moved[q] = nil }
            moved["view"] = ["l": NSNumber(value: 0), "t": NSNumber(value: 0), "r": NSNumber(value: Double(full.width)), "b": NSNumber(value: Double(full.height))]
            moved["cam"] = nil
            let r = CGRect(x: (left * scale).rounded(), y: (top * scale).rounded(), width: ((left + size.width) * scale).rounded() - (left * scale).rounded(), height: ((top + size.height) * scale).rounded() - (top * scale).rounded())
            let s1 = Stage(size: full, k: scale, px: CGSize(width: sw, height: sh))
            moved["generation"] = 21
            guard let p1 = s1.show(moved) else { print("✗ \(name)：\(scale) 倍沒有畫好 \(s1.errors)"); bad += 1; continue }
            var pink = recolour(moved); pink["generation"] = 22
            guard let p2 = s1.show(pink) else { print("✗ \(name)：\(scale) 倍換底色沒有畫好 \(s1.errors)"); bad += 1; continue }
            let top2 = onScreen(web, r, sw, sh), g = gaps(over(top2, p2), over(top2, p1), r.insetBy(dx: 1, dy: 1)), edge = gaps(over(top2, p2), over(top2, p1), r)
            print("\(g.n == 0 ? "✓" : "✗") \(name)｜\(Int(scale)) 倍、左上角 \(left),\(top)：露出底色 \(g.n) 個像素\(g.n > 0 ? "（\(g.at)）" : "")，最外緣一圈 \(edge.n - g.n)")
            if g.n > 0 { bad += 1 }
            if let q = dump, g.n > 0 { save(over(top2, p2), q.appendingPathComponent("\(name)-gap\(Int(scale)).png")) }
        }
    }
    /* ③ 放大著重送：網頁送的是螢幕上的位置（WebKit 量到 1/64 點），換回一倍後每一格、底色、多畫範圍都要跟原本一模一樣，畫出來也一模一樣 */
    if let cam = payload["cam"] as? [String: Any] {
        let v = st.v, before = (v.cells, v.solid?.rect, v.fills.map { $0.rect }, v.bleed)
        var worst: CGFloat = 0, same = true, times = 0
        for (i, z) in [(1.37, 12.5, -33.2), (2.913, -140.7, 88.1), (6.0, 400.0, 512.0), (1.0, 0.0, 0.0)].enumerated() {
            var c = cam; c["k"] = z.0; c["tx"] = z.1; c["ty"] = z.2; c["rest"] = true; c["on"] = true; c["fit"] = true
            let kk = CGFloat(z.0), t = CGAffineTransform(a: kk, b: 0, c: 0, d: kk, tx: num(cam["cx"]) + CGFloat(z.1) - kk * num(cam["cx"]), ty: num(cam["cy"]) + CGFloat(z.2) - kk * num(cam["cy"]))
            var p = quantised(mapped(payload, t)); p["cam"] = c; p["whole"] = true; p["generation"] = 31 + i
            guard let q = st.show(p) else { print("✗ \(name)：放大 \(z.0) 倍重送沒有畫好 \(st.errors)"); bad += 1; continue }
            times += 1
            for (a, b) in zip(v.cells, before.0) { worst = max(worst, abs(a.place.minX - b.place.minX), abs(a.place.maxX - b.place.maxX), abs(a.place.minY - b.place.minY), abs(a.rect.minX - b.rect.minX), abs(a.rect.maxX - b.rect.maxX), abs(a.rect.minY - b.rect.minY), abs(a.rect.maxY - b.rect.maxY)) }
            if v.cells.count != before.0.count || v.solid?.rect != before.1 || v.fills.map({ $0.rect }) != before.2 || v.bleed?.frame != before.3?.frame { same = false }
            let r2 = diff(q, nat); if r2.maxd > 0 { same = false; print("  放大 \(z.0) 倍重送後畫面差 \(r2.maxd)（\(r2.at)），平均 \(r2.mean)") }
        }
        let ok3 = same && worst == 0 && times == 4
        print("\(ok3 ? "✓" : "✗") \(name)｜放大著重送 4 次：照片最多移動 \(worst) 點，畫面\(same ? "一模一樣" : "有變")")
        if !ok3 { bad += 1 }
    }
    if let q = dump { save(got, q.appendingPathComponent(name + "-got.png")); save(nat, q.appendingPathComponent(name + "-native.png")); save(diffPic(got, want, 8), q.appendingPathComponent(name + "-diff.png")) }
} }
print(bad == 0 ? "原生照片層（真正的 Swift）：\(args.count - 2) 組都對" : "✗ 原生照片層：\(bad) 項不對")
exit(bad == 0 ? 0 : 1)
