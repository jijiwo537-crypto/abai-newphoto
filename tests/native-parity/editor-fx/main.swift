import Foundation
import CoreImage
import Metal

guard MTLCreateSystemDefaultDevice() != nil else { exit(2) }
let w = 11, h = 7
var source = [UInt8](repeating: 255, count: w * h * 4)
for i in source.indices where i % 4 != 3 {
    let value = (i * 53 + i / 7) % 256
    source[i] = UInt8(value)
}
for amount in [0, 1, 37, 100] {
    guard let pixels = ABAIPipeline.shared.render(source, w, h, ["sharpen": amount], dither: false),
          pixels.count == source.count else {
        print(ABAIPipeline.shared.lastError ?? "輸出失敗")
        exit(1)
    }
    var expected = source
    for y in 1..<h-1 {
        for x in 1..<w-1 {
            for c in 0..<3 {
                let index = (y*w+x)*4+c
                let mean = [index-4, index+4, index-w*4, index+w*4].reduce(0.0) { $0 + Double(source[$1]) } * 0.25
                let detail = Int(Double(source[index]) - mean) >> 1
                let val = (Double(source[index]) + Double(detail) * (Double(amount) / 100 * 1.18)).rounded(.toNearestOrEven)
                expected[index] = UInt8(clamping: Int(val))
            }
        }
    }
    let diff = zip(pixels, expected).map { abs(Int($0) - Int($1)) }.max() ?? 0
    print("銳化 \(amount)，與網頁四鄰銳化公式最大誤差 \(diff)/255")
    guard diff == 0 else { exit(1) }
}

let optics = ABAIOptics.shared
guard let constant = optics.makeShared([180, 40, 120, 255], 1, 1) else { exit(1) }
optics.noiseOverride = constant
for key in ["grain", "colorNoise2"] {
    for amount in [0, 20, 100] {
        var maximum = 0
        for shade in [0, 64, 128, 224, 255] {
            let input = Array(repeating: [UInt8(shade), UInt8(shade), UInt8(shade), UInt8(255)], count: 12).flatMap { $0 }
            guard let output = ABAIPipeline.shared.render(input, 4, 3, [key: amount], dither: false) else {
                print(ABAIOptics.shared.setupError ?? "顆粒渲染失敗"); exit(1)
            }
            let base = Double(shade) / 255
            let pattern = [180.0, 40.0, 120.0]
            let overlay = base < 0.5 ? 2 * base * pattern[0] : 255 - 2 * (1 - base) * (255 - pattern[0])
            let mask = (255 * Double(amount) / 100 * 0.756 * (1 - pow(base, 3))).rounded(.toNearestOrEven) / 255
            for i in 0..<12 {
                guard output[i * 4 + 3] == 255 else { exit(1) }
                for c in 0..<3 {
                    let value = key == "grain" ? Double(shade) + (overlay - Double(shade)) * Double(amount) / 100 * 0.42 :
                        Double(shade) * (1 - mask) + pattern[c] * mask
                    maximum = max(maximum, abs(Int(value.rounded(.toNearestOrEven)) - Int(output[i * 4 + c])))
                }
            }
        }
        print("\(key) \(amount)，與網頁混色公式最大誤差 \(maximum)/255")
        guard maximum <= 1 else { exit(1) }
    }
}

