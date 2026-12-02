import Foundation

/// 由仿色引擎的像素對應蒸餾出 3D LUT。格點順序為 R 最快、G 次之、B 最慢。
enum ABAIColorMatch {
    struct LUT {
        let size: Int
        let rgb: [Float]
    }

    static func distill(source: [UInt8], matched: [Float], size: Int = 33, skip: [Bool]? = nil) -> LUT? {
        let count = source.count / 4
        guard (2...65).contains(size), source.count.isMultiple(of: 4), count <= 1_048_576,
              matched.count == count * 3, matched.allSatisfy({ $0.isFinite }),
              skip == nil || skip?.count == count else { return nil }
        let maxIndex = size - 1, plane = size * size, cells = plane * size
        var accum = [SIMD4<Double>](repeating: .zero, count: cells)

        for i in 0..<count {
            if skip?[i] == true { continue }
            let rgb = SIMD3(Double(source[i * 4]), Double(source[i * 4 + 1]), Double(source[i * 4 + 2])) / 255
            let target = SIMD3(Double(matched[i]), Double(matched[count + i]), Double(matched[2 * count + i]))
            let position = rgb * Double(maxIndex)
            let x = min(maxIndex - 1, Int(position.x)), y = min(maxIndex - 1, Int(position.y)), z = min(maxIndex - 1, Int(position.z))
            let fraction = position - SIMD3(Double(x), Double(y), Double(z))
            let delta = target - rgb
            for corner in 0..<8 {
                let dx = corner & 1, dy = (corner >> 1) & 1, dz = (corner >> 2) & 1
                let weight = (dx == 0 ? 1 - fraction.x : fraction.x) *
                    (dy == 0 ? 1 - fraction.y : fraction.y) * (dz == 0 ? 1 - fraction.z : fraction.z)
                let cell = ((z + dz) * size + y + dy) * size + x + dx
                accum[cell] += SIMD4(delta.x, delta.y, delta.z, 1) * weight
            }
        }

        var confidence = [Double](repeating: 0, count: cells)
        var fixed = accum
        for i in 0..<cells {
            let sum = accum[i].w
            let q = min(1, sum / 4)
            confidence[i] = q
            let scaled = sum > 1e-9 ? accum[i] / sum * q : .zero
            accum[i] = SIMD4(scaled.x, scaled.y, scaled.z, q)
            fixed[i] = SIMD4(scaled.x * q, scaled.y * q, scaled.z * q, q)
        }

        var neighbors = [SIMD8<Int32>](repeating: .zero, count: cells)
        for z in 0..<size {
            for y in 0..<size {
                for x in 0..<size {
                    let c = (z * size + y) * size + x
                    neighbors[c] = SIMD8(Int32(x > 0 ? c - 1 : c), Int32(x < maxIndex ? c + 1 : c),
                        Int32(y > 0 ? c - size : c), Int32(y < maxIndex ? c + size : c),
                        Int32(z > 0 ? c - plane : c), Int32(z < maxIndex ? c + plane : c), 0, 0)
                }
            }
        }

        var next = accum
        for _ in 0..<80 {
            for i in 0..<cells {
                let n = neighbors[i]
                var sum = SIMD4<Double>.zero
                for j in 0..<6 { sum += accum[Int(n[j])] }
                next[i] = fixed[i] + (1 - confidence[i]) * sum / 6
            }
            swap(&accum, &next)
        }
        for i in 0..<cells { accum[i] /= max(1e-9, accum[i].w) }
        for _ in 0..<2 {
            for i in 0..<cells {
                let n = neighbors[i]
                var sum = 2 * accum[i]
                for j in 0..<6 { sum += accum[Int(n[j])] }
                next[i] = sum / 8
            }
            swap(&accum, &next)
        }

        var output = [Float](repeating: 0, count: cells * 3)
        for i in 0..<cells {
            let base = SIMD3(Double(i % size), Double(i / size % size), Double(i / plane)) / Double(maxIndex)
            for c in 0..<3 { output[i * 3 + c] = Float(min(1, max(0, base[c] + accum[i][c]))) }
        }
        return LUT(size: size, rgb: output)
    }
}
