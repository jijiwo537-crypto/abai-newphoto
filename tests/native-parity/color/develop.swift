import Foundation
import Metal

/// 正式引擎（ABAIDevelop，逐像素浮點）vs 網頁版外觀（33³ 色彩表＋三線性內插，ABAIColorCore 已證明逐位元等於網頁）。
/// 指標：ΔE2000。關卡：對同一套公式逐像素精確值，99% < 0.5、最大 < 1.5；對網頁 33³ 色彩表（網頁自己也有格點內插誤差）只列數字。沒有 Metal 時印「略過」、以 2 結束。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/color/out")
let dev = ABAIDevelop.shared
guard dev.ready, let device = dev.device else { print("⏭ 略過：\(dev.setupError ?? "Metal 不可用")"); exit(2) }
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [[String: Any]]

func lab(_ r: Double, _ g: Double, _ b: Double) -> (Double, Double, Double) {
    func lin(_ v: Double) -> Double { let c = v / 255; return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
    let R = lin(r), G = lin(g), B = lin(b)
    let x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047, y = 0.2126729 * R + 0.7151522 * G + 0.0721750 * B, z = (0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883
    func f(_ t: Double) -> Double { t > 216.0 / 24389 ? cbrt(t) : (24389.0 / 27 * t + 16) / 116 }
    return (116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z)))
}
func de2000(_ a: (Double, Double, Double), _ b: (Double, Double, Double)) -> Double {
    let (L1, a1, b1) = a, (L2, a2, b2) = b
    let C1 = hypot(a1, b1), C2 = hypot(a2, b2), Cm = (C1 + C2) / 2
    let G = 0.5 * (1 - sqrt(pow(Cm, 7) / (pow(Cm, 7) + pow(25, 7))))
    let a1p = a1 * (1 + G), a2p = a2 * (1 + G), C1p = hypot(a1p, b1), C2p = hypot(a2p, b2)
    func hp(_ x: Double, _ y: Double) -> Double { if x == 0 && y == 0 { return 0 }; let h = atan2(y, x) * 180 / .pi; return h < 0 ? h + 360 : h }
    let h1 = hp(a1p, b1), h2 = hp(a2p, b2)
    let dL = L2 - L1, dC = C2p - C1p
    var dh = 0.0
    if C1p * C2p != 0 { dh = h2 - h1; if dh > 180 { dh -= 360 } else if dh < -180 { dh += 360 } }
    let dH = 2 * sqrt(C1p * C2p) * sin(dh * .pi / 360)
    let Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2
    var hm = h1 + h2
    if C1p * C2p != 0 { if abs(h1 - h2) > 180 { hm = h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2 } else { hm = (h1 + h2) / 2 } }
    let T = 1 - 0.17 * cos((hm - 30) * .pi / 180) + 0.24 * cos(2 * hm * .pi / 180) + 0.32 * cos((3 * hm + 6) * .pi / 180) - 0.20 * cos((4 * hm - 63) * .pi / 180)
    let SL = 1 + 0.015 * pow(Lm - 50, 2) / sqrt(20 + pow(Lm - 50, 2)), SC = 1 + 0.045 * Cmp, SH = 1 + 0.015 * Cmp * T
    let RT = -2 * sqrt(pow(Cmp, 7) / (pow(Cmp, 7) + pow(25, 7))) * sin(60 * exp(-pow((hm - 275) / 25, 2)) * .pi / 180)
    return sqrt(pow(dL / SL, 2) + pow(dC / SC, 2) + pow(dH / SH, 2) + RT * (dC / SC) * (dH / SH))
}

