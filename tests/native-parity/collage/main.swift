import Foundation
import Metal

/// 照片區繪製（ABAICollageRenderer）vs 網頁 paintPhotoRegion（Chromium 2D 畫布）。
/// 關卡：ΔE2000 99% < 1、平均 < 0.3、ΔE>2 的像素 ≤ 0.2%（格子邊界的取樣差異）。沒有 Metal 時「略過」並以 2 結束。
let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tests/native-parity/collage/out")
let r = ABAICollageRenderer.shared
guard r.ready, let device = r.device else { print(r.device == nil ? "⏭ 略過：沒有 Metal" : "✗ \(r.setupError ?? "")"); exit(r.device == nil ? 2 : 1) }
let meta = try JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("cases.json"))) as! [String: Any]
func tex(_ w: Int, _ h: Int, _ data: [UInt8]) -> MTLTexture {
    let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
    td.usage = [.shaderRead, .shaderWrite]; td.storageMode = .shared
    let t = device.makeTexture(descriptor: td)!
    data.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) }
    return t
}
let photoTex: [MTLTexture] = (meta["photos"] as! [[Int]]).enumerated().map { k, wh in tex(wh[0], wh[1], [UInt8](try! Data(contentsOf: dir.appendingPathComponent("photo-\(k).bin")))) }
var failed = 0
for c in meta["cases"] as! [[String: Any]] {
    let i = c["i"] as! Int, cv = c["canvas"] as! [Int], rect = (c["rect"] as! [NSNumber]).map { $0.doubleValue }
    let rj = c["region"] as! [String: Any]
    let pj = rj["photos"] as! [[String: Any]]
    var region = ABAICollageLayout.Region(photos: pj.map { .init(src: $0["src"] as! String, width: ($0["width"] as! NSNumber).doubleValue, height: ($0["height"] as! NSNumber).doubleValue, zoom: ($0["zoom"] as? NSNumber)?.doubleValue, offsetX: ($0["offsetX"] as? NSNumber)?.doubleValue, offsetY: ($0["offsetY"] as? NSNumber)?.doubleValue) })
    region.templateIndex = rj["templateIndex"] as? Int; region.arrangement = rj["arrangement"] as? String ?? "grid"
    let photos: [MTLTexture?] = region.photos.map { $0.src.isEmpty ? nil : photoTex[Int($0.src.dropFirst())!] }
    let W = cv[0], H = cv[1]
    var black = [UInt8](repeating: 0, count: W * H * 4); for k in stride(from: 3, to: black.count, by: 4) { black[k] = 255 }
    let dst = tex(W, H, black)
    guard r.paint(region, photos: photos, into: dst, x: rect[0], y: rect[1], w: rect[2], h: rect[3]) else { print("✗ \(i)：執行失敗"); failed += 1; continue }
    var a = [UInt8](repeating: 0, count: W * H * 4)
    a.withUnsafeMutableBytes { dst.getBytes($0.baseAddress!, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0) }
    let g = [UInt8](try Data(contentsOf: dir.appendingPathComponent("c-\(i).bin")))
    var e = [Double](); var big = 0, wi = 0, wv = 0.0
    for p in 0..<(W * H) {
        let v = de2000(lab(Double(a[p * 4]), Double(a[p * 4 + 1]), Double(a[p * 4 + 2])), lab(Double(g[p * 4]), Double(g[p * 4 + 1]), Double(g[p * 4 + 2])))
        e.append(v); if v > 2 { big += 1 }; if v > wv { wv = v; wi = p }
    }
    e.sort()
    let mean = e.reduce(0, +) / Double(e.count), p99 = e[e.count * 99 / 100]
    let ok = p99 < 1 && mean < 0.3 && big <= W * H / 500
    if !ok { failed += 1 }
    print(String(format: "%@ 照片區 %d（%d 張、版面 %d、%d×%d）：ΔE 平均 %.3f、99%% %.3f、最大 %.2f、>2 的 %d 個", ok ? "✓" : "✗", i, region.photos.count, region.templateIndex ?? -1, W, H, mean, p99, wv, big)
          + (big > 0 ? "（最差在 (\(wi % W),\(wi / W))：原生 \(a[wi * 4]),\(a[wi * 4 + 1]),\(a[wi * 4 + 2]) 網頁 \(g[wi * 4]),\(g[wi * 4 + 1]),\(g[wi * 4 + 2])）" : ""))
}
print(failed == 0 ? "照片區：全部在門檻內" : "✗ \(failed) 組超過門檻")
exit(failed == 0 ? 0 : 1)
