import Foundation
import JavaScriptCore
import Metal

private struct Fixture: Decodable {
    let name: String
    let w: Int, h: Int
    let expected: Data
    let clip: [[[Double]]]?
}

private func nearClipBoundary(_ x: Double, _ y: Double, _ polygon: [[Double]]) -> Bool {
    for i in polygon.indices {
        let a = polygon[i], b = polygon[(i + 1) % polygon.count]
        let dx = b[0] - a[0], dy = b[1] - a[1]
        let t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
        if hypot(x - a[0] - t * dx, y - a[1] - t * dy) <= 1 { return true }
    }
    return false
}

private func insideClip(_ x: Double, _ y: Double, _ polygon: [[Double]]) -> Bool {
    var inside = false
    for i in polygon.indices {
        let a = polygon[i], b = polygon[(i + 1) % polygon.count]
        if (a[1] > y) != (b[1] > y),
           x < a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) { inside.toggle() }
    }
    return inside
}

private func nearUnionBoundary(_ x: Double, _ y: Double, _ polygons: [[[Double]]]) -> Bool {
    var onEdge = false
    for polygon in polygons {
        if nearClipBoundary(x, y, polygon) { onEdge = true }
        else if insideClip(x, y, polygon) { return false }
    }
    return onEdge
}

private func run() throws -> Bool {
    let args = CommandLine.arguments
    guard args.count == 4, let ctx = JSContext() else { return false }
    ctx.exceptionHandler = { _, error in print("JS: \(error?.toString() ?? "?")") }
    let fixtures = try JSONDecoder().decode([Fixture].self, from: Data(contentsOf: URL(fileURLWithPath: args[1] + "/cases.json")))
    let host = ABAICanvasHost()
    host.install(in: ctx)
    ABAIGLHost.install(in: ctx, host: host)
    guard ctx.objectForKeyedSubscript("__ncBackdropMasks")?.isUndefined == false else { print("Metal 遮罩無法啟用"); return false }
    for file in [args[2], args[3]] { ctx.evaluateScript(try String(contentsOfFile: file, encoding: .utf8)) }
    guard !fixtures.isEmpty, let scenes = ctx.objectForKeyedSubscript("ABAIMaskScenes"), !scenes.isUndefined else { return false }
    var passed = true
    for (index, f) in fixtures.enumerated() {
        guard let id = scenes.invokeMethod("render", withArguments: [index])?.objectForKeyedSubscript("_id")?.toInt32(),
              let mask = host.canvas(Int(id)), mask.width == f.w, mask.height == f.h,
              f.expected.count == f.w * f.h * 4 else { print("❌ \(f.name) 未輸出"); return false }
        let actual = mask.data.assumingMemoryBound(to: UInt8.self)
        let expected = [UInt8](f.expected)
        var diffs: [Double] = [], interior: [Double] = []
        for i in stride(from: 0, to: expected.count, by: 4) {
            let scale = Double(expected[i + 3]) / 255
            let premultiplied = (0..<3).map { (Double(expected[i + $0]) * scale).rounded() }
            let differences = [false, true].map { white in
                let a = white ? 255 - Double(actual[i + 3]) : 0
                let b = white ? 255 - Double(expected[i + 3]) : 0
                return de2000(lab(Double(actual[i]) + a, Double(actual[i + 1]) + a, Double(actual[i + 2]) + a),
                              lab(premultiplied[0] + b, premultiplied[1] + b, premultiplied[2] + b))
            }
            let difference = differences.max() ?? 0
            diffs.append(difference)
            let point = i / 4
            if let clip = f.clip, nearUnionBoundary(Double(point % f.w) + 0.5, Double(point / f.w) + 0.5, clip) { continue }
            interior.append(difference)
        }
        diffs.sort()
        let mean = diffs.reduce(0, +) / Double(diffs.count)
        let p99 = diffs[Int(ceil(Double(diffs.count) * 0.99)) - 1]
        interior.sort()
        let coreP99 = interior[Int(ceil(Double(interior.count) * 0.99)) - 1]
        let ok = mean < 0.3 && coreP99 < 1
        print(String(format: "%@ %@ ΔE2000 平均 %.4f、p99 %.4f、最大 %.4f", ok ? "✅" : "❌", f.name, mean, p99, diffs.last ?? 0))
        if f.clip != nil {
            print(String(format: "   CoreGraphics 與 Chromium 裁切的 1px 邊緣帶 %d 像素；其餘 p99 %.4f、最大 %.4f",
                         diffs.count - interior.count, coreP99, interior.last ?? 0))
        }
        passed = passed && ok
    }
    return passed
}
guard MTLCreateSystemDefaultDevice() != nil else { exit(2) }
do { exit(try run() ? 0 : 1) }
catch { print(error); exit(1) }
