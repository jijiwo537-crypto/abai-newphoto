import Foundation
import Metal
import ImageIO
import CoreGraphics
import CoreImage
import Darwin
import Accelerate
import UniformTypeIdentifiers

/// 原生的整條照片處理（拼圖／跨頁拼圖每張照片用的那條，網頁 utils/photoFx.applyPhotoFxRaw）：
///   色彩（ABAIDevelop：基本調節＋濾鏡）→ 光學（ABAIOptics：雜訊 → 模糊 → 柔焦 → 漏光 → 光暈 → 暈影）→ 特效（ABAIFx：FX_DEFS）
/// fx：跟網頁 PhotoFx 同一個 JSON（brightness、exposure…、lut、lutAmount、soft…、fx…）。
final class ABAIPipeline {
    static let shared = ABAIPipeline()
    private var films: [String: (MTLTexture, Int)] = [:]
    private(set) var lastError: String?

    /// 濾鏡（public/luts/<id>.webp 或 .png，8×8 排列）→ size³ RGB，跟網頁 lutDecode.worker 同樣的排列與修補
    static func loadFilmTable(_ id: String) -> ([UInt8], Int)? {
        guard let url = Bundle.main.url(forResource: "public/luts/\(id)", withExtension: "webp") ?? Bundle.main.url(forResource: "public/luts/\(id)", withExtension: "png"),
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
    lazy var lowfiAtlas: MTLTexture? = Bundle.main.url(forResource: "public/native/lowfi-lut", withExtension: "png")
        .flatMap(Self.loadLowfiAtlas)

    static func loadLowfiAtlas(_ url: URL) -> MTLTexture? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
              let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
        let w = img.width, h = img.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let cs = img.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        return ABAIFx.shared.makeAtlas(px, w, h)
    }

