import Foundation
import Metal

guard MTLCreateSystemDefaultDevice() != nil else { exit(2) }
guard CommandLine.arguments.count == 2 else { exit(64) }
let dir = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let cases = [(256, 164, 258, 166), (244, 132, 511, 299), (180, 266, 117, 203)]
for (w, h, vw, vh) in cases {
    let key = "\(w)-\(h)-\(vw)-\(vh)"
    func read(_ tag: String) throws -> Data {
        try Data(contentsOf: dir.appendingPathComponent("\(key).\(tag).rgba"))
    }
    let start = ProcessInfo.processInfo.systemUptime
    guard let renderer = ABAIVideoCompositor(width: w, height: h, references: { try read(String($0)) }) else {
        fatalError("Could not initialize Metal compositor")
    }
    func texture(_ width: Int, _ height: Int) -> MTLTexture {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: false)
        d.usage = [.shaderRead, .shaderWrite]
        d.storageMode = .shared
        return renderer.device.makeTexture(descriptor: d)!
    }
    let src = texture(vw, vh), dst = texture(w, h)
    try read("source").withUnsafeBytes {
        src.replace(region: MTLRegionMake2D(0, 0, vw, vh), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: vw * 4)
    }
    guard renderer.render(source: src, into: dst) else { fatalError("native compositor draw failed") }
    var actual = [UInt8](repeating: 0, count: w * h * 4)
    dst.getBytes(&actual, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
    let expected = [UInt8](try read("expected"))
    var total = 0.0, largest = 0, big = 0
    for i in stride(from: 0, to: actual.count, by: 4) {
        guard actual[i + 3] == 255 else { fatalError("Unexpected alpha") }
        let diff = (0..<3).map { abs(Int(actual[i + $0]) - Int(expected[i + $0])) }.max()!
        largest = max(largest, diff)
        if diff > 40 { big += 1 }
        total += de2000(lab(Double(actual[i]), Double(actual[i+1]), Double(actual[i+2])),
                        lab(Double(expected[i]), Double(expected[i+1]), Double(expected[i+2])))
    }
    let mean = total / Double(w * h)
    print(String(format: "%@: mean ΔE %.3f, max RGB %d, >40 %d (%.1fms including setup and comparison)",
                 key, mean, largest, big, (ProcessInfo.processInfo.systemUptime - start) * 1000))
    guard mean < 1, big < w * h / 200 else { exit(1) }
}
