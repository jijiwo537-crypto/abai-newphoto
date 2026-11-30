import Foundation
import Metal

/// Metal 套色彩表 vs CPU 三線性內插（網頁 lutBake.sampleBaked 同一個公式）。不加抖色。
/// GPU 的取樣器用定點權重，跟 CPU 允許差 1 階；超過就失敗。這台機器沒有 Metal 時明確印「略過」並以 2 結束（不算通過）。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/color/out")
let eng = ABAIFxEngine.shared
guard eng.ready else { print("⏭ 略過：\(eng.setupError ?? "Metal 不可用")"); exit(2) }
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [[String: Any]]
// 測試圖：每個 r,g,b 取 0…255 每隔 5 一階 → 52³ 個顏色，排成 52² × 52
let N = 52, W = N * N, H = N
var img = [UInt8](repeating: 255, count: W * H * 4)
for b in 0..<N { for g in 0..<N { for r in 0..<N { let i = ((b * W) + g * N + r) * 4; img[i] = UInt8(r * 5); img[i + 1] = UInt8(g * 5); img[i + 2] = UInt8(b * 5) } } }
let src = eng.makeImage(img, width: W, height: H)!, out = eng.makeImage([], width: W, height: H, writable: true)!
var worst = 0, failed = 0
for c in meta {
    let i = c["i"] as! Int
    let lut33 = [UInt8](try! Data(contentsOf: dir.appendingPathComponent("bake33-\(i).bin")))
    let tex = eng.makeLut3D(lut33, size: 33)!
    guard eng.apply(image: src, lut: tex, size: 33, dither: false, into: out) else { print("✗ 執行失敗"); exit(1) }
    let got = eng.read(out)
    var mx = 0
    for p in 0..<(W * H) {
        let r = Double(img[p * 4]), g = Double(img[p * 4 + 1]), b = Double(img[p * 4 + 2])
        let fr = r / 255 * 32, fg = g / 255 * 32, fb = b / 255 * 32
        let r0 = min(32, Int(fr)), g0 = min(32, Int(fg)), b0 = min(32, Int(fb)), r1 = min(32, r0 + 1), g1 = min(32, g0 + 1), b1 = min(32, b0 + 1)
        let dr = fr - Double(r0), dg = fg - Double(g0), db = fb - Double(b0)
        for ch in 0..<3 {
            var v = 0.0
            for k in 0..<8 {
                let ri = k & 1 != 0 ? r1 : r0, gi = k & 2 != 0 ? g1 : g0, bi = k & 4 != 0 ? b1 : b0
                let w = (k & 1 != 0 ? dr : 1 - dr) * (k & 2 != 0 ? dg : 1 - dg) * (k & 4 != 0 ? db : 1 - db)
                v += Double(lut33[((bi * 33 + gi) * 33 + ri) * 4 + ch]) * w
            }
            mx = max(mx, abs(Int(got[p * 4 + ch]) - Int(v.rounded())))
        }
    }
    worst = max(worst, mx)
    if mx > 1 { failed += 1; print("✗ \(c["name"]!)：最大差 \(mx)") }
}
print(failed == 0 ? "Metal 套色彩表：\(meta.count) 組都在 1 階以內（最大差 \(worst)），裝置 \(eng.device!.name)" : "✗ \(failed) 組超過 1 階")
exit(failed == 0 ? 0 : 1)
