import Foundation
import JavaScriptCore
import Metal

/// 畫布與貼圖都是由上到下的 sRGB 預乘 RGBA8。
final class ABAIGLHost {
    static func install(in ctx: JSContext, host: ABAICanvasHost) {
        guard let renderer = ABAIGLHost() else { return }
        let warp: @convention(block) (String, Int32, Int32, JSValue) -> Bool = { [weak host] effect, sourceID, targetID, args in
            guard let source = host?.canvas(Int(sourceID)), let target = host?.canvas(Int(targetID)),
                  let numbers = args.toArray() as? [NSNumber] else { return false }
            return renderer.render(effect, source: source, target: target, values: numbers.map { $0.floatValue })
        }
        let batch: @convention(block) (Int32, JSValue) -> Bool = { [weak host] targetID, args in
            guard let host, let target = host.canvas(Int(targetID)),
                  let rows = args.toArray() as? [[NSNumber]], rows.count <= 128 else { return false }
            var jobs: [Draw] = []
            for row in rows {
                guard row.count == 13, let source = host.canvas(Int(row[0].int32Value)),
                      let draw = Draw.wave(source, values: row.dropFirst(3).map { $0.floatValue },
                                           x: Int(row[1].int32Value), y: Int(row[2].int32Value)) else { return false }
                jobs.append(draw)
            }
            return renderer.render(jobs, target: target)
        }
        renderer.installSeam(in: ctx, host: host)
        BackdropMetal.install(in: ctx, host: host, device: renderer.device, queue: renderer.queue)
        ctx.setObject(batch, forKeyedSubscript: "__ncWaveBatch" as NSString)
        ctx.setObject(warp, forKeyedSubscript: "__ncWarp" as NSString)
    }

    private let device: MTLDevice
    private let queue: MTLCommandQueue
    private let selected: MTLRenderPipelineState
    private let wave: MTLRenderPipelineState
    private var input: MTLTexture?
    private var output: MTLTexture?

    private init?() {
        let options = MTLCompileOptions()
        if #available(iOS 18, macOS 15, *) { options.mathMode = .safe }
        else { options.fastMathEnabled = false }
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
              let library = try? device.makeLibrary(source: Self.shaders, options: options) else { return nil }
        let desc = MTLRenderPipelineDescriptor()
        desc.vertexFunction = library.makeFunction(name: "warpVertex")
        desc.fragmentFunction = library.makeFunction(name: "selectedWarp")
        desc.colorAttachments[0].pixelFormat = .rgba8Unorm
        guard let selected = try? device.makeRenderPipelineState(descriptor: desc) else { return nil }
        desc.fragmentFunction = library.makeFunction(name: "waveWarp")
        let color = desc.colorAttachments[0]!
        color.isBlendingEnabled = true
        color.sourceRGBBlendFactor = .one
        color.destinationRGBBlendFactor = .oneMinusSourceAlpha
        color.sourceAlphaBlendFactor = .one
        color.destinationAlphaBlendFactor = .oneMinusSourceAlpha
        guard let wave = try? device.makeRenderPipelineState(descriptor: desc) else { return nil }
        self.wave = wave
        self.device = device
        self.queue = queue
        self.selected = selected
    }

