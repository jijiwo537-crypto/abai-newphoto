import Foundation

struct Golden: Decodable {
    let rgba: [UInt8]
    let width: Int
    let height: Int
    let contrast: [UInt8]
    let dither: [UInt8]
    let braille: [UInt8]
}

guard CommandLine.arguments.count == 2 else { exit(1) }
let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
let cases = try JSONDecoder().decode([Golden].self, from: data)
guard !cases.isEmpty else { exit(1) }
for fixture in cases {
    let pixels = fixture.rgba, w = fixture.width, h = fixture.height
    guard ABAIDotArt.stretchContrast(pixels, width: w, height: h) == fixture.contrast,
          ABAIDotArt.dither(pixels, width: w, height: h) == fixture.dither,
          ABAIDotArt.braille(pixels, width: w, height: h, threshold: 150) == fixture.braille else {
        print("❌ \(w)×\(h)"); exit(1)
    }
    print("✅ \(w)×\(h) 對比、抖色、點字逐位元相同")
}
guard ABAIDotArt.trim([0,0,0, 0,8,0, 0,2,0], columns: 3) == .init(lines: ["⠈", "⠂"], left: 1, top: 1),
      ABAIDotArt.trim([0,0], columns: 2) == nil, ABAIDotArt.fill([0,255]) == 0.5,
      ABAIDotArt.erodedLuma([200,200,200,255, 30,30,30,255, 100,100,100,255], width: 3, height: 1, radius: 1) == [30, 30, 30],
      ABAIDotArt.threshold([0, 0.3, 0.9, 255], level: 0.5) == [0, 0, 102, 255] else { exit(1) }
