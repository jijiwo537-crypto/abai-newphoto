import Foundation

struct Golden: Decodable {
    struct Overlay: Decodable {
        let lines: Int
        let pixels: [UInt8]
    }

    let rgba: [UInt8]
    let width: Int
    let height: Int
    let contrast: [UInt8]
    let dither: [UInt8]
    let braille: [UInt8]
    let lineGray: [UInt8]
    let overlays: [Overlay]
}

struct ModeGolden: Decodable {
    struct Case: Decodable {
        struct Frame: Decodable, Equatable {
            let lines: [String]
            let left: Int
            let top: Int
        }
        let kind: String
        let lines: Int
        let radius: Int
        let level: Double
        let frame: Frame?
    }
    let rgba: [UInt8]
    let lineGray: [UInt8]
    let width: Int
    let height: Int
    let cases: [Case]
}

struct Suite: Decodable {
    let pixels: [Golden]
    let modes: ModeGolden
}

guard CommandLine.arguments.count == 2 else { exit(1) }
let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
let suite = try JSONDecoder().decode(Suite.self, from: data)
guard !suite.pixels.isEmpty, !suite.modes.cases.isEmpty else { exit(1) }
for fixture in suite.pixels {
    let pixels = fixture.rgba, w = fixture.width, h = fixture.height
    guard ABAIDotArt.stretchContrast(pixels, width: w, height: h) == fixture.contrast,
          ABAIDotArt.dither(pixels, width: w, height: h) == fixture.dither,
          ABAIDotArt.braille(pixels, width: w, height: h, threshold: 150) == fixture.braille else {
        print("❌ \(w)×\(h)"); exit(1)
    }
    print("✅ \(w)×\(h) 對比、抖色、點字逐位元相同")
    guard !fixture.overlays.isEmpty else { exit(1) }
    for overlay in fixture.overlays {
        guard ABAIDotArt.overlayLines(fixture.contrast, lineGray: fixture.lineGray, width: w, height: h,
                                      lines: overlay.lines) == overlay.pixels else {
            print("❌ \(w)×\(h) 疊線 \(overlay.lines) 次"); exit(1)
        }
        print("✅ \(w)×\(h) 疊線 \(overlay.lines) 次逐位元相同")
    }
    guard ABAIDotArt.overlayLines(fixture.contrast, lineGray: nil, width: w, height: h, lines: 9) == fixture.contrast,
          ABAIDotArt.overlayLines(fixture.contrast, lineGray: [], width: w, height: h, lines: 9) == nil,
          ABAIDotArt.overlayLines(fixture.contrast, lineGray: fixture.lineGray, width: w, height: h, lines: 21) == nil else { exit(1) }
}

let modes = suite.modes
let w = modes.width, h = modes.height
guard let contrast = ABAIDotArt.stretchContrast(modes.rgba, width: w, height: h) else { exit(1) }
for mode in modes.cases {
    guard let pre = ABAIDotArt.overlayLines(contrast, lineGray: modes.lineGray, width: w, height: h,
                                          lines: mode.lines) else { exit(1) }
    let rgba: [UInt8]
    switch mode.kind {
    case "line":
        guard let luma = ABAIDotArt.erodedLuma(pre, width: w, height: h, radius: mode.radius),
              let gray = ABAIDotArt.threshold(luma, level: mode.level) else { exit(1) }
        rgba = gray.flatMap { [$0, $0, $0, UInt8.max] }
    case "shade":
        guard let dithered = ABAIDotArt.dither(pre, width: w, height: h) else { exit(1) }
        rgba = dithered
    default: exit(1)
    }
    guard let cells = ABAIDotArt.braille(rgba, width: w, height: h, threshold: 128) else { exit(1) }
    let frame = ABAIDotArt.trim(cells, columns: w / 2).map {
        ModeGolden.Case.Frame(lines: $0.lines, left: $0.left, top: $0.top)
    }
    guard frame == mode.frame else { print("❌ \(mode.kind) 疊線 \(mode.lines) 次"); exit(1) }
    print("✅ \(mode.kind) 疊線 \(mode.lines) 次，成品點字及裁切位置相同")
}

guard ABAIDotArt.trim([0,0,0, 0,8,0, 0,2,0], columns: 3) == .init(lines: ["⠈", "⠂"], left: 1, top: 1),
      ABAIDotArt.trim([0,0], columns: 2) == nil, ABAIDotArt.fill([0,255]) == 0.5,
      ABAIDotArt.erodedLuma([200,200,200,255, 30,30,30,255, 100,100,100,255], width: 3, height: 1, radius: 1) == [30, 30, 30],
      ABAIDotArt.threshold([0, 0.3, 0.9, 255], level: 0.5) == [0, 0, 102, 255] else { exit(1) }
