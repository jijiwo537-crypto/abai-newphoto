//
//  ABAILineArt.swift
//  ABAI — 點陣文字的線稿模型，用手機的顯示卡直接算（12/25）
//
//  以前在網頁的 CPU（單執行緒 WebAssembly）算，iPhone 13 Pro 第一張要等 8 秒左右；
//  同一個模型（Informative Drawings，MIT License）改由系統的 Metal Performance Shaders Graph 算。
//  權重直接讀 App 裡原本那個 line-art.onnx（記憶體對映，不多佔安裝空間），位置寫在下面的表，
//  單元測試（tests/line-art-weights.test.mjs）會對照檔案內容，換模型時表沒改到就會失敗。
//

import Accelerate
import Foundation
import Metal
import MetalPerformanceShadersGraph

final class ABAILineArt {
    static let shared = ABAILineArt()
    static let fileSize = 17_193_338
    /// 權重在檔案裡的位置：[輸出層數, 輸入層數, 邊長, 權重起點, 偏移量起點]
    static let layers: [String: [Int]] = [
        "model0.1": [64, 3, 7, 28051, 65708],
        "model1.0": [128, 64, 3, 66000, 360938],
        "model1.3": [256, 128, 3, 361487, 1541161],
        "model2.0.conv_block.1": [256, 256, 3, 1542237, 3901572],
        "model2.0.conv_block.5": [256, 256, 3, 3902648, 6261983],
        "model2.1.conv_block.1": [256, 256, 3, 6263059, 8622394],
        "model2.1.conv_block.5": [256, 256, 3, 8623470, 10982805],
        "model2.2.conv_block.1": [256, 256, 3, 10983881, 13343216],
        "model2.2.conv_block.5": [256, 256, 3, 13344292, 15703627],
        "model3.0": [256, 128, 3, 15704688, 16884362],   // 放大層：檔案裡是 [輸入, 輸出]
        "model3.3": [128, 64, 3, 16884910, 17179847],
        "model4.1": [1, 64, 7, 17180136, 17192703],
    ]
    enum Failure: Error { case noModel, noGpu, size, run }

    /// 一次只算一張
    private let queue = DispatchQueue(label: "abai.lineart", qos: .userInitiated)
    private struct Kit { let q: MTLCommandQueue, graph: MPSGraph, input: MPSGraphTensor, output: MPSGraphTensor, w: Int, h: Int }
    private var kit: Kit?, turn = 0   // 只在 queue 上碰

    /// 照片（RGBA 8 位元）→ 線稿（灰階 8 位元，同樣大小）。寬高都要是 4 的倍數
    func run(model: URL, rgba: Data, width w: Int, height h: Int, done: @escaping (Result<Data, Error>) -> Void) {
        queue.async {
            autoreleasepool {
                do { done(.success(try self.draw(model: model, rgba: rgba, w: w, h: h))) } catch { done(.failure(error)) }
            }
            /* 編好的圖留著會連中間結果的 400 多 MB 一起佔住（12/25 實機）。同一張照片只算一次，留著也用不到：閒 0.8 秒就放掉，換照片重編只多 0.2 秒 */
            self.turn += 1; let mine = self.turn
            self.queue.asyncAfter(deadline: .now() + 0.8) { if self.turn == mine { autoreleasepool { self.kit = nil } } }
        }
    }
    /// 離開工具：放掉權重和顯示卡記憶體
    func release() { queue.async { self.kit = nil } }

    private func draw(model: URL, rgba: Data, w: Int, h: Int) throws -> Data {
        guard w >= 32, h >= 32, w % 4 == 0, h % 4 == 0, w * h <= 1_400_000, rgba.count == w * h * 4 else { throw Failure.size }
        if kit == nil || kit!.w != w || kit!.h != h { kit = nil; kit = try build(model: model, w: w, h: h) }
        let k = kit!
        guard let src = rgba.withUnsafeBytes({ k.q.device.makeBuffer(bytes: $0.baseAddress!, length: rgba.count, options: .storageModeShared) }),
              let dst = k.q.device.makeBuffer(length: w * h, options: .storageModeShared) else { throw Failure.noGpu }
        let shapeIn = [1, h, w, 4].map { NSNumber(value: $0) }, shapeOut = [1, 1, h, w].map { NSNumber(value: $0) }
        /* 編譯設成最低一級：不去試「分給神經引擎」，換一種照片大小時準備時間少很多，算出來一樣 */
        let how = MPSGraphExecutionDescriptor(), make = MPSGraphCompilationDescriptor()
        make.optimizationLevel = .level0; how.compilationDescriptor = make
        let cb = MPSCommandBuffer(from: k.q)
        MPSSetHeapCacheDuration(cb, 0)   // 中間結果（約 400 MB）算完馬上還給系統，不留著等下一次
        k.graph.encode(to: cb, feeds: [k.input: MPSGraphTensorData(src, shape: shapeIn, dataType: .uInt8)], targetOperations: nil,
                       resultsDictionary: [k.output: MPSGraphTensorData(dst, shape: shapeOut, dataType: .uInt8)], executionDescriptor: how)
        cb.commit(); cb.waitUntilCompleted()
        guard cb.error == nil else { kit = nil; throw cb.error ?? Failure.run }
        return Data(bytes: dst.contents(), count: w * h)
    }

