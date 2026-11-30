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
        ctx.setObject(warp, forKeyedSubscript: "__ncWarp" as NSString)
    }

    private let device: MTLDevice
    private let queue: MTLCommandQueue
    private let selected: MTLRenderPipelineState
    private var input: MTLTexture?
    private var output: MTLTexture?

    private init?() {
        let options = MTLCompileOptions()
        options.fastMathEnabled = false
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
              let library = try? device.makeLibrary(source: Self.shaders, options: options) else { return nil }
        let desc = MTLRenderPipelineDescriptor()
        desc.vertexFunction = library.makeFunction(name: "warpVertex")
        desc.fragmentFunction = library.makeFunction(name: "selectedWarp")
        desc.colorAttachments[0].pixelFormat = .rgba8Unorm
        guard let selected = try? device.makeRenderPipelineState(descriptor: desc) else { return nil }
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

    private func render(_ effect: String, source: ABAICanvas2D, target: ABAICanvas2D, values: [Float]) -> Bool {
        let sw = source.width, sh = source.height, dw = target.width, dh = target.height
        guard min(sw, sh, dw, dh) > 0, max(sw, sh, dw, dh) <= 16384,
              sw * sh + dw * dh <= 24_000_000, values.allSatisfy({ $0.isFinite }),
              effect == "selected", values.count == 6, sw == dw, sh == dh,
              values[0] > 0, values[5] > 0 else { return false }
        input = texture(input, width: sw, height: sh, usage: .shaderRead)
        output = texture(output, width: dw, height: dh, usage: .renderTarget)
        guard let input, let output, let command = queue.makeCommandBuffer() else { return false }
        source.ctx.flush()
        input.replace(region: MTLRegionMake2D(0, 0, sw, sh), mipmapLevel: 0, withBytes: source.data, bytesPerRow: sw * 4)

        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = output
        pass.colorAttachments[0].loadAction = .dontCare
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = command.makeRenderCommandEncoder(descriptor: pass) else { return false }
        encoder.setRenderPipelineState(selected)
        encoder.setFragmentTexture(input, index: 0)
        values.withUnsafeBufferPointer { args in
            if let base = args.baseAddress { encoder.setFragmentBytes(base, length: args.count * MemoryLayout<Float>.stride, index: 0) }
        }
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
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
    """
}
