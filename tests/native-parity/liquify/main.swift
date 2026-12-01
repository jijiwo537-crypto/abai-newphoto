import Foundation

struct Golden: Decodable {
    struct Rect: Decodable { let x: Int, y: Int, w: Int, h: Int }
    let width: Int
    let height: Int
    let mode: String
    let rect: Rect
    let rgba: [UInt8]
    let pixels: [UInt8]
    let field: [Float]
}
guard CommandLine.arguments.count == 2 else { exit(1) }
let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
let cases = try JSONDecoder().decode([Golden].self, from: data)
guard !cases.isEmpty else { exit(1) }
for f in cases {
    guard let mode = ABAILiquify.Mode(rawValue: f.mode), var warp = ABAILiquify(width: f.width, height: f.height) else { exit(1) }
    if mode == .restore { warp.dab(center: SIMD2(12.4, 15), delta: SIMD2(6, -2), radius: 16, force: 0.7, mode: .push) }
    warp.dab(center: SIMD2(12.4, 15), delta: SIMD2(6, -2), radius: 16, force: 0.7, mode: mode)
    let r = f.rect
    guard let pixels = warp.warp(f.rgba, x: r.x, y: r.y, w: r.w, h: r.h) else { exit(1) }
    let field = warp.displacement.flatMap { [$0.x, $0.y] }
    guard field == f.field, pixels == f.pixels else { print("❌ \(f.mode)"); exit(1) }
    print("✅ \(f.mode) 位移場及裁切重繪逐位元相同")
}