let maskWidth = 21, maskHeight = 17
let shade: UInt8 = 100
let input = Array(repeating: [shade, shade, shade, UInt8.max], count: maskWidth * maskHeight).flatMap { $0 }
guard let full = ABAIPipeline.shared.render(input, maskWidth, maskHeight, ["exposure": 50], dither: false) else { exit(1) }
for mode in ["linear", "radial"] {
    for invert in [false, true] {
        let mask: [String: Any] = ["maskType": mode, "maskInvert": invert, "maskExposure": 50, "maskD": 0.25,
                                  "maskRx": 0.25, "maskRy": 0.20, "maskFeather": 50]
        guard let result = ABAIPipeline.shared.render(input, maskWidth, maskHeight, ["editorMasks": [mask]], dither: false) else {
            print(ABAIPipeline.shared.lastError ?? "遮色片失敗"); exit(1)
        }
        let dx = Double(maskWidth) * 0.25, dy = Double(maskWidth) * 0.20
        var maximum = 0
        for y in 0..<maskHeight {
            for x in 0..<maskWidth {
                let px = Double(x) + 0.5 - Double(maskWidth) / 2
                let py = Double(y) + 0.5 - Double(maskHeight) / 2
                let radius = hypot(px / dx, py / dy)
                let stops = (0...6).map { (i: Int) -> Double in let t = Double(i) / 6; return 1 - t * t * (3 - 2 * t) }
                let u = min(6, max(0, 6 * (radius - 0.5) / 0.5))
                let lo = min(5, Int(u))
                let fade = u - Double(lo)
                let unquantized = mode == "linear" ? min(1, max(0, 0.5 - px / (2 * dx))) :
                    stops[lo] * (1 - fade) + stops[lo + 1] * fade
                let alpha = (unquantized * 255).rounded(.toNearestOrEven) / 255
                let a = invert ? 1 - alpha : alpha
                let i = (y * maskWidth + x) * 4
                let expected = (Double(shade) * (1 - a) + Double(full[i]) * a).rounded(.toNearestOrEven)
                maximum = max(maximum, abs(Int(expected) - Int(result[i])))
            }
        }
        print("遮色片 \(mode)，反向 \(invert)，幾何混色最大誤差 \(maximum)/255")
        guard maximum <= 1 else { exit(1) }
    }
}
guard ABAIPipeline.shared.render(input, maskWidth, maskHeight, ["editorMasks": [["maskType":"brush"]]]) == nil else { exit(1) }


let alpha = (0..<(maskWidth * maskHeight)).map { UInt8($0 % 256) }
for kind in ["brush", "color", "luma", "subject", "person"] {
    let mask: [String: Any] = ["maskType": kind, "alpha": Data(alpha), "maskExposure": 50]
    guard let result = ABAIPipeline.shared.render(input, maskWidth, maskHeight, ["editorMasks": [mask]], dither: false) else { exit(1) }
    for (i, weight) in alpha.enumerated() {
        let a = Double(weight) / 255
        let expected = (Double(shade) * (1 - a) + Double(full[i * 4]) * a).rounded(.toNearestOrEven)
        guard abs(Int(expected) - Int(result[i * 4])) <= 1 else { exit(1) }
    }
    print("\(kind) 位元遮罩覆蓋率比對通過")
}

if let path = CommandLine.arguments.dropFirst().first {
    let data = try Data(contentsOf: URL(fileURLWithPath: path))
    guard let fixture = try JSONSerialization.jsonObject(with: data) as? [String: Any],
          let w = fixture["width"] as? Int, let h = fixture["height"] as? Int,
          let bytes = fixture["rgba"] as? [UInt8], let weights = fixture["weights"] as? [UInt8],
          let cases = fixture["cases"] as? [[String: Any]], !cases.isEmpty else { exit(1) }
    if let rangeCases = fixture["rangeCases"] as? [[String: Any]] {
        for item in rangeCases {
            guard let settings = item["settings"] as? [String: Any],
                  let mode = settings["maskType"] as? String,
                  let expected = item["alpha"] as? [UInt8],
                  let actual = ABAIPipeline.editorMaskRaster(settings, mode: mode, width: w, height: h, rgba: bytes),
                  actual.count == expected.count else { exit(1) }
            let error = zip(actual, expected).map { abs(Int($0) - Int($1)) }.max() ?? 0
            print("遮色片範圍 \(mode)，與網頁 alpha 最大差 \(error)/255")
            guard error == 0 else { exit(1) }
        }
    }
    for item in cases {
        guard let name = item["name"] as? String, let expected = item["pixels"] as? [UInt8] else { exit(1) }
        let mask: [String: Any] = ["maskType": "brush", "alpha": Data(weights),
                                   "maskHsl": item["bands"] ?? NSNull(), "maskGrade": item["grade"] ?? NSNull()]
        guard let result = ABAIPipeline.shared.render(bytes, w, h, ["editorMasks": [mask]], dither: false),
              result.count == expected.count else { print(ABAIPipeline.shared.lastError ?? "空成品"); exit(1) }
        let difference = zip(result, expected).map { abs(Int($0) - Int($1)) }.max() ?? 0
        print("遮色片 \(name) 對網頁公式最大差 \(difference)/255")
        guard difference <= 1, let preview = item["preview"] as? [UInt8], preview.count == result.count else { exit(1) }
        let previewDifference = zip(result, preview).map { abs(Int($0) - Int($1)) }.max() ?? 0
        print("遮色片 \(name) 對網頁 33³ LUT 最大差 \(previewDifference)/255")
        guard previewDifference <= 3 else { exit(1) }
    }
}

