import Foundation
import Metal

/// 光學效果（ABAIOptics）vs 網頁 HalationLayer 的 GPU 路線（Chromium）。雜訊圖樣用網頁那一次的。
/// 關卡：ΔE2000 99% < 1、平均 < 0.3、ΔE>2 的像素 ≤ 0.1%。沒有 Metal 時印「略過」、以 2 結束。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/optics/out")
let op = ABAIOptics.shared
guard op.ready, let device = op.device else { print(op.device == nil ? "⏭ 略過：沒有 Metal" : "✗ \(op.setupError ?? "初始化失敗")"); exit(op.device == nil ? 2 : 1) }
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [String: Any]
let W = meta["w"] as! Int, H = meta["h"] as! Int
let img = [UInt8](try Data(contentsOf: dir.appendingPathComponent("img.bin")))
let src = op.makeShared(img, W, H)!
op.noiseOverride = op.makeShared([UInt8](try Data(contentsOf: dir.appendingPathComponent("noise.bin"))), 512, 512)
let queue = device.makeCommandQueue()!
func readBack(_ t: MTLTexture) -> [UInt8] {
    let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: W, height: H, mipmapped: false)
    d.storageMode = .shared; d.usage = .shaderRead
    let s = device.makeTexture(descriptor: d)!, cb = queue.makeCommandBuffer()!, bl = cb.makeBlitCommandEncoder()!
    bl.copy(from: t, to: s); bl.endEncoding(); cb.commit(); cb.waitUntilCompleted()
    var o = [UInt8](repeating: 0, count: W * H * 4)
    o.withUnsafeMutableBytes { s.getBytes($0.baseAddress!, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0) }
    return o
}
var failed = 0
for c in meta["cases"] as! [[String: Any]] {
    let i = c["i"] as! Int, name = c["name"] as! String
    let params = (c["params"] as! [String: Any]).mapValues { ($0 as! NSNumber).doubleValue }
    let gold = [UInt8](try Data(contentsOf: dir.appendingPathComponent("o-\(i).bin")))
    guard let r = op.apply(params, src: src) else { print("✗ \(name)：執行失敗"); failed += 1; continue }
    let a = readBack(r)
    var e = [Double](); var big = 0, wi = 0, wv = 0.0
    for p in 0..<(W * H) {
        let v = de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(gold[p * 4]), Double(gold[p * 4 + 1]), Double(gold[p * 4 + 2])))
        e.append(v); if v > 2 { big += 1 }; if v > wv { wv = v; wi = p }
    }
    e.sort()
    let mean = e.reduce(0, +) / Double(e.count), p99 = e[e.count * 99 / 100]
    let ok = p99 < 1 && mean < 0.3 && big <= W * H / 1000
    if !ok { failed += 1 }
    let note = big == 0 ? "" : "（ΔE>2 的像素 \(big) 個；最差在 (\(wi % W),\(wi / W))：原生 \(a[wi * 4]),\(a[wi * 4 + 1]),\(a[wi * 4 + 2]) 網頁 \(gold[wi * 4]),\(gold[wi * 4 + 1]),\(gold[wi * 4 + 2])）"
    print(String(format: "%@ %@：ΔE 平均 %.3f、99%% %.3f、最大 %.2f", ok ? "✓" : "✗", name, mean, p99, wv) + note)
}
print(failed == 0 ? "光學效果：全部在門檻內" : "✗ \(failed) 組超過門檻")
exit(failed == 0 ? 0 : 1)