    private func build(model: URL, w: Int, h: Int) throws -> Kit {
        guard let file = try? Data(contentsOf: model, options: .mappedIfSafe), file.count == Self.fileSize else { throw Failure.noModel }
        guard let device = MTLCreateSystemDefaultDevice(), let q = device.makeCommandQueue() else { throw Failure.noGpu }
        let g = MPSGraph(), half = MPSDataType.float16
        /* 權重換成 16 位元浮點（檔案裡是 32 位元） */
        func values(_ at: Int, _ n: Int, _ shape: [Int]) -> MPSGraphTensor {
            var from = [Float32](repeating: 0, count: n), out = Data(count: n * 2)
            _ = from.withUnsafeMutableBytes { file.copyBytes(to: $0, from: at..<at + n * 4) }
            from.withUnsafeMutableBytes { f in out.withUnsafeMutableBytes { t in
                var src = vImage_Buffer(data: f.baseAddress, height: 1, width: vImagePixelCount(n), rowBytes: n * 4), dst = vImage_Buffer(data: t.baseAddress, height: 1, width: vImagePixelCount(n), rowBytes: n * 2)
                vImageConvert_PlanarFtoPlanar16F(&src, &dst, 0)
            } }
            return g.constant(out, shape: shape.map { NSNumber(value: $0) }, dataType: half)
        }
        func desc(stride: Int, pad: Int) -> MPSGraphConvolution2DOpDescriptor {
            MPSGraphConvolution2DOpDescriptor(strideInX: stride, strideInY: stride, dilationRateInX: 1, dilationRateInY: 1, groups: 1,
                paddingLeft: pad, paddingRight: pad, paddingTop: pad, paddingBottom: pad, paddingStyle: .explicit, dataLayout: .NCHW, weightsLayout: .OIHW)!
        }
        func conv(_ x: MPSGraphTensor, _ name: String, stride: Int = 1, pad: Int = 0) -> MPSGraphTensor {
            let l = Self.layers[name]!
            let y = g.convolution2D(x, weights: values(l[3], l[0] * l[1] * l[2] * l[2], [l[0], l[1], l[2], l[2]]), descriptor: desc(stride: stride, pad: pad), name: name)
            return g.addition(y, values(l[4], l[0], [1, l[0], 1, 1]), name: nil)
        }
        func up(_ x: MPSGraphTensor, _ name: String, _ oh: Int, _ ow: Int) -> MPSGraphTensor {
            let l = Self.layers[name]!
            let y = g.convolutionTranspose2D(x, weights: values(l[3], l[0] * l[1] * l[2] * l[2], [l[0], l[1], l[2], l[2]]),
                                             outputShape: [1, l[1], oh, ow].map { NSNumber(value: $0) }, descriptor: desc(stride: 2, pad: 1), name: name)
            return g.addition(y, values(l[4], l[1], [1, l[1], 1, 1]), name: nil)
        }
        /* 每一層各自減平均、除以標準差。平均要用 32 位元加總：幾十萬個 16 位元數字加起來會不準 */
        func norm(_ x: MPSGraphTensor) -> MPSGraphTensor {
            let f = g.cast(x, to: .float32, name: nil), axes: [NSNumber] = [2, 3]
            let mean = g.mean(of: f, axes: axes, name: nil), d = g.subtraction(f, mean, name: nil)
            let v = g.mean(of: g.square(with: d, name: nil), axes: axes, name: nil)
            let r = g.squareRoot(with: g.addition(v, g.constant(1e-5, dataType: .float32), name: nil), name: nil)
            return g.cast(g.division(d, r, name: nil), to: half, name: nil)
        }
        func relu(_ x: MPSGraphTensor) -> MPSGraphTensor { g.reLU(with: x, name: nil) }
        func mirror(_ x: MPSGraphTensor, _ n: Int) -> MPSGraphTensor {
            let p: [NSNumber] = [0, 0, NSNumber(value: n), NSNumber(value: n)]
            return g.padTensor(x, with: .reflect, leftPadding: p, rightPadding: p, constantValue: 0, name: nil)
        }
        let input = g.placeholder(shape: [1, h, w, 4].map { NSNumber(value: $0) }, dataType: .uInt8, name: "rgba")
        let rgb = g.sliceTensor(input, dimension: 3, start: 0, length: 3, name: nil)
        var x = g.multiplication(g.cast(rgb, to: half, name: nil), g.constant(1.0 / 255, dataType: half), name: nil)
        x = g.transposeTensor(g.transposeTensor(x, dimension: 2, withDimension: 3, name: nil), dimension: 1, withDimension: 2, name: nil)
        x = relu(norm(conv(mirror(x, 3), "model0.1")))
        x = relu(norm(conv(x, "model1.0", stride: 2, pad: 1)))
        x = relu(norm(conv(x, "model1.3", stride: 2, pad: 1)))
        for i in 0..<3 {
            let y = relu(norm(conv(mirror(x, 1), "model2.\(i).conv_block.1")))
            x = g.addition(x, norm(conv(mirror(y, 1), "model2.\(i).conv_block.5")), name: nil)
        }
        x = relu(norm(up(x, "model3.0", h / 2, w / 2)))
        x = relu(norm(up(x, "model3.3", h, w)))
        x = g.sigmoid(with: conv(mirror(x, 3), "model4.1"), name: nil)
        /* 跟網頁把 0～1 寫進像素時一樣：乘 255、四捨五入（剛好一半取偶數） */
        let y = g.rint(with: g.multiplication(g.cast(x, to: .float32, name: nil), g.constant(255, dataType: .float32), name: nil), name: nil)
        return Kit(q: q, graph: g, input: input, output: g.cast(y, to: .uInt8, name: "line"), w: w, h: h)
    }
}
