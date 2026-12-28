import Foundation
import CoreImage
import ImageIO
import Metal

private let pipeline = ABAIPipeline()
private let p3 = CGColorSpace(name: CGColorSpace.displayP3)!
private let adjustments: [String: Any] = ["exposure": 20, "temp": -19, "sat": 15, "contrast": 18, "highlights": -23]

private enum Failure: Error { case mismatch, badImage, unexpectedSupport }

private func fixturePixels(width: Int, height: Int) -> Data {
    let count = width * height * 4
    var pixels = Data(count: count)
    pixels.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in
        for i in 0..<count {
            let value = (i * 37 + i / 19) % 256
            bytes[i] = i % 4 == 3 ? UInt8.max : UInt8(value)
        }
    }
    return pixels
}

private func verifyStrips() throws {
    let w = 101, h = 83
    let data = fixturePixels(width: w, height: h)
    guard let expected = pipeline.render([UInt8](data), w, h, adjustments) else { throw Failure.badImage }
    for rows in [1, 7, 32] {
        var result = Data()
        try pipeline.renderColourStrips(width: w, height: h, fx: adjustments, inputFormat: .rgba8Unorm,
                                        stripPixels: w * rows, read: { y, count, stride in
            data.subdata(in: (y * stride)..<((y + count) * stride))
        }, write: { _, _, strip in result.append(strip) })
        guard result == Data(expected) else { throw Failure.mismatch }
        print("✅ \(rows) 列一塊，包括抖色在內和整張逐位元相同")
    }
    do {
        try pipeline.renderColourStrips(width: w, height: h, fx: ["blur": 30], inputFormat: .rgba8Unorm,
                                        read: { _, _, _ in throw Failure.unexpectedSupport }, write: { _, _, _ in })
        throw Failure.unexpectedSupport
    } catch ABAIPipeline.TiledExportError.requiresFullScene { print("✅ 全圖效果安全交還呼叫端") }
}

private func verifySpatialEffects() throws {
    let w = 873, h = 911
    let source = fixturePixels(width: w, height: h)
    let cases: [(String, [String: Any], ABAIOptics.TiledEffect)] = [
        ("模糊", ["blur": 75], .blur(amount: 75)),
        ("柔焦", ["soft": 63, "softThreshold": 31, "softRadius": 47, "softColor": 20],
            .soft(amount: 63, threshold: 31, radius: 47, hue: 20)),
        ("光暈", ["fringeIntensity": 72, "fringeSize": 25, "fringeFeather": 66, "fringeHue": 235],
            .halo(amount: 72, size: 25, feather: 66, hue: 235)),
        ("彩色雜訊", ["colorNoise": 59], .grain(amount: 59)),
        ("漏光", ["leakOpacity": 83, "leakAngle": 45, "leakHue": 236], .leak(amount: 83, angle: 45, hue: 236)),
        ("暈影", ["vignette": 73], .vignette(amount: 73)),
    ]
    for (name, params, effect) in cases {
        guard let expected = pipeline.render([UInt8](source), w, h, params) else { throw Failure.badImage }
        var output = Data()
        try ABAIOptics.shared.tiledEffect(width: w, height: h, effect: effect, format: .rgba8Unorm, stripPixels: w * 29,
            read: { y, count, stride in source.subdata(in: (y * stride)..<((y + count) * stride)) },
            write: { _, _, strip in output.append(strip) })
        guard output.count == expected.count else { throw Failure.mismatch }
        var maxDiff = 0, different = 0
        for (a, b) in zip(output, expected) {
            let d = abs(Int(a) - Int(b))
            maxDiff = max(maxDiff, d)
            if d != 0 { different += 1 }
        }
        print("\(name)29 列分塊，最大誤差 \(maxDiff)/255，不同通道 \(different)/\(output.count)")
        guard maxDiff <= 1 else { throw Failure.mismatch }
    }
}