    private func texture(_ previous: MTLTexture?, width: Int, height: Int, usage: MTLTextureUsage) -> MTLTexture? {
        if let previous, previous.width == width, previous.height == height { return previous }
        let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: false)
        desc.storageMode = .shared
        desc.usage = usage
        return device.makeTexture(descriptor: desc)
    }

    private struct Draw {
        let source: ABAICanvas2D
        let values: [Float]
        let x: Int, y: Int, width: Int, height: Int
        let wave: Bool

        static func wave(_ source: ABAICanvas2D, values: [Float], x: Int, y: Int) -> Draw? {
            guard values.count == 10, values.allSatisfy({ $0.isFinite }),
                  (1...16384).contains(values[2]), (1...16384).contains(values[3]),
                  (0...8191).contains(values[4]) else { return nil }
            return Draw(source: source, values: values, x: x, y: y,
                        width: Int(values[2]), height: Int(values[3] + 2 * values[4]), wave: true)
        }
    }

    private func render(_ effect: String, source: ABAICanvas2D, target: ABAICanvas2D, values: [Float]) -> Bool {
        switch effect {
        case "selected":
            guard values.count == 6, values.allSatisfy({ $0.isFinite }), values[0] > 0, values[5] > 0,
                  source.width == target.width, source.height == target.height else { return false }
            let draw = Draw(source: source, values: values, x: 0, y: 0, width: target.width, height: target.height, wave: false)
            return render([draw], target: target)
        case "wave":
            guard let draw = Draw.wave(source, values: values, x: 0, y: 0),
                  draw.width == target.width, draw.height == target.height else { return false }
            return render([draw], target: target)
        default:
            return false
        }
    }

    private func render(_ jobs: [Draw], target: ABAICanvas2D) -> Bool {
        let dw = target.width, dh = target.height
        guard !jobs.isEmpty, min(dw, dh) > 0, max(dw, dh) <= 16384 else { return false }
        var pixels = dw * dh
        var sources: [ObjectIdentifier: MTLTexture] = [:]
        if jobs.count > 1 { input = nil }
        for job in jobs {
            let source = job.source, sw = source.width, sh = source.height
            guard min(sw, sh) > 0, max(sw, sh) <= 16384, job.x >= 0, job.y >= 0,
                  job.x + job.width <= dw, job.y + job.height <= dh else { return false }
            let id = ObjectIdentifier(source)
            if sources[id] != nil { continue }
            pixels += sw * sh
            guard pixels <= 24_000_000,
                  let tex = texture(input, width: sw, height: sh, usage: .shaderRead) else { return false }
            if jobs.count == 1 { input = tex }
            source.ctx.flush()
            tex.replace(region: MTLRegionMake2D(0, 0, sw, sh), mipmapLevel: 0, withBytes: source.data, bytesPerRow: sw * 4)
            sources[id] = tex
        }
        output = texture(output, width: dw, height: dh, usage: .renderTarget)
        guard let output, let command = queue.makeCommandBuffer() else { return false }

        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = output
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 0)
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = command.makeRenderCommandEncoder(descriptor: pass) else { return false }
        for job in jobs {
            encoder.setViewport(MTLViewport(originX: Double(job.x), originY: Double(job.y),
                                            width: Double(job.width), height: Double(job.height), znear: 0, zfar: 1))
            encoder.setScissorRect(MTLScissorRect(x: job.x, y: job.y, width: job.width, height: job.height))
            encoder.setRenderPipelineState(job.wave ? wave : selected)
            encoder.setFragmentTexture(sources[ObjectIdentifier(job.source)], index: 0)
            let uniforms = job.values + [Float(job.x), Float(job.y)]
            uniforms.withUnsafeBufferPointer { args in
                if let base = args.baseAddress { encoder.setFragmentBytes(base, length: args.count * MemoryLayout<Float>.stride, index: 0) }
            }
            encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        }
        encoder.endEncoding()
        command.commit()
        command.waitUntilCompleted()
        guard command.status == .completed else { return false }

        target.ctx.flush()
        output.getBytes(target.data, bytesPerRow: dw * 4, from: MTLRegionMake2D(0, 0, dw, dh), mipmapLevel: 0)
        return true
    }

    private var seamPipeline: MTLRenderPipelineState?
    private var seamSources: [Int: MTLTexture] = [:]

    private func installSeam(in context: JSContext, host: ABAICanvasHost) {
        let render: @convention(block) (Int32, JSValue, JSValue) -> Bool = { [weak host] targetID, rows, view in
            guard let host, let target = host.canvas(Int(targetID)), let rows = rows.toArray() as? [[NSNumber]],
                  let view = view.toArray() as? [NSNumber] else { return false }
            return self.renderSeam(rows, view: view.map { $0.floatValue }, target: target, host: host)
        }
        context.setObject(render, forKeyedSubscript: "__ncSeam" as NSString)
    }

    private func renderSeam(_ rows: [[NSNumber]], view: [Float], target: ABAICanvas2D, host: ABAICanvasHost) -> Bool {
        let w = target.width, h = target.height
        guard (1...4096).contains(w), (1...4096).contains(h), w * h <= 4_194_304,
              (2...9).contains(rows.count), rows.allSatisfy({ $0.count == 13 }),
              view.count == 6, view.allSatisfy({ $0.isFinite }), view[2...5].allSatisfy({ $0 > 0 }) else { return false }

        var uniforms = view + [Float(rows.count)]
        var sources: [(Int, ABAICanvas2D)] = []
        var sourcePixels = 0
        var seen = Set<Int>()
        for row in rows {
            let id = row[0].intValue
            guard let canvas = host.canvas(id), (1...16384).contains(canvas.width), (1...16384).contains(canvas.height) else { return false }
            let data = row.dropFirst().map { $0.floatValue }
            guard data.allSatisfy({ $0.isFinite }), data[2] > 0, data[3] > 0, data[10] > 0, data[11] > 0 else { return false }
            if seen.insert(id).inserted { sourcePixels += canvas.width * canvas.height }
            guard sourcePixels <= 16_000_000 else { return false }
            sources.append((id, canvas))
            uniforms.append(contentsOf: data)
        }
        seamSources = seamSources.filter { seen.contains($0.key) }
        let missing = sources.filter { seamSources[$0.0] == nil }
        if !missing.isEmpty {
            guard let upload = queue.makeCommandBuffer(), let blit = upload.makeBlitCommandEncoder() else { return false }
            var pending: [Int: MTLTexture] = [:]
            for (id, canvas) in missing where pending[id] == nil {
                let sw = canvas.width, sh = canvas.height
                let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm,
                    width: sw, height: sh, mipmapped: true)
                descriptor.storageMode = .shared
                descriptor.usage = .shaderRead
                guard let tex = device.makeTexture(descriptor: descriptor) else { blit.endEncoding(); return false }
                canvas.ctx.flush()
                tex.replace(region: MTLRegionMake2D(0, 0, sw, sh), mipmapLevel: 0, withBytes: canvas.data, bytesPerRow: sw * 4)
                if tex.mipmapLevelCount > 1 { blit.generateMipmaps(for: tex) }
                pending[id] = tex
            }
            blit.endEncoding()
            upload.commit()
            upload.waitUntilCompleted()
            guard upload.status == .completed else { return false }
            seamSources.merge(pending) { current, _ in current }
        }
        if seamPipeline == nil,
           let library = try? device.makeLibrary(source: Self.seamShader, options: nil) {
            let descriptor = MTLRenderPipelineDescriptor()
            descriptor.vertexFunction = library.makeFunction(name: "seamVertex")
            descriptor.fragmentFunction = library.makeFunction(name: "seamFragment")
            descriptor.colorAttachments[0].pixelFormat = .rgba8Unorm
            seamPipeline = try? device.makeRenderPipelineState(descriptor: descriptor)
        }
        output = texture(output, width: w, height: h, usage: .renderTarget)
        guard let seamPipeline, let output, let command = queue.makeCommandBuffer() else { return false }
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = output
        pass.colorAttachments[0].loadAction = .dontCare
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = command.makeRenderCommandEncoder(descriptor: pass) else { return false }
        encoder.setRenderPipelineState(seamPipeline)
        for index in 0..<9 {
            encoder.setFragmentTexture(seamSources[sources[min(index, sources.count - 1)].0], index: index)
        }
        uniforms.withUnsafeBufferPointer { args in
            if let base = args.baseAddress { encoder.setFragmentBytes(base, length: args.count * MemoryLayout<Float>.stride, index: 0) }
        }
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
        command.commit()
        command.waitUntilCompleted()
        guard command.status == .completed else { return false }
        target.ctx.flush()
        output.getBytes(target.data, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
        return true
    }

    private static let seamShader = """
    #include <metal_stdlib>
    using namespace metal;

    vertex float4 seamVertex(uint id [[vertex_id]]) {
        return float4(float2((id << 1) & 2, id & 2) * 2.0f - 1.0f, 0, 1);
    }

    fragment float4 seamFragment(float4 pos [[position]], array<texture2d<float>, 9> photos [[texture(0)]],
                                 constant float *u [[buffer(0)]]) {
        constexpr sampler linearClamp(coord::normalized, address::clamp_to_edge, filter::linear, mip_filter::linear);
        float2 p = clamp(float2(u[0], u[1]) + pos.xy * float2(u[2], u[3]),
                         float2(.00001f), float2(u[4], u[5]) - .00001f);
        float3 total = 0;
        float coverage = 0;
        for (uint index = 0; index < uint(u[6]); ++index) {
            constant float *row = u + 7 + index * 12;
            const float2 lo = float2(row[0], row[1]);
            const float2 hi = lo + float2(row[2], row[3]);
            if (any(p < lo) || any(p > hi)) continue;
            float weight = 1;
            if (row[4] > 0) weight *= smoothstep(lo.x, lo.x + 2 * row[4], p.x);
            if (row[5] > 0) weight *= smoothstep(lo.y, lo.y + 2 * row[5], p.y);
            if (row[6] > 0) weight *= 1 - smoothstep(hi.x - 2 * row[6], hi.x, p.x);
            if (row[7] > 0) weight *= 1 - smoothstep(hi.y - 2 * row[7], hi.y, p.y);
            const float2 scale = float2(row[10], row[11]);
            const float2 uv = (p - float2(row[8], row[9])) / scale + .5f;
            const gradient2d footprint(float2(u[2] / scale.x, 0), float2(0, u[3] / scale.y));
            const float4 pixel = photos[index].sample(linearClamp, uv, footprint);
            total += weight * (pixel.rgb + (18.0f / 255.0f) * (1 - pixel.a));
            coverage += weight;
        }
        return float4(total / max(coverage, .000001f), 1);
    }
    """

    private static let shaders = """
    #include <metal_stdlib>
    using namespace metal;

    vertex float4 warpVertex(uint id [[vertex_id]]) {
        float2 p = float2((id << 1) & 2, id & 2);
        return float4(p * 2.0f - 1.0f, 0, 1);
    }

    fragment float4 selectedWarp(float4 p [[position]], texture2d<float> tex [[texture(0)]],
                                 constant float *u [[buffer(0)]]) {
        constexpr sampler linearClamp(coord::normalized, address::clamp_to_edge, filter::linear);
        float2 size = float2(tex.get_width(), tex.get_height());
        float localY = u[4] + p.y / u[5];
        float shift = sin(localY / u[0] * 4.0f - u[2]) * u[1] * mix(1.0f, cos(localY / u[0] * 2.0f), u[3]);
        float x = p.x - shift * u[5];
        if (x < 0.0f || x > size.x) return float4(0);
        return tex.sample(linearClamp, float2(x, p.y) / size);
    }
    fragment float4 waveWarp(float4 p [[position]], texture2d<float> tex [[texture(0)]],
                             constant float *u [[buffer(0)]]) {
        constexpr sampler linearClamp(coord::normalized, address::clamp_to_edge, filter::linear);
        float2 xy = p.xy - float2(u[10], u[11]);
        if (xy.x > u[8]) return float4(0);
        float dy = u[5] * sin(6.283185307179586f * (xy.x * u[6] + u[7]));
        float2 s = float2(xy.x, xy.y - u[4] - dy);
        float2 region = float2(u[2], u[3]);
        if (s.y < 0.0f || s.y > region.y || s.x < 0.0f || s.x > region.x) return float4(0);
        float2 sp = clamp(s, float2(0.5f), region - 0.5f) + float2(u[0], u[1]);
        return tex.sample(linearClamp, sp / float2(tex.get_width(), tex.get_height())) * u[9];
    }
    """
}

