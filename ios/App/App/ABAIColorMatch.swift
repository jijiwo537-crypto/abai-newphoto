//
//  ABAIColorMatch.swift
//  ABAI — 「專業」仿色的模型，用手機的顯示卡直接算（12/26）
//
//  以前在網頁的 CPU（單執行緒 WebAssembly）算，iPhone 13 Pro 要等 36 秒以上，這段時間強度滑桿是鎖住的；
//  同一個模型（CAP-VSTNet，MIT License）改由系統的 Metal Performance Shaders Graph 算。
//  步驟跟 utils/capvst.worker.ts 一模一樣：
//    1. 原圖、參考圖各往前跑一次，變成 32 個通道的特徵
//    2. 把原圖特徵的平均與共變異數換成參考圖的（Cholesky 分解，全程 64 位元浮點，跟網頁同一個算式）
//    3. 往回跑一次。網路是可逆的，往回用的是同一份權重，所以只讀 fwd.onnx 一個檔（記憶體對映）
//  全程 32 位元浮點，不為了快改成 16 位元：可逆網路來回 60 層一直加減，誤差會累積。
//  算失敗、被取消都丟錯誤，網頁那邊改用原本的背景執行緒。
//

import Accelerate
import Foundation
import Metal
import MetalPerformanceShadersGraph

final class ABAIColorMatch {
    static let shared = ABAIColorMatch()
    enum Failure: Error { case noModel, noGpu, size, run, cancelled }
    struct Picture { let rgba: Data, w: Int, h: Int }

    private let queue = DispatchQueue(label: "abai.colormatch", qos: .userInitiated)
    private let lock = NSLock()
    private var asked = 0   // 最新一次要求的號碼（鎖住才碰）：比它舊的算到一半就停
    private func next() -> Int { lock.lock(); defer { lock.unlock() }; asked += 1; return asked }
    private func alive(_ n: Int) -> Bool { lock.lock(); defer { lock.unlock() }; return asked == n }

    /// 原圖、參考圖（RGBA 8 位元，寬高都是 4 的倍數）→ 仿色後的原圖（32 位元浮點，先整張紅、再整張綠、再整張藍，0～1）。新的一次會取代還沒算完的上一次
    func run(model: URL, content: Picture, style: Picture, done: @escaping (Result<Data, Error>) -> Void) {
        let me = next()
        queue.async { autoreleasepool { do { done(.success(try self.match(model, content, style, me))) } catch { done(.failure(error)) } } }
    }
    /// 不要了：下一個步驟之前就停
    func cancel() { _ = next() }

    private func match(_ url: URL, _ c: Picture, _ s: Picture, _ me: Int) throws -> Data {
        for p in [c, s] { guard p.w >= 16, p.h >= 16, p.w % 4 == 0, p.h % 4 == 0, p.w * p.h <= 400_000, p.rgba.count == p.w * p.h * 4 else { throw Failure.size } }
        guard alive(me) else { throw Failure.cancelled }
        guard let device = MTLCreateSystemDefaultDevice(), let q = device.makeCommandQueue() else { throw Failure.noGpu }
        let net = try Net(url)
        /* 三次各自用完就放：同時佔著的只有一次的中間結果 */
        func pass(_ make: () throws -> MTLBuffer) throws -> MTLBuffer {
            guard alive(me) else { throw Failure.cancelled }
            return try autoreleasepool { try make() }
        }
        let zc = try pass { try net.forward(q, c) }, zs = try pass { try net.forward(q, s) }
        guard alive(me) else { throw Failure.cancelled }
        try Self.recolor(zc, c.w * c.h, zs, s.w * s.h)
        let y = try pass { try net.backward(q, zc, c.w, c.h) }
        return Data(bytes: y.contents(), count: c.w * c.h * 12)
    }

    // MARK: 特徵的統計換成參考圖的（cWCT）

