import Foundation

/// 四分之一解析度液化位移場。所有重繪均取樣同一份來源照片。
struct ABAILiquify {
    enum Mode: String { case push, bloat, pucker, restore }
    let width: Int
    let height: Int
    private let columns: Int
    private let rows: Int
    private let limit: Double
    private(set) var displacement: [SIMD2<Float>]

    init?(width: Int, height: Int) {
        guard (2...16384).contains(width), (2...16384).contains(height), width * height <= 48_000_000 else { return nil }
        self.width = width; self.height = height
        columns = (width + 3) / 4 + 1
        rows = (height + 3) / 4 + 1
        limit = Double(min(width, height)) * 0.28
        displacement = Array(repeating: .zero, count: columns * rows)
    }

    mutating func dab(center: SIMD2<Double>, delta: SIMD2<Double>, radius: Double, force: Double, mode: Mode) {
        guard center.x.isFinite, center.y.isFinite, delta.x.isFinite, delta.y.isFinite,
              (0...1).contains(force), (0.001...65536).contains(radius),
              abs(center.x) <= 65536, abs(center.y) <= 65536, abs(delta.x) <= 65536, abs(delta.y) <= 65536 else { return }
        let midpoint = center / 4, range = radius / 4
        let minX = max(0, Int(floor(midpoint.x - range))), maxX = min(columns - 1, Int(ceil(midpoint.x + range)))
        let minY = max(0, Int(floor(midpoint.y - range))), maxY = min(rows - 1, Int(ceil(midpoint.y + range)))
        guard minX <= maxX, minY <= maxY else { return }
        for y in minY...maxY {
            for x in minX...maxX {
                let offset = SIMD2(Double(x), Double(y)) - midpoint
                let distance = (offset.x * offset.x + offset.y * offset.y) / (range * range)
                guard distance < 1 else { continue }
                let k = 1 - distance, weight = k * k * force
                let i = y * columns + x
                var next = SIMD2<Double>(displacement[i])
                switch mode {
                case .push: next -= delta * weight
                case .bloat: next -= offset * 4 * weight * 0.42
                case .pucker: next += offset * 4 * weight * 0.42
                case .restore: next *= 1 - weight * 0.55
                }
                let length2 = next.x * next.x + next.y * next.y
                if mode != .restore && length2 > limit * limit { next = next / hypot(next.x, next.y) * limit }
                displacement[i] = SIMD2<Float>(next)
            }
        }
    }

    func warp(_ rgba: [UInt8], x: Int, y: Int, w: Int, h: Int) -> [UInt8]? {
        guard rgba.count == width * height * 4, w > 0, h > 0, x >= 0, y >= 0,
              x < width, y < height, w <= width - x, h <= height - y else { return nil }
        var output = [UInt8](repeating: 255, count: w * h * 4)
        let xLookup = (x..<x+w).map { (min(columns - 1, $0 / 4), min(columns - 1, $0 / 4 + 1), Double($0 % 4) / 4) }
        for row in 0..<h {
            let gy = y + row, y0 = min(rows - 1, gy / 4), y1 = min(rows - 1, gy / 4 + 1), fy = Double(gy % 4) / 4
            for col in 0..<w {
                let (x0, x1, fx) = xLookup[col]
                let p = SIMD2<Double>(displacement[y0 * columns + x0]) * ((1 - fx) * (1 - fy)) +
                    SIMD2<Double>(displacement[y0 * columns + x1]) * (fx * (1 - fy)) +
                    SIMD2<Double>(displacement[y1 * columns + x0]) * ((1 - fx) * fy) +
                    SIMD2<Double>(displacement[y1 * columns + x1]) * (fx * fy)
                let sx = min(Double(width) - 1.001, max(0, Double(x + col) + p.x))
                let sy = min(Double(height) - 1.001, max(0, Double(gy) + p.y))
                let ix = Int(sx), iy = Int(sy), tx = sx - Double(ix), ty = sy - Double(iy)
                let first = (iy * width + ix) * 4, second = first + width * 4
                let a = (1 - tx) * (1 - ty), b = tx * (1 - ty), c = (1 - tx) * ty, d = tx * ty
                for channel in 0..<3 {
                    let value = Double(rgba[first + channel]) * a + Double(rgba[first + 4 + channel]) * b +
                        Double(rgba[second + channel]) * c + Double(rgba[second + 4 + channel]) * d
                    output[(row * w + col) * 4 + channel] = UInt8(clamping: Int(value.rounded(.toNearestOrEven)))
                }
            }
        }
        return output
    }
}
