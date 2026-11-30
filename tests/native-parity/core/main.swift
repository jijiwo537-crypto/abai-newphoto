import Foundation

/// 原生共用核心（JavaScriptCore 跑 public/native/abai-core.js）的 shapePathD，跟瀏覽器產生的 d 字串逐字比對。
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
let core = ABAICore(path: CommandLine.arguments[2])
guard core.ready else { print("✗ 核心載入失敗：\(core.loadError ?? "")"); exit(1) }
let cases = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [[String: Any]]
var bad = 0
for c in cases {
    let d = core.shapePathD(c["kind"] as! String, Double(c["w"] as! Int - 100), Double(c["h"] as! Int - 100))
    if d != c["d"] as? String { bad += 1; if bad < 5 { print("✗ \(c["kind"]!)：原生 \(d?.prefix(80) ?? "nil")… 網頁 \((c["d"] as! String).prefix(80))…") } }
}
print(bad == 0 ? "共用核心：\(cases.count) 組圖形路徑跟瀏覽器逐字一樣" : "✗ 共用核心：\(bad)/\(cases.count) 組不一樣")
exit(bad == 0 ? 0 : 1)
