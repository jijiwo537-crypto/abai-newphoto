import Foundation
import JavaScriptCore
import Metal

struct WebCase: Decodable {
    let junction: Bool
    let band: Double
    let rgba: Data
}

guard MTLCreateSystemDefaultDevice() != nil else { exit(2) }
let webCases: [WebCase] = try CommandLine.arguments.dropFirst().first.map { path in
    try JSONDecoder().decode([WebCase].self, from: Data(contentsOf: URL(fileURLWithPath: path)))
} ?? []

guard let js = JSContext() else { exit(1) }
let host = ABAICanvasHost()
host.install(in: js)
ABAIGLHost.install(in: js, host: host)
js.exceptionHandler = { _, error in print("JS: \(error?.toString() ?? "?")") }
let shim = try String(contentsOfFile: "scripts/native-core/canvas-shim.js", encoding: .utf8)
js.evaluateScript(shim)
js.evaluateScript("""
function render(amount, cropped, junction) {
    const colors = ['#ff0000', '#0000ff', '#00ff00'];
    const rects = junction ? [[0,0,64,24], [0,24,32,24], [32,24,32,24]] : [[0,0,32,48], [32,0,32,48]];
    const rows = rects.map(([x,y,w,h], i) => {
        const image = document.createElement('canvas'); image.width = image.height = 8;
        const ctx = image.getContext('2d'); ctx.fillStyle = colors[i]; ctx.fillRect(0,0,8,8);
        const l = x ? amount : 0, t = y ? amount : 0;
        const r = x+w < 64 ? amount : 0, b = y+h < 48 ? amount : 0;
        return [image._id,x-l,y-t,w+l+r,h+t+b,l,t,r,b,x+w/2,y+h/2,64,64];
    });
    const target = document.createElement('canvas'); target.width = cropped ? 20 : 64; target.height = 48;
    if (!__ncSeam(target._id, rows, [cropped ? 22 : 0,0,1,1,64,48])) return 0;
    return target._id;
}
""")
for junction in [false, true] {
    for band in [1.0, 5.5, 6.0] {
        let render = js.objectForKeyedSubscript("render")
        guard let full = render?.call(withArguments: [band, false, junction]).toInt32(),
              let crop = render?.call(withArguments: [band, true, junction]).toInt32(),
              let scene = host.canvas(Int(full)), let view = host.canvas(Int(crop)) else {
            print("❌ Metal 羽化沒有輸出")
            exit(1)
        }
        let rgba = scene.data.assumingMemoryBound(to: UInt8.self)
        let viewport = view.data.assumingMemoryBound(to: UInt8.self)
        let boxes: [[Double]] = junction ? [[0,0,64,24], [0,24,32,24], [32,24,32,24]] : [[0,0,32,48], [32,0,32,48]]
        let channels = [0, 2, 1]
        var maximum = 0
        func smooth(_ value: Double) -> Double {
            let t = min(1, max(0, value))
            return t * t * (3 - 2 * t)
        }
        for y in 0..<48 {
            for x in 0..<64 {
                let px = Double(x) + 0.5, py = Double(y) + 0.5
                var colour = [Double](repeating: 0, count: 3)
                for (i, box) in boxes.enumerated() {
                    let l = box[0], t = box[1], r = l + box[2], b = t + box[3]
                    guard px >= l - band, px <= r + band, py >= t - band, py <= b + band else { continue }
                    colour[channels[i]] = (l == 0 ? 1 : smooth((px - l + band) / (2 * band)))
                        * (t == 0 ? 1 : smooth((py - t + band) / (2 * band)))
                        * (r == 64 ? 1 : smooth((r + band - px) / (2 * band)))
                        * (b == 48 ? 1 : smooth((b + band - py) / (2 * band)))
                }
                let sum = colour.reduce(0, +)
                let i = (y * 64 + x) * 4
                guard rgba[i + 3] == 255 else { exit(1) }
                for c in 0..<3 { maximum = max(maximum, abs(Int(rgba[i + c]) - Int((255 * colour[c] / sum).rounded()))) }
                if (22..<42).contains(x) {
                    let j = (y * 20 + x - 22) * 4
                    for c in 0..<4 where rgba[i + c] != viewport[j + c] { exit(1) }
                }
            }
        }
        print("羽化 \(band)，T 字交界 \(junction)，最大誤差 \(maximum)/255，局部視窗逐位元相同")
        guard maximum <= 1 else { exit(1) }
        if let expected = webCases.first(where: { $0.junction == junction && $0.band == band }) {
            guard expected.rgba.count == 64 * 48 * 4 else { exit(1) }
            let webMax = expected.rgba.enumerated().map { abs(Int($0.element) - Int(rgba[$0.offset])) }.max() ?? 0
            print("與網頁 WebGL 最大誤差 \(webMax)/255")
            guard webMax <= 1 else { exit(1) }
        }
    }
}