let dab: [String: Any] = ["x": 0.25, "y": 0.2, "r": 0.21]
var eraser = dab
eraser["e"] = 1
let brush: [String: Any] = ["maskStrokes": [dab], "maskBrushFeather": 40, "maskBrushFlow": 50]
guard let painted = ABAIPipeline.editorMaskRaster(brush, mode: "brush", width: 40, height: 30),
      let erased = ABAIPipeline.editorMaskRaster(brush.merging(["maskStrokes": [dab, eraser]]) { _, new in new },
                                               mode: "brush", width: 40, height: 30),
      painted[6 * 40 + 10] == 128, abs(Int(erased[6 * 40 + 10]) - 64) <= 1,
      painted[23 * 40 + 10] == 0, painted[6 * 40 + 16] > 0, painted[6 * 40 + 16] < 128 else {
    print("❌ 筆刷位置、流量或橡皮擦不符")
    exit(1)
}
print("✅ 筆刷由草稿重建，通過座標、羽化、流量及橡皮擦檢查")

let selectionContext = CIContext(options: [.cacheIntermediates: false])
let selectionBounds = CGRect(x: 5, y: 13, width: 16, height: 16)
let baseSelection = CIImage(color: CIColor(red: 0, green: 0, blue: 0)).cropped(to: selectionBounds)
let upperSelection = CIImage(color: CIColor(red: 1, green: 1, blue: 1))
    .cropped(to: CGRect(x: 5, y: 21, width: 16, height: 8)).composited(over: baseSelection)
let sampleWidth = 777, sampleHeight = 500
guard let fitted = ABAIMaskSelection.coverage(upperSelection, width: sampleWidth, height: sampleHeight, context: selectionContext),
      fitted[sampleWidth * 10 + 20] == 255, fitted[sampleWidth * 490 + 20] == 0,
      fitted[sampleWidth * 200 + 200] == 255, fitted[sampleWidth * 400 + 200] == 0 else {
    print("❌ 自動遮色片列序或伸展錯誤"); exit(1)
}
do {
    _ = try ABAIMaskSelection.select(baseSelection.cropped(to: CGRect(x: 5, y: 13, width: 8, height: 8)),
                                    kind: .person, context: selectionContext)
    exit(1)
} catch ABAIMaskSelection.Failure.invalidImage { }
print("✅ 自動遮色片座標、分帶讀回及小尺寸拒絕")

let first: [String: Any] = ["maskType": "linear", "maskD": 0.5, "maskCx": 1, "maskExposure": 80]
let range: [String: Any] = ["maskType": "luma", "maskLumLo": 38, "maskLumHi": 48,
                            "maskLumSmooth": 0, "maskExposure": -60]
