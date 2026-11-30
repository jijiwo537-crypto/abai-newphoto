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
