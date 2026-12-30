import CoreGraphics
import Foundation
import ImageIO
// 用法：swiftc -O detail.swift -o /tmp/detail && /tmp/detail <作品資料夾>/photo-*.png（蓋掉那幾張）→ 再用 DRAG=1 跑 run.sh。
// 平滑的測試照片看不出「一套特效整張清晰度就變」，要用這種（12/25：修之前強度 1 差 1.44 級、修之後 0.14）。
// 細節多的合成大圖：大塊顏色＋不同粗細的紋理＋硬邊
let W = 4000, H = 3000
func h(_ x: Int, _ y: Int, _ s: Int) -> Double { var n = UInt64(bitPattern: Int64(x &* 374761393 &+ y &* 668265263 &+ s &* 1274126177)); n = (n ^ (n >> 13)) &* 1274126177; n ^= n >> 16; return Double(n & 0xffff) / 65535 }
func noise(_ x: Int, _ y: Int, _ c: Double, _ s: Int) -> Double { let u = Double(x) / c, v = Double(y) / c, i = Int(u), j = Int(v), f = u - Double(i), g = v - Double(j); return (h(i, j, s) * (1 - f) + h(i + 1, j, s) * f) * (1 - g) + (h(i, j + 1, s) * (1 - f) + h(i + 1, j + 1, s) * f) * g }
for (q, p) in CommandLine.arguments.dropFirst().enumerated() {
  var px = [UInt8](repeating: 255, count: W * H * 4)
  px.withUnsafeMutableBufferPointer { b in let base = b.baseAddress!; DispatchQueue.concurrentPerform(iterations: H) { y in for x in 0..<W {
    let t = noise(x, y, 60, q + 9) * 0.4 + noise(x, y, 14, q + 19) * 0.35 + noise(x, y, 5, q + 29) * 0.25, d = (t > 0.5 ? 0.16 : -0.16) + (noise(x, y, 2.5, q + 39) - 0.5) * 0.18
    for c in 0..<3 { base[(y * W + x) * 4 + c] = UInt8(max(0, min(255, (0.22 + 0.55 * noise(x, y, 700, q * 3 + c) + d) * 255))) } } } }
  let g = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  let o = CGImageDestinationCreateWithURL(URL(fileURLWithPath: p) as CFURL, "public.png" as CFString, 1, nil)!; CGImageDestinationAddImage(o, g.makeImage()!, nil); CGImageDestinationFinalize(o) }
