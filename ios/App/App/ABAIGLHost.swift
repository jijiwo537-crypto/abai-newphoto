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