private func verifySpecialEffects() throws {
    let w = 287, h = 213
    let source = fixturePixels(width: w, height: h)
    let cases: [(String, [String: Double])] = [
        ("低保真", ["fxLowfi": 90, "fxLowfiAberration": 72]),
        ("區塊錯位", ["fxBlocks": 100, "fxBlocksDensity": 100, "fxBlocksAmount": 50, "fxBlocksSeed": 42]),
        ("柔光 ll", ["fxExposureSpill": 87, "fxSpillRange": 31, "fxSpillDiffusion": 25, "fxSpillHue": 42]),
        ("亮角", ["fxMist": 74, "fxMistWarm": 22]),
        ("暗角", ["fxVignette": 92, "fxVigShape": 76]),
        ("珍珠光澤", ["fxPearl": 100, "fxPearlFreq": 19]),
        ("變形光斑", ["fxAnamorphic": 100, "fxAnaLength": 280]),
        ("霓虹", ["fxY2k": 100]),
        ("動態模糊", ["fxMotion": 100, "fxMotionAngle": 90, "fxMotionLength": 80]),
        ("色散", ["fxRgbShift": 100, "fxRgbAngle": 60, "fxRgbAmount": 40]),
        ("銳化", ["fxSharpen": 87, "fxSharpenSpread": 4]),
        ("銳化（新算法）", ["fxSharpen": 87, "fxSharpenSpread": 0]),
        ("掃描切片", ["fxSlice": 100, "fxSliceAmount": 23]),
        ("VHS（含雜訊）", ["fxVhs": 100, "fxVhsNoise": 100, "fxVhsChroma": 10, "fxVhsScan": 40]),
        ("螢幕", ["fxCrt": 100, "fxCrtMask": 45]),
        ("放射模糊", ["fxZoom": 100, "fxZoomStrength": 57, "fxZoomCy": 72]),
        ("旋轉模糊", ["fxSpin": 100, "fxSpinAngle": 37, "fxSpinCx": 30]),
        ("色差", ["fxAberration": 100, "fxAbStrength": 25, "fxAbFalloff": 0]),
        ("馬賽克", ["fxMosaic": 100, "fxMosaicBlocks": 11]),
        ("玻璃磚", ["fxGlass": 100, "fxGlassBlocks": 13, "fxGlassRefract": 100]),
        ("霓虹＋動態模糊＋色散", ["fxY2k": 90, "fxMotion": 50, "fxMotionAngle": 45,
                                "fxMotionLength": 55, "fxRgbShift": 100, "fxRgbAngle": 106, "fxRgbAmount": 20]),
    ]
    var failed = false
    for (name, params) in cases {
        guard let expected = pipeline.render([UInt8](source), w, h, params) else { throw Failure.badImage }
        var output = Data()
        try ABAIFx.shared.applyStrips(params, width: w, height: h, format: .rgba8Unorm, stripPixels: w * 17,
            read: { y, count, stride in source.subdata(in: (y * stride)..<((y + count) * stride)) },
            write: { _, _, strip in output.append(strip) })
        guard output.count == expected.count else { throw Failure.mismatch }
        var maximum = 0, differences = 0
        for (a, b) in zip(output, expected) {
            let difference = abs(Int(a) - Int(b))
            maximum = max(maximum, difference)
            if difference > 1 { differences += 1 }
        }
        print("\(name) 17 列分塊，最大誤差 \(maximum)/255，超過 1 的通道 \(differences)/\(output.count)")
        if maximum > 2 || differences * 1000 > output.count { failed = true }
    }
    if failed { throw Failure.mismatch }
    for unsupported: [String: Double] in [["fxBlocks": 80, "fxPearl": 50]] {
        do {
            try ABAIFx.shared.applyStrips(unsupported, width: w, height: h, format: .rgba8Unorm, stripPixels: w * 17,
            read: { _, _, _ in throw Failure.unexpectedSupport }, write: { _, _, _ in })
            throw Failure.unexpectedSupport
        } catch ABAIFx.TiledError.unsupported { print("✅ 特效安全交還呼叫端") }
    }
}

private func scene(_ width: Int, _ height: Int) -> CIImage {
    let lower = CIColor(red: 0.12, green: 0.91, blue: 0.17, colorSpace: p3)!
    let upper = CIColor(red: 0.92, green: 0.16, blue: 0.12, colorSpace: p3)!
    return CIFilter(name: "CILinearGradient", parameters: [
        "inputPoint0": CIVector(x: 0, y: 0), "inputPoint1": CIVector(x: 0, y: CGFloat(height)),
        "inputColor0": lower, "inputColor1": upper,
    ])!.outputImage!.cropped(to: CGRect(x: 0, y: 0, width: width, height: height))
}

