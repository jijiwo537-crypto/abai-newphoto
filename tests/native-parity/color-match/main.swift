import Foundation

struct Fixture: Decodable {
    let size: Int
    let source: [UInt8]
    let matched: [Float]
    let skip: [Bool]
    let lut: [Float]
}

guard CommandLine.arguments.count == 2 else { exit(1) }
let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
let cases = try JSONDecoder().decode([Fixture].self, from: data)
guard !cases.isEmpty else { exit(1) }
for f in cases {
    guard let out = ABAIColorMatch.distill(source: f.source, matched: f.matched, size: f.size, skip: f.skip),
          out.size == f.size, out.rgb.count == f.lut.count else { exit(1) }
    let maxDiff = zip(f.lut, out.rgb).map { abs($0 - $1) }.max() ?? 0
    print("LUT \(f.size)³，最大誤差 \(maxDiff)")
    guard maxDiff <= 1e-7 else { exit(1) }
}
