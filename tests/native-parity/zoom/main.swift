import Foundation
struct B: Decodable { let w, h, pw, ph, ox, oy: Double }
struct S: Decodable { let op: String; let t, dt: Double; let p: [[Double]]; let k, tx, ty: Double; let mode: String }
struct Run: Decodable { let box: B; let steps: [S] }
let dir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/zoom/out"
let runs = try JSONDecoder().decode([Run].self, from: Data(contentsOf: URL(fileURLWithPath: dir + "/zoom.json")))
var n = 0, bad = 0, worst = 0.0
for r in runs {
    let z = ABAIPhotoZoom(); z.box = .init(w: r.box.w, h: r.box.h, pw: r.box.pw, ph: r.box.ph, ox: r.box.ox, oy: r.box.oy); z.max = 5
    for s in r.steps {
        let p = s.p.map { ABAIPhotoZoom.Pt(x: $0[0], y: $0[1]) }
        switch s.op { case "f": z.fingers(p, s.t); case "m": z.move(p, s.t); default: _ = z.step(s.dt) }
        let e = max(abs(z.cam.k - s.k), abs(z.cam.tx - s.tx), abs(z.cam.ty - s.ty)); worst = max(worst, e); n += 1
        if e > 1e-6 || z.mode.rawValue != s.mode { bad += 1; if bad < 5 { print("不一樣", s, z.cam, z.mode) } }
    }
}
print("縮放手感：比對 \(n) 格，不一樣 \(bad)，最大差 \(worst)"); exit(bad == 0 ? 0 : 1)
