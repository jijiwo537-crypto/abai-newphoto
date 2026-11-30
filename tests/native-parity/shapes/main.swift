import Foundation
import CoreGraphics

/// 圖形：同一串 SVG d（網頁 shapePathD 產生）→ 原生 ABAISVGPath 解析、填色 vs 瀏覽器 Path2D 填色。
/// 形狀要一樣、只差邊緣反鋸齒：關卡 ΔE2000 平均 < 0.3、99% < 6。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/shapes/out")
let cases = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [[String: Any]]
var failed = 0
for c in cases {
    let i = c["i"] as! Int, W = c["w"] as! Int, H = c["h"] as! Int, d = c["d"] as! String
    guard let cv = ABAICanvas2D(width: W, height: H) else { failed += 1; continue }
    cv.fillStyle = "#20242a"; cv.fillRect(0, 0, Double(W), Double(H))
    cv.translate(50, 50); cv.fillStyle = "#ffffff"; cv.fill(ABAISVGPath.parse(d))
    let a = cv.getImageData(), g = [UInt8](try Data(contentsOf: dir.appendingPathComponent("s-\(i).bin")))
    var e = [Double](); e.reserveCapacity(W * H)
    for p in 0..<(W * H) { e.append(de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(g[p * 4]), Double(g[p * 4 + 1]), Double(g[p * 4 + 2])))) }
    e.sort()
    let mean = e.reduce(0, +) / Double(e.count), p99 = e[e.count * 99 / 100]
    let ok = mean < 0.3 && p99 < 6
    if !ok { failed += 1 }
    print(String(format: "%@ 圖形 %@ %dx%d：ΔE 平均 %.3f、99%% %.3f、最大 %.2f", ok ? "✓" : "✗", c["kind"] as! String, W - 100, H - 100, mean, p99, e.last!))
}
print(failed == 0 ? "圖形：\(cases.count) 組全部在門檻內" : "✗ 圖形：\(failed)/\(cases.count) 組超過門檻")
exit(failed == 0 ? 0 : 1)
