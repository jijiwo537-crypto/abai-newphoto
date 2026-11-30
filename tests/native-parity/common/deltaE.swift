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

