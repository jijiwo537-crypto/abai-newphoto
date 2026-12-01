import Foundation

/// 點陣工具的像素運算。傳入的像素已依各階段的尺寸取樣，列方向由上到下。
enum ABAIDotArt {
    private static let maxPixels = 8_000_000
    private static let blank: UInt8 = 0

    private static func valid(_ rgba: [UInt8], width: Int, height: Int) -> Bool {
        width > 0 && height > 0 && width <= maxPixels / height && rgba.count == width * height * 4
    }

    static func stretchContrast(_ rgba: [UInt8], width: Int, height: Int) -> [UInt8]? {
        guard valid(rgba, width: width, height: height) else { return nil }
        var result = rgba
        var histogram = [Int](repeating: 0, count: 256)
        for i in stride(from: 0, to: result.count, by: 4) {
            // 網頁先把來源畫在白底，透明像素不變暗。
            let a = Int(result[i + 3])
            for c in 0..<3 { result[i + c] = UInt8((Int(result[i + c]) * a + 255 * (255 - a) + 127) / 255) }
            result[i + 3] = 255
            histogram[(Int(result[i]) + Int(result[i + 1]) + Int(result[i + 2]) + 1) / 3] += 1
        }
        histogram = histogram.map { ($0 * 10_000 + width * height / 2) / (width * height) }
        var dark = 255, cumulative = 0
        for (level, count) in histogram.enumerated() {
            cumulative += count
            if cumulative >= 30 || count > 2 { dark = level; break }
        }
        let bright = histogram.lastIndex { $0 > 2 } ?? 0
        let table = (0...255).map { level -> UInt8 in
            if level <= dark { return 0 }
            if level >= bright { return bright == 0 ? 0 : 255 }
            return UInt8((255 * Double(level - dark) / Double(bright - dark)).rounded(.toNearestOrEven))
        }
        for i in stride(from: 0, to: result.count, by: 4) {
            for c in 0..<3 { result[i + c] = table[Int(result[i + c])] }
        }
        return result
    }

    /// 將取樣到相同尺寸的灰階線稿疊到不透明的對比圖上。
    static func overlayLines(_ base: [UInt8], lineGray: [UInt8]?, width: Int, height: Int, lines: Int) -> [UInt8]? {
        guard valid(base, width: width, height: height), (0...20).contains(lines) else { return nil }
        guard lines > 0, let lineGray else { return base }
        guard lineGray.count == width * height else { return nil }

        // Canvas 的每次 multiply 都寫回 8 位元。保留逐次取整，用表將重複運算移出像素迴圈。
        var table = [UInt8](repeating: 0, count: 256 * 256)
        for gray in 0...255 {
            for channel in 0...255 {
                var value = channel
                for _ in 0..<lines { value = (value * gray + 127) / 255 }
                table[gray * 256 + channel] = UInt8(value)
            }
        }
        var result = base
        for (pixel, gray) in lineGray.enumerated() {
            let offset = Int(gray) * 256, i = pixel * 4
            for channel in i..<(i + 3) { result[channel] = table[offset + Int(base[channel])] }
        }
        return result
    }

    /// 延伸黑線；同一個最小值核分成橫、直兩次，避免每個像素反覆掃整個方形。
    static func erodedLuma(_ rgba: [UInt8], width: Int, height: Int, radius: Int) -> [Float]? {
        guard valid(rgba, width: width, height: height), (0...32).contains(radius) else { return nil }
        let luma = (0..<(width * height)).map { p in
            let i = p * 4
            return Float(0.2126 * Double(rgba[i]) + 0.7152 * Double(rgba[i + 1]) + 0.0722 * Double(rgba[i + 2]))
        }
        guard radius > 0 else { return luma }
        var horizontal = luma, result = luma
        for y in 0..<height {
            let row = y * width
            for x in 0..<width {
                let range = (row + max(0, x - radius))...(row + min(width - 1, x + radius))
                horizontal[row + x] = luma[range].min()!
            }
        }
        for y in 0..<height {
            let start = max(0, y - radius), end = min(height - 1, y + radius)
            for x in 0..<width {
                var level = horizontal[start * width + x]
                for row in start...end { level = min(level, horizontal[row * width + x]) }
                result[y * width + x] = level
            }
        }
        return result
    }

