import Foundation
import Metal
import ImageIO
import CoreGraphics
import CoreImage
import Darwin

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
        if let colour {
            guard dev.run(colour.prepared, src: src, film: colour.film, dst: coloured, dither: dither) else { lastError = "色彩失敗"; return nil }
            cur = coloured
        }
        // 2. 光學
        var optical: [String: Double] = [:]
        for k in ["soft", "softThreshold", "softRadius", "softColor", "fringeIntensity", "fringeSize", "fringeFeather", "fringeHue", "leakOpacity", "leakAngle", "leakHue", "blur", "colorNoise", "vignette"] {
            if let v = (fx[k] as? NSNumber)?.doubleValue { optical[k] = v }
        }
        if ["soft", "fringeIntensity", "leakOpacity", "blur", "colorNoise", "vignette"].contains(where: { (optical[$0] ?? 0) > 0 }) {
            if optical["softThreshold"] == nil { optical["softThreshold"] = ABAIPipeline.defaultSoftThreshold }
            guard let o = ABAIOptics.shared.apply(optical, src: cur) else { lastError = ABAIOptics.shared.setupError ?? "光學失敗"; return nil }
            cur = o
        }
        // 3. 特效
        var fxParams: [String: Double] = [:]
        for (k, v) in fx where k.hasPrefix("fx") { if let n = (v as? NSNumber)?.doubleValue { fxParams[k] = n } }
        if !ABAIFx.active(fxParams).isEmpty {
            let fxe = ABAIFx.shared
            if fxe.lowfiAtlas == nil { fxe.lowfiAtlas = lowfiAtlas }
            var sourceRGBA: [UInt8]? = nil
            if fxParams["fxExposureSpill"] ?? 0 > 0 { sourceRGBA = read(cur, w, h, device, queue) }
            guard let src2 = sourceRGBA.flatMap({ tex($0, shared: true) }) ?? Optional(cur), let o = fxe.apply(fxParams, src: src2, sourceRGBA: sourceRGBA) else { lastError = fxe.setupError ?? "特效失敗"; return nil }
            cur = o
        }
        return read(cur, w, h, device, queue)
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

    enum TiledFormat { case jpeg, heic, heic10 }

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
    func exportTiledColour(_ source: CIImage, to url: URL, fx: [String: Any], format: TiledFormat,
                           quality: Double = 0.97, stripPixels: Int = 524_288, useSRGBEffects: Bool = false) throws {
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
        if useSRGBEffects {
            guard activeSpecial.count == 1,
                  ["fxLowfi", "fxExposureSpill", "fxBlocks", "fxVhs"].contains(activeSpecial[0].id) else {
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
        }
        if rename(staging.path, url.path) != 0 { throw TiledExportError.backingFile }
    }

    /// 網頁 DEFAULT_PARAMS.softThreshold
    static let defaultSoftThreshold = 80.0

    private func read(_ t: MTLTexture, _ w: Int, _ h: Int, _ device: MTLDevice, _ queue: MTLCommandQueue) -> [UInt8] {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        d.storageMode = .shared; d.usage = .shaderRead
        var o = [UInt8](repeating: 0, count: w * h * 4)
        guard let s = device.makeTexture(descriptor: d), let cb = queue.makeCommandBuffer(), let bl = cb.makeBlitCommandEncoder() else { return o }
        bl.copy(from: t, to: s); bl.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        o.withUnsafeMutableBytes { s.getBytes($0.baseAddress!, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0) }
        return o
    }
}
