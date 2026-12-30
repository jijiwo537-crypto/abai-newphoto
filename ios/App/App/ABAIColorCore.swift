import Foundation

/// 原生色彩核心：utils/photoToneMath.ts ＋ utils/photoPixelCore.ts（processPixels 的主表）＋ utils/lutBake.ts 的逐行移植。
///
/// 網頁版是標準答案（tests/native-parity）：同一組參數烤出來的 33³ 色彩表要跟網頁版逐位元一樣。
/// 為了這一點，網頁版存在 Float32Array 裡的中間值，這裡一律先轉成 Float 再轉回 Double（同樣被截成 32 位元），
/// 其餘照 JavaScript 的 64 位元算。調色輪（utils/colorGrade）下一步移植，這裡先不支援（有給就回報）。
enum ABAIColorCore {

    // MARK: 調色輪（utils/colorGrade.ts、utils/grade/*）
    struct GradeFast { var hdrZ: [Double]?; var hdrG: [Double]?; var off = [Double](), L = [Double](), E = [Double](), K = [Double](), m = [Double](), logS = [Double](), logM = [Double](), logH = [Double](); var wheels = false }
    static let WHEEL_NEUTRAL: [(String, Double, Bool)] = [("lift", 0, true), ("gamma", 0, true), ("gain", 1, true), ("offset", 25, false), ("logSh", 0, false), ("logMid", 0, false), ("logHi", 0, false)]
    static let HDR_ZONES: [(String, Bool, Double)] = [("black", true, -3.5), ("dark", true, -2.0), ("shadow", true, 0.75), ("light", false, -0.75), ("highlight", false, 1.5), ("specular", false, 2.2)]
    static let HDR_EDGE = 0.6, KR = 0.2126, KG = 0.7152, KB = 0.0722
    static func num(_ v: Any?, _ d: Double) -> Double { if let n = v as? NSNumber, n.doubleValue.isFinite { return n.doubleValue }; return d }
    static func makeGrade(_ g0: [String: Any]?) -> GradeFast? {
        guard let g0 = g0 else { return nil }
        let EPS = 1e-6
        // normGrade：缺的補預設
        var W: [String: [String: Double]] = [:]
        for (id, n, _) in WHEEL_NEUTRAL {
            let w = g0[id] as? [String: Any]
            W[id] = Dictionary(uniqueKeysWithValues: ["y", "r", "g", "b"].map { ($0, num(w?[$0], n)) })
        }
        var H: [String: [String: Double]] = [:]
        let hj = g0["hdr"] as? [String: Any]
        for (id, _, range) in HDR_ZONES {
            let z = hj?[id] as? [String: Any]
            H[id] = ["x": num(z?["x"], 0), "y": num(z?["y"], 0), "exp": num(z?["exp"], 0), "sat": num(z?["sat"], 1), "range": num(z?["range"], range), "falloff": num(z?["falloff"], 1)]
        }
        let gj = hj?["global"] as? [String: Any]
        H["global"] = ["x": num(gj?["x"], 0), "y": num(gj?["y"], 0), "exp": num(gj?["exp"], 0), "sat": num(gj?["sat"], 1)]
        let hdrNeutral: ([String: Double]) -> Bool = { abs($0["x"]!) < EPS && abs($0["y"]!) < EPS && abs($0["exp"]!) < EPS && abs($0["sat"]! - 1) < EPS }
        let wheelNeutral: (String, Double, Bool) -> Bool = { id, n, hasY in
            let w = W[id]!; return ["r", "g", "b"].allSatisfy { abs(w[$0]! - n) < EPS } && (!hasY || abs(w["y"]! - n) < EPS)
        }
        let wheelsId = WHEEL_NEUTRAL.allSatisfy { wheelNeutral($0.0, $0.1, $0.2) }
        let hdrId = (HDR_ZONES.map { $0.0 } + ["global"]).allSatisfy { hdrNeutral(H[$0]!) }
        if wheelsId && hdrId { return nil }
        var G = GradeFast(hdrZ: nil, hdrG: nil)
        if !hdrId {
            func bal(_ x: Double, _ y: Double) -> (Double, Double, Double) { let cb = x * HDR_EDGE, cr = y * HDR_EDGE; let r = 1.5748 * cr, b = 1.8556 * cb; return (r, -(KR * r + KB * b) / KG, b) }
            var z = [Double](repeating: 0, count: 48)
            for (i, d) in HDR_ZONES.enumerated() {
                let w = H[d.0]!, (r, g, b) = bal(w["x"]!, w["y"]!)
                let vals = [w["range"]!, max(0, w["falloff"]!), d.1 ? 1 : 0, r + w["exp"]!, g + w["exp"]!, b + w["exp"]!, w["sat"]!, hdrNeutral(w) ? 0 : 1]
                for k in 0..<8 { z[i * 8 + k] = f32(vals[k]) }
            }
            let gw = H["global"]!, (r, g, b) = bal(gw["x"]!, gw["y"]!)
            G.hdrZ = z; G.hdrG = [r + gw["exp"]!, g + gw["exp"]!, b + gw["exp"]!, gw["sat"]!].map(f32)
        }
        if !wheelsId {
            let gExp = { (v: Double) in pow(2, -1.5 * v) }
            let f3 = { (fn: (String) -> Double) in ["r", "g", "b"].map { f32(fn($0)) } }
            G.wheels = true
            G.off = f3 { (W["offset"]![$0]! - 25) * 0.01 }; G.L = f3 { W["lift"]![$0]! }; G.E = f3 { gExp(W["gamma"]![$0]!) }; G.K = f3 { W["gain"]![$0]! }
            G.m = [W["lift"]!["y"]!, gExp(W["gamma"]!["y"]!), W["gain"]!["y"]!].map(f32)
            G.logS = f3 { W["logSh"]![$0]! }; G.logM = f3 { W["logMid"]![$0]! }; G.logH = f3 { W["logHi"]![$0]! }
        }
        return G
    }
    static func gsstep(_ e0: Double, _ e1: Double, _ x: Double) -> Double { let t = min(1, max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
    static func gToSrgb(_ v: Double) -> Double { v <= 0.0031308 ? v * 12.92 : 1.055 * pow(max(v, 0), 1 / 2.4) - 0.055 }
    /// applyGrade：c 是 0…255（呼叫端已截成 32 位元），回傳 0…255（呼叫端再截）
    static func applyGrade(_ G: GradeFast, _ c: (Double, Double, Double)) -> (Double, Double, Double) {
        var x = [c.0 / 255, c.1 / 255, c.2 / 255]
        if let z = G.hdrZ, let gl = G.hdrG {
            var L = x.map { srgbToLinear(min(1, max(0, $0))) }
            let ev = log2(max(KR * L[0] + KG * L[1] + KB * L[2], 1.0 / 4096) / 0.18)
            var gr = 0.0, gg = 0.0, gb = 0.0, S = 1.0
            for i in 0..<6 {
                let o = i * 8
                if z[o + 7] == 0 { continue }
                let range = z[o], falloff = z[o + 1]
                let t = falloff < 1e-3 ? (ev >= range ? 1.0 : 0.0) : gsstep(range - falloff / 2, range + falloff / 2, ev)
                let w = z[o + 2] > 0.5 ? 1 - t : t
                gr += w * z[o + 3]; gg += w * z[o + 4]; gb += w * z[o + 5]
                S *= 1 + (z[o + 6] - 1) * w
            }
            L[0] *= pow(2, gr); L[1] *= pow(2, gg); L[2] *= pow(2, gb)
            var Y = KR * L[0] + KG * L[1] + KB * L[2]
            for i in 0..<3 { L[i] = max(0, Y + S * (L[i] - Y)) }
            L[0] *= pow(2, gl[0]); L[1] *= pow(2, gl[1]); L[2] *= pow(2, gl[2])
            Y = KR * L[0] + KG * L[1] + KB * L[2]
            for i in 0..<3 { L[i] = max(0, Y + gl[3] * (L[i] - Y)) }
            let m = max(L[0], L[1], L[2]), k = m > 1 ? 1 / m : 1
            for i in 0..<3 { x[i] = gToSrgb(L[i] * k) }
        }
        if G.wheels {
            let prim = { (v: Double, L: Double, E: Double, K: Double) in pow(max((v + L * (1 - v)) * K, 0), E) }
            for i in 0..<3 { x[i] = prim(x[i] + G.off[i], G.L[i], G.E[i], G.K[i]) }
            let y0 = KR * x[0] + KG * x[1] + KB * x[2], dy = prim(y0, G.m[0], G.m[1], G.m[2]) - y0
            for i in 0..<3 { x[i] += dy }
            let Y = KR * x[0] + KG * x[1] + KB * x[2]
            let wS = 1 - gsstep(0.333 - 0.12, 0.333 + 0.12, Y), wH = gsstep(0.55 - 0.12, 0.55 + 0.12, Y), wM = max(0, 1 - wS - wH)
            for i in 0..<3 { x[i] = min(1, max(0, x[i] + G.logS[i] * wS + G.logM[i] * wM + G.logH[i] * wH)) }
        }
        let o = x.map { v -> Double in let q = v * 255; return q < 0 ? 0 : q > 255 ? 255 : q }
        return (o[0], o[1], o[2])
    }

    struct Params {
        var exposure = 0.0, brightness = 0.0, contrast = 0.0, shadows = 0.0, highlights = 0.0
        var whites = 0.0, blacks = 0.0, temp = 0.0, tint = 0.0, sat = 0.0, vib = 0.0
        var lutAmount = 100.0
        /// 8 個色帶 (h, s, l)，−100…100
        var hsl: [(h: Double, s: Double, l: Double)] = Array(repeating: (0, 0, 0), count: 8)
        /// 曲線編輯器已經算好的 256 項表（rgb、r、g、b）；nil＝沒有曲線
        var curves: (rgb: [UInt8], r: [UInt8], g: [UInt8], b: [UInt8])? = nil
        /// 調色輪（params.grade，跟網頁同一個 JSON 結構）；nil＝沒有
        var grade: [String: Any]? = nil
    }

    @inline(__always) static func f32(_ v: Double) -> Double { Double(Float(v)) }
    @inline(__always) static func clamp01(_ v: Double) -> Double { v < 0 ? 0 : v > 1 ? 1 : v }

    static func srgbToLinear(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
    static func linearToSrgb(_ v: Double) -> Double { v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1 / 2.4) - 0.055 }
    static func exposureEv(_ v: Double) -> Double { let t = max(-1, min(1, v / 100)); return 4 * t * (0.4 + 0.6 * abs(t)) }

    // MARK: 保留色相的曲線（photoToneMath.hueTone）
    @inline(__always) static func hueTone(_ f: (Double) -> Double, _ c: inout (Double, Double, Double)) {
        let r = c.0, g = c.1, b = c.2
        if r >= g {
            if g >= b { let hi = f(r), lo = f(b); c.0 = hi; c.2 = lo; c.1 = r > b ? lo + (hi - lo) * (g - b) / (r - b) : hi }
            else if r >= b { let hi = f(r), lo = f(g); c.0 = hi; c.1 = lo; c.2 = r > g ? lo + (hi - lo) * (b - g) / (r - g) : hi }
            else { let hi = f(b), lo = f(g); c.2 = hi; c.1 = lo; c.0 = b > g ? lo + (hi - lo) * (r - g) / (b - g) : hi }
        } else {
            if r >= b { let hi = f(g), lo = f(b); c.1 = hi; c.2 = lo; c.0 = g > b ? lo + (hi - lo) * (r - b) / (g - b) : hi }
            else if g >= b { let hi = f(g), lo = f(r); c.1 = hi; c.0 = lo; c.2 = g > r ? lo + (hi - lo) * (b - r) / (g - r) : hi }
            else { let hi = f(b), lo = f(r); c.2 = hi; c.0 = lo; c.1 = b > r ? lo + (hi - lo) * (g - r) / (b - r) : hi }
        }
    }

    // MARK: 自然飽和度
    static func sstep(_ a: Double, _ b: Double, _ x: Double) -> Double { let t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t) }
    static let SKIN_PROTECT = 0.7
    static func skinWeight(_ r: Double, _ g: Double, _ b: Double) -> Double {
        let mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b)
        let ch = mx - mn
        if mx <= 0 || ch <= 0 { return 0 }
        let s = ch / mx
        var h = mx == r ? 60 * ((g - b) / ch) : mx == g ? 60 * ((b - r) / ch + 2) : 60 * ((r - g) / ch + 4)
        if h > 180 { h -= 360 }
        let hueW = sstep(-12, 5, h) * (1 - sstep(38, 55, h))
        let satW = sstep(0.06, 0.15, s) * (1 - sstep(0.6, 0.85, s))
        return hueW * satW * sstep(0.03, 0.1, mx / 255)
    }
    static func vibranceGain(_ vib: Double, _ r: Double, _ g: Double, _ b: Double) -> Double {
        if vib == 0 { return 1 }
        if vib < 0 { return max(0, 1 + vib) }
        let mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b)
        let s = mx == 0 ? 0 : (mx - mn) / mx
        return 1 + vib * (1 - s * s) * (1 - SKIN_PROTECT * skinWeight(r, g, b))
    }

    // MARK: 白平衡
    static let BRADFORD: [Double] = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296]
    static let BRADFORD_INV: [Double] = [0.9869929, -0.1470543, 0.1599627, 0.4323053, 0.5183603, 0.0492912, -0.0085287, 0.0400428, 0.9684867]
    static let SRGB_TO_XYZ: [Double] = [0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.0721750, 0.0193339, 0.1191920, 0.9503041]
    static let XYZ_TO_SRGB: [Double] = [3.2404542, -1.5371385, -0.4985314, -0.9692660, 1.8760108, 0.0415560, 0.0556434, -0.2040259, 1.0572252]
    static func mul(_ a: [Double], _ b: [Double]) -> [Double] {
        var o = [Double](repeating: 0, count: 9)
        for r in 0..<3 { for c in 0..<3 { for k in 0..<3 { o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c] } } }
        return o
    }
    static func apply3(_ m: [Double], _ x: Double, _ y: Double, _ z: Double) -> [Double] {
        [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]
    }
    /// JavaScript 的 t ** 3 就是 Math.pow(t, 3)
    static func planckXy(_ t0: Double) -> (Double, Double) {
        let t = max(1667, min(25000, t0))
        let x = t <= 4000
            ? -0.2661239e9 / pow(t, 3) - 0.2343589e6 / pow(t, 2) + 0.8776956e3 / t + 0.179910
            : -3.0258469e9 / pow(t, 3) + 2.1070379e6 / pow(t, 2) + 0.2226347e3 / t + 0.240390
        let y = t <= 2222 ? -1.1063814 * pow(x, 3) - 1.34811020 * pow(x, 2) + 2.18555832 * x - 0.20219683
            : t <= 4000 ? -0.9549476 * pow(x, 3) - 1.37418593 * pow(x, 2) + 2.09137015 * x - 0.16748867
            : 3.0817580 * pow(x, 3) - 5.87338670 * pow(x, 2) + 3.75112997 * x - 0.37001483
        return (x, y)
    }
    static let D65_MIRED = 1e6 / 6504
    static func whiteBalanceMatrix(_ temp: Double, _ tint: Double) -> [Double]? {
        if temp == 0 && tint == 0 { return nil }
        let mired = max(40, D65_MIRED - (temp / 100) * 45)
        let k = 1e6 / mired
        let (x0, y0) = planckXy(k), (x1, y1) = planckXy(k * 1.01)
        var nx = -(y1 - y0), ny = x1 - x0
        let h = hypot(nx, ny); let nl = h == 0 ? 1 : h
        nx /= nl; ny /= nl; if ny < 0 { nx = -nx; ny = -ny }
        let off = (tint / 100) * 0.015
        let sx = x0 + nx * off, sy = y0 + ny * off
        let src = [sx / sy, 1, (1 - sx - sy) / sy], dst = [0.95047, 1, 1.08883]
        let sL = apply3(BRADFORD, src[0], src[1], src[2]), dL = apply3(BRADFORD, dst[0], dst[1], dst[2])
        let gain: [Double] = [dL[0] / sL[0], 0, 0, 0, dL[1] / sL[1], 0, 0, 0, dL[2] / sL[2]]
        var m = mul(XYZ_TO_SRGB, mul(BRADFORD_INV, mul(gain, mul(BRADFORD, SRGB_TO_XYZ))))
        let w = apply3(m, 1, 1, 1), yw = 0.2126 * w[0] + 0.7152 * w[1] + 0.0722 * w[2]
        m = m.map { $0 / yw }
        return m
    }

    // MARK: 色調曲線
    static let TONE_SIZE = 1024, PIVOT = 0.46, KNEE = 0.55
    static func softTop(_ x: Double, _ knee: Double, _ peak: Double) -> Double {
        if peak <= 1 || x <= knee { return x }
        let a = (peak - 1) / (1 - knee), t = (x - knee) / (peak - knee)
        return knee + (1 - knee) * min(1, ((1 + a) * t) / (1 + a * t))
    }
    static let WHITES_UP = 0.25, WHITES_DOWN = 0.1, BLACKS_DOWN = 0.25, BLACKS_UP = 0.1
    static func endPoints(_ x0: Double, _ w: Double, _ k: Double) -> Double {
        var x = x0
        if w != 0 {
            x += w * (w > 0 ? WHITES_UP : WHITES_DOWN) * x * x * x * x
            if w > 0 { x = softTop(x, 0.85, 1 + w * WHITES_UP) }
        }
        if k != 0 {
            let u = 1 - x
            x += k * (k > 0 ? BLACKS_UP : BLACKS_DOWN) * u * u * u * u
            if k < 0 { x = 1 - softTop(1 - x, 0.85, 1 - k * BLACKS_DOWN) }
        }
        return x
    }
    static let SH_GAIN = 0.85
    static func shadowBand(_ x: Double) -> Double { x * pow(1 - x, 3) / 0.10546875 }
    static func highlightBand(_ x: Double) -> Double { pow(x, 3) * (1 - x) / 0.10546875 }
    static func shDelta(_ x: Double, _ s: Double, _ h: Double) -> Double {
        (s != 0 ? -s * SH_GAIN * 0.105 * shadowBand(x) : 0) + (h != 0 ? h * SH_GAIN * 0.105 * highlightBand(x) : 0)
    }

    struct ToneStage { var tone: [Double]?; var ev: Double; var peak: Double; var wb: [Double]?; var sat: Double }
    static func makeToneStage(_ p: Params, noSH: Bool = false) -> ToneStage {
        let ev = exposureEv(p.exposure), wb = whiteBalanceMatrix(p.temp, p.tint)
        let wbPeak = wb.map { max($0[0] + $0[1] + $0[2], $0[3] + $0[4] + $0[5], $0[6] + $0[7] + $0[8]) } ?? 1
        let peak = wbPeak * pow(2, ev)
        let b = p.brightness / 100, c = p.contrast / 100, s = noSH ? 0 : p.shadows / 100, h = noSH ? 0 : p.highlights / 100
        let wh = p.whites / 100, bk = -p.blacks / 100
        var tone: [Double]? = nil
        if b != 0 || c != 0 || s != 0 || h != 0 || wh != 0 || bk != 0 {
            var t = [Double](repeating: 0, count: TONE_SIZE + 1)
            let gamma = pow(2, -b * 0.8), g = pow(2, c * (c > 0 ? 0.9 : 0.6))
            for i in 0...TONE_SIZE {
                var x = Double(i) / Double(TONE_SIZE)
                if b != 0 { x = pow(x, gamma) }
                if c != 0 { x = x < PIVOT ? PIVOT * pow(x / PIVOT, g) : 1 - (1 - PIVOT) * pow((1 - x) / (1 - PIVOT), g) }
                if s != 0 { x += shDelta(x, s, 0) }
                if h != 0 { x += shDelta(x, 0, h) }
                if wh != 0 || bk != 0 { x = endPoints(x, wh, bk) }
                t[i] = f32(clamp01(x))            // Float32Array
            }
            tone = t
        }
        let sv = p.sat / 100
        return ToneStage(tone: tone, ev: ev, peak: peak, wb: wb, sat: sv < 0 ? 1 + sv : 1 + 0.8 * sv)
    }
    @inline(__always) static func lookup(_ t: [Double], _ x: Double) -> Double {
        let f = clamp01(x) * Double(TONE_SIZE), i = Int(f)
        return i >= TONE_SIZE ? t[TONE_SIZE] : t[i] + (t[i + 1] - t[i]) * (f - Double(i))
    }
    static func applySaturation(_ k0: Double, _ c: inout (Double, Double, Double)) {
        var k = k0
        if k == 1 { return }
        let x = c.0, y = c.1, z = c.2, l = 0.2126 * x + 0.7152 * y + 0.0722 * z
        if k > 1 {
            for d in [x - l, y - l, z - l] {
                if d > 0 && d * k > 255 - l { k = (255 - l) / d } else if d < 0 && d * k < -l { k = l / -d }
            }
        }
        c = (l + (x - l) * k, l + (y - l) * k, l + (z - l) * k)
    }

    // MARK: makeToneFast（查表版）
    static let LIN_SIZE = 4096
    static let LIN: [Double] = (0...LIN_SIZE).map { f32(srgbToLinear(Double($0) / Double(LIN_SIZE))) }
    struct ToneFast {
        let sh: [Double], enc: [Double], maxIn: Double, k: Double, tone: [Double]?, hasSh: Bool, wb: [Double]?
        static let N = 2048
        init(_ t: ToneStage) {
            let N = ToneFast.N
            maxIn = max(1, t.peak); k = t.ev != 0 ? pow(2, t.ev) : 1
            var sh = [Double](repeating: 0, count: N + 1), enc = sh
            for i in 0...N {
                let q = pow(Double(i) / Double(N), 2)
                sh[i] = f32(clamp01(softTop(q * maxIn, ABAIColorCore.KNEE, t.peak)))
                enc[i] = f32(linearToSrgb(q))
            }
            self.sh = sh; self.enc = enc; tone = t.tone; hasSh = t.peak > 1; wb = t.wb
        }
        @inline(__always) func toLinear(_ v: Double) -> Double {
            let lin = ABAIColorCore.LIN, S = ABAIColorCore.LIN_SIZE
            let f = (v < 0 ? 0 : v > 255 ? 255 : v) * (Double(S) / 255), i = Int(f)
            return i >= S ? lin[S] : lin[i] + (lin[i + 1] - lin[i]) * (f - Double(i))
        }
        @inline(__always) func shAt(_ v: Double) -> Double {
            let N = ToneFast.N
            if v <= 0 { return sh[0] }
            let f = (v / maxIn).squareRoot() * Double(N)
            if f >= Double(N) { return sh[N] }
            let i = Int(f); return sh[i] + (sh[i + 1] - sh[i]) * (f - Double(i))
        }
        @inline(__always) func encAt(_ v: Double) -> Double {
            let N = ToneFast.N
            if v <= 0 { return 0 }
            let f = v.squareRoot() * Double(N)
            if f >= Double(N) { return enc[N] }
            let i = Int(f); return enc[i] + (enc[i + 1] - enc[i]) * (f - Double(i))
        }
        /// 結果寫進 Float32Array（tc）→ 截成 32 位元
        func applyLinear(_ x: Double, _ y: Double, _ z: Double) -> (Double, Double, Double) {
            var v = (x * k, y * k, z * k)
            if hasSh { ABAIColorCore.hueTone({ self.shAt($0) }, &v) }
            v = (encAt(clamp01(v.0)), encAt(clamp01(v.1)), encAt(clamp01(v.2)))
            if let tone = tone { ABAIColorCore.hueTone({ ABAIColorCore.lookup(tone, $0) }, &v) }
            return (f32(v.0 * 255), f32(v.1 * 255), f32(v.2 * 255))
        }
    }

    // MARK: 主表（processPixels 前半）
    static let HSL_MAX_HUE_SHIFT = 15.0, HSL_MAX_SAT = 0.5, HSL_MAX_LUM = 0.1
    static let HSL_CENTERS: [Double] = [0, 30, 60, 120, 180, 240, 270, 300]

    /// 一個顏色的整條色彩鏈（photoPixelCore 主表那一格的運算）。輸入是線性光（已經過 toLinear、截成 32 位元），
    /// 輸出 0…255（每一步照網頁版截成 32 位元）。主表在 32 個格點上呼叫它；逐像素的精確參考也用它
    struct Developer { let stage: ToneStage; let fast: ToneFast; let grade: GradeFast?; let color: (Double, Double, Double) -> (Double, Double, Double)
        let hasLut: Bool, hasHsl: Bool, hasVib: Bool }
    static func makeDeveloper(_ p: Params, film: [UInt8]?, filmSize: Int, noSH: Bool = false) -> Developer {
        let stage = makeToneStage(p, noSH: noSH), fast = ToneFast(stage)
        let curveAt: ([UInt8], Double) -> Double = { t, v in
            let f = v < 0 ? 0 : v > 255 ? 255 : v, i = Int(f)
            return i >= 255 ? Double(t[255]) : Double(t[i]) + (Double(t[i + 1]) - Double(t[i])) * (f - Double(i))
        }
        let vibVal = (p.vib * 0.5) / 100, hasVib = vibVal != 0
        let lutAmount = p.lutAmount / 100, hasLut = film != nil && lutAmount > 0
        let lutSizeSq = filmSize * filmSize, lutMax = filmSize - 1
        let hasHsl = !p.hsl.allSatisfy { $0.h == 0 && $0.s == 0 && $0.l == 0 }
        let hslH = p.hsl.map { f32($0.h / 100) }, hslS = p.hsl.map { f32($0.s / 100 * HSL_MAX_SAT) }, hslL = p.hsl.map { f32($0.l / 100 * HSL_MAX_LUM) }
        let C = HSL_CENTERS.map { f32($0) }
        let grade = makeGrade(p.grade)
        let color: (Double, Double, Double) -> (Double, Double, Double) = { lx, ly, lz in
            var r: Double, g: Double, b: Double
            do {
                let x = lx, y = ly, z = lz
                let tc: (Double, Double, Double)
                if let m = fast.wb { tc = fast.applyLinear(m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z) }
                else { tc = fast.applyLinear(x, y, z) }
                r = tc.0; g = tc.1; b = tc.2
            }
            if let cv = p.curves {
                r = curveAt(cv.r, curveAt(cv.rgb, r)); g = curveAt(cv.g, curveAt(cv.rgb, g)); b = curveAt(cv.b, curveAt(cv.rgb, b))
            }
            if stage.sat != 1 {
                var c = (f32(r), f32(g), f32(b)); applySaturation(stage.sat, &c)
                r = f32(c.0); g = f32(c.1); b = f32(c.2)       // 經過 tc（Float32Array）
            }
            let avg = (r + g + b) * 0.33333
            if hasVib {
                let k = vibranceGain(vibVal, r, g, b)
                r = avg + (r - avg) * k; g = avg + (g - avg) * k; b = avg + (b - avg) * k
            }
            r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b
            if hasLut, let L = film {
                let s = 0.00392156862 * Double(lutMax)
                let rf = r * s, gf = g * s, bf = b * s
                let r0 = Int(rf), r1 = min(lutMax, r0 + 1), g0 = Int(gf), g1 = min(lutMax, g0 + 1), b0 = Int(bf), b1 = min(lutMax, b0 + 1)
                let dr = rf - Double(r0), dg = gf - Double(g0), db = bf - Double(b0)
                func ch(_ o: Int) -> Double {
                    let a = { (i: Int) in Double(L[i + o]) }
                    let i000 = (b0 * lutSizeSq + g0 * filmSize + r0) * 3, i100 = (b0 * lutSizeSq + g0 * filmSize + r1) * 3
                    let i010 = (b0 * lutSizeSq + g1 * filmSize + r0) * 3, i110 = (b0 * lutSizeSq + g1 * filmSize + r1) * 3
                    let i001 = (b1 * lutSizeSq + g0 * filmSize + r0) * 3, i101 = (b1 * lutSizeSq + g0 * filmSize + r1) * 3
                    let i011 = (b1 * lutSizeSq + g1 * filmSize + r0) * 3, i111 = (b1 * lutSizeSq + g1 * filmSize + r1) * 3
                    let x00 = a(i000) + (a(i100) - a(i000)) * dr, x01 = a(i001) + (a(i101) - a(i001)) * dr
                    let x10 = a(i010) + (a(i110) - a(i010)) * dr, x11 = a(i011) + (a(i111) - a(i011)) * dr
                    let x0 = x00 + (x10 - x00) * dg, x1 = x01 + (x11 - x01) * dg
                    return x0 + (x1 - x0) * db
                }
                let lr = ch(0), lgv = ch(1), lbv = ch(2)
                r += (lr - r) * lutAmount; g += (lgv - g) * lutAmount; b += (lbv - b) * lutAmount
            }
            if hasHsl {
                let mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b)
                let chroma = mx - mn, gt = chroma * 0.00392156862
                let tg = gt <= 0.03 ? 0 : gt >= 0.12 ? 1 : (gt - 0.03) / 0.09
                let gate = tg * tg * (3 - 2 * tg)
                if gate > 0 {
                    var hue: Double
                    if mx == r { hue = 60 * ((g - b) / chroma).truncatingRemainder(dividingBy: 6) }
                    else if mx == g { hue = 60 * ((b - r) / chroma + 2) }
                    else { hue = 60 * ((r - g) / chroma + 4) }
                    if hue < 0 { hue += 360 }
                    let lgt = (mx + mn) * 0.00196078431, sat = chroma / (255 - abs(mx + mn - 255))
                    var i0 = 7
                    for k in 0..<7 where hue < C[k + 1] { i0 = k; break }
                    let c0 = C[i0], c1 = i0 == 7 ? 360 : C[i0 + 1], i1 = i0 == 7 ? 0 : i0 + 1
                    let tt = c1 == c0 ? 0 : (hue - c0) / (c1 - c0), wb = tt * tt * (3 - 2 * tt), wa = 1 - wb
                    let dh = (hslH[i0] * wa + hslH[i1] * wb) * gate, ds = (hslS[i0] * wa + hslS[i1] * wb) * gate, dl = (hslL[i0] * wa + hslL[i1] * wb) * gate
                    var h2 = hue + dh * HSL_MAX_HUE_SHIFT
                    if h2 < 0 { h2 += 360 } else if h2 >= 360 { h2 -= 360 }
                    var s2 = sat * (1 + ds); s2 = s2 < 0 ? 0 : s2 > 1 ? 1 : s2
                    var l2 = dl >= 0 ? lgt + (1 - lgt) * dl : lgt * (1 + dl); l2 = l2 < 0 ? 0 : l2 > 1 ? 1 : l2
                    let cc = (1 - abs(2 * l2 - 1)) * s2, hp = h2 / 60, xx = cc * (1 - abs(hp.truncatingRemainder(dividingBy: 2) - 1))
                    var r2 = 0.0, g2 = 0.0, b2 = 0.0
                    if hp < 1 { r2 = cc; g2 = xx } else if hp < 2 { r2 = xx; g2 = cc } else if hp < 3 { g2 = cc; b2 = xx }
                    else if hp < 4 { g2 = xx; b2 = cc } else if hp < 5 { r2 = xx; b2 = cc } else { r2 = cc; b2 = xx }
                    let mm = l2 - cc * 0.5
                    r = (r2 + mm) * 255; g = (g2 + mm) * 255; b = (b2 + mm) * 255
                    r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b
                }
            }
            if let GF = grade { let o = applyGrade(GF, (f32(r), f32(g), f32(b))); r = f32(o.0); g = f32(o.1); b = f32(o.2) }
            return (f32(r), f32(g), f32(b))
        }
        return Developer(stage: stage, fast: fast, grade: grade, color: color, hasLut: hasLut, hasHsl: hasHsl, hasVib: hasVib)
    }

    /// 32³ 主表（r、g、b 各一份，已截成 32 位元），以及「可分離」快路是否適用
    static func masterTable(_ p: Params, film: [UInt8]?, filmSize: Int, lanes: Int = 1) -> (r: [Double], g: [Double], b: [Double], separable: Bool) {
        let D = makeDeveloper(p, film: film, filmSize: filmSize), stage = D.stage
        let gridLin = (0..<32).map { f32(D.fast.toLinear(Double($0) * 255 / 31)) }
        var R = [Double](repeating: 0, count: 32768), G = R, B = R
        R.withUnsafeMutableBufferPointer { R in G.withUnsafeMutableBufferPointer { G in B.withUnsafeMutableBufferPointer { B in
            let r = R.baseAddress!, g = G.baseAddress!, b = B.baseAddress!
            spread(32, lanes) { lb in
                var idx = lb << 10
                for lg in 0..<32 { for lr in 0..<32 {
                    let o = D.color(gridLin[lr], gridLin[lg], gridLin[lb])
                    r[idx] = o.0; g[idx] = o.1; b[idx] = o.2; idx += 1
                } }
            }
        } } }
        let separable = D.grade == nil && !D.hasLut && !D.hasHsl && p.curves == nil && stage.wb == nil && !D.hasVib && stage.sat == 1 && stage.tone == nil && stage.peak <= 1
        return (R, G, B, separable)
    }
    /// 主表分給幾個核心一起算（每一格互不相干，結果跟一個核心算的逐位元一樣）
    private static func spread(_ n: Int, _ lanes: Int, _ f: (Int) -> Void) {
        if lanes <= 1 { for i in 0..<n { f(i) } } else { DispatchQueue.concurrentPerform(iterations: n, execute: f) }
    }

    /// 逐像素精確參考（不經格點內插）：0…255 的 sRGB → 0…255
    static func exactPixel(_ D: Developer, _ r: UInt8, _ g: UInt8, _ b: UInt8) -> (Double, Double, Double) {
        D.color(f32(D.fast.toLinear(Double(r))), f32(D.fast.toLinear(Double(g))), f32(D.fast.toLinear(Double(b))))
    }

    /// Uint8ClampedArray 的寫入：四捨五入、剛好 .5 取偶數
    @inline(__always) static func u8(_ v: Double) -> UInt8 {
        if !(v > 0) { return 0 }; if v >= 255 { return 255 }
        return UInt8(v.rounded(.toNearestOrEven))
    }

    /// lutBake.bakeColorLut(processPixels, 33)：33³ 個格點、抖色為 0 → RGBA8
    static func bake33(_ p: Params, film: [UInt8]?, filmSize: Int, lanes: Int = 1) -> [UInt8] {
        let size = 33, n = size * size * size, step = 255.0 / 32.0
        let (R, G, B, separable) = masterTable(p, film: film, filmSize: filmSize, lanes: lanes)
        let sLUT = 0.12156862745
        var rr = [Double](repeating: 0, count: 256), gg = rr, bb = rr
        if separable {
            for v in 0..<256 {
                let f = Double(v) * sLUT, a = Int(f), b = a == 31 ? 31 : a + 1, t = f - Double(a)
                rr[v] = R[a] * (1 - t) + R[b] * t; gg[v] = G[a << 5] * (1 - t) + G[b << 5] * t; bb[v] = B[a << 10] * (1 - t) + B[b << 10] * t
            }
        }
        var out = [UInt8](repeating: 255, count: n * 4)
        out.withUnsafeMutableBufferPointer { buf in let out = buf.baseAddress!
        spread(size, lanes) { bi in var i = bi * size * size * 4
          for gi in 0..<size { for ri in 0..<size {
            // makeIdentityGrid：Math.round（.5 進位）
            let sr = Int((Double(ri) * step + 0.5).rounded(.down)), sg = Int((Double(gi) * step + 0.5).rounded(.down)), sb = Int((Double(bi) * step + 0.5).rounded(.down))
            var r: Double, g: Double, b: Double
            if separable { r = rr[sr]; g = gg[sg]; b = bb[sb] }
            else {
                let rf = Double(sr) * sLUT, gf = Double(sg) * sLUT, bf = Double(sb) * sLUT
                let r0 = Int(rf), g0 = Int(gf), b0 = Int(bf)
                let r1 = r0 == 31 ? 31 : r0 + 1, g1 = g0 == 31 ? 31 : g0 + 1, b1 = b0 == 31 ? 31 : b0 + 1
                let dr = rf - Double(r0), dg = gf - Double(g0), db = bf - Double(b0)
                let b0O = b0 << 10, b1O = b1 << 10, g0O = g0 << 5, g1O = g1 << 5
                let i000 = b0O | g0O | r0, i111 = b1O | g1O | r1
                var iA: Int, iB: Int, w0: Double, w1: Double, w2: Double, w3: Double
                if dr > dg {
                    if dg > db { iA = b0O | g0O | r1; iB = b0O | g1O | r1; w0 = 1 - dr; w1 = dr - dg; w2 = dg - db; w3 = db }
                    else if dr > db { iA = b0O | g0O | r1; iB = b1O | g0O | r1; w0 = 1 - dr; w1 = dr - db; w2 = db - dg; w3 = dg }
                    else { iA = b1O | g0O | r0; iB = b1O | g0O | r1; w0 = 1 - db; w1 = db - dr; w2 = dr - dg; w3 = dg }
                } else {
                    if db > dg { iA = b1O | g0O | r0; iB = b1O | g1O | r0; w0 = 1 - db; w1 = db - dg; w2 = dg - dr; w3 = dr }
                    else if db > dr { iA = b0O | g1O | r0; iB = b1O | g1O | r0; w0 = 1 - dg; w1 = dg - db; w2 = db - dr; w3 = dr }
                    else { iA = b0O | g1O | r0; iB = b0O | g1O | r1; w0 = 1 - dg; w1 = dg - dr; w2 = dr - db; w3 = db }
                }
                r = R[i000] * w0 + R[iA] * w1 + R[iB] * w2 + R[i111] * w3
                g = G[i000] * w0 + G[iA] * w1 + G[iB] * w2 + G[i111] * w3
                b = B[i000] * w0 + B[iA] * w1 + B[iB] * w2 + B[i111] * w3
            }
            out[i] = u8(r); out[i + 1] = u8(g); out[i + 2] = u8(b); out[i + 3] = 255
            i += 4
          } } } }
        return out
    }

    // MARK: 曲線（utils/curveLut.ts：控制點 → 單調三次樣條 → 256 格）
    struct Spline {
        private let x: [Double], y: [Double], dx: [Double], c: [Double]
        init(_ p: [(x: Double, y: Double)]) {
            let s = p.enumerated().sorted { $0.element.x == $1.element.x ? $0.offset < $1.offset : $0.element.x < $1.element.x }.map { $0.element }
            x = s.map { $0.x }; y = s.map { $0.y }
            let n = s.count; var d = [Double](), m = [Double](), c = [Double]()
            for i in 0..<max(0, n - 1) { d.append(s[i + 1].x - s[i].x); m.append((s[i + 1].y - s[i].y) / d[i]) }
            if n > 2 {
                c.append(m[0])
                for i in 0..<(n - 2) { let a = m[i], b = m[i + 1]; c.append(a * b <= 0 ? 0 : 3 * (d[i] + d[i + 1]) / ((d[i] + 2 * d[i + 1]) / a + (d[i + 1] + 2 * d[i]) / b)) }
                c.append(m[n - 2])
            }
            dx = d; self.c = c
        }
        func at(_ v: Double) -> Double {
            let n = x.count
            if v <= x[0] { return y[0] }
            if v >= x[n - 1] { return y[n - 1] }
            if n == 2 { return y[0] + (v - x[0]) / (x[1] - x[0]) * (y[1] - y[0]) }
            var k = 0; while v > x[k + 1] { k += 1 }
            let t = (v - x[k]) / dx[k], t2 = t * t, t3 = t2 * t
            return y[k] * (2 * t3 - 3 * t2 + 1) + dx[k] * c[k] * (t3 - 2 * t2 + t) + y[k + 1] * (-2 * t3 + 3 * t2) + dx[k] * c[k + 1] * (t3 - t2)
        }
        /// Math.round：剛好一半往上
        var table: [UInt8] { (0..<256).map { UInt8(max(0, min(255, (at(Double($0)) + 0.5).rounded(.down)))) } }
    }
    /// 四條曲線的控制點 → 色彩核心要的表；全部都是直線（photoPixelCore 的 hasCurves）回 nil
    static func curveTables(_ c: [String: [(x: Double, y: Double)]]) -> (rgb: [UInt8], r: [UInt8], g: [UInt8], b: [UInt8])? {
        guard c.values.contains(where: { $0.count > 2 || $0.contains { $0.x != $0.y } }) else { return nil }
        let t = { (k: String) -> [UInt8] in (c[k]?.count ?? 0) >= 2 ? Spline(c[k]!).table : (0..<256).map { UInt8($0) } }
        return (t("rgb"), t("r"), t("g"), t("b"))
    }

    // MARK: 局部陰影／亮部（utils/localTone.ts）
    /// applyToneStage（精確版，有 pow）：0…255 → 0…255（寫進 Float32Array → 截成 32 位元）
    static func applyToneStage(_ t: ToneStage, _ r: Double, _ g: Double, _ b: Double) -> (Double, Double, Double) {
        var x = r / 255, y = g / 255, z = b / 255
        if t.wb != nil || t.ev != 0 {
            x = srgbToLinear(x); y = srgbToLinear(y); z = srgbToLinear(z)
            if let m = t.wb { let a = m[0] * x + m[1] * y + m[2] * z, bb = m[3] * x + m[4] * y + m[5] * z, cc = m[6] * x + m[7] * y + m[8] * z; x = a; y = bb; z = cc }
            if t.ev != 0 { let k = pow(2, t.ev); x *= k; y *= k; z *= k }
            var v = (max(0, x), max(0, y), max(0, z))
            if t.peak > 1 { let pk = t.peak; hueTone({ softTop($0, KNEE, pk) }, &v) }
            x = linearToSrgb(clamp01(v.0)); y = linearToSrgb(clamp01(v.1)); z = linearToSrgb(clamp01(v.2))
        }
        if let tt = t.tone { var v = (clamp01(x), clamp01(y), clamp01(z)); hueTone({ lookup(tt, $0) }, &v); x = v.0; y = v.1; z = v.2 }
        return (f32(clamp01(x) * 255), f32(clamp01(y) * 255), f32(clamp01(z) * 255))
    }
    static let LOCAL_GAIN_SIZE = 1024, LOCAL_RANGE_SIGMA = 0.12
    /// makeLocalGain：1025 項（Float32）
    static func makeLocalGain(_ p: Params) -> [Double] {
        let s = p.shadows / 100, hh = p.highlights / 100
        let stage = makeToneStage(p, noSH: true)
        let N = LOCAL_GAIN_SIZE, M = 4096
        var T = [Double](repeating: 0, count: M + 1)
        var prev = 0.0
        for i in 0...M {
            let v = Double(i) / Double(M) * 255, c = applyToneStage(stage, v, v, v)
            let y = (0.2126 * c.0 + 0.7152 * c.1 + 0.0722 * c.2) / 255
            prev = i > 0 ? max(prev, y) : y; T[i] = f32(prev)
        }
        let at = { (v: Double) -> Double in let f = v * Double(M), i = min(M - 1, Int(f)); return T[i] + (T[i + 1] - T[i]) * (f - Double(i)) }
        let inv = { (t: Double) -> Double in
            if t <= T[0] { return 0 }; if t >= T[M] { return 1 }
            var lo = 0, hi = M
            while hi - lo > 1 { let mid = (lo + hi) >> 1; if T[mid] < t { lo = mid } else { hi = mid } }
            let d = T[hi] - T[lo]; return (Double(lo) + (d > 1e-9 ? (t - T[lo]) / d : 0)) / Double(M)
        }
        var gain = [Double](repeating: 0, count: N + 1)
        for i in 0...N {
            let v = Double(i) / Double(N), bt = at(v)
            var t = bt; if s != 0 { t += shDelta(t, s, 0) }; if hh != 0 { t += shDelta(t, 0, hh) }
            t = t < 0 ? 0 : t > 1 ? 1 : t
            let v2 = inv(t), l0 = srgbToLinear(v), l1 = srgbToLinear(v2)
            let g = l0 > 1e-4 ? l1 / l0 : (l1 + 1e-4) / (l0 + 1e-4)
            gain[i] = f32(g < 0.2 ? 0.2 : g > 6 ? 6 : g)
        }
        return gain
    }
    /// buildLocalBase：保邊亮度底圖（長邊 256，Float32）
    static func buildLocalBase(_ src: [UInt8], _ w: Int, _ h: Int) -> (data: [Double], w: Int, h: Int) {
        let k = min(1, 256.0 / Double(max(w, h)))
        let bw = max(1, Int((Double(w) * k + 0.5).rounded(.down))), bh = max(1, Int((Double(h) * k + 0.5).rounded(.down))), n = bw * bh
        var sum = [Double](repeating: 0, count: n), cnt = sum
        let sx = Double(bw) / Double(w), sy = Double(bh) / Double(h)
        for y in 0..<h {
            let row = min(bh - 1, Int(Double(y) * sy)) * bw
            var i = y * w * 4
            for x in 0..<w {
                let j = row + min(bw - 1, Int(Double(x) * sx))
                sum[j] = f32(sum[j] + (0.2126 * Double(src[i]) + 0.7152 * Double(src[i + 1]) + 0.0722 * Double(src[i + 2]))); cnt[j] = f32(cnt[j] + 1)
                i += 4
            }
        }
        var I = [Double](repeating: 0, count: n)
        for j in 0..<n { I[j] = cnt[j] != 0 ? f32(sum[j] / cnt[j] / 255) : 0 }
        let r = max(2, Int((Double(max(bw, bh)) / 20 + 0.5).rounded(.down)))
        return (guided(I, bw, bh, r, 0.01), bw, bh)
    }
    static func box(_ src: [Double], _ w: Int, _ h: Int, _ r: Int) -> [Double] {
        var S = [Double](repeating: 0, count: (w + 1) * (h + 1))
        for y in 0..<h { var acc = 0.0; for x in 0..<w { acc += src[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + acc } }
        var out = [Double](repeating: 0, count: w * h)
        for y in 0..<h {
            let y0 = max(0, y - r), y1 = min(h, y + r + 1)
            for x in 0..<w {
                let x0 = max(0, x - r), x1 = min(w, x + r + 1)
                let s = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]
                out[y * w + x] = f32(s / Double((x1 - x0) * (y1 - y0)))
            }
        }
        return out
    }
    static func guided(_ I: [Double], _ w: Int, _ h: Int, _ r: Int, _ eps: Double) -> [Double] {
        let n = w * h
        let II = I.map { f32($0 * $0) }
        let mI = box(I, w, h, r), mII = box(II, w, h, r)
        var a = [Double](repeating: 0, count: n), b = a
        for j in 0..<n { let v = mII[j] - mI[j] * mI[j]; a[j] = f32(v / (v + eps)); b[j] = f32(mI[j] - a[j] * mI[j]) }
        let ma = box(a, w, h, r), mb = box(b, w, h, r)
        return (0..<n).map { f32(ma[$0] * I[$0] + mb[$0]) }
    }
}
