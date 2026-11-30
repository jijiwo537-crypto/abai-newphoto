import Foundation
import Metal

/// 特效（ABAIFx，從網頁 FX_DEFS 轉譯）vs 網頁 applyGlEffects 的結果（Chromium、auditReference）。
/// 8 位元中間貼圖（正式設定，跟網頁同精度）是關卡：ΔE2000 99% < 1、平均 < 0.3、ΔE>2 的像素 ≤ 0.1%；16 位元浮點的數字照列參考。
/// 沒有 Metal 時印「略過」、以 2 結束。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/fx/out")
let fx = ABAIFx.shared
guard fx.ready, let device = fx.device else { print(fx.device == nil ? "⏭ 略過：沒有 Metal" : "✗ \(fx.setupError ?? "初始化失敗")"); exit(fx.device == nil ? 2 : 1) }
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [String: Any]
let W = meta["w"] as! Int, H = meta["h"] as! Int
let img = [UInt8](try Data(contentsOf: dir.appendingPathComponent("img.bin")))
let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: W, height: H, mipmapped: false)
td.usage = .shaderRead; td.storageMode = .shared
let src = device.makeTexture(descriptor: td)!
img.withUnsafeBytes { src.replace(region: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: W * 4) }
let queue = device.makeCommandQueue()!
if let at = meta["atlas"] as? [Int] { fx.lowfiAtlas = fx.makeAtlas([UInt8](try Data(contentsOf: dir.appendingPathComponent("lowfi-atlas.bin"))), at[0], at[1]) }
func readBack(_ t: MTLTexture) -> [UInt8] {
    let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: t.pixelFormat, width: W, height: H, mipmapped: false)
    d.storageMode = .shared; d.usage = .shaderRead
    let s = device.makeTexture(descriptor: d)!, cb = queue.makeCommandBuffer()!, bl = cb.makeBlitCommandEncoder()!
    bl.copy(from: t, to: s); bl.endEncoding(); cb.commit(); cb.waitUntilCompleted()
    if t.pixelFormat == .rgba8Unorm {
        var o = [UInt8](repeating: 0, count: W * H * 4)
        o.withUnsafeMutableBytes { s.getBytes($0.baseAddress!, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0) }
        return o
    }
    var hf = [Float16](repeating: 0, count: W * H * 4)
    hf.withUnsafeMutableBytes { s.getBytes($0.baseAddress!, bytesPerRow: W * 8, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0) }
    return hf.map { UInt8(max(0, min(255, (Float($0) * 255).rounded()))) }
}
var worstNote = "", bigCount = 0
func stats(_ a: [UInt8], _ b: [UInt8]) -> (Double, Double, Double) {
    var e = [Double](); e.reserveCapacity(W * H)
    var big = 0, wi = 0, wv = 0.0
    for p in 0..<(W * H) {
        let v = de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(b[p * 4]), Double(b[p * 4 + 1]), Double(b[p * 4 + 2])))
        e.append(v); if v > 2 { big += 1 }; if v > wv { wv = v; wi = p }
    }
    bigCount = big
    worstNote = big == 0 ? "" : "（ΔE>2 的像素 \(big) 個；最差在 (\(wi % W),\(wi / W))：原生 \(a[wi * 4]),\(a[wi * 4 + 1]),\(a[wi * 4 + 2]) 網頁 \(b[wi * 4]),\(b[wi * 4 + 1]),\(b[wi * 4 + 2])）"
    e.sort(); return (e.reduce(0, +) / Double(e.count), e[e.count * 99 / 100], e.last!)
}
var failed = 0
for c in meta["cases"] as! [[String: Any]] {
    let i = c["i"] as! Int, name = c["name"] as! String
    let params = (c["params"] as! [String: Any]).mapValues { ($0 as! NSNumber).doubleValue }
    let gold = [UInt8](try Data(contentsOf: dir.appendingPathComponent("fx-\(i).bin")))
    guard let r8 = fx.apply(params, src: src, sourceRGBA: img, format: .rgba8Unorm), let r16 = fx.apply(params, src: src, sourceRGBA: img, format: .rgba16Float) else {
        print("✗ \(name)：執行失敗"); failed += 1; continue
    }
    let (m16, p16, x16) = stats(readBack(r16), gold)
    let (m8, p8, x8) = stats(readBack(r8), gold), note8 = worstNote, big8 = bigCount
    // 關卡：99% < 1、平均 < 0.3，而且 ΔE > 2 的像素不能超過 0.1%。
    // 那 0.1% 只留給顆粒雜訊（低保真）：雜湊取 fract 剛好落在 0／1 交界時，兩種 GPU 最後一位的差異會讓那一格的雜訊
    // 從 −0.5 翻成 +0.5（實測 7.68 萬個像素裡 63～67 個，只在綠色那一組雜湊）。標準答案是 Chromium 的軟體 GPU；
    // iPhone 上網頁 WebGL 的底層就是 Metal，實機比對才是最後的關卡
    let bigOK = big8 <= W * H / 1000
    let ok = p8 < 1 && m8 < 0.3 && bigOK
    if !ok { failed += 1 }
    print(String(format: "%@ %@：8 位元 ΔE 平均 %.3f、99%% %.3f、最大 %.2f｜16 位元 平均 %.3f、99%% %.3f、最大 %.2f", ok ? "✓" : "✗", name, m8, p8, x8, m16, p16, x16) + note8)
}
print(failed == 0 ? "特效：全部在門檻內" : "✗ \(failed) 組超過門檻")
exit(failed == 0 ? 0 : 1)
