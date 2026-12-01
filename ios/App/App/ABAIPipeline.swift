import Foundation
import Metal
import ImageIO
import CoreGraphics

/// 原生的整條照片處理（拼圖／跨頁拼圖每張照片用的那條，網頁 utils/photoFx.applyPhotoFxRaw）：
///   色彩（ABAIDevelop：基本調節＋濾鏡）→ 光學（ABAIOptics：雜訊 → 模糊 → 柔焦 → 漏光 → 光暈 → 暈影）→ 特效（ABAIFx：FX_DEFS）
/// fx：跟網頁 PhotoFx 同一個 JSON（brightness、exposure…、lut、lutAmount、soft…、fx…）。
final class ABAIPipeline {
    static let shared = ABAIPipeline()
    private var films: [String: (MTLTexture, Int)] = [:]
    private(set) var lastError: String?

    /// 濾鏡（public/luts/<id>.webp，8×8 排列）→ size³ RGB，跟網頁 lutDecode.worker 同樣的排列與修補
    static func loadFilmTable(_ id: String) -> ([UInt8], Int)? {
        guard let url = Bundle.main.url(forResource: "public/luts/\(id)", withExtension: "webp"),
              let src = CGImageSourceCreateWithURL(url as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
        let w = img.width, h = img.height, size = w == h ? w / 8 : 64
        var px = [UInt8](repeating: 0, count: w * h * 4)
        // 用圖本身的色彩空間畫（不做色彩轉換）：濾鏡是資料，不是要顯示的照片
        guard let cs = img.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        if id == "f3" || id == "f19" { px = repairLutAtlas(px, w, h) }
        var table = [UInt8](repeating: 0, count: size * size * size * 3)
        for b in 0..<size { for g in 0..<size { for r in 0..<size {
            let p = ((((b / 8)) * size + g) * w + (b % 8) * size + r) * 4, t = (b * size * size + g * size + r) * 3
            table[t] = px[p]; table[t + 1] = px[p + 1]; table[t + 2] = px[p + 2]
        } } }
        return (table, size)
    }
    /// utils/lutAtlasRepair.repairLutAtlas（f3、f19 的分塊邊界修補）
    static func repairLutAtlas(_ input: [UInt8], _ width: Int, _ height: Int) -> [UInt8] {
        let tile = width / 8
        var output = input
        func smooth(_ x: Double) -> Double { let t = max(0, min(1, (x - 16) / 16)); return t * t * (3 - 2 * t) }
        for axis in 0..<2 {
            let before = output
            for by in 0..<8 { for bx in 0..<8 { for cross in 0..<tile { for side in 0..<2 { for d in 0..<2 { for k in 0..<3 {
                func coordinate(_ n: Int) -> Int { side == 1 ? tile - 1 - n : n }
                func index(_ n: Int) -> Int { ((by * tile + (axis == 1 ? coordinate(n) : cross)) * width + bx * tile + (axis == 1 ? cross : coordinate(n))) * 4 + k }
                let anchor = Double(before[index(2)]), slope = (Double(before[index(4)]) - anchor) / 2
                let predicted = max(0, min(255, anchor + Double(d - 2) * slope))
                let i = index(d), delta = predicted - Double(before[i]), weight = smooth(abs(delta))
                // Uint8ClampedArray 寫入：四捨五入、.5 取偶數
                let v = Double(before[i]) + delta * weight
                output[i] = v <= 0 ? 0 : v >= 255 ? 255 : UInt8(v.rounded(.toNearestOrEven))
            } } } } } }
        }
        return output
    }

    func film(_ id: String) -> (MTLTexture, Int)? {
        if let f = films[id] { return f }
        guard let (t, size) = ABAIPipeline.loadFilmTable(id), let tex = ABAIDevelop.shared.makeFilm(t, size: size) else { return nil }
        films[id] = (tex, size); return (tex, size)
    }
    lazy var lowfiAtlas: MTLTexture? = {
        guard let url = Bundle.main.url(forResource: "public/native/lowfi-lut", withExtension: "png"),
              let src = CGImageSourceCreateWithURL(url as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
        let w = img.width, h = img.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let cs = img.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        return ABAIFx.shared.makeAtlas(px, w, h)
    }()

    /// RGBA8（上到下）→ RGBA8。dither：色彩那一步輸出 8 位元時加抖色（網頁 GPU 路線也有）
    func render(_ rgba: [UInt8], _ w: Int, _ h: Int, _ fx: [String: Any], dither: Bool = true) -> [UInt8]? {
        guard (1...16384).contains(w), (1...16384).contains(h), rgba.count == w * h * 4 else {
            lastError = "影像尺寸或像素資料無效"; return nil
        }
        let dev = ABAIDevelop.shared
        guard dev.ready, let device = dev.device, let queue = device.makeCommandQueue() else { lastError = dev.setupError ?? "Metal 不可用"; return nil }
        func num(_ k: String) -> Double { (fx[k] as? NSNumber)?.doubleValue ?? 0 }
        func tex(_ data: [UInt8]?, shared: Bool) -> MTLTexture? {
            let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
            td.usage = [.shaderRead, .shaderWrite]; td.storageMode = shared ? .shared : .private
            guard let t = device.makeTexture(descriptor: td) else { return nil }
            if let d = data { d.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) } }
            return t
        }
        guard let src = tex(rgba, shared: true), let coloured = tex(nil, shared: false) else { lastError = "記憶體不足（\(w)×\(h)）"; return nil }
        // 1. 色彩
        var p = ABAIColorCore.Params()
        p.brightness = num("brightness"); p.exposure = num("exposure"); p.contrast = num("contrast"); p.highlights = num("highlights"); p.shadows = num("shadows")
        p.whites = num("whites"); p.blacks = num("blacks"); p.temp = num("temp"); p.tint = num("tint"); p.sat = num("sat"); p.vib = num("vib")
        // 網頁這條路線濾鏡混合兩次（processPixels 裡一次、跟沒上濾鏡的結果再一次），等於權重平方
        let amount = ((fx["lutAmount"] as? NSNumber)?.doubleValue ?? 100) / 100
        p.lutAmount = amount * amount * 100
        var filmTex: MTLTexture? = nil, filmSize = 0
        if let id = fx["lut"] as? String, id != "none", let f = film(id) { filmTex = f.0; filmSize = f.1 }
        /* 沒有任何調色（網頁的 identityColour）：色彩那一步整個跳過 —— 網頁這時不重畫、不加抖色；
           原生如果照樣跑一次，多出來的抖色會被後面的銳化之類放大 */
        let identity = filmTex == nil && [p.brightness, p.exposure, p.contrast, p.highlights, p.shadows, p.whites, p.blacks, p.temp, p.tint, p.sat, p.vib].allSatisfy { $0 == 0 }
        var cur: MTLTexture = src
        let sharpen = num("sharpen")
        guard sharpen.isFinite, (0...100).contains(sharpen) else { lastError = "銳化參數超出範圍"; return nil }
        if !identity || sharpen > 0 {
            guard dev.run(dev.prepare(p, filmSize: filmSize), src: src, film: filmTex, dst: coloured,
                          dither: dither, editorSharpen: sharpen, identityColour: identity) else { lastError = "色彩失敗"; return nil }
            cur = coloured
        }
        // 2. 光學
        var optical: [String: Double] = [:]
        for k in ["soft", "softThreshold", "softRadius", "softColor", "fringeIntensity", "fringeSize", "fringeFeather", "fringeHue", "leakOpacity", "leakAngle", "leakHue", "blur", "colorNoise", "grain", "colorNoise2", "vignette"] {
            if let v = (fx[k] as? NSNumber)?.doubleValue { optical[k] = v }
        }
        guard ["grain", "colorNoise2"].allSatisfy({ (0...100).contains(optical[$0] ?? 0) }) else {
            lastError = "顆粒或彩噪參數超出範圍"; return nil
        }
        if ["soft", "fringeIntensity", "leakOpacity", "blur", "colorNoise", "grain", "colorNoise2", "vignette"].contains(where: { (optical[$0] ?? 0) > 0 }) {
            if optical["softThreshold"] == nil { optical["softThreshold"] = ABAIPipeline.defaultSoftThreshold }
            guard let o = ABAIOptics.shared.apply(optical, src: cur) else { lastError = ABAIOptics.shared.setupError ?? "光學失敗"; return nil }
            cur = o
        }
        if let rawMasks = fx["editorMasks"] {
            guard let masks = rawMasks as? [[String: Any]], masks.count <= 16 else {
                lastError = "遮色片參數無效"; return nil
            }
            var rangePixels: [UInt8]?
            let needsRange = masks.contains { mask in
                let kind = mask["maskType"] as? String
                return (kind == "color" || kind == "luma") && mask["alpha"] == nil
            }
            if needsRange {
                // 範圍判斷一律看第一張未套遮色片的畫面。
                guard w * h <= 25_000_000, let pixels = read(cur, w, h, device, queue) else {
                    lastError = "無法讀取遮色片來源畫面"; return nil
                }
                rangePixels = pixels
            }
            // 和編輯器一樣依序套用；每個遮色片看見前一個已合成的顏色。
            for mask in masks {
                guard let mode = mask["maskType"] as? String,
                      let dst = tex(nil, shared: false) else { lastError = "遮色片需要原有流程"; return nil }
                let geometric = mode == "linear" || mode == "radial"
                var raster: MTLTexture?
                if !geometric {
                    // 色彩／明度範圍、筆刷與主體／人物使用呼叫端依原有演算法算出的未反轉覆蓋率。
                    guard ["brush", "color", "luma", "subject", "person"].contains(mode),
                          let alpha = Self.editorMaskRaster(mask, mode: mode, width: w, height: h, rgba: rangePixels), alpha.count == w * h else {
                        lastError = "遮色片缺少選取範圍"; return nil
                    }
                    let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .r8Unorm,
                        width: w, height: h, mipmapped: false)
                    descriptor.usage = .shaderRead
                    descriptor.storageMode = .shared
                    guard let texture = device.makeTexture(descriptor: descriptor) else {
                        lastError = "遮色片記憶體不足"; return nil
                    }
                    alpha.withUnsafeBytes {
                        if let bytes = $0.baseAddress {
                            texture.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0,
                                            withBytes: bytes, bytesPerRow: w)
                        }
                    }
                    raster = texture
                }
                func value(_ key: String, _ fallback: Double = 0) -> Double {
                    (mask[key] as? NSNumber)?.doubleValue ?? fallback
                }
                let cx = value("maskCx", 0.5), cy = value("maskCy", 0.5), angle = value("maskAngle")
                let sx = value(mode == "linear" ? "maskD" : "maskRx", 0.25)
                let sy = value("maskRy", 0.25), feather = value("maskFeather", 50)
                guard [cx, cy, angle, sx, sy, feather].allSatisfy({ $0.isFinite }), sx > 0, sy > 0,
                      (0...100).contains(feather), abs(cx) <= 10, abs(cy) <= 10, sx <= 10, sy <= 10 else {
                    lastError = "遮色片形狀無效"; return nil
                }
                var adjustments = ABAIColorCore.Params()
                adjustments.exposure = value("maskExposure"); adjustments.brightness = value("maskBrightness")
                adjustments.contrast = value("maskContrast"); adjustments.shadows = value("maskShadows")
                adjustments.highlights = value("maskHighlights"); adjustments.whites = value("maskWhites")
                adjustments.blacks = value("maskBlacks"); adjustments.temp = value("maskTemp")
                adjustments.tint = value("maskTint"); adjustments.sat = value("maskSat"); adjustments.vib = value("maskVib")
                guard [adjustments.exposure, adjustments.brightness, adjustments.contrast, adjustments.shadows,
                       adjustments.highlights, adjustments.whites, adjustments.blacks, adjustments.temp,
                       adjustments.tint, adjustments.sat, adjustments.vib].allSatisfy({ (-100...100).contains($0) }) else {
                    lastError = "遮色片調節超出範圍"; return nil
                }
                if let raw = mask["maskHsl"], !(raw is NSNull) {
                    guard let bands = raw as? [[String: Double]], bands.count == 8,
                          bands.allSatisfy({ band in
                              ["h", "s", "l"].allSatisfy { key in band[key].map { (-100...100).contains($0) } ?? false }
                          }) else { lastError = "遮色片 HSL 參數無效"; return nil }
                    adjustments.hsl = bands.map { ($0["h"] ?? 0, $0["s"] ?? 0, $0["l"] ?? 0) }
                }
                if let raw = mask["maskGrade"], !(raw is NSNull) {
                    guard let grade = raw as? [String: Any] else { lastError = "遮色片色輪參數無效"; return nil }
                    adjustments.grade = grade
                }
                let xRadius = mode == "linear" ? sx * Double(w) : max(1, sx * Double(w))
                let kind = mode == "linear" ? 1.0 : mode == "radial" ? 2.0 : 3.0
                let settings = [kind, cx, cy, cos(angle), sin(angle), xRadius,
                                max(1, sy * Double(w)), min(0.999, 1 - feather / 100),
                                mask["maskInvert"] as? Bool == true ? 1.0 : 0.0].map(Float.init)
                guard dev.run(dev.prepare(adjustments, filmSize: 0), src: cur, film: nil, dst: dst, dither: dither,
                              editorMask: settings, editorMaskAlpha: raster) else { lastError = "遮色片渲染失敗"; return nil }
                cur = dst
            }
        }
        // 3. 特效
        var fxParams: [String: Double] = [:]
        for (k, v) in fx where k.hasPrefix("fx") { if let n = (v as? NSNumber)?.doubleValue { fxParams[k] = n } }
        if !ABAIFx.active(fxParams).isEmpty {
            let fxe = ABAIFx.shared
            if fxe.lowfiAtlas == nil { fxe.lowfiAtlas = lowfiAtlas }
            var sourceRGBA: [UInt8]? = nil
            if fxParams["fxExposureSpill"] ?? 0 > 0 {
                guard let pixels = read(cur, w, h, device, queue) else { lastError = "無法讀取亮部"; return nil }
                sourceRGBA = pixels
            }
            guard let src2 = sourceRGBA.flatMap({ tex($0, shared: true) }) ?? Optional(cur), let o = fxe.apply(fxParams, src: src2, sourceRGBA: sourceRGBA) else { lastError = fxe.setupError ?? "特效失敗"; return nil }
            cur = o
        }
        return read(cur, w, h, device, queue)
    }
    /// 已有選取範圍時直接沿用。筆刷也可由草稿筆跡繪製，不須先經過網頁畫布。
    static func editorMaskRaster(_ mask: [String: Any], mode: String, width: Int, height: Int, rgba: [UInt8]? = nil) -> Data? {
        if let alpha = mask["alpha"] as? Data { return alpha }
        if (mode == "luma" || mode == "color"), let rgba {
            return editorRangeMask(mask, mode: mode, rgba: rgba)
        }
        guard mode == "brush", (1...16384).contains(width), (1...16384).contains(height),
              width * height <= 25_000_000, let strokes = mask["maskStrokes"] as? [[String: Any]], strokes.count <= 20_000 else { return nil }
        let feather = (mask["maskBrushFeather"] as? NSNumber)?.doubleValue ?? 50
        let flow = (mask["maskBrushFlow"] as? NSNumber)?.doubleValue ?? 100
        guard (0...100).contains(feather), (0...100).contains(flow) else { return nil }
        let hard = max(0, min(0.98, 1 - feather / 100)), opacity = max(0.02, flow / 100)
        let space = CGColorSpaceCreateDeviceGray()
        let components: [CGFloat] = [1, opacity, 1, opacity, 1, 0]
        let stops: [CGFloat] = [0, hard, 1]
        guard let gradient = CGGradient(colorSpace: space, colorComponents: components, locations: stops, count: 3) else { return nil }
        var pixels = Data(count: width * height * 2)
        let succeeded = pixels.withUnsafeMutableBytes { (buffer: UnsafeMutableRawBufferPointer) -> Bool in
            guard let ctx = CGContext(data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                                      bytesPerRow: width * 2, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            ctx.translateBy(x: 0, y: CGFloat(height))
            ctx.scaleBy(x: 1, y: -1)
            for stroke in strokes {
                guard let x = (stroke["x"] as? NSNumber)?.doubleValue,
                      let y = (stroke["y"] as? NSNumber)?.doubleValue,
                      let r = (stroke["r"] as? NSNumber)?.doubleValue,
                      (-10...10).contains(x), (-10...10).contains(y), (0...10).contains(r) else { return false }
                let center = CGPoint(x: x * Double(width), y: y * Double(height))
                let radius = max(0.5, r * Double(width))
                ctx.setBlendMode((stroke["e"] as? NSNumber)?.boolValue == true ? .destinationOut : .normal)
                ctx.drawRadialGradient(gradient, startCenter: center, startRadius: 0,
                                       endCenter: center, endRadius: radius, options: [])
            }
            ctx.flush()
            return true
        }
        guard succeeded else { return nil }
        for i in 0..<(width * height) { pixels[i] = pixels[i * 2 + 1] }
        pixels.count = width * height
        return pixels
    }

    private static let maskLinear = (0...255).map { i -> Double in
        let value = Double(i) / 255
        return Double(Float(value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)))
    }

    private static func editorRangeMask(_ mask: [String: Any], mode: String, rgba: [UInt8]) -> Data? {
        func parameter(_ key: String, default value: Double) -> Double {
            (mask[key] as? NSNumber)?.doubleValue ?? value
        }
        func step(_ low: Double, _ high: Double, _ x: Double) -> Double {
            let t = min(1, max(0, (x - low) / (high - low)))
            return t * t * (3 - 2 * t)
        }
        func labCurve(_ x: Double) -> Double {
            x > 0.008856 ? cbrt(x) : 7.787 * x + 16.0 / 116
        }
        var output = Data(count: rgba.count / 4)
        if mode == "luma" {
            let a = parameter("maskLumLo", default: 0), b = parameter("maskLumHi", default: 100)
            let smooth = parameter("maskLumSmooth", default: 50)
            guard [a, b, smooth].allSatisfy({ (0...100).contains($0) }) else { return nil }
            let lo = min(a, b), hi = max(a, b), feather = max(0.5, smooth * 0.3)
            let r = maskLinear.map { Double(Float($0 * 0.2126)) }
            let g = maskLinear.map { Double(Float($0 * 0.7152)) }
            let bValues = maskLinear.map { Double(Float($0 * 0.0722)) }
            let table = (0...1024).map { k -> UInt8 in
                let l = 116 * labCurve(Double(k) / 1024) - 16
                return UInt8((255 * step(lo - feather, lo, l) * (1 - step(hi, hi + feather, l))).rounded())
            }
            for i in output.indices {
                let p = i * 4
                let y = Float(r[Int(rgba[p])] + g[Int(rgba[p + 1])] + bValues[Int(rgba[p + 2])])
                output[i] = table[min(1024, Int((Double(y) * 1024).rounded()))]
            }
        } else {
            let range = parameter("maskColorRange", default: 50), smooth = parameter("maskColorSmooth", default: 50)
            guard (0...100).contains(range), (0...100).contains(smooth),
                  let colors = mask["maskColors"] as? [[String: Any]], colors.count <= 32 else { return nil }
            func lab(_ r: UInt8, _ g: UInt8, _ b: UInt8) -> SIMD3<Double> {
                let r = maskLinear[Int(r)], g = maskLinear[Int(g)], b = maskLinear[Int(b)]
                let x = labCurve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
                let y = labCurve(0.2126 * r + 0.7152 * g + 0.0722 * b)
                let z = labCurve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
                return SIMD3((116 * y - 16) * 0.6, 500 * (x - y), 200 * (y - z))
            }
            var samples = [SIMD3<Double>]()
            for color in colors {
                guard let r = (color["r"] as? NSNumber)?.intValue,
                      let g = (color["g"] as? NSNumber)?.intValue,
                      let b = (color["b"] as? NSNumber)?.intValue,
                      let R = UInt8(exactly: r), let G = UInt8(exactly: g), let B = UInt8(exactly: b) else { return nil }
                samples.append(lab(R, G, B))
            }
            let tolerance = 3 + range * 0.34
            let edge = tolerance + max(0.5, (6 + tolerance * 0.4) * (smooth / 50))
            let scale = 1024 / (edge * edge)
            let table = (0...1024).map { UInt8((255 * (1 - step(tolerance, edge, sqrt(Double($0) / scale)))).rounded()) }
            for i in output.indices {
                let p = i * 4
                let rgb = SIMD3<Double>(SIMD3<Float>(lab(rgba[p], rgba[p + 1], rgba[p + 2])))
                var best = 1e9
                for sample in samples {
                    let delta = rgb - sample
                    best = min(best, delta.x * delta.x + delta.y * delta.y + delta.z * delta.z)
                }
                let value = best * scale
                if value < 1024 { output[i] = table[Int(value)] }
            }
        }
        return output
    }

    /// 網頁 DEFAULT_PARAMS.softThreshold
    static let defaultSoftThreshold = 80.0

    private func read(_ t: MTLTexture, _ w: Int, _ h: Int, _ device: MTLDevice, _ queue: MTLCommandQueue) -> [UInt8]? {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        d.storageMode = .shared; d.usage = .shaderRead
        var o = [UInt8](repeating: 0, count: w * h * 4)
        guard let s = device.makeTexture(descriptor: d), let cb = queue.makeCommandBuffer(), let bl = cb.makeBlitCommandEncoder() else { return nil }
        bl.copy(from: t, to: s); bl.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        guard cb.status == .completed else { return nil }
        o.withUnsafeMutableBytes { s.getBytes($0.baseAddress!, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0) }
        return o
    }
}