    /// RGBA8（上到下）→ RGBA8。dither：色彩那一步輸出 8 位元時加抖色（網頁 GPU 路線也有）
    func render(_ rgba: [UInt8], _ w: Int, _ h: Int, _ fx: [String: Any], dither: Bool = true) -> [UInt8]? {
        guard (1...16384).contains(w), (1...16384).contains(h), rgba.count == w * h * 4 else {
            lastError = "影像尺寸或像素資料無效"; return nil
        }
        let dev = ABAIDevelop.shared
        guard dev.ready, let device = dev.device, let queue = device.makeCommandQueue() else { lastError = dev.setupError ?? "Metal 不可用"; return nil }
        func tex(_ data: [UInt8]?, shared: Bool) -> MTLTexture? {
            let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
            td.usage = [.shaderRead, .shaderWrite]; td.storageMode = shared ? .shared : .private
            guard let t = device.makeTexture(descriptor: td) else { return nil }
            if let d = data { d.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) } }
            return t
        }
        guard let src = tex(rgba, shared: true), let coloured = tex(nil, shared: false) else { lastError = "記憶體不足（\(w)×\(h)）"; return nil }
        // 1. 色彩
        let colour = prepareColour(fx)
        var cur: MTLTexture = src
        let sharpen = (fx["sharpen"] as? NSNumber)?.doubleValue ?? 0
        guard (0...100).contains(sharpen) else { lastError = "銳化參數超出範圍"; return nil }
        if colour != nil || sharpen > 0 {
            let prepared = colour?.prepared ?? dev.prepare(ABAIColorCore.Params(), filmSize: 0)
            guard dev.run(prepared, src: src, film: colour?.film, dst: coloured,
                          dither: dither, editorSharpen: sharpen, identityColour: colour == nil) else {
                lastError = "色彩失敗"; return nil
            }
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
            var autoSelections: [ABAIMaskSelection.Kind: CIImage] = [:]
            var selectionContext: CIContext?
            var selectionInput: CIImage?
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
                    var coverage = Self.editorMaskRaster(mask, mode: mode, width: w, height: h, rgba: rangePixels)
                    if coverage == nil, mask["alpha"] == nil, let kind = ABAIMaskSelection.Kind(rawValue: mode),
                       w * h <= 25_000_000 {
                        let context = selectionContext ?? CIContext(options: [.cacheIntermediates: false])
                        selectionContext = context
                        if selectionInput == nil, let space = CGColorSpace(name: CGColorSpace.sRGB),
                           let provider = CGDataProvider(data: Data(rgba) as CFData),
                           let image = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32,
                                               bytesPerRow: w * 4, space: space,
                                               bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                               provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent) {
                            selectionInput = CIImage(cgImage: image)
                        }
                        if autoSelections[kind] == nil, let selectionInput {
                            autoSelections[kind] = try? ABAIMaskSelection.select(selectionInput, kind: kind, context: context)
                        }
                        if let image = autoSelections[kind] {
                            coverage = ABAIMaskSelection.coverage(image, width: w, height: h, context: context)
                        }
                    }
                    guard ["brush", "color", "luma", "subject", "person"].contains(mode),
                          let alpha = coverage, alpha.count == w * h else {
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

    private func prepareColour(_ fx: [String: Any]) -> (prepared: ABAIDevelop.Prepared, film: MTLTexture?)? {
        func num(_ key: String) -> Double { (fx[key] as? NSNumber)?.doubleValue ?? 0 }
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
        if identity { return nil }
        return (ABAIDevelop.shared.prepare(p, filmSize: filmSize), filmTex)
    }

    enum TiledFormat { case jpeg, heic, heic10, png }

    enum TiledExportError: Error {
        case invalidImage
        case requiresFullScene
        case render
        case backingFile
    }

    /// 僅處理可逐像素獨立運算的調色。要取全圖的效果必須另外分階段實作。
    func renderColourStrips(width: Int, height: Int, fx: [String: Any], inputFormat: MTLPixelFormat,
                            stripPixels: Int = 524_288, dither: Bool = true,
                            read: (Int, Int, Int) throws -> Data, write: (Int, Int, Data) throws -> Void) throws {
        let dev = ABAIDevelop.shared
        let half = inputFormat == .rgba16Float
        guard (1...16384).contains(width), (1...16384).contains(height), [.rgba8Unorm, .rgba16Float].contains(inputFormat),
              stripPixels >= width, stripPixels <= 2_097_152 else { throw TiledExportError.invalidImage }
        let inactiveControls = Set(ABAIFxShaders.effects.flatMap { $0.params.map { $0.id } } +
            ["softThreshold", "softRadius", "softColor", "fringeSize", "fringeFeather", "fringeHue", "leakAngle", "leakHue"])
        let supported: Set<String> = ["brightness", "exposure", "contrast", "highlights", "shadows", "whites", "blacks",
                                      "temp", "tint", "sat", "vib", "lut", "lutAmount"]
        for (key, value) in fx where !supported.contains(key) && !inactiveControls.contains(key) {
            if let n = value as? NSNumber, n.doubleValue == 0 { continue }
            throw TiledExportError.requiresFullScene
        }
        if let id = fx["lut"] as? String, id != "none", film(id) == nil { throw TiledExportError.render }
        let colour = prepareColour(fx)
        let rows = min(height, stripPixels / width)
        let bytesPerRow = width * (half ? 8 : 4)
        var surfaces: [Int: (MTLTexture, MTLTexture)] = [:]
        for y in stride(from: 0, to: height, by: rows) {
            let count = min(rows, height - y)
            let data = try read(y, count, bytesPerRow)
            guard data.count == bytesPerRow * count else { throw TiledExportError.invalidImage }
            guard let colour else {
                try write(y, count, data)
                continue
            }
            let pair: (MTLTexture, MTLTexture)
            if let existing = surfaces[count] {
                pair = existing
            } else {
                let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: inputFormat, width: width, height: count, mipmapped: false)
                desc.storageMode = .shared
                desc.usage = [.shaderRead, .shaderWrite]
                guard let device = dev.device, let input = device.makeTexture(descriptor: desc),
                      let output = device.makeTexture(descriptor: desc) else { throw TiledExportError.render }
                pair = (input, output)
                surfaces[count] = pair
            }
            let region = MTLRegionMake2D(0, 0, width, count)
            data.withUnsafeBytes {
                if let p = $0.baseAddress { pair.0.replace(region: region, mipmapLevel: 0, withBytes: p, bytesPerRow: bytesPerRow) }
            }
            guard dev.run(colour.prepared, src: pair.0, film: colour.film, dst: pair.1, dither: dither,
                          imageY: y, imageHeight: height, premultiplied: half) else { throw TiledExportError.render }
            var output = Data(count: data.count)
            output.withUnsafeMutableBytes {
                if let p = $0.baseAddress { pair.1.getBytes(p, bytesPerRow: bytesPerRow, from: region, mipmapLevel: 0) }
            }
            try write(y, count, output)
        }
    }

    /// Core Image 按條帶轉成 Display P3 半浮點資料；中間像素留在磁碟，由編碼器按需讀取。
    /// 12/12：發光類（柔光／光暈）跟網頁一樣「在原圖上先算」（網頁 syncGlowSource：先加光、再調色／陰影亮部／銳化）。
    /// 原圖逐條寫進 16 位元暫存檔 → 光學分塊（跟 exportTiledColour 同一套）→ 轉 8 位元 sRGB 檔 → 交回一張 CIImage。
    /// 不從 16 位元檔直接建 CIImage（iPhone 上讀出全 0，見 exportTiledColour 結尾）。回傳的 url 是那個 8 位元檔，呼叫端用完要刪
    /// glowFirst 用掉的鍵（柔光／光暈和它們的細項）：剩下的（特效）照舊交給分塊匯出
    /// 發光類特效（跟 utils/glowFx.ts 的 GLOW_FX_IDS 同一份）：網頁在原圖上先算
    static let glowFxIds: Set<String> = ["fxExposureSpill", "fxY2k", "fxAnamorphic"]
    static let glowKeys: Set<String> = Set(["soft", "softThreshold", "softRadius", "softColor", "fringeIntensity", "fringeSize", "fringeFeather", "fringeHue"]
        + ABAIFxShaders.effects.filter { glowFxIds.contains($0.id) }.flatMap { [$0.id] + $0.params.map { $0.id } })
    static func afterGlow(_ fx: [String: Any]) -> [String: Any] { fx.filter { !glowKeys.contains($0.key) } }

    func glowFirst(_ source: CIImage, fx: [String: Any], stripPixels: Int = 524_288) throws -> (CIImage, URL) {
        let bounds = source.extent
        guard !bounds.isInfinite, !bounds.isEmpty, bounds == bounds.integral,
              (1...16384).contains(bounds.width), (1...16384).contains(bounds.height),
              let space = CGColorSpace(name: CGColorSpace.displayP3), let srgb = CGColorSpace(name: CGColorSpace.sRGB) else { throw TiledExportError.invalidImage }
        let w = Int(bounds.width), h = Int(bounds.height)
        func num(_ k: String, _ d: Double = 0) -> Double { (fx[k] as? NSNumber)?.doubleValue ?? d }
        let soft = num("soft"), halo = num("fringeIntensity")
        /* 12/12：發光類特效（曝光溢出、霓虹、變形光斑）也在這裡先算：網頁順序是 柔光／光暈 → 發光特效（applyComplexEffects 同一趟） */
        var glowStage: [String: Double] = [:]
        for effect in ABAIFxShaders.effects where Self.glowFxIds.contains(effect.id) {
            guard let v = (fx[effect.id] as? NSNumber)?.doubleValue, v > 0 else { continue }
            glowStage[effect.id] = v
            for p in effect.params { if let q = (fx[p.id] as? NSNumber)?.doubleValue { glowStage[p.id] = q } }
        }
        guard [soft, halo].allSatisfy({ $0.isFinite && (0...100).contains($0) }), !(soft > 0 && halo > 0), soft > 0 || halo > 0 || !glowStage.isEmpty,
              glowStage.values.allSatisfy({ $0.isFinite }) else { throw TiledExportError.invalidImage }
        if !glowStage.isEmpty, ABAIFx.stripPlan(glowStage, width: Int(bounds.width), height: Int(bounds.height), stripPixels: stripPixels) == nil { throw TiledExportError.requiresFullScene }
        let effect: ABAIOptics.TiledEffect? = soft > 0
            ? .soft(amount: soft, threshold: num("softThreshold", Self.defaultSoftThreshold), radius: num("softRadius", 100), hue: num("softColor"))
            : halo > 0 ? .halo(amount: halo, size: num("fringeSize", 10), feather: num("fringeFeather", 100), hue: num("fringeHue", 8)) : nil
        let context = CIContext(options: [.workingColorSpace: space, .workingFormat: CIFormat.RGBAh, .cacheIntermediates: false])
        let fixture = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let file8 = fixture.appendingPathExtension("glow8")
        let fixture2 = fixture.appendingPathExtension("fx")
        defer { try? FileManager.default.removeItem(at: fixture); try? FileManager.default.removeItem(at: fixture2) }
        guard FileManager.default.createFile(atPath: fixture.path, contents: nil) else { throw TiledExportError.backingFile }
        do {
            let file = try FileHandle(forWritingTo: fixture)
            _ = fcntl(file.fileDescriptor, F_NOCACHE, 1)
            defer { try? file.close() }
            try renderColourStrips(width: w, height: h, fx: [:], inputFormat: .rgba16Float, stripPixels: stripPixels, read: { y, rows, stride in
                var strip = Data(count: stride * rows)
                strip.withUnsafeMutableBytes { bytes in
                    if let base = bytes.baseAddress {
                        let tile = CGRect(x: bounds.minX, y: bounds.minY + CGFloat(y), width: CGFloat(w), height: CGFloat(rows))
                        context.render(source, toBitmap: base, rowBytes: stride, bounds: tile, format: .RGBAh, colorSpace: srgb)
                    }
                }
                return strip
            }, write: { y, rows, data in
                try file.seek(toOffset: UInt64((h - y - rows) * w * 8))
                try file.write(contentsOf: data)
            })
        }
        if let effect = effect {
            let update = try FileHandle(forUpdating: fixture)
            defer { try? update.close() }
            _ = fcntl(update.fileDescriptor, F_NOCACHE, 1)
            try ABAIOptics.shared.tiledEffect(width: w, height: h, effect: effect, format: .rgba16Float, stripPixels: stripPixels, read: { y, rows, stride in
                try update.seek(toOffset: UInt64(y * stride))
                guard let data = try update.read(upToCount: stride * rows) else { throw TiledExportError.backingFile }
                return data
            }, write: { y, _, data in
                try update.seek(toOffset: UInt64(y * w * 8))
                try update.write(contentsOf: data)
            })
        }
        var lit = fixture
        if !glowStage.isEmpty {
            guard FileManager.default.createFile(atPath: fixture2.path, contents: nil) else { throw TiledExportError.backingFile }
            let input = try FileHandle(forReadingFrom: fixture), output = try FileHandle(forWritingTo: fixture2)
            defer { try? input.close(); try? output.close() }
            _ = fcntl(input.fileDescriptor, F_NOCACHE, 1); _ = fcntl(output.fileDescriptor, F_NOCACHE, 1)
            do {
                try ABAIFx.shared.applyStrips(glowStage, width: w, height: h, format: .rgba16Float, stripPixels: stripPixels,
                    read: { y, rows, stride in
                        try input.seek(toOffset: UInt64(y * stride))
                        guard let data = try input.read(upToCount: stride * rows) else { throw TiledExportError.backingFile }
                        return data
                    }, write: { _, _, data in try output.write(contentsOf: data) })
            } catch ABAIFx.TiledError.unsupported { throw TiledExportError.requiresFullScene }
            lit = fixture2
        }
        guard FileManager.default.createFile(atPath: file8.path, contents: nil) else { throw TiledExportError.backingFile }
        do {
            let input = try FileHandle(forReadingFrom: lit), output = try FileHandle(forWritingTo: file8)
            defer { try? input.close(); try? output.close() }
            guard var inFmt = vImage_CGImageFormat(bitsPerComponent: 16, bitsPerPixel: 64, colorSpace: srgb,
                                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue | CGBitmapInfo.floatComponents.rawValue | CGBitmapInfo.byteOrder16Little.rawValue)),
                  var outFmt = vImage_CGImageFormat(bitsPerComponent: 8, bitsPerPixel: 32, colorSpace: srgb,
                                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue)),
                  let converter = vImageConverter_CreateWithCGImageFormat(&inFmt, &outFmt, nil, vImage_Flags(kvImageNoFlags), nil)?.takeRetainedValue()
            else { throw TiledExportError.render }
            var peak: UInt8 = 0
            let rowsPer = max(1, stripPixels / w)
            for y in stride(from: 0, to: h, by: rowsPer) {
                try autoreleasepool {
                    let rows = min(rowsPer, h - y), count = w * rows * 4
                    try input.seek(toOffset: UInt64(y * w * 8))
                    guard let half = try input.read(upToCount: count * 2), half.count == count * 2 else { throw TiledExportError.backingFile }
                    var bytes = Data(count: count)
                    let ok: Bool = half.withUnsafeBytes { src in bytes.withUnsafeMutableBytes { dst in
                        var s = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: src.baseAddress!), height: vImagePixelCount(rows), width: vImagePixelCount(w), rowBytes: w * 8)
                        var d = vImage_Buffer(data: dst.baseAddress!, height: vImagePixelCount(rows), width: vImagePixelCount(w), rowBytes: w * 4)
                        return vImageConvert_AnyToAny(converter, &s, &d, nil, vImage_Flags(kvImageNoFlags)) == kvImageNoError
                    } }
                    guard ok else { throw TiledExportError.render }
                    if peak < 255 { peak = max(peak, bytes.max() ?? 0) }
                    try output.write(contentsOf: bytes)
                }
            }
            guard peak > 8 else { throw TiledExportError.render }   // 全黑自檢（同 exportTiledColour）
        } catch { try? FileManager.default.removeItem(at: file8); throw error }
        guard let provider = CGDataProvider(url: file8 as CFURL),
              let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: srgb,
                               bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider,
                               decode: nil, shouldInterpolate: false, intent: .defaultIntent) else {
            try? FileManager.default.removeItem(at: file8); throw TiledExportError.render
        }
        let img = CIImage(cgImage: cg).transformed(by: CGAffineTransform(translationX: bounds.minX, y: bounds.minY))
        return (img, file8)
    }

    /// 把日期戳記的光加到 16 位元浮點 sRGB 暫存檔（列由上往下、每像素 RGBA 各 2 位元組）
    static func addStampLight(_ text: String, to fixture: URL, width w: Int, height h: Int, context: CIContext) throws {
        guard let light = ABAIDateStamp.stampLight(text, width: w, height: h) else { return }
        let r = light.extent.intersection(CGRect(x: 0, y: 0, width: w, height: h)).integral
        guard !r.isNull, !r.isInfinite, r.width >= 1, r.height >= 1, let lin = CGColorSpace(name: CGColorSpace.extendedLinearSRGB) else { return }
        let pw = Int(r.width), ph = Int(r.height), x0 = Int(r.minX), top = h - Int(r.maxY)
        guard x0 >= 0, top >= 0, x0 + pw <= w, top + ph <= h else { throw TiledExportError.invalidImage }
        var add = [Float](repeating: 0, count: pw * ph * 4)
        add.withUnsafeMutableBytes { context.render(light, toBitmap: $0.baseAddress!, rowBytes: pw * 16, bounds: r, format: .RGBAf, colorSpace: lin) }
        let file = try FileHandle(forUpdating: fixture)
        defer { try? file.close() }
        @inline(__always) func dec(_ c: Float) -> Float { c <= 0.04045 ? c / 12.92 : powf((c + 0.055) / 1.055, 2.4) }
        @inline(__always) func enc(_ l: Float) -> Float { let v = min(max(l, 0), 1); return v <= 0.0031308 ? v * 12.92 : 1.055 * powf(v, 1 / 2.4) - 0.055 }
        for j in 0..<ph {
            let off = UInt64(((top + j) * w + x0) * 8)
            try file.seek(toOffset: off)
            guard let data = try file.read(upToCount: pw * 8), data.count == pw * 8 else { throw TiledExportError.backingFile }
            var px = [Float16](repeating: 0, count: pw * 4)
            _ = px.withUnsafeMutableBytes { data.copyBytes(to: $0) }
            for i in 0..<pw {
                let a = (j * pw + i) * 4
                for c in 0..<3 where add[a + c] != 0 {
                    px[i * 4 + c] = Float16(enc(dec(Float(px[i * 4 + c])) + add[a + c]))
                }
            }
            try file.seek(toOffset: off)
            try file.write(contentsOf: px.withUnsafeBytes { Data($0) })
        }
    }

    func exportTiledColour(_ source: CIImage, to url: URL, fx: [String: Any], format: TiledFormat,
                           quality: Double = 0.97, stripPixels: Int = 524_288, useSRGBEffects: Bool = false,
                           date: String? = nil, postMasks: [(cube: ABAIImageCore.Cube, alpha: CIImage)] = []) throws {
        let bounds = source.extent
        guard !bounds.isInfinite, !bounds.isEmpty, bounds == bounds.integral,
              (1...16384).contains(bounds.width), (1...16384).contains(bounds.height),
              quality.isFinite, let space = CGColorSpace(name: CGColorSpace.displayP3) else {
            throw TiledExportError.invalidImage
        }
        let w = Int(bounds.width), h = Int(bounds.height)
        guard let pixelSpace = useSRGBEffects ? CGColorSpace(name: CGColorSpace.sRGB) : space else {
            throw TiledExportError.invalidImage
        }
        let context = CIContext(options: [.workingColorSpace: space, .workingFormat: CIFormat.RGBAh, .cacheIntermediates: false])
        let fixture = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let fxFixture = fixture.appendingPathExtension("fx")
        defer {
            try? FileManager.default.removeItem(at: fixture)
            try? FileManager.default.removeItem(at: fxFixture)
        }
        guard FileManager.default.createFile(atPath: fixture.path, contents: nil) else { throw TiledExportError.backingFile }
        let file = try FileHandle(forWritingTo: fixture)
        _ = fcntl(file.fileDescriptor, F_NOCACHE, 1)
        defer { try? file.close() }
        // CI 的區域座標原點在左下，但每塊讀回的像素列從上往下。
        var colourFx = fx
        var effects: [ABAIOptics.TiledEffect] = []
        var special: [String: Double] = [:]
        for effect in ABAIFxShaders.effects {
            // 只移除已知的特效鍵，未知的非中性調整由條帶驗證器拒絕。
            if let raw = colourFx.removeValue(forKey: effect.id) {
                guard let number = raw as? NSNumber, number.doubleValue.isFinite else { throw TiledExportError.invalidImage }
                special[effect.id] = number.doubleValue
            }
            for param in effect.params {
                if let raw = colourFx.removeValue(forKey: param.id) {
                    guard let number = raw as? NSNumber, number.doubleValue.isFinite else { throw TiledExportError.invalidImage }
                    special[param.id] = number.doubleValue
                }
            }
        }
        let activeSpecial = ABAIFx.active(special)
        /* 修圖存檔（sRGB 特效）：只收已和網頁比對過的單項 —— 四種特殊特效之一，或（沒有特殊特效時）單一個朦朧／漏光／噪點。
           光學那一項在下面算出 effects 後再檢查 */
        if useSRGBEffects && !activeSpecial.isEmpty {
            /* 12/11：不再只收四種：ABAIFx 每種特效都跟網頁逐點比對過（nativeParityQA），能不能分條算由 stripPlan 決定
               （需要整張的特效 stripOverlap 回 nil → 下面 requiresFullScene 退回網頁） */
            /* 12/12：最多兩種特效一起（分條依序套，跟網頁同順序；專業測試「螢幕＋亮角」比對） */
            guard activeSpecial.count <= 2 else {
                throw TiledExportError.requiresFullScene
            }
        }
        var specialStages: [[String: Double]] = []
        if let index = activeSpecial.firstIndex(where: { $0.id == "fxBlocks" }) {
            // 環繞必須讀完整上一層的邊緣，不能讀同一條帶堆疊後的邊界。
            let groups = [Array(activeSpecial[..<index]), [activeSpecial[index]], Array(activeSpecial[(index + 1)...])]
            for group in groups where !group.isEmpty {
                var subset = special
                let enabled = Set(group.map { $0.id })
                for effect in activeSpecial where !enabled.contains(effect.id) { subset[effect.id] = 0 }
                specialStages.append(subset)
            }
        } else if !activeSpecial.isEmpty {
            specialStages.append(special)
        }
        guard specialStages.allSatisfy({ ABAIFx.stripPlan($0, width: w, height: h, stripPixels: stripPixels) != nil }) else {
            throw TiledExportError.requiresFullScene
        }
        func amount(_ key: String, _ fallback: Double = 0) -> Double {
            (colourFx.removeValue(forKey: key) as? NSNumber)?.doubleValue ?? fallback
        }
        let grain = amount("colorNoise"), blur = amount("blur"), soft = amount("soft")
        let leak = amount("leakOpacity"), halo = amount("fringeIntensity"), vignette = amount("vignette")
        guard [grain, blur, soft, leak, halo, vignette].allSatisfy({ $0.isFinite && (0...100).contains($0) }) else { throw TiledExportError.invalidImage }
        if grain > 0 { effects.append(.grain(amount: grain)) }
        if blur > 0 { effects.append(.blur(amount: blur)) }
        if soft > 0 {
            effects.append(.soft(amount: soft, threshold: amount("softThreshold", Self.defaultSoftThreshold),
                                 radius: amount("softRadius", 100), hue: amount("softColor")))
        }
        if leak > 0 { effects.append(.leak(amount: leak, angle: amount("leakAngle", 45), hue: amount("leakHue", 15))) }
        if halo > 0 {
            effects.append(.halo(amount: halo, size: amount("fringeSize", 10),
                                 feather: amount("fringeFeather", 100), hue: amount("fringeHue", 8)))
        }
        if vignette > 0 { effects.append(.vignette(amount: vignette)) }
        if useSRGBEffects {
            /* 12/8 深夜：柔光／光暈也收（網頁端只在比對通過的開關打開時才送來；4800 萬像素＋柔光在網頁套回原尺寸會被系統收掉）
               12/12：光學效果＋特效：網頁也是先光學、後特效，這裡 effects 先套、specialStages 後套，同順序
               12/14：多種光學效果（噪點／模糊／漏光／暗角）一起：網頁照「噪點→模糊→柔光→漏光→光暈→暗角」一層疊一層，
               上面 effects 同順序、每一項讀上一項的結果 → 可以疊。柔光／光暈（原生先在原圖算）不能跟別的光學效果混 */
            let glowy = soft > 0 || halo > 0
            guard (effects.count <= 1 && vignette == 0) || !glowy else { throw TiledExportError.requiresFullScene }
        }
        try renderColourStrips(width: w, height: h, fx: colourFx, inputFormat: .rgba16Float, stripPixels: stripPixels, read: { y, rows, stride in
            var strip = Data(count: stride * rows)
            strip.withUnsafeMutableBytes { bytes in
                if let base = bytes.baseAddress {
                    let tile = CGRect(x: bounds.minX, y: bounds.minY + CGFloat(y), width: CGFloat(w), height: CGFloat(rows))
                    context.render(source, toBitmap: base, rowBytes: stride, bounds: tile, format: .RGBAh, colorSpace: pixelSpace)
                }
            }
            return strip
        }, write: { y, rows, data in
            try file.seek(toOffset: UInt64((h - y - rows) * w * 8))
            try file.write(contentsOf: data)
        })
        try file.close()

        for effect in effects {
            // 縮圖在寫入前已完成。混合階段每塊只讀自己的像素，可在原區段覆寫。
            let update = try FileHandle(forUpdating: fixture)
            defer { try? update.close() }
            _ = fcntl(update.fileDescriptor, F_NOCACHE, 1)
            try ABAIOptics.shared.tiledEffect(width: w, height: h, effect: effect, format: .rgba16Float, stripPixels: stripPixels, read: { y, rows, stride in
                try update.seek(toOffset: UInt64(y * stride))
                guard let data = try update.read(upToCount: stride * rows) else { throw TiledExportError.backingFile }
                return data
            }, write: { y, _, data in
                try update.seek(toOffset: UInt64(y * w * 8))
                try update.write(contentsOf: data)
            })
        }

        /* 12/14 遮色片在光學效果之後（網頁順序：光學 → 遮色片 → 特效）：朦朧／漏光／噪點＋遮色片以前照網頁存。
           暫存檔是 sRGB 編碼的 16 位元浮點，逐段（每段 256 列）讀出來當 CIImage、用同一個 maskBlend 混、寫回原位。
           範圍圖先放大到整張尺寸再裁出這一段，跟整張一次做的結果一樣 */
        if !postMasks.isEmpty {
            guard useSRGBEffects, let srgb = CGColorSpace(name: CGColorSpace.sRGB) else { throw TiledExportError.requiresFullScene }
            let full = CGRect(x: 0, y: 0, width: w, height: h)
            let ups: [(ABAIImageCore.Cube, CIImage)] = postMasks.map { m in
                let ae = m.alpha.extent
                let up = m.alpha.transformed(by: CGAffineTransform(translationX: -ae.minX, y: -ae.minY)
                    .concatenating(CGAffineTransform(scaleX: CGFloat(w) / ae.width, y: CGFloat(h) / ae.height))).clampedToExtent().cropped(to: full)
                return (m.cube, up)
            }
            let update = try FileHandle(forUpdating: fixture)
            defer { try? update.close() }
            _ = fcntl(update.fileDescriptor, F_NOCACHE, 1)
            let band = max(16, min(256, stripPixels / max(1, w)))
            var top = 0
            while top < h {
                let rows = min(band, h - top)
                try update.seek(toOffset: UInt64(top * w * 8))
                guard let data = try update.read(upToCount: rows * w * 8), data.count == rows * w * 8 else { throw TiledExportError.backingFile }
                var img = CIImage(bitmapData: data, bytesPerRow: w * 8, size: CGSize(width: w, height: rows), format: .RGBAh, colorSpace: srgb)
                // 這一段在整張 CI 座標（原點左下）裡的位置
                let ciY = CGFloat(h - top - rows)
                for (cube, up) in ups {
                    let a = up.cropped(to: CGRect(x: 0, y: ciY, width: CGFloat(w), height: CGFloat(rows)))
                        .transformed(by: CGAffineTransform(translationX: 0, y: -ciY))
                    guard let o = ABAIImageCore.maskBlend(img, cube: cube, alpha: a) else { throw TiledExportError.requiresFullScene }
                    img = o
                }
                var out = Data(count: rows * w * 8)
                out.withUnsafeMutableBytes { context.render(img, toBitmap: $0.baseAddress!, rowBytes: w * 8, bounds: CGRect(x: 0, y: 0, width: w, height: rows), format: .RGBAh, colorSpace: srgb) }
                try update.seek(toOffset: UInt64(top * w * 8))
                try update.write(contentsOf: out)
                top += rows
            }
        }

        var renderedFixture = fixture
        for stage in specialStages {
            let destination = renderedFixture == fixture ? fxFixture : fixture
            guard FileManager.default.createFile(atPath: destination.path, contents: nil) else { throw TiledExportError.backingFile }
            let input = try FileHandle(forReadingFrom: renderedFixture)
            let output = try FileHandle(forWritingTo: destination)
            try output.truncate(atOffset: 0)
            defer { try? input.close(); try? output.close() }
            _ = fcntl(input.fileDescriptor, F_NOCACHE, 1)
            _ = fcntl(output.fileDescriptor, F_NOCACHE, 1)
            // 保持讀取來源完整。否則已寫回的上方條帶會再次進入下一條的重疊取樣。
            if (stage["fxLowfi"] ?? 0) > 0, ABAIFx.shared.lowfiAtlas == nil {
                ABAIFx.shared.lowfiAtlas = lowfiAtlas
                if useSRGBEffects && (stage["fxLowfiFilter"] ?? 80) > 0 && ABAIFx.shared.lowfiAtlas == nil {
                    throw TiledExportError.requiresFullScene
                }
            }
            do {
                try ABAIFx.shared.applyStrips(stage, width: w, height: h, format: .rgba16Float, stripPixels: stripPixels,
                    read: { y, rows, stride in
                        try input.seek(toOffset: UInt64(y * stride))
                        guard let data = try input.read(upToCount: stride * rows) else { throw TiledExportError.backingFile }
                        return data
                    }, write: { _, _, data in try output.write(contentsOf: data) })
            } catch ABAIFx.TiledError.unsupported {
                throw TiledExportError.requiresFullScene
            }
            renderedFixture = destination
        }

        /* 12/12 日期戳記＋特效：字要印在特效「之後」（網頁也是最後才印），所以等特效都算完，
           再把字的光直接加到暫存檔右下角那幾列（sRGB 編碼值 → 線性相加 → 編回去，跟整張 Core Image 加法同一件事） */
        if let text = date {
            guard useSRGBEffects, format != .heic10 else { throw TiledExportError.requiresFullScene }
            try Self.addStampLight(text, to: renderedFixture, width: w, height: h, context: context)
        }

        /* 特效那條（sRGB）：16 位元浮點的暫存檔先逐條轉成 8 位元，再用 ImageIO 直接編碼，不經過 Core Image。
           12/5 實機診斷：光學每一塊算出來都正確（第一塊輸入亮度 102 → 輸出 102），成品卻整張全黑 —— Mac 上正常。
           壞在最後「從檔案讀 16 位元浮點 → Core Image 編碼」那一步（iPhone 上讀出全 0），所以這條改成不靠它 */
        if useSRGBEffects && format != .heic10 {
            let file8 = fixture.appendingPathExtension("8bit")
            defer { try? FileManager.default.removeItem(at: file8) }
            guard FileManager.default.createFile(atPath: file8.path, contents: nil) else { throw TiledExportError.backingFile }
            var encodeSpace: CGColorSpace = pixelSpace
            do {
                let input = try FileHandle(forReadingFrom: renderedFixture), output = try FileHandle(forWritingTo: file8)
                defer { try? input.close(); try? output.close() }
                /* 16F sRGB → 8 位元 P3：用 vImage 一次做完換色域和量化，成品維持 P3 標記 */
                guard let outSpace = CGColorSpace(name: CGColorSpace.displayP3),
                      var inFmt = vImage_CGImageFormat(bitsPerComponent: 16, bitsPerPixel: 64, colorSpace: pixelSpace,
                                    bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue | CGBitmapInfo.floatComponents.rawValue | CGBitmapInfo.byteOrder16Little.rawValue)),
                      var outFmt = vImage_CGImageFormat(bitsPerComponent: 8, bitsPerPixel: 32, colorSpace: outSpace,
                                    bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue)),
                      let converter = vImageConverter_CreateWithCGImageFormat(&inFmt, &outFmt, nil, vImage_Flags(kvImageNoFlags), nil)?.takeRetainedValue()
                else { throw TiledExportError.render }
                encodeSpace = outSpace
                var peak: UInt8 = 0   // 成品自檢：整張全黑（iPhone 曾出現）就丟例外，網頁那邊改用網頁存
                let rowsPer = max(1, stripPixels / w)
                for y in stride(from: 0, to: h, by: rowsPer) {
                    try autoreleasepool {
                        let rows = min(rowsPer, h - y), count = w * rows * 4
                        try input.seek(toOffset: UInt64(y * w * 8))
                        guard let half = try input.read(upToCount: count * 2), half.count == count * 2 else { throw TiledExportError.backingFile }
                        var bytes = Data(count: count)
                        let ok: Bool = half.withUnsafeBytes { src in bytes.withUnsafeMutableBytes { dst in
                            var s = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: src.baseAddress!), height: vImagePixelCount(rows), width: vImagePixelCount(w), rowBytes: w * 8)
                            var d = vImage_Buffer(data: dst.baseAddress!, height: vImagePixelCount(rows), width: vImagePixelCount(w), rowBytes: w * 4)
                            return vImageConvert_AnyToAny(converter, &s, &d, nil, vImage_Flags(kvImageNoFlags)) == kvImageNoError
                        } }
                        guard ok else { throw TiledExportError.render }
                        if peak < 255 { peak = max(peak, bytes.max() ?? 0) }
                        try output.write(contentsOf: bytes)
                    }
                }
                guard peak > 8 else { throw TiledExportError.render }
            }
            guard let provider8 = CGDataProvider(url: file8 as CFURL),
                  let cg8 = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: encodeSpace,
                                    bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider8,
                                    decode: nil, shouldInterpolate: false, intent: .defaultIntent) else { throw TiledExportError.render }
            let type: UTType = format == .jpeg ? .jpeg : (format == .png ? .png : .heic)
            let staging = url.deletingLastPathComponent().appendingPathComponent(UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: staging) }
            guard let dest = CGImageDestinationCreateWithURL(staging as CFURL, type.identifier as CFString, 1, nil) else { throw TiledExportError.backingFile }
            let props: [CFString: Any] = format == .png ? [:] : [kCGImageDestinationLossyCompressionQuality: max(0, min(1, quality))]
            CGImageDestinationAddImage(dest, cg8, props as CFDictionary)
            guard CGImageDestinationFinalize(dest) else { throw TiledExportError.render }
            if rename(staging.path, url.path) != 0 { throw TiledExportError.backingFile }
            return
        }
        let reader = try FileHandle(forReadingFrom: renderedFixture)
        _ = fcntl(reader.fileDescriptor, F_NOCACHE, 1)
        let info = Unmanaged.passRetained(reader).toOpaque()
        var callbacks = CGDataProviderDirectCallbacks(version: 0, getBytePointer: nil, releaseBytePointer: nil,
            getBytesAtPosition: { info, buffer, position, count in
                guard let info else { return 0 }
                let handle = Unmanaged<FileHandle>.fromOpaque(info).takeUnretainedValue()
                var total = 0
                while total < count {
                    let n = pread(handle.fileDescriptor, buffer.advanced(by: total), count - total, position + off_t(total))
                    if n < 0, errno == EINTR { continue }
                    if n <= 0 { break }
                    total += n
                }
                return total
            },
            releaseInfo: { if let info = $0 { Unmanaged<FileHandle>.fromOpaque(info).release() } })
        guard let provider = CGDataProvider(directInfo: info, size: off_t(w * h * 8), callbacks: &callbacks) else {
            Unmanaged<FileHandle>.fromOpaque(info).release()
            throw TiledExportError.backingFile
        }
        let bitmap = CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue)
            .union(.floatComponents).union(.byteOrder16Little)
        guard let cg = CGImage(width: w, height: h, bitsPerComponent: 16, bitsPerPixel: 64, bytesPerRow: w * 8,
                               space: pixelSpace, bitmapInfo: bitmap, provider: provider, decode: nil,
                               shouldInterpolate: false, intent: .defaultIntent) else { throw TiledExportError.render }
        let image = CIImage(cgImage: cg)
        let opts = [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): max(0, min(1, quality))]
        // 先完整產生同資料夾的檔案，失敗不覆寫上一張照片。
        let staging = url.deletingLastPathComponent().appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: staging) }
        switch format {
        case .jpeg: try context.writeJPEGRepresentation(of: image, to: staging, colorSpace: space, options: opts)
        case .heic: try context.writeHEIFRepresentation(of: image, to: staging, format: .RGBA8, colorSpace: space, options: opts)
        case .heic10: try context.writeHEIF10Representation(of: image, to: staging, colorSpace: space, options: opts)
        // 無損 PNG（App 預設格式）：8 位元、P3，跟整張存的 PNG 一樣
        case .png: try context.writePNGRepresentation(of: image, to: staging, format: .RGBA8, colorSpace: space, options: [:])
        }
        if rename(staging.path, url.path) != 0 { throw TiledExportError.backingFile }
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