/// 多道遮罩保留在同一個指令緩衝，只有最後一張會讀回原生畫布。
private final class BackdropMetal {
    private let device: MTLDevice
    private let queue: MTLCommandQueue
    private let stages: [String: MTLComputePipelineState]
    private var reusable: [TextureKey: MTLTexture] = [:]

    init?(device: MTLDevice, queue: MTLCommandQueue, options: MTLCompileOptions) {
        guard let library = try? device.makeLibrary(source: Self.shaders, options: options) else { return nil }
        var stages: [String: MTLComputePipelineState] = [:]
        for name in ["alphaConvert", "gaussian", "cellAverage", "material", "placePhoto", "featherMask"] {
            guard let function = library.makeFunction(name: name),
                  let stage = try? device.makeComputePipelineState(function: function) else { return nil }
            stages[name] = stage
        }
        self.device = device
        self.queue = queue
        self.stages = stages
    }

    static func install(in ctx: JSContext, host: ABAICanvasHost, device: MTLDevice, queue: MTLCommandQueue) {
        var engine: BackdropMetal?
        var attempted = false
        let render: @convention(block) (Int32, Int32, Bool, JSValue, JSValue, Int32, Int32) -> Bool = {
            [weak host] sourceID, targetID, batch, layers, photos, limitW, limitH in
            guard let host, let source = host.canvas(Int(sourceID)), let target = host.canvas(Int(targetID)),
                  let rows = layers.toArray() as? [[NSNumber]], !rows.isEmpty, rows.count <= 128,
                  let photoRows = photos.toArray() as? [[NSNumber]], photoRows.count <= 20 else { return false }
            var inputs: [(ABAICanvas2D, [Float])] = []
            for row in photoRows {
                guard row.count == 13, let photo = host.canvas(Int(row[0].int32Value)) else { return false }
                inputs.append((photo, row.dropFirst().map { $0.floatValue }))
            }
            if !attempted {
                attempted = true
                let options = MTLCompileOptions()
                if #available(iOS 18, macOS 15, *) { options.mathMode = .safe }
                else { options.fastMathEnabled = false }
                engine = BackdropMetal(device: device, queue: queue, options: options)
            }
            return engine?.render(source, target, batch, rows.map { $0.map { $0.floatValue } }, inputs,
                               Int(limitW), Int(limitH)) ?? false
        }
        ctx.setObject(render, forKeyedSubscript: "__ncBackdropMasks" as NSString)
    }

