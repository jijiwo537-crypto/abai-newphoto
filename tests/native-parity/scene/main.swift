import Foundation
import JavaScriptCore
import ImageIO

/// 整張創意拼圖：WebKit 上真正的 CollageTool 存檔路線畫的 vs 共用核心（renderSceneJSON）＋原生畫布畫的。
/// 用法：scenetest <標準答案資料夾> <abai-core.js> <public/fonts>
setvbuf(stdout, nil, _IOLBF, 0)
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [String: Any]
let nav = meta["nav"] as? [String: Any] ?? ABAICore.iPhoneNavigator
ABAIFontLoader.userAgent = nav["userAgent"] as? String ?? ABAIFontLoader.userAgent
let fonts = URL(fileURLWithPath: CommandLine.arguments[3])
ABAIFont.register(family: "Inter", weight: 100...900, italic: false, files: [fonts.appendingPathComponent("Inter.woff2")])
ABAIFont.register(family: "Playfair Display", weight: 400...900, italic: false, files: [fonts.appendingPathComponent("PlayfairDisplay.woff2")])
do {   // 預設字體（網頁的 CollageTool 會載入）
    let sem = DispatchSemaphore(value: 0)
    ABAIFontLoader.load(family: "Noto Sans TC", source: ["google": "https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;700&display=swap"]) { _ in sem.signal() }
    _ = sem.wait(timeout: .now() + 90)
}
let core = ABAICore(path: CommandLine.arguments[2], navigator: nav)
guard core.ready else { print("✗ 核心載入失敗：\(core.loadError ?? "")"); exit(1) }

func loadPNG(_ u: URL) -> CGImage? {
    guard let s = CGImageSourceCreateWithURL(u as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(s, 0, nil)
}
var failed = 0
for c in meta["cases"] as! [[String: Any]] {
    let i = c["i"] as! Int, id = c["id"] as! String, W = c["W"] as! Int, H = c["H"] as! Int
    print("→ \(id)")
    // 照片交給原生畫布，JS 裡用 ABAINativeImage(代號, 寬, 高)
    var js: [String] = []
    for key in c["imgs"] as! [String] {
        guard let img = loadPNG(dir.appendingPathComponent("img-\(i)-\(key).png")) else { continue }
        let nid = core.run { _, _ in core.host.addImage(img) } ?? 0
        js.append("\"\(key)\": new ABAINativeImage(\(nid), \(img.width), \(img.height))")
    }
    let regionJSON = String(data: try JSONSerialization.data(withJSONObject: c["regionSrc"] ?? [:]), encoding: .utf8)!
    let px: [UInt8]? = core.run { ctx, _ in
        ctx.setObject(c["state"] as! String, forKeyedSubscript: "__state" as NSString)
        let r = ctx.evaluateScript("ABAICore.renderSceneJSON(__state, 1, {\(js.joined(separator: ","))}, \(regionJSON))")
        guard let cid = r?.objectForKeyedSubscript("_id")?.toNumber()?.intValue, let cv = core.host.canvas(cid) else { return nil }
        guard cv.width == W, cv.height == H else { print("   尺寸不同：原生 \(cv.width)x\(cv.height)、網頁 \(W)x\(H)"); return nil }
        return cv.getImageData()
    } ?? nil
    guard let a = px else { print("✗ \(id)：沒有畫出來 \(core.lastError ?? "")"); failed += 1; continue }
    let g = [UInt8](try Data(contentsOf: dir.appendingPathComponent("s-\(i).bin")))
    var e = [Double](); e.reserveCapacity(W * H); var big = 0
    for p in 0..<(W * H) {
        let d = de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(g[p * 4]), Double(g[p * 4 + 1]), Double(g[p * 4 + 2])))
        e.append(d); if d > 10 { big += 1 }
    }
    e.sort()
    let mean = e.reduce(0, +) / Double(e.count), p99 = e[e.count * 99 / 100]
    let ok = mean < 0.3 && p99 < 3 && Double(big) / Double(W * H) < 0.002
    if !ok { failed += 1; print("   網頁：\(inkBox(g, W, H))\n   原生：\(inkBox(a, W, H))") }
    print(String(format: "%@ %@：ΔE 平均 %.3f、99%% %.3f、最大 %.1f、明顯不同 %.2f%%", ok ? "✓" : "✗", id, mean, p99, e.last!, Double(big) * 100 / Double(W * H)))
    core.collectGarbage()
}
let n = (meta["cases"] as! [Any]).count
print(failed == 0 ? "整張畫面：\(n) 組全部在門檻內" : "✗ 整張畫面：\(failed)/\(n) 組超過門檻")
exit(failed == 0 ? 0 : 1)