    private static let C = 32
    /// zc 直接改成換好的特徵。算式、順序跟 capvst.worker 的 cwct 相同：T ＝ Ls · Lc⁻¹，out ＝ T (c − μc) ＋ μs
    private static func recolor(_ zc: MTLBuffer, _ nc: Int, _ zs: MTLBuffer, _ ns: Int) throws {
        /// 減掉平均的特徵（64 位元）、平均、共變異數
        func stat(_ z: MTLBuffer, _ n: Int) -> (x: [Double], m: [Double], S: [Double]) {
            let f = z.contents().assumingMemoryBound(to: Float.self), len = vDSP_Length(n)
            var x = [Double](repeating: 0, count: C * n), m = [Double](repeating: 0, count: C), S = [Double](repeating: 0, count: C * C)
            vDSP_vspdp(f, 1, &x, 1, vDSP_Length(C * n))
            x.withUnsafeMutableBufferPointer { b in
                let p = b.baseAddress!
                for i in 0..<C { var t = 0.0; vDSP_meanvD(p + i * n, 1, &t, len); m[i] = t; var k = -t; vDSP_vsaddD(p + i * n, 1, &k, p + i * n, 1, len) }
                for i in 0..<C { for j in i..<C { var t = 0.0; vDSP_dotprD(p + i * n, 1, p + j * n, 1, &t, len); t /= Double(max(1, n - 1)); S[i * C + j] = t; S[j * C + i] = t } }
            }
            return (x, m, S)
        }
        func chol(_ S: [Double]) throws -> [Double] {
            var e = 0.0
            while e < 1 {
                var L = [Double](repeating: 0, count: C * C), ok = true
                rows: for i in 0..<C { for j in 0...i {
                    var t = S[i * C + j] + (i == j ? e : 0)
                    for k in 0..<j { t -= L[i * C + k] * L[j * C + k] }
                    if i == j { guard t > 0 else { ok = false; break rows }; L[i * C + i] = t.squareRoot() } else { L[i * C + j] = t / L[j * C + j] }
                } }
                if ok { return L }
                e += 2e-5
            }
            throw Failure.run   // 數字壞了（不是有限值）：不要無窮迴圈
        }
        let b = try { () -> (m: [Double], L: [Double]) in let t = stat(zs, ns); return (t.m, try chol(t.S)) }()
        let a = stat(zc, nc), Lc = try chol(a.S)
        var inv = [Double](repeating: 0, count: C * C), T = inv
        for col in 0..<C { for i in col..<C { var t = i == col ? 1.0 : 0; for k in col..<i { t -= Lc[i * C + k] * inv[k * C + col] }; inv[i * C + col] = t / Lc[i * C + i] } }
        for i in 0..<C { for j in 0..<C { var t = 0.0; for k in 0..<C { t += b.L[i * C + k] * inv[k * C + j] }; T[i * C + j] = t } }
        let out = zc.contents().assumingMemoryBound(to: Float.self), len = vDSP_Length(nc)
        var row = [Double](repeating: 0, count: nc)
        a.x.withUnsafeBufferPointer { v in
            for i in 0..<C {
                var m = b.m[i]; vDSP_vfillD(&m, &row, 1, len)
                for j in 0...i { var k = T[i * C + j]; vDSP_vsmaD(v.baseAddress! + j * nc, 1, &k, row, 1, &row, 1, len) }
                vDSP_vdpsp(row, 1, out + i * nc, 1, len)
            }
        }
    }

    // MARK: 網路