    private func render(_ source: ABAICanvas2D, _ target: ABAICanvas2D, _ batch: Bool, _ layers: [[Float]],
                        _ photos: [(ABAICanvas2D, [Float])], _ limitW: Int, _ limitH: Int) -> Bool {
        let w = source.width, h = source.height
        guard !batch || (w == target.width && h == target.height),
              batch || (layers.count == 1 && photos.isEmpty),
              (1...target.width).contains(limitW), (1...target.height).contains(limitH),
              let command = queue.makeCommandBuffer() else { return false }

        var oldTextures = reusable
        reusable.removeAll()
        var allocatedPixels = 0
        var scratch: [TextureKey: MTLTexture] = [:]
        var residentPhotos: [ObjectIdentifier: MTLTexture] = [:]
        func texture(_ width: Int, _ height: Int, slot: Int, mipmapped: Bool = false) -> MTLTexture? {
            guard (1...16384).contains(width), (1...16384).contains(height) else { return nil }
            let key = TextureKey(slot: slot, width: width, height: height)
            if slot >= 0, let existing = scratch[key] { return existing }
            allocatedPixels += width * height * (mipmapped ? 2 : 1)
            guard allocatedPixels <= 24_000_000 else { return nil }
            if let previous = oldTextures.removeValue(forKey: key) {
                scratch[key] = previous
                return previous
            }
            let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: mipmapped)
            desc.storageMode = slot < 0 || slot < 3 ? .shared : .private
            desc.usage = [.shaderRead, .shaderWrite]
            guard let result = device.makeTexture(descriptor: desc) else { return nil }
            if slot >= 0 { scratch[key] = result }
            return result
        }

