import Foundation
import Metal

guard MTLCreateSystemDefaultDevice() != nil else { exit(2) }
let w = 11, h = 7
let source = (0..<w*h*4).map { UInt8($0 % 4 == 3 ? 255 : ($0 * 53 + $0 / 7) % 256) }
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