// MARK: - 導向上採樣（12/12：人像／仿色工作室的 4800 萬像素存檔搬到原生）
/* 跟 utils/fullResExport.ts 的 buildTransfer／applyStrip 同一套算法、同一組常數（r=2、eps=1、a 夾 0～4、殘差夾 ±127）：
   P＝網頁在畫布上限內算好的成品、D＝同尺寸原圖（都是網頁畫出來的 RGBA8，原樣交過來），
   每 2×2 一格學「成品 ≈ a×原圖＋b」、再加殘差，套到原生逐條解出來的原尺寸原圖上。
   網頁那條要把整張原圖畫進 WebKit、JS 逐像素算，4800 萬像素時網頁程序記憶體很緊；這裡全在原生 */
extension ABAIPipeline {
    enum TransferError: Error { case invalid, render, encode }

    private static func boxMean(_ src: UnsafePointer<Float>, _ w: Int, _ h: Int, _ r: Int, _ tmp: UnsafeMutablePointer<Float>, _ out: UnsafeMutablePointer<Float>) {
        let inv = 1 / Float(2 * r + 1)
        @inline(__always) func cl(_ v: Int, _ hi: Int) -> Int { v < 0 ? 0 : (v > hi ? hi : v) }
        for y in 0..<h {
            let o = y * w; var s: Float = 0
            for i in -r...r { s += src[o + cl(i, w - 1)] }
            for x in 0..<w { tmp[o + x] = s * inv; s += src[o + min(w - 1, x + r + 1)] - src[o + max(0, x - r)] }
        }
        for x in 0..<w {
            var s: Float = 0
            for i in -r...r { s += tmp[cl(i, h - 1) * w + x] }
            for y in 0..<h { out[y * w + x] = s * inv; s += tmp[min(h - 1, y + r + 1) * w + x] - tmp[max(0, y - r) * w + x] }
        }
    }