        func upload(_ canvas: ABAICanvas2D, into image: MTLTexture) {
            canvas.ctx.flush()
            image.replace(region: MTLRegionMake2D(0, 0, canvas.width, canvas.height), mipmapLevel: 0,
                          withBytes: canvas.data, bytesPerRow: canvas.width * 4)
        }

        func pass(_ name: String, _ input: [MTLTexture], _ output: MTLTexture, _ values: [Float]) -> Bool {
            guard let stage = stages[name], let encoder = command.makeComputeCommandEncoder() else { return false }
            encoder.setComputePipelineState(stage)
            for (i, image) in input.enumerated() { encoder.setTexture(image, index: i) }
            encoder.setTexture(output, index: input.count)
            values.withUnsafeBytes { bytes in
                if let p = bytes.baseAddress { encoder.setBytes(p, length: bytes.count, index: 0) }
            }
            let tx = stage.threadExecutionWidth
            let ty = min(8, stage.maxTotalThreadsPerThreadgroup / tx)
            encoder.dispatchThreads(MTLSize(width: output.width, height: output.height, depth: 1),
                                    threadsPerThreadgroup: MTLSize(width: tx, height: ty, depth: 1))
            encoder.endEncoding()
            return true
        }

        guard let base = texture(w, h, slot: 0) else { return false }
        var input = base
        var parity = 0
        func next() -> MTLTexture? {
            parity = 1 - parity
            return texture(w, h, slot: 1 + parity)
        }
        if photos.isEmpty {
            upload(source, into: base)
        } else {
            for (canvas, params) in photos {
                guard params.allSatisfy({ $0.isFinite }), params[2] > 0, params[3] > 0,
                      let output = next() else { return false }
                let id = ObjectIdentifier(canvas)
                let first = residentPhotos.isEmpty
                let photo: MTLTexture
                if let existing = residentPhotos[id] { photo = existing }
                else {
                    guard let image = texture(canvas.width, canvas.height, slot: -1, mipmapped: true),
                          let blit = command.makeBlitCommandEncoder() else { return false }
                    upload(canvas, into: image)
                    blit.generateMipmaps(for: image)
                    blit.endEncoding()
                    residentPhotos[id] = image
                    photo = image
                }
                guard pass("placePhoto", [input, photo], output, params + [first ? 1 : 0]) else { return false }
                input = output
            }
        }