private func verifyLowfiSharedHalo() throws {
    let width = 242, height = 817
    let source = fixturePixels(width: width, height: height)
    let engine = ABAIFx.shared
    guard let atlas = ABAIPipeline.loadLowfiAtlas(URL(fileURLWithPath: "public/native/lowfi-lut.png")) else { throw Failure.badImage }
    engine.lowfiAtlas = atlas
    defer { engine.lowfiAtlas = nil }
    let settings: [String: Double] = ["fxLowfi": 100, "fxLowfiAberration": 72, "fxLowfiFilter": 80, "fxLowfiHalo": 75]
    guard let full = pipeline.render(Array(source), width, height, settings) else { throw Failure.badImage }
    var strips = Data()
    try engine.applyStrips(settings, width: width, height: height, format: .rgba8Unorm, stripPixels: width * 17,
        read: { row, count, stride in source.subdata(in: (row * stride)..<((row + count) * stride)) },
        write: { _, _, tile in strips.append(tile) })
    guard strips.count == full.count else { throw Failure.mismatch }
    let maxDiff = zip(strips, full).map { abs(Int($0) - Int($1)) }.max() ?? 0
    print("低保真真實 LUT＋共用縮小光暈，最大誤差 \(maxDiff)/255")
    guard maxDiff <= 2 else { throw Failure.mismatch }
}

/* 成品平均亮度：分塊對整張一樣還不夠，兩張都全黑也會「一樣」（12/4 實機原生光學存檔成品全黑，就是這樣漏掉的） */
private func meanLuma(_ px: [UInt8]) -> Double {
    var s = 0.0; var n = 0
    for i in stride(from: 0, to: px.count, by: 4) { s += 0.2126 * Double(px[i]) + 0.7152 * Double(px[i+1]) + 0.0722 * Double(px[i+2]); n += 1 }
    return s / Double(max(1, n))
}
/* 偶數、奇數高度都跑。奇數高度時有幾列剛好壓在 VHS 抖動 90 段的交界（段位置正好是整數，127 高是第 63 列），
   整張和分段的浮點誤差可能落到不同邊：那一列橫移量不同（兩邊都合理），PNG 逐列量過只有這種列會差。
   所以奇數高度的「區塊錯位＋VHS」把抖動關掉比，其他列照樣要一樣；抖動開著的由偶數高度比 */
