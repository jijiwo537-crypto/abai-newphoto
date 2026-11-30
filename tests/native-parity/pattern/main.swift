import Foundation

/// 紋理（ABAIPattern ＋ ABAICanvas2D／CoreGraphics）vs 網頁 paintPattern（Chromium 2D 畫布）。
/// 向量圖形的反鋸齒邊緣兩邊算法不同（圖形本身要一樣，邊緣那一圈像素的混合比例會差一點）：
/// 關卡看 ΔE2000 平均 < 0.3、99% < 6（小圓點邊緣佔的像素比例高，99% 分位數會落在邊緣上）。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/pattern/out")
let cases = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [[String: Any]]
var failed = 0
for c in cases {
    let i = c["i"] as! Int, W = c["w"] as! Int, H = c["h"] as! Int, o = c["o"] as! [String: Any]
    func d(_ k: String) -> Double? { (o[k] as? NSNumber)?.doubleValue }
    let opts = ABAIPattern.Opts(type: o["type"] as! String, color: o["color"] as? String ?? "", size: d("size") ?? 50, gap: d("gap") ?? 20, squash: d("squash") ?? 50,
                                stripeN: d("stripeN"), stripeDir: o["stripeDir"] as? String, stripeA: o["stripeA"] as? String, stripeB: o["stripeB"] as? String)
    guard let cv = ABAICanvas2D(width: W, height: H) else { print("✗ 畫布"); failed += 1; continue }
    cv.fillStyle = "#20242a"; cv.fillRect(0, 0, Double(W), Double(H))
    ABAIPattern.paintPattern(cv, Double(W), Double(H), opts)
    let a = cv.getImageData(), g = [UInt8](try Data(contentsOf: dir.appendingPathComponent("p-\(i).bin")))
    var e = [Double](); e.reserveCapacity(W * H)
    for p in 0..<(W * H) { e.append(de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(g[p * 4]), Double(g[p * 4 + 1]), Double(g[p * 4 + 2])))) }
    e.sort()
    let mean = e.reduce(0, +) / Double(e.count), p99 = e[e.count * 99 / 100]
    let ok = mean < 0.3 && p99 < 6
    if !ok { failed += 1 }
    print(String(format: "%@ 紋理 %@：ΔE 平均 %.3f、99%% %.3f、最大 %.2f", ok ? "✓" : "✗", "\(o["type"]!) \(o["size"] ?? o["stripeN"] ?? "")/\(o["gap"] ?? o["stripeDir"] ?? "")/\(o["squash"] ?? "")", mean, p99, e.last!))
}
print(failed == 0 ? "紋理：全部在門檻內" : "✗ \(failed) 組超過門檻")
exit(failed == 0 ? 0 : 1)