        if !batch {
            guard let straight = texture(w, h, slot: 3), pass("alphaConvert", [input], straight, [0]) else { return false }
            input = straight
        }
        for layer in layers {
            guard layer.count == 29, layer.allSatisfy({ $0.isFinite }), layer[0] > 0, layer[1] > 0,
                  (0...6).contains(layer[14]), (0...16384).contains(layer[19]),
                  (5...32).contains(layer[23]) else { return false }
            let mode = layer[14], sigma = Double(layer[22])
            var softened = input
            if mode == 2, !batch || sigma > 0.25 {
                let bandwidth = min(1, pow(2, floor(log2(6 / max(1, sigma)) * 4) / 4))
                let bw = max(1, Int(ceil(Double(w) * bandwidth)))
                let bh = max(1, Int(ceil(Double(h) * bandwidth)))
                guard let horizontal = texture(bw, bh, slot: 4),
                      let vertical = texture(bw, bh, slot: 5) else { return false }
                let radius = max(0.25, sigma * bandwidth), step = max(1, radius / 8)
                let raw = (0...24).map { i -> Float in
                    let d = Double(i) * step
                    return Float(exp(-(d * d) / (2 * radius * radius)))
                }
                let total = raw.enumerated().reduce(0.0) { $0 + Double($1.element) * ($1.offset == 0 ? 1 : 2) }
                let weights = raw.map { Float(Double($0) / total) }
                guard pass("gaussian", [input], horizontal, [Float(step / Double(bw)), 0] + weights),
                      pass("gaussian", [horizontal], vertical, [0, Float(step / Double(bh))] + weights) else { return false }
                softened = vertical
                if !batch {
                    guard let result = texture(bw, bh, slot: 2),
                          pass("alphaConvert", [softened], result, [1]) else { return false }
                    if layer[28] > 0 {
                        guard let feathered = texture(target.width, target.height, slot: 1),
                              pass("featherMask", [result], feathered, layer + [Float(w), Float(h)]) else { return false }
                        input = feathered
                    } else {
                        input = result
                    }
                    break
                }
            }

            var cells = input
            if mode == 0 {
                let count = Double(layer[19])
                let rows = ceil(count * Double(layer[1]) / Double(layer[0]) - 1e-6)
                guard rows.isFinite, count >= 1, count <= 16384, rows <= 16384,
                      let grid = texture(Int(count), max(1, Int(rows)), slot: 6),
                      pass("cellAverage", [input], grid, layer + [batch ? 1 : 0]) else { return false }
                cells = grid
            }

            let output = batch ? next() : texture(target.width, target.height, slot: 2)
            guard let output,
                  pass("material", [input, softened, cells], output,
                       layer + [batch ? 1 : 0, Float(limitW), Float(limitH)]) else { return false }
            input = output
        }

