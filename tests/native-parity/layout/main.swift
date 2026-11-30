import Foundation

/// 創意拼圖版面（ABAICollageLayout）vs 網頁 creativePhotoLayout：每個數值逐位元一樣才算過。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/layout/out")
let j = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("layout.json"))) as! [String: Any]
/// 小數在 JSON 裡是字串（見 gen-golden.mjs），用 Double(String) 才保證精確
func od(_ v: Any?) -> Double? { if let s = v as? String { return Double(s) }; return (v as? NSNumber)?.doubleValue }
func d(_ v: Any?) -> Double { od(v) ?? 0 }
var bad = 0, total = 0
func same(_ a: Double, _ b: Double) -> Bool { a.bitPattern == b.bitPattern || (a == 0 && b == 0) }
for c in j["rects"] as! [[String: Any]] {
    let n = c["n"] as! Int
    var region = ABAICollageLayout.Region(photos: Array(repeating: .init(src: "x", width: 1, height: 1), count: n))
    if let t = c["t"] as? Int { region.templateIndex = t }
    if let a = c["arrangement"] as? String { region.arrangement = a }
    let mine = ABAICollageLayout.regionRects(region, width: d(c["w"]), height: d(c["h"]))
    let gold = c["out"] as! [[String: Any]]
    total += 1
    let ok = mine.count == gold.count && zip(mine, gold).allSatisfy { m, g in same(m.x, d(g["x"])) && same(m.y, d(g["y"])) && same(m.w, d(g["w"])) && same(m.h, d(g["h"])) }
    if !ok { bad += 1; if bad < 8 { print("✗ 格子 n=\(n) t=\(c["t"] ?? c["arrangement"] ?? "") \(d(c["w"]))×\(d(c["h"]))：原生 \(mine.map { [$0.x, $0.y, $0.w, $0.h] }) 網頁 \(gold)") } }
}
for c in j["crops"] as! [[String: Any]] {
    let p = c["photo"] as! [String: Any]
    let photo = ABAICollageLayout.Photo(src: "x", width: d(p["width"]), height: d(p["height"]), zoom: od(p["zoom"]), offsetX: od(p["offsetX"]), offsetY: od(p["offsetY"]))
    let m = ABAICollageLayout.photoCrop(photo, d(c["w"]), d(c["h"])), g = c["out"] as! [String: Any]
    total += 1
    if !(same(m.sx, d(g["sx"])) && same(m.sy, d(g["sy"])) && same(m.sw, d(g["sw"])) && same(m.sh, d(g["sh"]))) { bad += 1; if bad < 8 { print("✗ 裁切 \(p)：原生 \(m) 網頁 \(g)") } }
}
for c in j["edges"] as! [[String: Any]] {
    total += 1
    let m = ABAICollageLayout.scenePixelEdge(d(c["e"]), d(c["s"]), d(c["t"]))
    if m != c["out"] as! Int { bad += 1; if bad < 8 { print("✗ 邊界 \(c)：原生 \(m)") } }
}
for c in j["hits"] as! [[String: Any]] {
    total += 1
    let n = c["n"] as! Int
    var region = ABAICollageLayout.Region(photos: Array(repeating: .init(src: "x", width: 1, height: 1), count: n)); region.templateIndex = c["t"] as? Int
    let m = ABAICollageLayout.photoRegionHit(ABAICollageLayout.regionRects(region, width: 1080, height: 1350), d(c["x"]), d(c["y"]))
    if m != c["out"] as! Int { bad += 1; if bad < 8 { print("✗ 點擊 \(c)：原生 \(m)") } }
}
for c in j["geo"] as! [[String: Any]] {
    total += 1
    let m = ABAICollageGeometry.layoutGeometry(c["layout"] as! String, d(c["bw"]), d(c["bh"]), d(c["ms"]), c["ratio"] as? String)
    let g = c["out"] as! [String: Any]
    let mine = [m.cw, m.ch, m.iw, m.ih, m.mw, m.mh, m.ix, m.iy, m.mx, m.my, m.padX, m.padY], keys = ["cw", "ch", "iw", "ih", "mw", "mh", "ix", "iy", "mx", "my", "padX", "padY"]
    if !zip(mine, keys).allSatisfy({ same($0, d(g[$1])) }) { bad += 1; if bad < 8 { print("✗ 幾何 \(c["layout"]!) \(c["ratio"] ?? "-")：原生 \(mine) 網頁 \(g)") } }
}
for c in j["masks"] as! [[String: Any]] {
    total += 1
    let tj = c["t"] as? [String: Any]
    let t = tj.map { ABAICollageGeometry.MaskPhoto(x: d($0["x"]), y: d($0["y"]), w: d($0["w"]), h: d($0["h"]), frameW: d($0["frameW"]), frameH: d($0["frameH"])) }
    let m = ABAICollageGeometry.resolveMaskPhotoTransform(t, d(c["iw"]), d(c["ih"]), d(c["fw"]), d(c["fh"])), g = c["out"] as! [String: Any]
    if !(same(m.x, d(g["x"])) && same(m.y, d(g["y"])) && same(m.w, d(g["w"])) && same(m.h, d(g["h"]))) { bad += 1; if bad < 8 { print("✗ 遮罩照片 \(c)：原生 \(m)") } }
}
print(bad == 0 ? "版面：\(total) 項全部逐位元一致" : "✗ 版面：\(bad)/\(total) 項不一致")
exit(bad == 0 ? 0 : 1)
