/* 讀網頁存好的底圖、參數、答案，用 App 裡同一個 ABAIMixEngine 畫一次再逐點比。順便量一格要多久 */
import Foundation
import Metal
import CoreGraphics
let dir = CommandLine.arguments[1], o = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: dir + "/mix.json"))) as! [String: Any]
let W = o["W"] as! Int, H = o["H"] as! Int, engine = ABAIMixEngine.shared!
func bytes(_ k: Any?) -> [UInt8] { [UInt8](Data(base64Encoded: k as! String)!) }
func pre(_ a: [UInt8]) -> [UInt8] { var b = a; for i in stride(from: 0, to: a.count, by: 4) { let t = Int(a[i + 3]); b[i] = UInt8((Int(a[i + 2]) * t + 127) / 255); b[i + 1] = UInt8((Int(a[i + 1]) * t + 127) / 255); b[i + 2] = UInt8((Int(a[i]) * t + 127) / 255) }; return b }
let back = engine.texture(pre(bytes(o["back"])), w: W, h: H, row: W * 4, chain: false)!, photo = engine.texture(pre(bytes(o["photo"])), w: W, h: H, row: W * 4, chain: false)!
let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: W, height: H, mipmapped: false); d.usage = [.renderTarget, .shaderRead]; d.storageMode = .shared
let canvas = engine.device.makeTexture(descriptor: d)!, all = ABAIMixEngine.quad(CGRect(x: 0, y: 0, width: W, height: H))
var failed = 0
for j in o["jobs"] as! [[String: Any]] {
    var items: [ABAIMixEngine.Item] = [.image(back, all, blend: 0, mask: nil)]
    for i in j["items"] as! [[String: Any]] {
        if let b = i["blend"] as? String { items.append(.image(photo, all, blend: ABAIMixEngine.blends.firstIndex(of: b)!, mask: nil)); continue }
        let n = { (k: String) in (i[k] as! NSNumber).doubleValue }
        items.append(.glass(ABAIMixEngine.Glass((i["glass"] as! [NSNumber]).map { $0.doubleValue })!, .init(cx: n("cx"), cy: n("cy"), w: n("w"), h: n("h"), rot: n("rot"))))
    }
    var gpu = 0.0
    for _ in 0..<6 { let cb = engine.queue.makeCommandBuffer()!; precondition(engine.draw(items, into: canvas, cb)); cb.commit(); cb.waitUntilCompleted(); gpu = (cb.gpuEndTime - cb.gpuStartTime) * 1000 }
    var got = [UInt8](repeating: 0, count: W * H * 4); canvas.getBytes(&got, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0)
    let want = pre(bytes(j["want"])); var sum = 0, far = 0, most = 0, changed = 0, at = ""; let b0 = pre(bytes(o["back"]))
    for p in 0..<W * H { let i = p * 4; let v = max(abs(Int(got[i]) - Int(want[i])), abs(Int(got[i + 1]) - Int(want[i + 1])), abs(Int(got[i + 2]) - Int(want[i + 2])))
        if b0[i] != want[i] || b0[i + 1] != want[i + 1] || b0[i + 2] != want[i + 2] { changed += 1 }; sum += v; if v > 12 { far += 1; if at.isEmpty { at = "\(p % W),\(p / W)" } }; most = max(most, v) }
    /* 成塊的不同（6×6 裡過半）才看得出來；只有外形邊緣那一排平滑程度不同的不算 */
    var blocks = 0; for y in stride(from: 0, to: H - 5, by: 6) { for x in stride(from: 0, to: W - 5, by: 6) { var n = 0; for j in 0..<6 { for k in 0..<6 { let i = ((y + j) * W + x + k) * 4; if max(abs(Int(got[i]) - Int(want[i])), abs(Int(got[i + 1]) - Int(want[i + 1])), abs(Int(got[i + 2]) - Int(want[i + 2]))) > 12 { n += 1 } } }; if n > 18 { blocks += 1 } } }
    let mean = Double(sum) / Double(max(1, changed)), bad = Double(far) / Double(max(1, changed)) * 100, ok = changed > 500 && mean < 1 && bad < 1.5 && blocks == 0; if !ok { failed += 1 }
    print("\(ok ? "✓" : "✗") \(j["name"]!)：平均差 \(String(format: "%.2f", mean))、明顯不同 \(String(format: "%.2f", bad))%（成塊 \(blocks)、最多 \(most)\(at.isEmpty ? "" : " 在 " + at)）、顯示卡 \(String(format: "%.2f", gpu)) 毫秒")
    if CommandLine.arguments.count > 2 { try! Data(got).write(to: URL(fileURLWithPath: dir + "/got-\(j["name"]!).raw")); try! Data(want).write(to: URL(fileURLWithPath: dir + "/want-\(j["name"]!).raw")) }
}
/* 真的作品拆出來的每一層 */
for f in try! FileManager.default.contentsOfDirectory(atPath: dir).filter({ $0.hasPrefix("scene-") }).sorted() {
    autoreleasepool {
        let j = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: dir + "/" + f))) as! [String: Any]
        let title = j["name"] as! String; if let e = j["error"] { failed += 1; print("✗ \(title)：\(e)"); return }
        let W = j["W"] as! Int, H = j["H"] as! Int, nums = { (a: Any?) in (a as! [NSNumber]).map { $0.doubleValue } }
        func tex(_ o: [String: Any]) -> MTLTexture { let w = o["w"] as! Int, h = o["h"] as! Int; return engine.texture(pre(bytes(o["raw"])), w: w, h: h, row: w * 4, chain: false)! }
        let items = (j["items"] as! [[String: Any]]).map { o -> ABAIMixEngine.Item in
            if o["glass"] != nil { let p = nums(o["pose"]); return .glass(ABAIMixEngine.Glass(nums(o["glass"]))!, .init(cx: p[0], cy: p[1], w: p[2], h: p[3], rot: p[4])) }
            let r = nums(o["at"]); return .image(tex(o), ABAIMixEngine.quad(CGRect(x: r[0], y: r[1], width: r[2], height: r[3])), blend: ABAIMixEngine.blends.firstIndex(of: o["blend"] as? String ?? "normal")!, mask: (o["mask"] as? [String: Any]).map(tex))
        }
        let e = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: W, height: H, mipmapped: false); e.usage = [.renderTarget, .shaderRead]; e.storageMode = .shared
        let t = engine.device.makeTexture(descriptor: e)!, cb = engine.queue.makeCommandBuffer()!; precondition(engine.draw(items, into: t, cb)); cb.commit(); cb.waitUntilCompleted()
        var got = [UInt8](repeating: 0, count: W * H * 4); t.getBytes(&got, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0)
        let want = pre(bytes(j["want"])); var far = 0, sum = 0, blocks = 0, at = ""; let off = { (i: Int) in max(abs(Int(got[i]) - Int(want[i])), abs(Int(got[i + 1]) - Int(want[i + 1])), abs(Int(got[i + 2]) - Int(want[i + 2]))) }
        for p in 0..<W * H { let v = off(p * 4); sum += v; if v > 12 { far += 1 } }
        for y in stride(from: 0, to: H - 5, by: 6) { for x in stride(from: 0, to: W - 5, by: 6) { var n = 0; for b in 0..<6 { for a in 0..<6 where off(((y + b) * W + x + a) * 4) > 12 { n += 1 } }; if n > 18 { blocks += 1; if at.isEmpty { at = " 在 \(x),\(y)" } } } }
        let ok = blocks == 0 && Double(far) / Double(W * H) < 0.005; if !ok { failed += 1 }
        print("\(ok ? "✓" : "✗") 作品 \(title)：平均差 \(String(format: "%.3f", Double(sum) / Double(W * H)))、明顯不同 \(String(format: "%.3f", Double(far) / Double(W * H) * 100))%（成塊 \(blocks)\(at)）、\(W)×\(H)、\(items.count) 層")
        if CommandLine.arguments.count > 2, !ok { try! Data(got).write(to: URL(fileURLWithPath: dir + "/bad-got-\(W)x\(H)-\(title).raw")); try! Data(want).write(to: URL(fileURLWithPath: dir + "/bad-want-\(W)x\(H)-\(title).raw")) }
    }
}
/* 手機實際大小（整個預覽加四周）連續畫：不能超過 120 格的一格（8.3 毫秒） */
do {
    let w = 1560, h = 1900, e = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: false); e.usage = [.renderTarget, .shaderRead]; e.storageMode = .private
    let big = engine.device.makeTexture(descriptor: e)!, full = ABAIMixEngine.quad(CGRect(x: 0, y: 0, width: w, height: h)), g = { (p: [Double]) in ABAIMixEngine.Glass(p)! }
    let frost = g([2, 0, 1, 15, 20, 1, 0.06, 0, 1]), thin = g([2, 0, 1, 15, 20, 1, 0.012, 0, 1]), tiles = g([0, 0, 1, 15, 20, 1, 0, 0, 1]), brick = g([1, 0, 1, 15, 20, 1, 0, 0, 1]), at = { (k: Double, i: Int) in ABAIMixEngine.Pose(cx: 780 + sin(Double(i) * 0.1) * 90, cy: 950, w: 1170 * k, h: 1300 * k, rot: Double(i % 40)) }
    for (name, make) in [("只有底圖", { (_: Int) in [ABAIMixEngine.Item]() }), ("負片滿版", { i in [.glass(g([3, 0, 1, 15, 20, 1, 0, 0, 1]), at(1, i))] }), ("毛玻璃滿版", { (i: Int) in [ABAIMixEngine.Item.glass(frost, at(1, i))] }), ("很淡的毛玻璃滿版", { i in [.glass(thin, at(1, i))] }), ("馬賽克滿版", { i in [.glass(tiles, at(1, i))] }), ("混合＋毛玻璃＋馬賽克＋玻璃磚", { i in [.image(photo, full, blend: 8, mask: nil), .glass(frost, at(0.6, i)), .glass(tiles, at(0.5, i + 9)), .glass(brick, at(0.5, i + 20))] })] as [(String, (Int) -> [ABAIMixEngine.Item])] {
        /* 連續送、不逐張等：顯示卡才會跑在真正用的時脈；取總時間除以張數 */
        var cpu = 0.0, first = 0.0, last = 0.0; let gate = DispatchSemaphore(value: 3), lock = NSLock()
        for i in 0..<480 { gate.wait(); let cb = engine.queue.makeCommandBuffer()!, t = CFAbsoluteTimeGetCurrent(); precondition(engine.draw([.image(back, full, blend: 0, mask: nil)] + make(i), into: big, cb)); cpu += CFAbsoluteTimeGetCurrent() - t
            cb.addCompletedHandler { b in lock.lock(); if i == 240 { first = b.gpuStartTime }; if i == 479 { last = b.gpuEndTime }; lock.unlock(); gate.signal() }; cb.commit(); if i == 479 { cb.waitUntilCompleted() } }
        lock.lock(); let gpu = (last - first) / 2; lock.unlock()
        let ms = gpu / 120 * 1000; print("\(ms < 6 ? "✓" : "△") 速度 \(name)：顯示卡 \(String(format: "%.2f", ms)) 毫秒、處理器 \(String(format: "%.2f", cpu / 480 * 1000)) 毫秒")
    }
}
print(failed == 0 ? "原生合成跟網頁一致" : "✗ \(failed) 項不同"); exit(failed == 0 ? 0 : 1)
