import Foundation
import JavaScriptCore

/// 文字／符號：同一份場景程式（scenes.ts）—— WebKit 畫的 vs 共用核心（JavaScriptCore）＋原生畫布（CoreGraphics＋CoreText）畫的。
/// 用法：texttest <標準答案資料夾> <abai-core.js> <scenes.js> <public/fonts>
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
// 跟 styles.css 的 @font-face 一樣
ABAIFont.register(family: "Inter", weight: 100...900, italic: false, files: [fonts.appendingPathComponent("Inter.woff2")])
ABAIFont.register(family: "Playfair Display", weight: 400...900, italic: false, files: [fonts.appendingPathComponent("PlayfairDisplay.woff2")])
// Anton：跟網頁同一個來源（fontSource）下載
let sem = DispatchSemaphore(value: 0); var antonOK = false
ABAIFontLoader.load(family: "Anton", source: (meta["anton"] as? [String: String]) ?? [:]) { ok in antonOK = ok; sem.signal() }
_ = sem.wait(timeout: .now() + 60)
print("Anton 字體：\(antonOK ? "下載、登記完成" : "✗ 失敗")")
// 網頁頁面也載入了預設字體（Noto Sans TC）：一樣的來源下載、登記
for (fam, src) in (meta["fonts"] as? [String: [String: String]]) ?? [:] {
    let sm = DispatchSemaphore(value: 0); var ok = false
    ABAIFontLoader.load(family: fam, source: src) { r in ok = r; sm.signal() }
    _ = sm.wait(timeout: .now() + 90)
    print("\(fam) 字體：\(ok ? "下載、登記完成" : "✗ 失敗")")
}

print("字體就緒，載入共用核心…")
let core = ABAICore(path: CommandLine.arguments[2], navigator: nav)
__wdCore.core = core
guard core.ready else { print("✗ 核心載入失敗：\(core.loadError ?? "")"); exit(1) }
core.evaluate(try String(contentsOfFile: CommandLine.arguments[3], encoding: .utf8))
if let e = core.lastError { print("✗ 場景載入失敗：\(e)"); exit(1) }