    /// source：原尺寸原圖（已轉正）；P、D：pw×ph 的 RGBA8（列由上往下）。成品寫成 PNG 或 JPEG（sRGB，跟網頁那條一樣）
    func transferFullRes(source: CIImage, P: UnsafePointer<UInt8>, D: UnsafePointer<UInt8>, pw: Int, ph: Int,
                         to url: URL, png: Bool, quality: Double, metaFrom: URL?) throws {
        let e = source.extent
        guard !e.isInfinite, e.width >= 1, e.height >= 1, pw >= 1, ph >= 1, let srgb = CGColorSpace(name: CGColorSpace.sRGB) else { throw TransferError.invalid }
        let W = Int(e.width.rounded()), H = Int(e.height.rounded())
        let gw = max(1, (pw + 1) / 2), gh = max(1, (ph + 1) / 2), n = gw * gh
        let r = 2, eps: Float = 1
        @inline(__always) func cl(_ v: Int, _ lo: Int, _ hi: Int) -> Int { v < lo ? lo : (v > hi ? hi : v) }
        @inline(__always) func clf(_ v: Float, _ lo: Float, _ hi: Float) -> Float { v < lo ? lo : (v > hi ? hi : v) }
        // a、b（每通道一張格子）：放同一塊記憶體 AB[(c*2+0)*n] 是 a、AB[(c*2+1)*n] 是 b，迴圈裡直接用指標（不在每個像素複製陣列參照）
        let AB = UnsafeMutablePointer<Float>.allocate(capacity: 6 * n)
        defer { AB.deallocate() }
        do {
            var Dg = [Float](repeating: 0, count: n), Pg = Dg, DD = Dg, DP = Dg, mD = Dg, mP = Dg, mDD = Dg, mDP = Dg, tmp = Dg
            for c in 0..<3 {
                for gy in 0..<gh { for gx in 0..<gw {
                    var sd: Float = 0, sp: Float = 0, k: Float = 0
                    for yy in (gy * 2)..<min(ph, gy * 2 + 2) { for xx in (gx * 2)..<min(pw, gx * 2 + 2) {
                        let o = (yy * pw + xx) * 4 + c; sd += Float(D[o]); sp += Float(P[o]); k += 1 } }
                    let i = gy * gw + gx; Dg[i] = sd / k; Pg[i] = sp / k; DD[i] = Dg[i] * Dg[i]; DP[i] = Dg[i] * Pg[i]
                } }
                Self.boxMean(Dg, gw, gh, r, &tmp, &mD); Self.boxMean(Pg, gw, gh, r, &tmp, &mP)
                Self.boxMean(DD, gw, gh, r, &tmp, &mDD); Self.boxMean(DP, gw, gh, r, &tmp, &mDP)
                for i in 0..<n {
                    let v = mDD[i] - mD[i] * mD[i], cv = mDP[i] - mD[i] * mP[i]
                    let ai = clf(cv / (v + eps), 0, 4)
                    DD[i] = ai; DP[i] = mP[i] - ai * mD[i]
                }
                Self.boxMean(DD, gw, gh, r, &tmp, &mD); Self.boxMean(DP, gw, gh, r, &tmp, &mP)
                mD.withUnsafeBufferPointer { (AB + c * 2 * n).update(from: $0.baseAddress!, count: n) }
                mP.withUnsafeBufferPointer { (AB + (c * 2 + 1) * n).update(from: $0.baseAddress!, count: n) }
            }
        }
        let ABc = UnsafePointer(AB)
        // 殘差：成品尺寸，用到哪一列算哪一列（由上往下，用過的丟掉）
        var res: [Int: [Int8]] = [:]
        func resRow(_ y: Int) -> [Int8] {
            if let v = res[y] { return v }
            var row = [Int8](repeating: 0, count: pw * 3)
            let fy = (Float(y) + 0.5) / 2 - 0.5, ya = cl(Int(fy.rounded(.down)), 0, gh - 1), yb = cl(ya + 1, 0, gh - 1), ty = clf(fy - Float(ya), 0, 1)
            for x in 0..<pw {
                let fx = (Float(x) + 0.5) / 2 - 0.5, xa = cl(Int(fx.rounded(.down)), 0, gw - 1), xb = cl(xa + 1, 0, gw - 1), tx = clf(fx - Float(xa), 0, 1)
                let w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty
                let o = (y * pw + x) * 4
                for c in 0..<3 {
                    let a = ABc + c * 2 * n, b = ABc + (c * 2 + 1) * n
                    let av = a[ya * gw + xa] * w00 + a[ya * gw + xb] * w10 + a[yb * gw + xa] * w01 + a[yb * gw + xb] * w11
                    let bv = b[ya * gw + xa] * w00 + b[ya * gw + xb] * w10 + b[yb * gw + xa] * w01 + b[yb * gw + xb] * w11
                    let rv = (Float(P[o + c]) - (av * Float(D[o + c]) + bv) + 0.5).rounded(.down)   // 跟 JS Math.round 一樣（.5 往上）
                    row[x * 3 + c] = Int8(clf(rv, -127, 127))
                }
            }
            res[y] = row; return row
        }
        // 原尺寸：逐條解原圖 → 套關係 → 接到暫存檔，最後 ImageIO 編碼
        let rawFile = url.appendingPathExtension("rgba")
        defer { try? FileManager.default.removeItem(at: rawFile) }
        guard FileManager.default.createFile(atPath: rawFile.path, contents: nil) else { throw TransferError.render }
        let out = try FileHandle(forWritingTo: rawFile)
        let ctx = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.displayP3) as Any, .workingFormat: CIFormat.RGBAh, .cacheIntermediates: false])
        let src0 = source.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
        let kx = Float(pw) / Float(W), ky = Float(ph) / Float(H)
        let STRIP = max(8, min(256, 2_000_000 / W))
        do {
            defer { try? out.close() }
            var y0 = 0
            while y0 < H {
                try autoreleasepool {
                    let rows = min(STRIP, H - y0)
                    var strip = [UInt8](repeating: 0, count: W * rows * 4)
                    strip.withUnsafeMutableBytes { ctx.render(src0, toBitmap: $0.baseAddress!, rowBytes: W * 4, bounds: CGRect(x: 0, y: H - y0 - rows, width: W, height: rows), format: .RGBA8, colorSpace: srgb) }
                    // 這一條用到的殘差列先算好（之後多執行緒只讀）
                    var minP = Int.max
                    for yy in 0..<rows {
                        let py = (Float(y0 + yy) + 0.5) * ky - 0.5, pya = cl(Int(py.rounded(.down)), 0, ph - 1)
                        minP = min(minP, pya); _ = resRow(pya); _ = resRow(cl(pya + 1, 0, ph - 1))
                    }
                    for k in res.keys where k < minP { res[k] = nil }
                    let resSnap = res
                    strip.withUnsafeMutableBufferPointer { O in
                        let base = O.baseAddress!
                        DispatchQueue.concurrentPerform(iterations: rows) { yy in
                            let y = y0 + yy
                            let py = (Float(y) + 0.5) * ky - 0.5, pya = cl(Int(py.rounded(.down)), 0, ph - 1), pyb = cl(pya + 1, 0, ph - 1), pty = clf(py - Float(pya), 0, 1)
                            let gyf = (py + 0.5) / 2 - 0.5, gya = cl(Int(gyf.rounded(.down)), 0, gh - 1), gyb = cl(gya + 1, 0, gh - 1), gty = clf(gyf - Float(gya), 0, 1)
                            let Ra0 = resSnap[pya]!, Rb0 = resSnap[pyb]!
                            Ra0.withUnsafeBufferPointer { Ra in Rb0.withUnsafeBufferPointer { Rb in
                            for x in 0..<W {
                                let px = (Float(x) + 0.5) * kx - 0.5, pxa = cl(Int(px.rounded(.down)), 0, pw - 1), pxb = cl(pxa + 1, 0, pw - 1), ptx = clf(px - Float(pxa), 0, 1)
                                let gxf = (px + 0.5) / 2 - 0.5, gxa = cl(Int(gxf.rounded(.down)), 0, gw - 1), gxb = cl(gxa + 1, 0, gw - 1), gtx = clf(gxf - Float(gxa), 0, 1)
                                let v00 = (1 - gtx) * (1 - gty), v10 = gtx * (1 - gty), v01 = (1 - gtx) * gty, v11 = gtx * gty
                                let u00 = (1 - ptx) * (1 - pty), u10 = ptx * (1 - pty), u01 = (1 - ptx) * pty, u11 = ptx * pty
                                let o = (yy * W + x) * 4
                                for c in 0..<3 {
                                    let a = ABc + c * 2 * n, b = ABc + (c * 2 + 1) * n
                                    let av = a[gya * gw + gxa] * v00 + a[gya * gw + gxb] * v10 + a[gyb * gw + gxa] * v01 + a[gyb * gw + gxb] * v11
                                    let bv = b[gya * gw + gxa] * v00 + b[gya * gw + gxb] * v10 + b[gyb * gw + gxa] * v01 + b[gyb * gw + gxb] * v11
                                    let rv = Float(Ra[pxa * 3 + c]) * u00 + Float(Ra[pxb * 3 + c]) * u10 + Float(Rb[pxa * 3 + c]) * u01 + Float(Rb[pxb * 3 + c]) * u11
                                    let v = av * Float(base[o + c]) + bv + rv
                                    base[o + c] = UInt8(clf(v.rounded(.toNearestOrEven), 0, 255))
                                }
                                base[o + 3] = 255
                            }
                            } }
                        }
                    }
                    try out.write(contentsOf: Data(strip))
                    y0 += rows
                }
            }
        }
        guard let provider = CGDataProvider(url: rawFile as CFURL),
              let cg = CGImage(width: W, height: H, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: W * 4, space: srgb,
                               bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
              let dest = CGImageDestinationCreateWithURL(url as CFURL, (png ? UTType.png : UTType.jpeg).identifier as CFString, 1, nil) else { throw TransferError.encode }
        var props: [CFString: Any] = png ? [:] : [kCGImageDestinationLossyCompressionQuality: quality]
        if let m = metaFrom, let s = CGImageSourceCreateWithURL(m as CFURL, nil), var meta = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [CFString: Any] {
            meta[kCGImagePropertyOrientation] = 1   // 像素已經轉正
            meta.removeValue(forKey: kCGImagePropertyPixelWidth); meta.removeValue(forKey: kCGImagePropertyPixelHeight)
            for (k, v) in meta where props[k] == nil { props[k] = v }
        }
        CGImageDestinationAddImage(dest, cg, props as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { throw TransferError.encode }
    }
}