    private final class Net {
        private let file: Data, at: [String: (dims: [Int], half: Bool, from: Int, bytes: Int)]
        /// 權重的位置直接從檔案的目錄讀（ONNX＝protobuf），名稱、尺寸、大小不合就丟錯誤
        init(_ url: URL) throws {
            guard let d = try? Data(contentsOf: url, options: .mappedIfSafe) else { throw Failure.noModel }
            file = d
            var table: [String: (dims: [Int], half: Bool, from: Int, bytes: Int)] = [:]
            /// 走過 [p, end) 的每一欄：號碼、數值（或起點）、長度
            func walk(_ from: Int, _ end: Int, _ f: (Int, Int, Int) throws -> Void) throws {
                var p = from
                func num() throws -> Int { var r: UInt64 = 0, s: UInt64 = 0; while true { guard p < end, s < 64 else { throw Failure.noModel }; let c = d[d.startIndex + p]; p += 1; r |= UInt64(c & 127) << s; if c < 128 { return Int(truncatingIfNeeded: r) }; s += 7 } }
                while p < end {
                    let k = try num()
                    switch k & 7 {
                    case 0: try f(k >> 3, try num(), -1)
                    case 2: let n = try num(); guard n >= 0, n <= end - p else { throw Failure.noModel }; try f(k >> 3, p, n); p += n
                    case 5: p += 4
                    case 1: p += 8
                    default: throw Failure.noModel
                    }
                }
            }
            try walk(0, d.count) { no, g, n in
                guard no == 7, n >= 0 else { return }
                try walk(g, g + n) { no, t, n in
                    guard no == 5, n >= 0 else { return }
                    var dims: [Int] = [], kind = 0, name = "", from = 0, bytes = -1
                    try walk(t, t + n) { no, v, n in
                        switch no {
                        case 1: if n < 0 { dims.append(v) } else { try walk1(v, v + n) { dims.append($0) } }
                        case 2: kind = v
                        case 8: name = String(decoding: d[(d.startIndex + v)..<(d.startIndex + v + n)], as: UTF8.self)
                        case 9: from = v; bytes = n
                        default: break
                        }
                    }
                    let half = kind == 10
                    guard kind == 1 || half, bytes == dims.reduce(1, *) * (half ? 2 : 4) else { return }
                    table[name.hasSuffix("_fp16") ? String(name.dropLast(5)) : name] = (dims, half, from, bytes)
                }
            }
            /// 一串緊接著的數字（packed）
            func walk1(_ from: Int, _ end: Int, _ f: (Int) -> Void) throws {
                var p = from
                while p < end { var r: UInt64 = 0, s: UInt64 = 0; while true { guard p < end, s < 64 else { throw Failure.noModel }; let c = d[d.startIndex + p]; p += 1; r |= UInt64(c & 127) << s; if c < 128 { break }; s += 7 }; f(Int(truncatingIfNeeded: r)) }
            }
            at = table
        }
        /// 一個權重（一律變成 32 位元浮點）
        private func values(_ g: MPSGraph, _ name: String, _ want: [Int], _ shape: [Int]) throws -> MPSGraphTensor {
            guard let t = at[name], t.dims == want else { throw Failure.noModel }
            let n = want.reduce(1, *), raw = file.subdata(in: (file.startIndex + t.from)..<(file.startIndex + t.from + t.bytes))
            var out = raw
            if t.half {
                out = Data(count: n * 4)
                raw.withUnsafeBytes { f in out.withUnsafeMutableBytes { o in
                    var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: f.baseAddress!), height: 1, width: vImagePixelCount(n), rowBytes: n * 2), dst = vImage_Buffer(data: o.baseAddress!, height: 1, width: vImagePixelCount(n), rowBytes: n * 4)
                    vImageConvert_Planar16FtoPlanarF(&src, &dst, 0)
                } }
            }
            return g.constant(out, shape: shape.map { NSNumber(value: $0) }, dataType: .float32)
        }
        /// 3×3 卷積（邊緣用鏡射補一格）＋偏移量
        private func conv(_ g: MPSGraph, _ x: MPSGraphTensor, _ name: String, _ i: Int, _ o: Int, stride: Int = 1) throws -> MPSGraphTensor {
            let p: [NSNumber] = [0, 0, 1, 1]
            let m = g.padTensor(x, with: .reflect, leftPadding: p, rightPadding: p, constantValue: 0, name: nil)
            let d = MPSGraphConvolution2DOpDescriptor(strideInX: stride, strideInY: stride, dilationRateInX: 1, dilationRateInY: 1, groups: 1, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0, paddingStyle: .explicit, dataLayout: .NCHW, weightsLayout: .OIHW)!
            return g.addition(g.convolution2D(m, weights: try values(g, name + ".weight", [o, i, 3, 3], [o, i, 3, 3]), descriptor: d, name: name), try values(g, name + ".bias", [o], [1, o, 1, 1]), name: nil)
        }
        /// 一個殘差塊：三層卷積，中間兩個 ReLU
        private func block(_ g: MPSGraph, _ x: MPSGraphTensor, _ name: String, _ i: Int, _ mid: Int, _ o: Int, stride: Int = 1) throws -> MPSGraphTensor {
            var y = g.reLU(with: try conv(g, x, name + ".conv.1", i, mid, stride: stride), name: nil)
            y = g.reLU(with: try conv(g, y, name + ".conv.4", mid, mid), name: nil)
            return try conv(g, y, name + ".conv.7", mid, o)
        }
        /// 每 2×2 格收成一格、通道變 4 倍（squeeze），和反過來
        private func squeeze(_ g: MPSGraph, _ x: MPSGraphTensor) -> MPSGraphTensor { g.space(toDepth2DTensor: x, widthAxis: 3, heightAxis: 2, depthAxis: 1, blockSize: 2, usePixelShuffleOrder: false, name: nil) }
        private func spread(_ g: MPSGraph, _ x: MPSGraphTensor) -> MPSGraphTensor { g.depth(toSpace2DTensor: x, widthAxis: 3, heightAxis: 2, depthAxis: 1, blockSize: 2, usePixelShuffleOrder: false, name: nil) }
        /// 第 i 塊：輸入通道、中間通道、輸出通道
        private static func width(_ i: Int) -> (Int, Int, Int) { i < 10 ? (16, 4, 16) : i == 10 ? (16, 16, 64) : i < 20 ? (64, 16, 64) : i == 20 ? (64, 64, 256) : (256, 64, 256) }

        private func encode(_ q: MTLCommandQueue, _ g: MPSGraph, _ from: MPSGraphTensor, _ src: MPSGraphTensorData, _ to: MPSGraphTensor, _ shape: [Int]) throws -> MTLBuffer {
            guard let dst = q.device.makeBuffer(length: shape.reduce(4, *), options: .storageModeShared) else { throw Failure.noGpu }
            let how = MPSGraphExecutionDescriptor(), make = MPSGraphCompilationDescriptor()
            make.optimizationLevel = .level0; how.compilationDescriptor = make   // 每次尺寸都可能不同：不花時間試神經引擎
            let cb = MPSCommandBuffer(from: q)
            MPSSetHeapCacheDuration(cb, 0)   // 中間結果算完馬上還給系統
            g.encode(to: cb, feeds: [from: src], targetOperations: nil, resultsDictionary: [to: MPSGraphTensorData(dst, shape: shape.map { NSNumber(value: $0) }, dataType: .float32)], executionDescriptor: how)
            cb.commit(); cb.waitUntilCompleted()
            guard cb.error == nil else { throw cb.error ?? Failure.run }
            return dst
        }
        /// 照片 → 32 個通道的特徵
        func forward(_ q: MTLCommandQueue, _ p: Picture) throws -> MTLBuffer {
            let g = MPSGraph(), shape = [1, p.h, p.w, 4].map { NSNumber(value: $0) }
            guard let src = p.rgba.withUnsafeBytes({ q.device.makeBuffer(bytes: $0.baseAddress!, length: p.rgba.count, options: .storageModeShared) }) else { throw Failure.noGpu }
            let input = g.placeholder(shape: shape, dataType: .uInt8, name: "rgba")
            var x = g.division(g.cast(g.sliceTensor(input, dimension: 3, start: 0, length: 3, name: nil), to: .float32, name: nil), g.constant(255, dataType: .float32), name: nil)
            x = g.transposeTensor(g.transposeTensor(x, dimension: 2, withDimension: 3, name: nil), dimension: 1, withDimension: 2, name: nil)
            /* 前半 16 個通道＝紅綠藍＋13 個零，後半 16 個通道全是零 */
            var a = g.padTensor(x, with: .constant, leftPadding: [0, 0, 0, 0], rightPadding: [0, 13, 0, 0], constantValue: 0, name: nil)
            var b = g.constant(0, shape: [1, 16, p.h, p.w].map { NSNumber(value: $0) }, dataType: .float32)
            for i in 0..<30 {
                let (n, mid, o) = Self.width(i), half = n != o, y = try block(g, b, "m.stack.\(i)", n, mid, o, stride: half ? 2 : 1)
                if half { a = squeeze(g, a); b = squeeze(g, b) }
                (a, b) = (b, g.addition(y, a, name: nil))
            }
            a = g.addition(try block(g, b, "m.channel_reduction.block_list.0", 256, 64, 256), a, name: nil)
            b = g.addition(try block(g, a, "m.channel_reduction.block_list.1", 256, 64, 256), b, name: nil)
            let z = spread(g, spread(g, g.concatTensor(a, with: b, dimension: 1, name: nil)))
            return try encode(q, g, input, MPSGraphTensorData(src, shape: shape, dataType: .uInt8), z, [1, C, p.h, p.w])
        }
        /// 特徵 → 照片（0～1）
        func backward(_ q: MTLCommandQueue, _ z: MTLBuffer, _ w: Int, _ h: Int) throws -> MTLBuffer {
            let g = MPSGraph(), shape = [1, C, h, w].map { NSNumber(value: $0) }
            let input = g.placeholder(shape: shape, dataType: .float32, name: "z"), x = squeeze(g, squeeze(g, input))
            var a = g.sliceTensor(x, dimension: 1, start: 0, length: 256, name: nil), b = g.sliceTensor(x, dimension: 1, start: 256, length: 256, name: nil)
            b = g.subtraction(b, try block(g, a, "m.channel_reduction.block_list.1", 256, 64, 256), name: nil)
            a = g.subtraction(a, try block(g, b, "m.channel_reduction.block_list.0", 256, 64, 256), name: nil)
            for i in (0..<30).reversed() {
                let (n, mid, o) = Self.width(i), half = n != o
                if half { a = spread(g, a) }
                var y = g.subtraction(b, try block(g, a, "m.stack.\(i)", n, mid, o, stride: half ? 2 : 1), name: nil)
                if half { y = spread(g, y) }
                (a, b) = (y, a)
            }
            let y = g.clamp(g.sliceTensor(a, dimension: 1, start: 0, length: 3, name: nil), min: g.constant(0, dataType: .float32), max: g.constant(1, dataType: .float32), name: nil)
            return try encode(q, g, input, MPSGraphTensorData(z, shape: shape, dataType: .float32), y, [1, 3, h, w])
        }
    }
}
