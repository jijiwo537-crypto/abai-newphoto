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
