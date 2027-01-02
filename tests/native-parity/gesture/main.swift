import Foundation

/// 原生手勢規則（ABAIObjectGesture）vs 網頁：每一步的位置、倍率、角度、對齊線、快慢判斷都要一樣。
typealias G = ABAIObjectGesture
let j = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("gesture.json"))) as! [String: Any]
func d(_ v: Any?) -> Double { (v as! NSNumber).doubleValue }
func a(_ v: Any?) -> [Double] { (v as! [NSNumber]).map(\.doubleValue) }
func o(_ v: Any?) -> [String: Any] { v as! [String: Any] }
func ext(_ v: Any?) -> G.Extent { let e = o(v); return .init(l: d(e["l"]), r: d(e["r"]), t: d(e["t"]), b: d(e["b"])) }
var bad = 0, total = 0
func check(_ ok: Bool, _ what: @autoclosure () -> String) { total += 1; if !ok { bad += 1; if bad < 9 { print("✗ \(what())") } } }
func near(_ x: Double, _ y: Double) -> Bool { abs(x - y) < 1e-6 }
func same(_ m: [G.Guide], _ v: Any?) -> Bool {
    let g = v as! [[String: Any]]
    return m.count == g.count && zip(m, g).allSatisfy { p, q in p.vertical == (q["x"] != nil) && near(p.at, d(q["x"] ?? q["y"])) }
}
for c in j["drags"] as! [[String: Any]] {
    let l = o(c["o"]), lines = G.Lines(cw: d(l["cw"]), ch: d(l["ch"]), xs: a(l["xs"]), ys: a(l["ys"]), seamXs: a(l["seamXs"]), seamYs: a(l["seamYs"]), midXs: a(l["midXs"]), midYs: a(l["midYs"]))
    var held: G.Held?
    for s in c["steps"] as! [[String: Any]] {
        let m = G.move(lines, cx: d(s["x"]), cy: d(s["y"]), ext: ext(c["e"]), reach: d(c["reach"]), held: held, edgeOnly: c["edgeOnly"] as! Bool); held = m.held
        check(near(m.x, d(s["ox"])) && near(m.y, d(s["oy"])) && same(m.guides, s["g"]), "拖動 \(s) 原生 \(m)")
    }
}
for c in j["scales"] as! [[String: Any]] {
    let m = G.scale(d(c["k"]), cx: d(c["cx"]), cy: d(c["cy"]), ext: ext(c["e"]), xs: a(c["xs"]), ys: a(c["ys"]), perPoint: d(c["per"])), g = o(c["out"])
    check(near(m.k, d(g["k"])) && same(m.guides, g["guides"]), "縮放 \(c) 原生 \(m)")
}
for c in j["turns"] as! [[String: Any]] {
    let m = G.rotation(base: d(c["base"]), travel: d(c["travel"])), g = o(c["out"])
    check(near(m.rotation, d(g["rotation"])) && m.straight == (g["straight"] as! Bool), "旋轉 \(c) 原生 \(m)")
}
for c in j["grips"] as! [[String: Any]] {
    let v = o(c["g"]), x = d(c["x"]), y = d(c["y"]), snap = c["snap"] as! Bool, r = o(c["out"]); var g = G.Grip(); g.xs = a(v["xs"]); g.ys = a(v["ys"]); g.reach = d(v["reach"])
    if v["kind"] as! String == "corner" {
        g.px = d(v["px"]); g.py = d(v["py"]); g.kx = d(v["kx"]); g.ky = d(v["ky"]); g.d0 = d(v["d0"]); g.kMin = d(v["kMin"]); g.kMax = d(v["kMax"])
        let m = G.corner(g, x: x, y: y, snap: snap); check(near(m.k, d(r["k"])) && same(m.guides, r["guides"]), "角落 \(c) 原生 \(m)")
    } else {
        g.side = Character(v["side"] as! String); g.cx = d(v["cx"]); g.cy = d(v["cy"]); g.w = d(v["w"]); g.h = d(v["h"]); g.rot = d(v["rot"]); g.min = d(v["min"]); g.cell = d(v["cell"]); g.square = v["square"] as! Bool; g.fx = d(v["fx"]); g.fy = d(v["fy"])
        func n(_ k: String) -> Double { (v[k] as? NSNumber)?.doubleValue ?? 0 }; g.near = n("near"); g.far = n("far"); g.lean = n("lean"); g.out = n("out"); g.round = n("round")
        let m = G.side(g, x: x, y: y, snap: snap); check(near(m.cx, d(r["cx"])) && near(m.cy, d(r["cy"])) && near(m.w, d(r["w"])) && near(m.h, d(r["h"])) && same(m.guides, r["guides"]), "四邊 \(c) 原生 \(m)")
    }
}
for run in j["speeds"] as! [[[String: Any]]] {
    var s = G.Speed()
    for c in run { let f = s.add(d(c["t"]), (c["p"] as! [[NSNumber]]).map { CGPoint(x: $0[0].doubleValue, y: $0[1].doubleValue) }); check(f == (c["fast"] as! Bool), "速度 \(c) 原生 \(f)") }
}
print("手勢規則：\(total) 筆，不一樣 \(bad)")
exit(bad == 0 ? 0 : 1)