// 字型數據對照：網頁（WebKit）vs 原生
if let wm = meta["metrics"] as? String, let nm = core.evaluate("ABAIScenes.metrics()")?.toString(),
   let wa = try? JSONSerialization.jsonObject(with: Data(wm.utf8)) as? [[String: Any]], let na = try? JSONSerialization.jsonObject(with: Data(nm.utf8)) as? [[String: Any]] {
    // 符號逐字寬度：只列出寬度不同的字（附字碼），找出兩邊用了不同備用字型的字
    var symBad = 0
    for (w, n) in zip(wa, na) where (w["font"] as? String ?? "").hasPrefix("符號字寬") {
        let ww = (w["alphabetic"] as? [NSNumber] ?? []).map { $0.doubleValue }, nw = (n["alphabetic"] as? [NSNumber] ?? []).map { $0.doubleValue }
        let chars = w["chars"] as? [String] ?? []
        var diffs: [String] = []
        for (k, c) in chars.enumerated() where k < ww.count && k < nw.count && abs(ww[k] - nw[k]) > 0.05 {
            let cps = c.unicodeScalars.map { String(format: "U+%04X", $0.value) }.joined(separator: " ")
            diffs.append("「\(c)」\(cps) 網頁 \(ww[k]) 原生 \(nw[k])")
        }
        if !diffs.isEmpty { symBad += 1; print("符號逐字 \(w["font"]!)（整串 網頁 \(w["width"] ?? "") 原生 \(n["width"] ?? "")）：\(diffs.joined(separator: "；"))") }
    }
    print("符號逐字：\(symBad) 個符號有字寬不同的字")
    for (w, n) in zip(wa, na) where !(w["font"] as? String ?? "").hasPrefix("符號字寬") {
        print("字型數據 \(w["font"] ?? "")：寬 網頁 \(w["width"] ?? "") ／ 原生 \(n["width"] ?? "")")
        if let wa = w["alphabetic"] as? [Any], let na = n["alphabetic"] as? [Any], w["top"] == nil {
            print("   數值：網頁 \(wa.map { "\($0)" }.joined(separator: " ")) ／ 原生 \(na.map { "\($0)" }.joined(separator: " "))")
        }
        for b in ["top", "middle", "alphabetic", "bottom", "hanging", "ideographic"] {
            guard let wb = w[b] as? [Any], let nb = n[b] as? [Any] else { continue }
            print("   \(b)：網頁 \(wb.map { "\($0)" }.joined(separator: " ")) ／ 原生 \(nb.map { "\($0)" }.joined(separator: " "))")
        }
    }
}
// 畫字選項：四種組合各量一次覆蓋量，跟網頁比（最接近的那組就是 WebKit 用的）
if let wm = meta["metrics"] as? String, let wa = try? JSONSerialization.jsonObject(with: Data(wm.utf8)) as? [[String: Any]] {
    let combos: [(String, Bool?, Bool?, Bool?)] = [("預設", nil, nil, nil), ("不平滑", false, nil, nil), ("平滑", true, nil, nil), ("不平滑＋次像素定位關", false, false, false), ("平滑＋次像素定位關", true, false, false), ("不平滑＋次像素開", false, true, true)]
    for (name, sm, sp, sq) in combos {
        ABAICanvas2D.textSmoothing = sm; ABAICanvas2D.textSubpixelPositioning = sp; ABAICanvas2D.textSubpixelQuantize = sq
        guard let nm = core.evaluate("ABAIScenes.metrics()")?.toString(), let na = try? JSONSerialization.jsonObject(with: Data(nm.utf8)) as? [[String: Any]] else { continue }
        var line = "畫字選項 \(name)："
        for (w, n) in zip(wa, na) where (w["font"] as? String ?? "").hasPrefix("覆蓋") {
            line += " \(w["font"]!) 網頁 \((w["alphabetic"] as? [Any])?.map { "\($0)" }.joined(separator: "/") ?? "") 原生 \((n["alphabetic"] as? [Any])?.map { "\($0)" }.joined(separator: "/") ?? "")；"
        }
        print(line)
    }
    ABAICanvas2D.textSmoothing = nil; ABAICanvas2D.textSubpixelPositioning = nil; ABAICanvas2D.textSubpixelQuantize = nil
}
var failed = 0, worst: [(Double, String)] = []
for c in meta["cases"] as! [[String: Any]] {
    let i = c["i"] as! Int, id = c["id"] as! String, W = c["W"] as! Int, H = c["H"] as! Int
    print("→ \(id)")
    core.collectGarbage()
    let px: [UInt8]? = core.run { ctx, _ in
        ctx.setObject(id, forKeyedSubscript: "__sceneId" as NSString)
        let r = ctx.evaluateScript("ABAIScenes.paintScene(__sceneId, \(W), \(H), document.createElement('canvas'))._id")
        guard let cid = r?.toNumber()?.intValue, let cv = core.host.canvas(cid) else { return nil }
        return cv.getImageData()
    } ?? nil
    guard let a = px else { print("✗ \(id)：沒有畫出來 \(core.lastError ?? "")"); failed += 1; continue }
    let g = [UInt8](try Data(contentsOf: dir.appendingPathComponent("t-\(i).bin")))
    let vr = visualCompare(a, g, W, H), ok = vr.ok
    if !ok { print("   網頁：\(inkBox(g, W, H))\n   原生：\(inkBox(a, W, H))") }
    if !ok { failed += 1 }
    worst.append((vr.mean, id))
    print(String(format: "%@ %@：ΔE 平均 %.3f、99%% %.3f、最大 %.1f、明顯不同 %.2f%%（逐點原始平均 %.3f）%@", ok ? "✓" : "✗", id, vr.mean, vr.p99, vr.maxDE, vr.bigFrac * 100, vr.rawMean, vr.layout))
}
let n = (meta["cases"] as! [Any]).count
print(failed == 0 ? "文字／符號：\(n) 組全部在門檻內" : "✗ 文字／符號：\(failed)/\(n) 組超過門檻")
exit(failed == 0 ? 0 : 1)