let pipeline = ABAIPipeline.shared
guard let preMask = ABAIPipeline.editorMaskRaster(range, mode: "luma", width: maskWidth, height: maskHeight, rgba: input),
      let prior = pipeline.render(input, maskWidth, maskHeight, ["editorMasks": [first]], dither: false),
      let postMask = ABAIPipeline.editorMaskRaster(range, mode: "luma", width: maskWidth, height: maskHeight, rgba: prior),
      preMask != postMask,
      let actual = pipeline.render(input, maskWidth, maskHeight, ["editorMasks": [first, range]], dither: false),
      actual == pipeline.render(input, maskWidth, maskHeight,
                                ["editorMasks": [first, range.merging(["alpha": preMask]) { _, new in new }]], dither: false),
      actual != pipeline.render(input, maskWidth, maskHeight,
                                ["editorMasks": [first, range.merging(["alpha": postMask]) { _, new in new }]], dither: false) else {
    print("❌ 疊加時明度遮色片未以套用任何遮色片前的畫面選取"); exit(1)
}
print("✅ 疊加遮色片使用套用前的明度作為選取基準")

// 第二個參數可傳入一張有清楚前景人物的照片，實際執行兩種 Vision 請求。
if let path = CommandLine.arguments.dropFirst(2).first {
    let url = URL(fileURLWithPath: path)
    guard let photo = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]),
          photo.extent.width <= 2048, photo.extent.height <= 2048 else {
        print("❌ 請傳入長邊不超過 2048 像素且有清楚前景人物的照片")
        exit(1)
    }
    let width = Int(photo.extent.width), height = Int(photo.extent.height)
    guard let rgb = CGColorSpace(name: CGColorSpace.sRGB),
          width > 8, height > 8 else { exit(1) }
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    selectionContext.render(photo, toBitmap: &pixels, rowBytes: width * 4, bounds: photo.extent,
                            format: .RGBA8, colorSpace: rgb)
    guard let provider = CGDataProvider(data: Data(pixels) as CFData),
          let bitmap = CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32,
                               bytesPerRow: width * 4, space: rgb,
                               bitmapInfo: .init(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                               provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    else { exit(1) }
    let rgbaPhoto = CIImage(cgImage: bitmap)
    for kind in [ABAIMaskSelection.Kind.subject, .person] {
        let mask = try ABAIMaskSelection.select(rgbaPhoto, kind: kind, context: selectionContext)
        let gray = CGColorSpaceCreateDeviceGray()
        guard let direct = ABAIMaskSelection.coverage(mask, width: width, height: height, context: selectionContext),
              direct.contains(where: { $0 < 128 }), direct.contains(where: { $0 > 128 }),
              let png = selectionContext.pngRepresentation(of: mask, format: .L8, colorSpace: gray),
              let decoded = CIImage(data: png),
              let roundTrip = ABAIMaskSelection.coverage(decoded, width: width, height: height, context: selectionContext),
              direct.count == roundTrip.count else {
            print("❌ \(kind.rawValue) 無有效遮罩或灰階 PNG 轉換失敗")
            exit(1)
        }
        var maximum = 0
        var changed = 0
        for (a, b) in zip(direct, roundTrip) {
            maximum = max(maximum, abs(Int(a) - Int(b)))
            if a != b { changed += 1 }
        }
        print("\(kind.rawValue) 灰階 PNG 比對：\(changed)/\(direct.count) 像素有差，最大差 \(maximum)/255")
        guard maximum <= 1, Double(changed) / Double(direct.count) < 0.01 else { exit(1) }
        let params: [String: Any] = ["maskType": kind.rawValue, "maskExposure": 50]
        var supplied = params
        supplied["alpha"] = roundTrip
        guard let actual = ABAIPipeline.shared.render(pixels, width, height, ["editorMasks": [params]], dither: false),
              let expected = ABAIPipeline.shared.render(pixels, width, height, ["editorMasks": [supplied]], dither: false),
              actual != pixels, actual.count == expected.count else {
            print("❌ \(kind.rawValue) 原生選取未產生有效的調整結果")
            exit(1)
        }
        let renderDifference = zip(actual, expected).reduce(0) { max($0, abs(Int($1.0) - Int($1.1))) }
        print("\(kind.rawValue) 完整原生流水線對照傳入舊版 PNG 覆蓋率：最大差 \(renderDifference)/255")
        guard renderDifference <= 1 else { exit(1) }
    }
}