    static func threshold(_ luma: [Float], level: Double) -> [UInt8]? {
        guard level.isFinite, luma.count <= maxPixels, luma.allSatisfy({ $0.isFinite }) else { return nil }
        let offset = 255 * level
        return luma.map { UInt8(max(0, min(255, Double($0) * 256 - offset))) }
    }

    /// Atkinson 誤差擴散。使用 Float32 逐點寫回，跟網頁工作執行緒相同。
    static func dither(_ rgba: [UInt8], width: Int, height: Int) -> [UInt8]? {
        guard valid(rgba, width: width, height: height) else { return nil }
        let linear = (0...255).map { channel -> Double in
            let v = Double(channel) / 255
            return v <= 0.04045 ? v / 12.95 : pow((v + 0.055) / 1.055, 2.4)
        }
        var luminance = [Float](repeating: 0, count: width * height)
        for p in luminance.indices {
            luminance[p] = Float(0.21 * linear[Int(rgba[p * 4])] + 0.72 * linear[Int(rgba[p * 4 + 1])] +
                                 0.07 * linear[Int(rgba[p * 4 + 2])])
        }
        let taps = [(1, 0), (2, 0), (-1, 1), (0, 1), (1, 1), (0, 2)]
        var result = [UInt8](repeating: 255, count: rgba.count)
        for y in 0..<height {
            for x in 0..<width {
                let p = y * width + x
                let quantized: Double = luminance[p] > 0.5 ? 1 : 0
                let error = (Double(luminance[p]) - quantized) / 8
                let binary = quantized == 0 ? UInt8(0) : UInt8(255)
                for c in 0..<3 { result[p * 4 + c] = binary }
                for (dx, dy) in taps {
                    let xx = x + dx, yy = y + dy
                    guard xx >= 0, xx < width, yy < height else { continue }
                    let i = yy * width + xx
                    luminance[i] = Float(Double(luminance[i]) + error)
                }
            }
        }
        return result
    }

    struct Frame: Equatable {
        let lines: [String]
        let left: Int
        let top: Int
    }

    static func braille(_ rgba: [UInt8], width: Int, height: Int, threshold: Double) -> [UInt8]? {
        guard valid(rgba, width: width, height: height), width % 2 == 0, height % 4 == 0,
              threshold.isFinite else { return nil }
        let dotBits: [UInt8] = [1, 8, 2, 16, 4, 32, 64, 128]
        var cells = [UInt8]()
        cells.reserveCapacity(width * height / 8)
        for y in stride(from: 0, to: height, by: 4) {
            for x in stride(from: 0, to: width, by: 2) {
                var code: UInt8 = 0
                for point in 0..<8 {
                    let i = ((y + point / 2) * width + x + point % 2) * 4
                    let rgb = Int(rgba[i]) + Int(rgba[i + 1]) + Int(rgba[i + 2])
                    if Double(rgb) < 3 * threshold { code |= dotBits[point] }
                }
                cells.append(code)
            }
        }
        return cells
    }

    static func fill(_ cells: [UInt8]) -> Double {
        cells.isEmpty ? 0 : Double(cells.reduce(0) { $0 + $1.nonzeroBitCount }) / Double(cells.count * 8)
    }

    static func trim(_ cells: [UInt8], columns: Int) -> Frame? {
        guard columns > 0, !cells.isEmpty, cells.count % columns == 0 else { return nil }
        var left = columns, right = -1, top = cells.count / columns, bottom = -1
        for (i, code) in cells.enumerated() where code != blank {
            left = min(left, i % columns); right = max(right, i % columns)
            top = min(top, i / columns); bottom = max(bottom, i / columns)
        }
        guard left <= right, top <= bottom else { return nil }
        let lines = (top...bottom).map { y in
            let range = (y * columns + left)...(y * columns + right)
            return String(decoding: cells[range].map { 0x2800 + UInt16($0) }, as: UTF16.self)
        }
        return Frame(lines: lines, left: left, top: top)
    }
}
