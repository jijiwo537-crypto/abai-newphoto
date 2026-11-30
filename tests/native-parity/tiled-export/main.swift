import Foundation
import CoreImage
import ImageIO
import Metal

private let pipeline = ABAIPipeline()
private let p3 = CGColorSpace(name: CGColorSpace.displayP3)!
private let adjustments: [String: Any] = ["exposure": 20, "temp": -19, "sat": 15, "contrast": 18, "highlights": -23]

private enum Failure: Error { case mismatch, badImage, unexpectedSupport }

private func verifyStrips() throws {
    let w = 101, h = 83
    let data = Data((0..<w * h * 4).map { i in UInt8(i % 4 == 3 ? 255 : (i * 37 + i / 19) % 256) })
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
    let source = Data((0..<w * h * 4).map { i in UInt8(i % 4 == 3 ? 255 : (i * 37 + i / 19) % 256) })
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

private func scene(_ width: Int, _ height: Int) -> CIImage {
    let lower = CIColor(red: 0.12, green: 0.91, blue: 0.17, colorSpace: p3)!
    let upper = CIColor(red: 0.92, green: 0.16, blue: 0.12, colorSpace: p3)!
    return CIFilter(name: "CILinearGradient", parameters: [
        "inputPoint0": CIVector(x: 0, y: 0), "inputPoint1": CIVector(x: 0, y: CGFloat(height)),
        "inputColor0": lower, "inputColor1": upper,
    ])!.outputImage!.cropped(to: CGRect(x: 0, y: 0, width: width, height: height))
}

private func verifyEncoders(large: Bool) throws {
    let w = large ? 8000 : 192, h = large ? 6000 : 128
    let image = scene(w, h)
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
    defer { try? FileManager.default.removeItem(at: folder) }
    let formats: [(ABAIPipeline.TiledFormat, String)] = large ? [(.jpeg, "jpg")] :
        [(.jpeg, "jpg"), (.heic, "heic"), (.heic10, "10bit.heic")]
    for (format, ext) in formats {
        let target = folder.appendingPathComponent("out").appendingPathExtension(ext)
        let effects: [String: Any] = large ? ["blur": 30] :
            ["blur": 30, "soft": 20, "fringeIntensity": 20, "colorNoise": 15, "leakOpacity": 20, "vignette": 30]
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
    try verifyEncoders(large: CommandLine.arguments.contains("--large"))
} catch {
    print("❌", error)
    exit(1)
}
