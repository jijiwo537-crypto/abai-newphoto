import Foundation
import JavaScriptCore

/// 創意拼圖物件（文字、符號、貼圖、圖形、每種動畫的幾個時間點）：
/// WebKit 畫的 vs 共用核心（JavaScriptCore 跑 utils/collageObjectPaint＋collageAnim）＋原生畫布（CoreGraphics＋CoreText）畫的。
/// 用法：objtest <標準答案資料夾> <abai-core.js> <objscene.js> <public/fonts>
// CI 被中斷時輸出不能卡在緩衝區：逐行送出
setvbuf(stdout, nil, _IOLBF, 0)
let t0 = Date()

/// 看門狗：每 15 秒印一次共用核心的畫布呼叫次數（卡住時分辨是 JS 在打轉還是原生卡住）
let __wdCore = Box()
final class Box { var core: ABAICore? }
Thread.detachNewThread {
    var last = -1
    while true {
        Thread.sleep(forTimeInterval: 15)
        let c = ABAICanvasHost.calls
        print(String(format: "［看門狗］%.0f 秒：畫布呼叫 %d 次（%@）最後：%@；畫布 %d 張、%.0f 百萬像素；程式記憶體 %.0f MB", Date().timeIntervalSince(t0), c, c == last ? "沒有動" : "還在動", ABAICanvasHost.lastOp, __wdCore.core?.host.liveCanvases ?? -1, Double(__wdCore.core?.host.livePixels ?? 0) / 1e6, residentMB()))
        last = c
    }
}
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [String: Any]
let nav = meta["nav"] as! [String: Any]
ABAIFontLoader.userAgent = nav["userAgent"] as? String ?? ABAIFontLoader.userAgent
let fonts = URL(fileURLWithPath: CommandLine.arguments[4])
ABAIFont.register(family: "Inter", weight: 100...900, italic: false, files: [fonts.appendingPathComponent("Inter.woff2")])
ABAIFont.register(family: "Playfair Display", weight: 400...900, italic: false, files: [fonts.appendingPathComponent("PlayfairDisplay.woff2")])
for (fam, src) in (meta["fonts"] as? [String: [String: String]]) ?? [:] {
    let sem = DispatchSemaphore(value: 0); var ok = false
    ABAIFontLoader.load(family: fam, source: src) { r in ok = r; sem.signal() }
    _ = sem.wait(timeout: .now() + 90)
    print("\(fam) 字體：\(ok ? "下載、登記完成" : "✗ 失敗")")
}
print("字體就緒，載入共用核心…")
let core = ABAICore(path: CommandLine.arguments[2], navigator: nav)
__wdCore.core = core
guard core.ready else { print("✗ 核心載入失敗：\(core.loadError ?? "")"); exit(1) }
core.evaluate(try String(contentsOfFile: CommandLine.arguments[3], encoding: .utf8))
if let e = core.lastError { print("✗ 場景載入失敗：\(e)"); exit(1) }

var failed = 0, skipped = 0
var groups: [String: (n: Int, bad: Int)] = [:]
for c in meta["cases"] as! [[String: Any]] {
    let i = c["i"] as! Int, id = c["id"] as! String
    let group = String(id.split(separator: "|").first ?? "")
    if let e = c["err"] as? String { print("－ \(id)：網頁本身就畫不出來（\(e)），略過"); skipped += 1; continue }
    let spec = c["spec"] as! [String: Any], W = spec["W"] as! Int, H = spec["H"] as! Int
    let specJSON = String(data: try JSONSerialization.data(withJSONObject: spec), encoding: .utf8)!
    print("→ \(id)")
    core.collectGarbage()
    let px: [UInt8]? = core.run { ctx, _ in
        ctx.setObject(specJSON, forKeyedSubscript: "__spec" as NSString)
        let r = ctx.evaluateScript("ABAIObj.paintObjectScene(JSON.parse(__spec), document.createElement('canvas'))._id")
        guard let cid = r?.toNumber()?.intValue, let cv = core.host.canvas(cid) else { return nil }
        let out = cv.getImageData()
        ctx.evaluateScript("void 0")
        return out
    } ?? nil
    guard let a = px else { print("✗ \(id)：沒有畫出來 \(core.lastError ?? "")"); failed += 1; groups[group, default: (0, 0)].n += 1; groups[group]!.bad += 1; continue }
    let g = [UInt8](try Data(contentsOf: dir.appendingPathComponent("o-\(i).bin")))
    var e = [Double](); e.reserveCapacity(W * H); var big = 0
    for p in 0..<(W * H) {
        let d = de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(g[p * 4]), Double(g[p * 4 + 1]), Double(g[p * 4 + 2])))
        e.append(d); if d > 10 { big += 1 }
    }
    e.sort()
    let mean = e.reduce(0, +) / Double(e.count), p99 = e[e.count * 99 / 100]
    let ok = mean < 0.3 && p99 < 3 && Double(big) / Double(W * H) < 0.002
    groups[group, default: (0, 0)].n += 1
    if !ok { print("   網頁：\(inkBox(g, W, H))\n   原生：\(inkBox(a, W, H))") }
    if !ok { failed += 1; groups[group]!.bad += 1 }
    print(String(format: "%@ %@：ΔE 平均 %.3f、99%% %.3f、最大 %.1f、明顯不同 %.2f%%", ok ? "✓" : "✗", id, mean, p99, e.last!, Double(big) * 100 / Double(W * H)))
}
for (k, v) in groups.sorted(by: { $0.key < $1.key }) { print("［\(k)］\(v.n - v.bad)/\(v.n) 組在門檻內") }
let n = (meta["cases"] as! [Any]).count
print(failed == 0 ? "創意拼圖物件：\(n - skipped) 組全部在門檻內（略過 \(skipped) 組網頁本身畫不出來的）" : "✗ 創意拼圖物件：\(failed)/\(n - skipped) 組超過門檻")
exit(failed == 0 ? 0 : 1)
