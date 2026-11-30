import Foundation

/// 色彩核心比對：Swift 版（ios/App/App/ABAIColorCore.swift）對網頁版的標準答案（gen-golden.cjs 產生）。
/// 32³ 主表（Float32）與 33³ 色彩表（RGBA8）都要逐位元一樣；有任何一個值不同就回傳失敗並列出差最多的案例。
/// 用法：colortest <標準答案資料夾>
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/color/out")
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [[String: Any]]
func bytes(_ name: String) -> [UInt8] { [UInt8](try! Data(contentsOf: dir.appendingPathComponent(name))) }
var films: [String: [UInt8]] = [:]
var failed = 0
for c in meta {
    let i = c["i"] as! Int, name = c["name"] as! String, pj = c["params"] as! [String: Any]
    var p = ABAIColorCore.Params()
    func d(_ k: String) -> Double { (pj[k] as? NSNumber)?.doubleValue ?? 0 }
    p.exposure = d("exposure"); p.brightness = d("brightness"); p.contrast = d("contrast"); p.shadows = d("shadows"); p.highlights = d("highlights")
    p.whites = d("whites"); p.blacks = d("blacks"); p.temp = d("temp"); p.tint = d("tint"); p.sat = d("sat"); p.vib = d("vib")
    p.lutAmount = (pj["lutAmount"] as? NSNumber)?.doubleValue ?? 100
    p.grade = pj["grade"] as? [String: Any]
    if let h = pj["hsl"] as? [[String: Any]] { p.hsl = h.map { (($0["h"] as! NSNumber).doubleValue, ($0["s"] as! NSNumber).doubleValue, ($0["l"] as! NSNumber).doubleValue) } }
    var curveP = p
    if let cl = pj["curveLuts"] as? [String: [Int]] {
        let id = (0..<256).map { UInt8($0) }
        curveP.curves = (cl["rgb"]!.map { UInt8($0) }, cl["r"]!.map { UInt8($0) }, id, id)
    }
    var film: [UInt8]? = nil
    if let fid = pj["film"] as? String { if films[fid] == nil { films[fid] = bytes("film-\(fid).bin") }; film = films[fid] }
    let size = c["filmSize"] as! Int

    // 32³ 主表：bakePixelMaster 不吃曲線（內部用恆等曲線）
    let m = ABAIColorCore.masterTable(p, film: film, filmSize: size)
    let gold = bytes("master-\(i).bin")
    var masterDiff = 0, masterMax: Float = 0
    gold.withUnsafeBytes { raw in
        let g = raw.bindMemory(to: Float.self)
        for k in 0..<32768 {
            for (ch, v) in [m.r[k], m.g[k], m.b[k]].enumerated() {
                let mine = Float(v / 255), ref = g[k * 3 + ch]
                if mine.bitPattern != ref.bitPattern { masterDiff += 1; masterMax = max(masterMax, abs(mine - ref)) }
            }
        }
    }
    // 33³ 色彩表
    let mine33 = ABAIColorCore.bake33(curveP, film: film, filmSize: size), gold33 = bytes("bake33-\(i).bin")
    var bakeDiff = 0, bakeMax = 0
    for k in 0..<gold33.count where mine33[k] != gold33[k] { bakeDiff += 1; bakeMax = max(bakeMax, abs(Int(mine33[k]) - Int(gold33[k]))) }
    let ok = masterDiff == 0 && bakeDiff == 0
    if !ok { failed += 1 }
    print("\(ok ? "✓" : "✗") \(name)：主表不同 \(masterDiff)/98304（最大差 \(masterMax * 255) /255）；33³ 不同 \(bakeDiff)/\(gold33.count)（最大差 \(bakeMax)）")
}
print(failed == 0 ? "全部 \(meta.count) 組逐位元一致" : "✗ \(failed)/\(meta.count) 組不一致")
exit(failed == 0 ? 0 : 1)