private func verifySRGBEffects(height h: Int) throws {
    let w = 191
    let image = scene(w, h)
    var srcPx = [UInt8](repeating: 0, count: w*h*4)
    CIContext(options: [.workingColorSpace: p3]).render(image, toBitmap: &srcPx, rowBytes: w*4, bounds: image.extent, format: .RGBA8, colorSpace: p3)
    let srcMean = meanLuma(srcPx)
    print("來源平均亮度 \(String(format: "%.1f", srcMean))")
    let fixtures: [[String: Double]] = [
        ["fxVhs": 65, "fxVhsNoise": 100],
        ["fxBlocks": 75, "fxBlocksAmount": 26],
        ["fxExposureSpill": 45],
        ["fxLowfi": 75, "fxLowfiAberration": 62, "fxLowfiFilter": 80],
        h % 2 == 0 ? ["fxBlocks": 75, "fxVhs": 65] : ["fxBlocks": 75, "fxVhs": 65, "fxVhsJitter": 0],   // 12/12 起兩種可以一起分塊：成品要跟整張一樣
    ]
    let engine = ABAIFx.shared
    guard let atlas = ABAIPipeline.loadLowfiAtlas(URL(fileURLWithPath: "public/native/lowfi-lut.png")) else { throw Failure.badImage }
    engine.lowfiAtlas = atlas
    defer { engine.lowfiAtlas = nil }
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: false)
    defer { try? FileManager.default.removeItem(at: dir) }
    for settings in fixtures {
        let full = dir.appendingPathComponent("full.jpg"), strips = dir.appendingPathComponent("strips.jpg")
        try pipeline.exportTiledColour(image, to: full, fx: settings, format: .jpeg, quality: 1,
                                       stripPixels: w * h, useSRGBEffects: true)
        try pipeline.exportTiledColour(image, to: strips, fx: settings, format: .jpeg, quality: 1,
                                       stripPixels: w * 13, useSRGBEffects: true)
        guard let ss = CGImageSourceCreateWithURL(strips as CFURL, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(ss, 0, nil) as? [CFString: Any],
              (properties[kCGImagePropertyProfileName] as? String)?.contains("P3") == true,
              let ciWhole = CIImage(contentsOf: full), let ciStrip = CIImage(contentsOf: strips)
              else { throw Failure.badImage }
        let context = CIContext(options: [.workingColorSpace: p3])
        var whole = [UInt8](repeating: 0, count: w*h*4), tiled = whole
        context.render(ciWhole, toBitmap: &whole, rowBytes: w*4, bounds: ciWhole.extent, format: .RGBA8, colorSpace: p3)
        context.render(ciStrip, toBitmap: &tiled, rowBytes: w*4, bounds: ciStrip.extent, format: .RGBA8, colorSpace: p3)
        let maxDiff = zip(whole, tiled).map { abs(Int($0) - Int($1)) }.max() ?? 0
        guard let id = ABAIFx.active(settings).first?.id else { throw Failure.badImage }
        let m = meanLuma(whole)
        print("sRGB \(id) → P3 JPEG，13 列對整張最大誤差 \(maxDiff)/255，平均亮度 \(String(format: "%.1f", m))（來源 \(String(format: "%.1f", srcMean))）")
        guard maxDiff <= 3 else { throw Failure.mismatch }
        guard abs(m - srcMean) < 60 else { print("❌ \(id) 成品亮度跟來源差太多"); throw Failure.mismatch }
    }
    let rejected = dir.appendingPathComponent("rejected.jpg")
    do {
        try pipeline.exportTiledColour(image, to: rejected, fx: ["fxBlocks": 75, "fxVhs": 65, "fxExposureSpill": 45],   // 三種以上才交還
                                       format: .jpeg, useSRGBEffects: true)
        throw Failure.unexpectedSupport
    } catch ABAIPipeline.TiledExportError.requiresFullScene {
        guard !FileManager.default.fileExists(atPath: rejected.path) else { throw Failure.mismatch }
    }
    /* 修圖存檔的單一光學效果（朦朧／漏光／噪點）：分塊跟整張一樣，疊在一起也一樣；柔光混別的才交還網頁 */
    for (name, settings) in [("朦朧", ["blur": 40.0]), ("漏光", ["leakOpacity": 60.0, "leakAngle": 45, "leakHue": 15]), ("噪點", ["colorNoise": 50.0]),
                             ("噪點＋朦朧＋漏光", ["colorNoise": 30.0, "blur": 40.0, "leakOpacity": 30.0])] {   // 12/14 起可以一層疊一層
        let full = dir.appendingPathComponent("o-full.jpg"), strips = dir.appendingPathComponent("o-strips.jpg")
        try pipeline.exportTiledColour(image, to: full, fx: settings, format: .jpeg, quality: 1, stripPixels: w * h, useSRGBEffects: true)
        try pipeline.exportTiledColour(image, to: strips, fx: settings, format: .jpeg, quality: 1, stripPixels: w * 13, useSRGBEffects: true)
        guard let ciWhole = CIImage(contentsOf: full), let ciStrip = CIImage(contentsOf: strips) else { throw Failure.badImage }
        let context = CIContext(options: [.workingColorSpace: p3])
        var whole = [UInt8](repeating: 0, count: w*h*4), tiled = whole
        context.render(ciWhole, toBitmap: &whole, rowBytes: w*4, bounds: ciWhole.extent, format: .RGBA8, colorSpace: p3)
        context.render(ciStrip, toBitmap: &tiled, rowBytes: w*4, bounds: ciStrip.extent, format: .RGBA8, colorSpace: p3)
        let maxDiff = zip(whole, tiled).map { abs(Int($0) - Int($1)) }.max() ?? 0
        let m = meanLuma(whole)
        print("sRGB \(name) → P3 JPEG，13 列對整張最大誤差 \(maxDiff)/255，平均亮度 \(String(format: "%.1f", m))（來源 \(String(format: "%.1f", srcMean))）")
        guard maxDiff <= 3 else { throw Failure.mismatch }
        guard abs(m - srcMean) < 60 else { print("❌ \(name) 成品亮度跟來源差太多"); throw Failure.mismatch }
    }
    do {
        try pipeline.exportTiledColour(image, to: rejected, fx: ["blur": 40, "soft": 30], format: .jpeg, useSRGBEffects: true)
        throw Failure.unexpectedSupport
    } catch ABAIPipeline.TiledExportError.requiresFullScene {
        print("✅ 柔光混別的光學：交還網頁")
    }
}

