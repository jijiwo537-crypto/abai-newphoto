import Foundation

/// sRGB（0…255）→ CIELAB（D65），以及 ΔE2000。比對測試共用。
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


/// 診斷：畫面上「有畫東西」的範圍（跟底色 #20242a 差夠多的像素）、重心、面積。
/// 比對沒過時印出網頁 vs 原生各自的範圍，一眼看出是位置偏、大小不同還是字型不同。
func inkBox(_ px: [UInt8], _ W: Int, _ H: Int) -> String {
    var x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0, sx = 0.0, sy = 0.0
    for y in 0..<H { for x in 0..<W {
        let i = (y * W + x) * 4
        let d = abs(Int(px[i]) - 0x20) + abs(Int(px[i + 1]) - 0x24) + abs(Int(px[i + 2]) - 0x2a)
        if d > 60 { n += 1; sx += Double(x); sy += Double(y); x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) }
    } }
    if n == 0 { return "（空白）" }
    return String(format: "x %d～%d、y %d～%d、重心 (%.1f, %.1f)、面積 %d", x0, x1, y0, y1, sx / Double(n), sy / Double(n), n)
}

/// 這個程式目前佔用的記憶體（MB，診斷用）
func residentMB() -> Double {
    var info = mach_task_basic_info()
    var count = mach_msg_type_number_t(MemoryLayout<mach_task_basic_info>.size / MemoryLayout<natural_t>.size)
    let kr = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(MACH_TASK_BASIC_INFO), $0, &count) } }
    return kr == KERN_SUCCESS ? Double(info.resident_size) / 1_048_576 : -1
}

/// 「肉眼看起來一樣」的比對（文字、符號、物件、整張畫面用）：
/// ① 排版要一樣：有畫東西的範圍每邊差 ≤ 1px、加權重心差 ≤ 1px、加權面積差 ≤ 8%（字變粗、大小不對會差 15% 以上），
///    逐點原始平均 ΔE < 1（整體偏 1px 會超過）
/// ② 顏色容許 1px 內的反鋸齒位移：每個像素跟對方 3×3 鄰近像素裡最接近的比（雙向取大）
///    —— 邊緣灰階差一點（肉眼看不出）不算錯，真的畫錯（位置、顏色、形狀）還是會抓到
struct VisualResult { let ok: Bool; let mean: Double; let p99: Double; let maxDE: Double; let bigFrac: Double; let rawMean: Double; let layout: String }
/// 有畫東西的範圍（門檻像素）＋依「跟底色差多少」加權的重心與面積：邊緣半透明的像素按比例算，
/// 反鋸齒差一點不會讓面積、重心跳動（符號、細線的邊緣像素比例很高）
private func inkStats(_ px: [UInt8], _ W: Int, _ H: Int) -> (x0: Int, x1: Int, y0: Int, y1: Int, cx: Double, cy: Double, n: Double) {
    var x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0.0, sx = 0.0, sy = 0.0
    for y in 0..<H { for x in 0..<W {
        let i = (y * W + x) * 4
        let d = abs(Int(px[i]) - 0x20) + abs(Int(px[i + 1]) - 0x24) + abs(Int(px[i + 2]) - 0x2a)
        if d > 60 { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) }
        let w = Double(min(d, 300)) / 300
        n += w; sx += w * Double(x); sy += w * Double(y)
    } }
    return (x0, x1, y0, y1, n > 0 ? sx / n : 0, n > 0 ? sy / n : 0, n)
}
func visualCompare(_ a: [UInt8], _ g: [UInt8], _ W: Int, _ H: Int) -> VisualResult {
    func L(_ px: [UInt8], _ p: Int) -> (Double, Double, Double) { lab(Double(px[p * 4]), Double(px[p * 4 + 1]), Double(px[p * 4 + 2])) }
    var e = [Double](); e.reserveCapacity(W * H); var big = 0, raw = 0.0
    for y in 0..<H { for x in 0..<W {
        let p = y * W + x
        let la = L(a, p), lg = L(g, p)
        var d = de2000(la, lg); raw += d
        if d > 1 {
            // 雙向：原生這點在網頁鄰近找得到、網頁這點在原生鄰近也找得到，才算反鋸齒位移
            var ba = d, bg = d
            for dy in -1...1 { for dx in -1...1 where dx != 0 || dy != 0 {
                let xx = x + dx, yy = y + dy
                guard xx >= 0, yy >= 0, xx < W, yy < H else { continue }
                let q = yy * W + xx
                ba = min(ba, de2000(la, L(g, q))); bg = min(bg, de2000(lg, L(a, q)))
            } }
            d = max(ba, bg)
        }
        e.append(d); if d > 10 { big += 1 }
    } }
    e.sort()
    let mean = e.reduce(0, +) / Double(max(1, e.count)), p99 = e[e.count * 99 / 100]
    let sa = inkStats(a, W, H), sg = inkStats(g, W, H)
    var layout = ""
    if sa.n > 0 || sg.n > 0 {
        let edge = max(abs(sa.x0 - sg.x0), abs(sa.x1 - sg.x1), abs(sa.y0 - sg.y0), abs(sa.y1 - sg.y1))
        let cd = hypot(sa.cx - sg.cx, sa.cy - sg.cy), area = abs(sa.n - sg.n) / max(1, sg.n)
        if edge > 1 || cd > 1 || area > 0.08 { layout = String(format: "排版不同（邊 %dpx、重心 %.2fpx、面積 %.1f%%）", edge, cd, area * 100) }
    }
    let bigFrac = Double(big) / Double(W * H)
    let rawMean = raw / Double(max(1, W * H))
    // 逐點原始平均 < 1：整體偏 1px（鄰近比對會放過）在這裡抓
    return VisualResult(ok: layout.isEmpty && mean < 0.3 && p99 < 3 && bigFrac < 0.002 && rawMean < 1, mean: mean, p99: p99, maxDE: e.last ?? 0, bigFrac: bigFrac, rawMean: raw / Double(max(1, W * H)), layout: layout)
}