        oldTextures.removeAll()
        command.commit()
        command.waitUntilCompleted()
        guard command.status == .completed, input.width == target.width, input.height == target.height else { return false }
        target.ctx.flush()
        input.getBytes(target.data, bytesPerRow: target.width * 4,
                       from: MTLRegionMake2D(0, 0, target.width, target.height), mipmapLevel: 0)
        if allocatedPixels <= 8_000_000 { reusable = scratch }
        return true
    }

    private struct TextureKey: Hashable {
        let slot: Int, width: Int, height: Int
    }

    private static let shaders = """
    #include <metal_stdlib>
    using namespace metal;
    constexpr sampler linearClamp(coord::normalized, address::clamp_to_edge, filter::linear);
    constexpr sampler photoSampler(coord::normalized, address::clamp_to_edge, filter::linear, mip_filter::linear);
    constexpr sampler nearestClamp(coord::normalized, address::clamp_to_edge, filter::nearest);
    constant float3 luminance = float3(.2126f, .7152f, .0722f);

    float2 sizeOf(texture2d<float> image) { return float2(image.get_width(), image.get_height()); }
    float4 straight(float4 c) { return float4(c.rgb / max(c.a, .00001f), c.a); }
    float4 sampleBackdrop(texture2d<float> input, float2 uv, constant float *u, bool batch) {
        float3 q = float3((uv - .5f) * float2(u[0], u[1]), 1);
        float2 pos = float2(dot(float3(u[2], u[3], u[4]), q), dot(float3(u[5], u[6], u[7]), q));
        float4 c = input.sample(linearClamp, pos / sizeOf(input));
        return batch ? straight(c) : c;
    }

    kernel void alphaConvert(texture2d<float> image [[texture(0)]], texture2d<float,access::write> out [[texture(1)]],
                             constant float *u [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
        float4 c = image.read(p);
        out.write(u[0] > .5f ? float4(c.rgb * c.a, c.a) : straight(c), p);
    }

    kernel void placePhoto(texture2d<float> backdrop [[texture(0)]], texture2d<float> photo [[texture(1)]],
                           texture2d<float,access::write> out [[texture(2)]],
                           constant float *u [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
        float2 point = float2(p) + .5f, dims = float2(u[2], u[3]);
        float2 clip = float2(u[8], u[9]);
        float4 base = u[12] > .5f ? float4(0) : backdrop.read(p);
        if (any(point < clip) || any(point > clip + float2(u[10], u[11]))) { out.write(base, p); return; }
        float2 crop = float2(u[6], u[7]);
        float2 q = float2(u[4], u[5]) + (point - float2(u[0], u[1])) / dims * crop;
        float2 footprint = abs(crop / dims) * sizeOf(photo);
        float lod = log2(max(max(footprint.x, footprint.y), 1.0f));
        float4 c = photo.sample(photoSampler, q, level(lod));
        out.write(c + base * (1 - c.a), p);
    }

    kernel void gaussian(texture2d<float> image [[texture(0)]], texture2d<float,access::write> out [[texture(1)]],
                         constant float *u [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
        float2 uv = (float2(p) + .5f) / float2(out.get_width(), out.get_height());
        float4 c = image.sample(linearClamp, uv) * u[2];
        for (int i = 1; i <= 24; ++i) {
            float2 d = float2(u[0], u[1]) * float(i);
            c += (image.sample(linearClamp, uv + d) + image.sample(linearClamp, uv - d)) * u[i + 2];
        }
        out.write(c, p);
    }

    kernel void cellAverage(texture2d<float> image [[texture(0)]], texture2d<float,access::write> out [[texture(1)]],
                            constant float *u [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
        float2 grid = u[19] * float2(1, u[1] / u[0]);
        float samples = u[23];
        float3 c = float3(0);
        for (int i = 0; i < int(samples); ++i)
            for (int j = 0; j < int(samples); ++j)
                c += sampleBackdrop(image, (float2(p) + (float2(i,j) + .5f) / samples) / grid, u, u[29] > .5f).rgb;
        out.write(float4(c / (samples * samples), 1), p);
    }

    float starCoverage(float2 p, float aa) {
        bool inside = false;
        float nearest = 2;
        for (int i = 0; i < 10; ++i) {
            int j = (i + 1) % 10;
            float ia = -M_PI_F / 2 + float(i) * M_PI_F / 5, ja = -M_PI_F / 2 + float(j) * M_PI_F / 5;
            float2 a = float2(cos(ia), sin(ia)) * (i % 2 ? .225f : .5f);
            float2 b = float2(cos(ja), sin(ja)) * (j % 2 ? .225f : .5f);
            float2 v = b - a;
            nearest = min(nearest, length(p - a - v * clamp(dot(p - a, v) / dot(v,v), 0.0f, 1.0f)));
            if ((a.y > p.y) != (b.y > p.y) && p.x < v.x * (p.y - a.y) / v.y + a.x) inside = !inside;
        }
        return smoothstep(-aa * .5f, aa * .5f, inside ? nearest : -nearest);
    }

    kernel void featherMask(texture2d<float> blur [[texture(0)]], texture2d<float,access::write> out [[texture(1)]],
                            constant float *u [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
        float2 point = float2(p) + .5f + float2(u[24], u[25]);
        float3 screen = float3(point, 1);
        float2 local = float2(dot(float3(u[8],u[9],u[10]),screen),dot(float3(u[11],u[12],u[13]),screen)) / float2(u[0],u[1]);
        float alpha = clamp((.5f - length(local)) / min(.5f, u[28]), 0.0f, 1.0f);
        float4 c = blur.sample(linearClamp, point / float2(u[29],u[30]));
        out.write(round(c * 255.0f) * (alpha / 255.0f), p);
    }

    kernel void material(texture2d<float> image [[texture(0)]], texture2d<float> blur [[texture(1)]],
                         texture2d<float> cells [[texture(2)]], texture2d<float,access::write> out [[texture(3)]],
                         constant float *u [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
        bool batch = u[29] > .5f;
        if (float(p.x) >= u[30] || float(p.y) >= u[31]) { out.write(float4(0), p); return; }
        float2 origin = float2(u[24], u[25]);
        float2 point = float2(p) + .5f + (batch ? float2(0) : origin);
        float4 raw = image.sample(linearClamp, point / sizeOf(image));
        if (batch && (any(float2(p) < origin) || any(float2(p) >= origin + float2(u[26], u[27])))) {
            out.write(raw, p); return;
        }
        float3 screen = float3(point, 1);
        float2 dims = float2(u[0], u[1]);
        float2 local = float2(dot(float3(u[8],u[9],u[10]),screen),dot(float3(u[11],u[12],u[13]),screen)) / dims + .5f;
        float2 delta = local - .5f;
        float aa = u[16], distance = u[15] > .5f ? length(delta) : max(abs(delta.x), abs(delta.y));
        float alpha = u[15] > 1.5f ? starCoverage(delta, aa) : 1 - smoothstep(.5f - aa, .5f, distance);
        float4 original = batch ? straight(raw) : raw;
        float3 c = original.rgb;
        float mode = u[14];
        if (mode < .5f) {
            float2 grid = u[19] * float2(1, dims.y / dims.x);
            float2 cell = floor(local * grid);
            c = cells.sample(nearestClamp, (cell + .5f) / sizeOf(cells)).rgb;
        } else if (mode < 1.5f) {
            float2 grid = float2(u[20], max(1.0f, floor(u[20] * dims.y / dims.x + .001f)));
            float2 f = fract(local * grid) - .5f;
            float2 q = clamp(local - f * 2 * u[21] * .1875f / grid, 0.0f, 1.0f);
            c = sampleBackdrop(image, q, u, batch).rgb;
        } else if (mode < 2.5f) {
            c = straight(blur.sample(linearClamp, point / sizeOf(image))).rgb;
        } else if (mode < 3.5f) c = 1 - c;
        else if (mode < 4.5f) c = float3(dot(c, luminance));
        else if (mode > 5.5f) c = float3(1 - dot(c, luminance));
        else {
            constexpr float3 stops[] = {float3(8,4,40),float3(45,14,124),float3(190,20,101),
                                       float3(255,85,25),float3(255,222,66),float3(255,255,238)};
            float l = clamp(dot(c,luminance), 0.0f, 1.0f) * 5;
            int i = min(4, int(l));
            c = mix(stops[i], stops[i+1], min(1.0f, l - float(i))) / 255;
        }
        if (mode < 1.5f || mode > 2.5f) c = mix(original.rgb, c, u[17]);
        if (batch) out.write(float4(mix(original.rgb, c, alpha * u[18]) * original.a, original.a), p);
        else {
            alpha *= original.a;
            out.write(float4(c * alpha, alpha), p);
        }
    }
    """
}