private func verifyEncoders(large: Bool) throws {
    let w = large ? 8000 : 192, h = large ? 6000 : 128
    let image = scene(w, h)
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
    defer { try? FileManager.default.removeItem(at: folder) }
    let formats: [(ABAIPipeline.TiledFormat, String)] = [(.jpeg, "jpg"), (.heic, "heic"), (.heic10, "10bit.heic"), (.png, "png")]
    if !large {
        let sentinel = Data([1, 2, 3]), existing = folder.appendingPathComponent("existing.jpg")
        try sentinel.write(to: existing)
        do {
            try pipeline.exportTiledColour(image, to: existing, fx: ["fxMotion": 100, "fxMotionLength": 81], format: .jpeg)
            throw Failure.unexpectedSupport
        } catch ABAIPipeline.TiledExportError.requiresFullScene {
            guard try Data(contentsOf: existing) == sentinel else { throw Failure.mismatch }
            print("✅ 整圖特效要求原路線，保留既有成品")
        }
    }
    for (format, ext) in formats {
        let target = folder.appendingPathComponent("out").appendingPathExtension(ext)
        let effects: [String: Any] = large ? ["blur": 30, "fxPearl": 35, "fxVignette": 25] :
            ["blur": 30, "soft": 20, "fringeIntensity": 20, "colorNoise": 15, "leakOpacity": 20, "vignette": 30, "fxPearl": 20,
             "fxY2k": 20, "fxBlocks": 20, "fxCrt": 20]
        try pipeline.exportTiledColour(image, to: target, fx: adjustments.merging(effects) { _, new in new }, format: format,
                                       stripPixels: large ? 524_288 : w * 11)
        guard let file = CGImageSourceCreateWithURL(target as CFURL, nil),
              let info = CGImageSourceCopyPropertiesAtIndex(file, 0, nil) as? [CFString: Any],
              info[kCGImagePropertyPixelWidth] as? Int == w, info[kCGImagePropertyPixelHeight] as? Int == h else { throw Failure.badImage }
        let profile = info[kCGImagePropertyProfileName] as? String ?? ""
        guard profile.contains("P3") else { print("色彩描述檔", profile); throw Failure.badImage }
        let bits = info[kCGImagePropertyDepth] as? Int ?? 0
        if format == .heic10, bits < 10 { print("HEIC 位元數", bits); throw Failure.badImage }
        if !large {
            guard let decoded = CIImage(contentsOf: target) else { throw Failure.badImage }
            let context = CIContext(options: [.workingColorSpace: p3])
            var lower = [UInt8](repeating: 0, count: 4), upper = lower
            context.render(decoded, toBitmap: &lower, rowBytes: 4, bounds: CGRect(x: 40, y: 4, width: 1, height: 1), format: .RGBA8, colorSpace: p3)
            context.render(decoded, toBitmap: &upper, rowBytes: 4, bounds: CGRect(x: 40, y: h - 5, width: 1, height: 1), format: .RGBA8, colorSpace: p3)
            guard lower[1] > lower[0], upper[0] > upper[1] else { print("列序", lower, upper); throw Failure.mismatch }
        }
        print("✅ \(w)×\(h) \(ext) Display P3，\(bits) 位元")
    }
}

guard MTLCreateSystemDefaultDevice() != nil else { exit(2) }
do {
    try verifyStrips()
    try verifySpatialEffects()
    try verifySpecialEffects()
    try verifyLowfiSharedHalo()
    for h in [128, 127] { try verifySRGBEffects(height: h) }
    try verifyEncoders(large: CommandLine.arguments.contains("--large"))
} catch {
    print("❌", error)
    exit(1)
}