let N = 52, W = N * N, H = N
var img = [UInt8](repeating: 255, count: W * H * 4)
for b in 0..<N { for g in 0..<N { for r in 0..<N { let i = ((b * W) + g * N + r) * 4; img[i] = UInt8(r * 5); img[i + 1] = UInt8(g * 5); img[i + 2] = UInt8(b * 5) } } }
func tex(_ w: Int, _ h: Int, _ data: [UInt8]?) -> MTLTexture {
    let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
    td.usage = [.shaderRead, .shaderWrite]; td.storageMode = .shared
    let t = device.makeTexture(descriptor: td)!
    if let d = data { d.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) } }
    return t
}
let src = tex(W, H, img), out = tex(W, H, nil)
var films: [String: MTLTexture] = [:]
var failed = 0, skipped = 0
for c in meta {
    let i = c["i"] as! Int, name = c["name"] as! String, pj = c["params"] as! [String: Any]
    var p = ABAIColorCore.Params()
    func d(_ k: String) -> Double { (pj[k] as? NSNumber)?.doubleValue ?? 0 }
    p.exposure = d("exposure"); p.brightness = d("brightness"); p.contrast = d("contrast"); p.shadows = d("shadows"); p.highlights = d("highlights")
    p.whites = d("whites"); p.blacks = d("blacks"); p.temp = d("temp"); p.tint = d("tint"); p.sat = d("sat"); p.vib = d("vib")
    p.lutAmount = (pj["lutAmount"] as? NSNumber)?.doubleValue ?? 100
    p.grade = pj["grade"] as? [String: Any]
    if let h = pj["hsl"] as? [[String: Any]] { p.hsl = h.map { (($0["h"] as! NSNumber).doubleValue, ($0["s"] as! NSNumber).doubleValue, ($0["l"] as! NSNumber).doubleValue) } }
    if let cl = pj["curveLuts"] as? [String: [Int]] { let id = (0..<256).map { UInt8($0) }; p.curves = (cl["rgb"]!.map { UInt8($0) }, cl["r"]!.map { UInt8($0) }, id, id) }
    var film: MTLTexture? = nil, size = 0
    if let fid = pj["film"] as? String {
        size = c["filmSize"] as! Int
        if films[fid] == nil { films[fid] = dev.makeFilm([UInt8](try Data(contentsOf: dir.appendingPathComponent("film-\(fid).bin"))), size: size) }
        film = films[fid]
    }
    guard dev.run(dev.prepare(p, filmSize: size), src: src, film: film, dst: out, dither: false) else { print("✗ \(name)：執行失敗"); failed += 1; continue }
    var got = [UInt8](repeating: 0, count: W * H * 4)
    got.withUnsafeMutableBytes { out.getBytes($0.baseAddress!, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0) }
    let ref = [UInt8](try Data(contentsOf: dir.appendingPathComponent("bake33-\(i).bin")))
    let D = ABAIColorCore.makeDeveloper(p, film: (pj["film"] as? String).map { [UInt8](try! Data(contentsOf: dir.appendingPathComponent("film-\($0).bin"))) }, filmSize: size)
    var des = [Double](), exact = [Double](); des.reserveCapacity(W * H); exact.reserveCapacity(W * H)
    for px in 0..<(W * H) {
        let r = Double(img[px * 4]), g = Double(img[px * 4 + 1]), b = Double(img[px * 4 + 2])
        let fr = r / 255 * 32, fg = g / 255 * 32, fb = b / 255 * 32
        let r0 = min(32, Int(fr)), g0 = min(32, Int(fg)), b0 = min(32, Int(fb)), r1 = min(32, r0 + 1), g1 = min(32, g0 + 1), b1 = min(32, b0 + 1)
        let dr = fr - Double(r0), dg = fg - Double(g0), db = fb - Double(b0)
        var v = [0.0, 0.0, 0.0]
        for k in 0..<8 {
            let ri = k & 1 != 0 ? r1 : r0, gi = k & 2 != 0 ? g1 : g0, bi = k & 4 != 0 ? b1 : b0
            let w = (k & 1 != 0 ? dr : 1 - dr) * (k & 2 != 0 ? dg : 1 - dg) * (k & 4 != 0 ? db : 1 - db)
            for ch in 0..<3 { v[ch] += Double(ref[((bi * 33 + gi) * 33 + ri) * 4 + ch]) * w }
        }
        let mine = lab(Double(got[px * 4]), Double(got[px * 4 + 1]), Double(got[px * 4 + 2]))
        des.append(de2000(lab(v[0], v[1], v[2]), mine))
        let e = ABAIColorCore.exactPixel(D, img[px * 4], img[px * 4 + 1], img[px * 4 + 2])
        // 參考值也照輸出一樣取整成 8 位元：比的是引擎算得對不對，不是 8 位元取整本身的誤差
        exact.append(de2000(lab(e.0.rounded(), e.1.rounded(), e.2.rounded()), mine))
    }
    des.sort(); exact.sort()
    let st = { (a: [Double]) in (a.reduce(0, +) / Double(a.count), a[a.count * 99 / 100], a.last!) }
    let (em, e99, emx) = st(exact), (wm, w99, wmx) = st(des)
    // 關卡：跟「同一套公式逐像素精確算」比（引擎本身算對沒）；跟網頁 33³ 色彩表（網頁自己也有格點內插誤差）只列數字
    let ok = e99 < 0.5 && emx < 1.5
    if !ok { failed += 1 }
    print(String(format: "%@ %@：對公式 ΔE 平均 %.3f、99%% %.3f、最大 %.2f｜對網頁色彩表 平均 %.3f、99%% %.3f、最大 %.2f", ok ? "✓" : "✗", name, em, e99, emx, wm, w99, wmx))
}
// 局部陰影／亮部：GPU vs 逐像素精確（底圖雙邊上取樣 → 增益 → 亮部保護 → 線性光乘回 → 其餘色彩鏈）
do {
    let lj = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("local.json"))) as! [String: Any]
    let LW = lj["w"] as! Int, LH = lj["h"] as! Int
    let limg = [UInt8](try Data(contentsOf: dir.appendingPathComponent("local-img.bin")))
    let base = ABAIColorCore.buildLocalBase(limg, LW, LH)
    let btex = dev.makeLocalBase(base.data, base.w, base.h)!
    let lsrc = tex(LW, LH, limg), lout = tex(LW, LH, nil)
    for pc in lj["cases"] as! [[String: Any]] {
        var p = ABAIColorCore.Params()
        func d(_ key: String) -> Double { (pc[key] as? NSNumber)?.doubleValue ?? 0 }
        p.shadows = d("shadows"); p.highlights = d("highlights"); p.exposure = d("exposure"); p.contrast = d("contrast"); p.brightness = d("brightness")
        guard dev.run(dev.prepare(p, filmSize: 0, local: true), src: lsrc, film: nil, dst: lout, localBase: btex, dither: false) else { print("✗ 局部執行失敗"); failed += 1; continue }
        var got = [UInt8](repeating: 0, count: LW * LH * 4)
        got.withUnsafeMutableBytes { lout.getBytes($0.baseAddress!, bytesPerRow: LW * 4, from: MTLRegionMake2D(0, 0, LW, LH), mipmapLevel: 0) }
        let gain = ABAIColorCore.makeLocalGain(p), D = ABAIColorCore.makeDeveloper(p, film: nil, filmSize: 0, noSH: true)
        var es = [Double]()
        for y in 0..<LH { for x in 0..<LW {
            let i = (y * LW + x) * 4, r = Double(limg[i]), g = Double(limg[i + 1]), b = Double(limg[i + 2])
            let Y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
            let fx = (Double(x) + 0.5) / Double(LW) * Double(base.w) - 0.5, fy = (Double(y) + 0.5) / Double(LH) * Double(base.h) - 0.5
            let x0 = Int(floor(fx)), y0 = Int(floor(fy)), tx = fx - Double(x0), ty = fy - Double(y0)
            let cl = { (v: Int, m: Int) in min(m - 1, max(0, v)) }
            let xa = cl(x0, base.w), xb = cl(x0 + 1, base.w), ya = cl(y0, base.h), yb = cl(y0 + 1, base.h)
            let bv = { (xx: Int, yy: Int) in base.data[yy * base.w + xx] }
            let k = 1 / (0.12 * 0.12), rw = { (bb: Double) in 1 / (1 + (Y - bb) * (Y - bb) * k) }
            let b00 = bv(xa, ya), b10 = bv(xb, ya), b01 = bv(xa, yb), b11 = bv(xb, yb)
            let w00 = (1 - tx) * (1 - ty) * rw(b00), w10 = tx * (1 - ty) * rw(b10), w01 = (1 - tx) * ty * rw(b01), w11 = tx * ty * rw(b11)
            let ws = w00 + w10 + w01 + w11
            let B = min(1, max(0, ws > 1e-6 ? (w00 * b00 + w10 * b10 + w01 * b01 + w11 * b11) / ws : (b00 + b10 + b01 + b11) * 0.25))
            let f = B * 1024, j = min(1023, Int(f))
            var kk = gain[j] + (gain[j + 1] - gain[j]) * (f - Double(j))
            let M = max(r, g, b) / 255, mL = ABAIColorCore.srgbToLinear(M)
            if kk > 1 { let t = M <= 0.75 ? 0 : M >= 1 ? 1 : (M - 0.75) / 0.25; kk = 1 + (kk - 1) * (1 - t * t * (3 - 2 * t)); let cap = mL > 1e-6 ? 1 / mL : kk; kk = kk < cap ? kk : (cap < 1 ? 1 : cap) }
            let enc = { (v: Double) in ABAIColorCore.linearToSrgb(min(1, max(0, ABAIColorCore.srgbToLinear(v / 255) * kk))) * 255 }
            let lr = enc(r), lg = enc(g), lb = enc(b)
            let e = D.color(ABAIColorCore.f32(D.fast.toLinear(lr)), ABAIColorCore.f32(D.fast.toLinear(lg)), ABAIColorCore.f32(D.fast.toLinear(lb)))
            es.append(de2000(lab(e.0.rounded(), e.1.rounded(), e.2.rounded()), lab(Double(got[i]), Double(got[i + 1]), Double(got[i + 2]))))
        } }
        es.sort()
        let mean = es.reduce(0, +) / Double(es.count), p99 = es[es.count * 99 / 100], mx = es.last!
        let ok = p99 < 0.5 && mx < 1.5
        if !ok { failed += 1 }
        print(String(format: "%@ 局部 %@：對公式 ΔE 平均 %.3f、99%% %.3f、最大 %.2f", ok ? "✓" : "✗", "\(pc)", mean, p99, mx))
    }
}
print(failed == 0 ? "正式引擎外觀：全部在門檻內（略過 \(skipped) 組調色輪）" : "✗ \(failed) 組超過門檻（略過 \(skipped) 組）")
exit(failed == 0 ? 0 : 1)
