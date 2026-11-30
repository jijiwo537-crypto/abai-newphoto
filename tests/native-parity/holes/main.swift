import Foundation

/// 挖洞圖案：共用核心（JavaScriptCore 跑網頁 fillShapePath、錄指令）→ ABAICanvas2D 重播 vs 瀏覽器直接畫。
/// 形狀一樣、只差邊緣反鋸齒：關卡 ΔE2000 平均 < 0.3、99% < 6。
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
let core = ABAICore(path: CommandLine.arguments[2])
guard core.ready else { print("✗ 核心載入失敗：\(core.loadError ?? "")"); exit(1) }
let cases = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [[String: Any]]
var failed = 0
for c in cases {
    let i = c["i"] as! Int, W = c["W"] as! Int, t = c["t"] as! String, size = (c["size"] as! NSNumber).doubleValue
    guard let ops = core.holeShapeOps(t, 110.5, 109.25, size), let cv = ABAICanvas2D(width: W, height: W) else { print("✗ \(t)：沒有指令"); failed += 1; continue }
    cv.fillStyle = "#20242a"; cv.fillRect(0, 0, Double(W), Double(W)); cv.fillStyle = "#ffffff"
    cv.replay(ops)
    let a = cv.getImageData(), g = [UInt8](try Data(contentsOf: dir.appendingPathComponent("h-\(i).bin")))
    var e = [Double](); e.reserveCapacity(W * W)
    for p in 0..<(W * W) { e.append(de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(g[p * 4]), Double(g[p * 4 + 1]), Double(g[p * 4 + 2])))) }
    e.sort()
    let mean = e.reduce(0, +) / Double(e.count), p99 = e[e.count * 99 / 100]
    let ok = mean < 0.3 && p99 < 6
    if !ok { failed += 1 }
    print(String(format: "%@ 挖洞 %@ %.0f：ΔE 平均 %.3f、99%% %.3f、最大 %.2f（%d 個指令）", ok ? "✓" : "✗", t, size, mean, p99, e.last!, ops.count))
}
print(failed == 0 ? "挖洞圖案：\(cases.count) 組全部在門檻內" : "✗ 挖洞圖案：\(failed)/\(cases.count) 組超過門檻")
exit(failed == 0 ? 0 : 1)
