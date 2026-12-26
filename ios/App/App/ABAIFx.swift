import Foundation
import Metal

/// 原生特效執行器：跑 ABAIFxShaders（從網頁 utils/glEffects.ts 的 FX_DEFS 產生）的每一個 pass。
///
/// 流程跟網頁 applyGlEffects 不帶快取的那條（auditReference）一樣：
///   來源 → 複製到第 0 張 → 每個開著的特效依序跑它的 pass（三張貼圖輪流用；fromSource 的 pass 讀本層輸入；
///   preserveOutput 的 pass 結果另存一份給 uAux）→ 跟本層輸入依強度混合（handlesAmount 的特效用 1）
/// 畫法跟 iPhone 上的網頁完全一樣（WebGL＝ANGLE 轉 Metal）：一個蓋滿畫面的大三角形、y 翻過來畫，
/// 貼圖用 WebGL 的列序（第 0 列＝畫面最下面）—— 硬體算出來的 vUv 與網頁同一個值，floor／雜湊不會在交界翻到隔壁。
/// 進出特效各把列序翻一次（flipRows）。
/// 中間的貼圖用 8 位元，跟網頁一樣：特效是風格效果，網頁每一段的 8 位元取整是外觀的一部分（變形光斑在 16 位元浮點下
/// 擷取到的亮部範圍不同，ΔE 差到 9）。色彩流程（ABAIDevelop）照樣全程浮點。
/// 柔光ll（fxExposureSpill）要的亮部門檻：整張來源的亮度直方圖，跟網頁 highlightSelection 同一套。
final class ABAIFx {
    static let shared = ABAIFx()
    let device: MTLDevice?
    private let queue: MTLCommandQueue?
    private var library: MTLLibrary?
    private var vertexFn: MTLFunction?
    private var renderPipes: [String: MTLRenderPipelineState] = [:]
    /// 拼圖的整張特效、單張特效、修圖預覽、存檔各在自己的佇列用這個引擎：程式表和色階圖要上鎖，不然同時讀寫會閃退
    private let lock = NSLock()
    private var flipPipe: MTLComputePipelineState?
    private var sampler: MTLSamplerState?
    private(set) var setupError: String?

    private init() {
        device = MTLCreateSystemDefaultDevice()
        queue = device?.makeCommandQueue()
        guard let d = device else { setupError = "沒有 Metal 裝置"; return }
        do {
            let opts = MTLCompileOptions()
            // 雜湊（hash11／hash21…）對 fract 的精度很敏感：不准編譯器用近似的快速數學
            if #available(iOS 18.0, macOS 15.0, *) { opts.mathMode = .safe } else { opts.fastMathEnabled = false }
            let lib = try d.makeLibrary(source: ABAIFxShaders.source, options: opts)
            library = lib; vertexFn = lib.makeFunction(name: "fxVS")
            flipPipe = try d.makeComputePipelineState(function: lib.makeFunction(name: "flipRows")!)
            // 先把所有程式建好（第一次用時才建會卡）
            var names = ["fxCopy", "fxBlend", "lowfiSeed", "lowfiBlur"]
            for e in ABAIFxShaders.effects { names += e.passes.map { $0.kernel } }
            for n in names { _ = try pipeline(n, .rgba8Unorm) }
        } catch { setupError = "特效著色器：\(error)" }
        let sd = MTLSamplerDescriptor()
        sd.minFilter = .linear; sd.magFilter = .linear; sd.sAddressMode = .clampToEdge; sd.tAddressMode = .clampToEdge
        sampler = d.makeSamplerState(descriptor: sd)
    }
    var ready: Bool { setupError == nil && sampler != nil && queue != nil }

    private func pipeline(_ name: String, _ format: MTLPixelFormat) throws -> MTLRenderPipelineState {
        let key = "\(name)|\(format.rawValue)"
        lock.lock(); defer { lock.unlock() }
        if let p = renderPipes[key] { return p }
        guard let d = device, let lib = library, let fn = lib.makeFunction(name: name) else { throw NSError(domain: "ABAIFx", code: 1, userInfo: [NSLocalizedDescriptionKey: "找不到 \(name)"]) }
        let pd = MTLRenderPipelineDescriptor()
        pd.vertexFunction = vertexFn; pd.fragmentFunction = fn
        pd.colorAttachments[0].pixelFormat = format
        let p = try d.makeRenderPipelineState(descriptor: pd)
        renderPipes[key] = p
        return p
    }

    /// params：跟網頁 EditorParams 同一組鍵（特效強度 0…100＋各自的細項；沒給的用預設值）
    static func active(_ params: [String: Double]) -> [ABAIFxShaders.Effect] {
        ABAIFxShaders.effects.filter { (params[$0.id] ?? 0) > 0 }
    }

    /// 柔光ll 的亮部選取（utils/highlightSelection）：來源 RGBA8 → (cutoff, tie)
    static func highlightSelection(_ rgba: [UInt8], coverage: Double) -> (Float, Float) {
        selectHighlights(highlightBins(rgba), coverage: coverage)
    }
    /// 整張來源的亮度分布：只跟照片有關，拖滑桿時算一次就好（幾百萬像素，每格重算要幾十毫秒）
    static func highlightBins(_ rgba: [UInt8]) -> [Double] {
        var bins = [Double](repeating: 0, count: 256)
        accumulateHighlights(rgba, into: &bins)
        return bins
    }

    private static func accumulateHighlights(_ rgba: [UInt8], into bins: inout [Double]) {
        var i = 0
        while i < rgba.count {
            let v = 0.299 * Double(rgba[i]) + 0.587 * Double(rgba[i + 1]) + 0.114 * Double(rgba[i + 2])
            bins[max(0, min(255, Int((v + 0.5).rounded(.down))))] += Double(rgba[i + 3]) / 255
            i += 4
        }
    }

    private static func selectHighlights(_ bins: [Double], coverage: Double) -> (Float, Float) {
        let total = bins.reduce(0, +), fraction = max(0, min(1, coverage / 100))
        if total == 0 || fraction == 0 { return (255, 0) }
        var remaining = total * fraction
        for k in stride(from: 255, through: 0, by: -1) {
            if bins[k] >= remaining { return (Float(k), Float(remaining / bins[k])) }
            remaining -= bins[k]
        }
        return (0, 1)
    }

    func makeTexture(_ w: Int, _ h: Int, _ format: MTLPixelFormat, shared: Bool = false) -> MTLTexture? {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: w, height: h, mipmapped: false)
        td.usage = [.shaderRead, .shaderWrite, .renderTarget]; td.storageMode = shared ? .shared : .private
        return device?.makeTexture(descriptor: td)
    }

    /// 低保真的色階圖（網頁 lowfiLut 修補後的 1024² 圖，第 0 列＝上緣、照原樣上傳；App 裡從 public/native/lowfi-lut.png 載入）
    var lowfiAtlas: MTLTexture? {
        get { lock.lock(); defer { lock.unlock() }; return atlas }
        set { lock.lock(); atlas = newValue; lock.unlock() }
    }
    private var atlas: MTLTexture?
    func makeAtlas(_ rgba: [UInt8], _ w: Int, _ h: Int) -> MTLTexture? {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        td.usage = .shaderRead; td.storageMode = .shared
        guard let t = device?.makeTexture(descriptor: td) else { return nil }
        rgba.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) }
        return t
    }

    struct Strip {
        let imageHeight: Int
        let top: Int
        var highlights: (Float, Float)? = nil
        var lowfiHalo: MTLTexture? = nil
    }

    /// 僅開放已驗證取樣上限的效果。各層最大位移相加，避免先前的效果把條帶外誤差傳進來。
    static func stripOverlap(_ params: [String: Double], width: Int, height: Int) -> Int? {
        func bounded(_ key: String, _ fallback: Double, _ max: Double) -> Double? {
            let value = params[key] ?? fallback
            return (0...max).contains(value) ? value : nil
        }
        let w = Double(width), h = Double(height)
        var pixels = 0
        let effects = active(params)
        for effect in effects {
            let radius: Double // 最遠的垂直來源列，以整張圖的像素為單位
            switch effect.id {
            case "fxPearl", "fxMist", "fxVignette", "fxAnamorphic", "fxSlice", "fxCrt":
                radius = 0
            case "fxVhs":
                radius = 0
            case "fxLowfi":
                guard let aberration = bounded("fxLowfiAberration", 50, 100) else { return nil }
                radius = aberration * 0.00008 * 0.5 * 1.65 * h
            case "fxBlocks":
                // Only the wrapped stage can consume the duplicated edge rows.
                guard effects.count == 1, let amount = bounded("fxBlocksAmount", 9, 50) else { return nil }
                radius = amount * 0.01 * 0.5 * 0.35 * h
            case "fxExposureSpill":
                guard let diffusion = bounded("fxSpillDiffusion", 50, 100) else { return nil }
                // 三道垂直取樣使用較寬的核，最後還有 36/1200 畫面高度的取樣。
                radius = (3 * 18 * diffusion * 0.02 / 400 + 36.0 / 1200) * h + 6
            case "fxY2k":
                radius = 36 * w / 1000
            case "fxMotion":
                guard let length = bounded("fxMotionLength", 20, 80) else { return nil }
                radius = length * w / 1000
            case "fxRgbShift":
                guard let amount = bounded("fxRgbAmount", 5, 40) else { return nil }
                radius = amount * w / 1000
            case "fxSharpen":
                guard let spread = bounded("fxSharpenSpread", 0, 6) else { return nil }
                radius = (spread > 0 ? spread : 1.6) * w / 1000   // 0＝新的算法，最遠看 1.6 個基準像素
            case "fxZoom":
                guard let amount = bounded("fxZoomStrength", 10, 100),
                      bounded("fxZoomCy", 50, 100) != nil else { return nil }
                radius = amount * 0.0035 * h
            case "fxSpin":
                guard let angle = bounded("fxSpinAngle", 10, 60),
                      let cx = bounded("fxSpinCx", 50, 100), let cy = bounded("fxSpinCy", 50, 100) else { return nil }
                let radians = angle * .pi / 360
                radius = sin(radians) * w * max(cx, 100 - cx) / 100 +
                    (1 - cos(radians)) * h * max(cy, 100 - cy) / 100
            case "fxAberration":
                guard let strength = bounded("fxAbStrength", 6, 40),
                      bounded("fxAbFalloff", 2, 4) != nil else { return nil }
                // |uv.y-.5| <= .5；length(uv-.5) < 1，非負次方不會放大。
                radius = strength * 0.006 * h
            case "fxMosaic":
                guard let blocks = bounded("fxMosaicBlocks", 50, 200), blocks >= 5 else { return nil }
                radius = w / (2 * floor(blocks + 0.5))
            case "fxGlass":
                guard let blocks = bounded("fxGlassBlocks", 22, 60), blocks >= 4, floor(blocks * h / w) >= 1,
                      let refract = bounded("fxGlassRefract", 100, 100),
                      bounded("fxGlassRound", 0, 100) != nil else { return nil }
                radius = refract * 0.0006 * h
            default:
                return nil
            }
            if radius > 0 { pixels += Int(ceil(radius)) + 2 }
        }
        return pixels
    }

    enum TiledError: Error { case unsupported, render }

    static func stripPlan(_ params: [String: Double], width: Int, height: Int, stripPixels: Int) -> (rows: Int, overlap: Int)? {
        guard (1...16384).contains(width), (1...16384).contains(height), (width...2_097_152).contains(stripPixels),
              params.values.allSatisfy({ $0.isFinite }),
              let overlap = stripOverlap(params, width: width, height: height) else { return nil }
        let capacity = 6_000_000 / width
        let wrapped = (params["fxBlocks"] ?? 0) > 0 && overlap > 0
        let remaining = !wrapped && height <= capacity ? height : capacity - 2 * overlap
        guard remaining > 0 else { return nil }
        return (min(remaining, stripPixels / width), overlap)
    }

    /// 低保真的光暈用長邊至多 800 的全圖貼圖，來源只讀該縮圖列所需的區域。
    private func makeStripLowfiHalo(width: Int, height: Int, format: MTLPixelFormat,
                                   read: (Int, Int, Int) throws -> Data) throws -> MTLTexture {
        let scale = min(1, 800 / Double(max(width, height)))
        let w = max(1, Int(Double(width) * scale)), h = max(1, Int(Double(height) * scale))
        guard let queue, let sampler, let first = makeTexture(w, h, .rgba8Unorm),
              let second = makeTexture(w, h, .rgba8Unorm) else { throw TiledError.render }
        func draw<T>(_ kernel: String, _ source: MTLTexture, _ target: MTLTexture,
                     viewport: MTLViewport?, scissor: MTLScissorRect?, _ value: T) throws {
            guard let cb = queue.makeCommandBuffer() else { throw TiledError.render }
            let state = try pipeline(kernel, .rgba8Unorm)
            let pass = MTLRenderPassDescriptor()
            pass.colorAttachments[0].texture = target
            pass.colorAttachments[0].loadAction = scissor == nil ? .dontCare : .load
            pass.colorAttachments[0].storeAction = .store
            guard let e = cb.makeRenderCommandEncoder(descriptor: pass) else { throw TiledError.render }
            e.setRenderPipelineState(state)
            if let viewport { e.setViewport(viewport) }
            if let scissor { e.setScissorRect(scissor) }
            e.setFragmentTexture(source, index: 0)
            e.setFragmentSamplerState(sampler, index: 0)
            withUnsafeBytes(of: value) { e.setFragmentBytes($0.baseAddress!, length: $0.count, index: 0) }
            e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            e.endEncoding()
            cb.commit()
            cb.waitUntilCompleted()
            guard cb.status == .completed else { throw TiledError.render }
        }
        let rowBytes = width * (format == .rgba16Float ? 8 : 4)
        let sourceRowsPerProxyRow = Double(height) / Double(h)
        let proxyRows = max(1, Int(Double(524_288 / width) / sourceRowsPerProxyRow))
        for row in stride(from: 0, to: h, by: proxyRows) {
            try autoreleasepool {
                let stop = min(row + proxyRows, h)
                let top = max(0, Int(floor(Double(h - stop) * sourceRowsPerProxyRow)) - 1)
                let bottom = min(height, Int(ceil(Double(h - row) * sourceRowsPerProxyRow)) + 1)
                let bytes = try read(top, bottom - top, rowBytes)
                guard bytes.count == (bottom - top) * rowBytes,
                      let source = makeTexture(width, bottom - top, format, shared: true) else { throw TiledError.render }
                bytes.withUnsafeBytes {
                    if let p = $0.baseAddress {
                        source.replace(region: MTLRegionMake2D(0, 0, width, bottom - top), mipmapLevel: 0,
                                       withBytes: p, bytesPerRow: rowBytes)
                    }
                }
                try draw("lowfiSeedStrip", source, first,
                         viewport: MTLViewport(originX: 0, originY: 0, width: Double(w), height: Double(h), znear: 0, zfar: 1),
                         scissor: MTLScissorRect(x: 0, y: row, width: w, height: stop - row),
                         SIMD2(Float(height), Float(top)))
            }
        }
        let radius = Float(floor(max(1, Double(w) * 0.08 * 0.8553125 * 0.1)))
        for _ in 0..<2 {
            try draw("lowfiBlur", first, second, viewport: nil, scissor: nil, SIMD4(1 / Float(w), 0, radius, 0))
            try draw("lowfiBlur", second, first, viewport: nil, scissor: nil, SIMD4(0, 1 / Float(h), radius, 0))
        }
        return first
    }

    /// 回傳條帶中心列；給讀取端的區段包含相鄰重疊列，並以圖片外框為界。
    func applyStrips(_ params: [String: Double], width: Int, height: Int, format: MTLPixelFormat, stripPixels: Int,
                     read: (Int, Int, Int) throws -> Data, write: (Int, Int, Data) throws -> Void) throws {
        guard [.rgba8Unorm, .rgba16Float].contains(format),
              let (rows, overlap) = Self.stripPlan(params, width: width, height: height,
                                                  stripPixels: stripPixels) else { throw TiledError.unsupported }
        let rowBytes = width * (format == .rgba16Float ? 8 : 4)
        var highlights: (Float, Float)?
        if (params["fxExposureSpill"] ?? 0) > 0 {
            var bins = [Double](repeating: 0, count: 256)
            for y in stride(from: 0, to: height, by: rows) {
                try autoreleasepool {
                    let count = min(rows, height - y)
                    let data = try read(y, count, rowBytes)
                    guard data.count == count * rowBytes else { throw TiledError.render }
                    if format == .rgba8Unorm {
                        Self.accumulateHighlights(Array(data), into: &bins)
                    } else {
                        let rgba = data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) -> [UInt8] in
                            stride(from: 0, to: raw.count, by: 2).map { i in
                                let bits = UInt16(raw[i]) | (UInt16(raw[i + 1]) << 8)
                                let value = Float(Float16(bitPattern: bits))
                                return value.isFinite ? UInt8((max(0, min(1, value)) * 255).rounded(.toNearestOrEven)) : 0
                            }
                        }
                        Self.accumulateHighlights(rgba, into: &bins)
                    }
                }
            }
            highlights = Self.selectHighlights(bins, coverage: params["fxSpillRange"] ?? 20)
        }
        let lowfiHalo = (params["fxLowfi"] ?? 0) > 0
            ? try makeStripLowfiHalo(width: width, height: height, format: format, read: read) : nil
        let wrapped = (params["fxBlocks"] ?? 0) > 0 && overlap > 0
        for y in stride(from: 0, to: height, by: rows) {
            try autoreleasepool {
                let core = min(rows, height - y)
                let top = wrapped ? y - overlap : max(0, y - overlap)
                let end = wrapped ? y + core + overlap : min(height, y + core + overlap)
                var input = Data()
                var cursor = top
                while cursor < end {
                    let row = (cursor % height + height) % height
                    let count = min(end - cursor, height - row)
                    let part = try read(row, count, rowBytes)
                    guard part.count == count * rowBytes else { throw TiledError.render }
                    input.append(part)
                    cursor += count
                }
                guard input.count == (end - top) * rowBytes,
                      let source = makeTexture(width, end - top, format, shared: true) else { throw TiledError.render }
                input.withUnsafeBytes {
                    if let bytes = $0.baseAddress {
                        source.replace(region: MTLRegionMake2D(0, 0, width, end - top), mipmapLevel: 0,
                                       withBytes: bytes, bytesPerRow: rowBytes)
                    }
                }
                guard let result = apply(params, src: source, strip: Strip(imageHeight: height, top: top, highlights: highlights, lowfiHalo: lowfiHalo)) else {
                    throw TiledError.render
                }
                var tile = Data(count: core * rowBytes)
                tile.withUnsafeMutableBytes {
                    if let bytes = $0.baseAddress {
                        result.getBytes(bytes, bytesPerRow: rowBytes, from: MTLRegionMake2D(0, y - top, width, core), mipmapLevel: 0)
                    }
                }
                try write(y, core, tile)
            }
        }
    }

    /// 跑所有開著的特效：src（一般列序，第 0 列在上）→ 回傳結果貼圖（一般列序；nil＝沒有開著的特效或失敗）。
    /// sourceRGBA：柔光ll 需要整張來源的亮度直方圖；沒開柔光ll 可以不給
    /// bins：算好的亮度分布（highlightBins），有給就不用 sourceRGBA
    func apply(_ params: [String: Double], src: MTLTexture, sourceRGBA: [UInt8]? = nil, bins: [Double]? = nil, format: MTLPixelFormat = .rgba8Unorm, strip: Strip? = nil) -> MTLTexture? {
        let act = ABAIFx.active(params)
        guard ready, !act.isEmpty, let q = queue, let cb = q.makeCommandBuffer() else { return nil }
        let w = src.width, h = src.height
        let sceneHeight = strip?.imageHeight ?? h
        if let strip {
            guard (1...16384).contains(sceneHeight), h <= 16384,
                  let overlap = Self.stripOverlap(params, width: w, height: sceneHeight) else { return nil }
            let wrapped = (params["fxBlocks"] ?? 0) > 0
            let edge = wrapped ? overlap : 0
            guard strip.top >= -edge, strip.top <= sceneHeight - h + edge else { return nil }
        }
        guard let t0 = makeTexture(w, h, format), let t1 = makeTexture(w, h, format), let t2 = makeTexture(w, h, format),
              let glSrc = makeTexture(w, h, format), let out = makeTexture(w, h, strip == nil ? format : src.pixelFormat, shared: strip != nil),
              let blank = makeTexture(1, 1, format), let blank8 = makeTexture(1, 1, .rgba8Unorm) else { return nil }
        let texs = [t0, t1, t2]
        var aux: MTLTexture? = nil
        var halo: MTLTexture? = nil
        var U = [Float](repeating: 0, count: ABAIFxShaders.uniformCount)
        func setU(_ k: String, _ v: Float) { if let i = ABAIFxShaders.uniformIndex[k] { U[i] = v } }
        let REF: Float = 1000
        setU("uRes.x", Float(w)); setU("uRes.y", Float(sceneHeight))
        setU("uTexel.x", 1 / REF); setU("uTexel.y", (Float(w) / Float(sceneHeight)) / REF)
        setU("uRefRes.x", REF); setU("uRefRes.y", REF * Float(sceneHeight) / Float(w))
        if let strip, strip.top != 0 || h != sceneHeight {
            setU("uTileBottom", Float(sceneHeight - strip.top - h))
            setU("uTileHeight", Float(h))
        }
        if act.contains(where: { $0.id == "fxExposureSpill" }) {
            guard let sel = strip?.highlights ?? bins.map({ ABAIFx.selectHighlights($0, coverage: params["fxSpillRange"] ?? 20) }) ?? sourceRGBA.map({
                ABAIFx.highlightSelection($0, coverage: params["fxSpillRange"] ?? 20)
            }) else { return nil }
            setU("uHighlightReady", 1); setU("uHighlightCut", sel.0); setU("uHighlightTie", sel.1)
        }
        func flip(_ from: MTLTexture, _ to: MTLTexture) -> Bool {
            guard let p = flipPipe, let enc = cb.makeComputeCommandEncoder() else { return false }
            enc.setComputePipelineState(p); enc.setTexture(from, index: 0); enc.setTexture(to, index: 4)
            let tw = p.threadExecutionWidth, th = max(1, p.maxTotalThreadsPerThreadgroup / tw)
            enc.dispatchThreadgroups(MTLSize(width: (to.width + tw - 1) / tw, height: (to.height + th - 1) / th, depth: 1), threadsPerThreadgroup: MTLSize(width: tw, height: th, depth: 1))
            enc.endEncoding(); return true
        }
        /// 畫一次全畫面三角形：textures 依序對到 0、1、2、3（highlight）、5（色階圖）、6（光暈遮罩）
        func draw(_ name: String, _ a: MTLTexture, _ b: MTLTexture?, _ c: MTLTexture?, into target: MTLTexture, bytes: UnsafeRawBufferPointer) -> Bool {
            guard let pipe = try? pipeline(name, target.pixelFormat) else { return false }
            let rp = MTLRenderPassDescriptor()
            rp.colorAttachments[0].texture = target; rp.colorAttachments[0].loadAction = .dontCare; rp.colorAttachments[0].storeAction = .store
            guard let enc = cb.makeRenderCommandEncoder(descriptor: rp) else { return false }
            enc.setRenderPipelineState(pipe)
            if let strip, name.hasPrefix("k_") {
                let bottom = sceneHeight - strip.top - h
                // 用整張圖的 viewport 插值，讓掃描切片、雜湊等座標跟整張渲染一樣。
                enc.setViewport(MTLViewport(originX: 0, originY: -Double(bottom), width: Double(w),
                                           height: Double(sceneHeight), znear: 0, zfar: 1))
            }
            enc.setFragmentTexture(a, index: 0); enc.setFragmentTexture(b ?? blank, index: 1); enc.setFragmentTexture(c ?? blank, index: 2)
            enc.setFragmentTexture(blank, index: 3); enc.setFragmentTexture(lowfiAtlas ?? blank8, index: 5); enc.setFragmentTexture(halo ?? blank8, index: 6)
            enc.setFragmentSamplerState(sampler, index: 0)
            enc.setFragmentBytes(bytes.baseAddress!, length: bytes.count, index: 0)
            enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            enc.endEncoding(); return true
        }
        func run(_ name: String, _ a: MTLTexture, _ b: MTLTexture?, _ c: MTLTexture?, into t: MTLTexture) -> Bool {
            U.withUnsafeBytes { draw(name, a, b, c, into: t, bytes: $0) }
        }
        func copyTex(_ from: MTLTexture, _ to: MTLTexture) {
            if let bl = cb.makeBlitCommandEncoder() { bl.copy(from: from, to: to); bl.endEncoding() }
        }
        // 進來：換成網頁的列序
        guard flip(src, glSrc), run("fxCopy", glSrc, nil, nil, into: texs[0]) else { return nil }
        if act.contains(where: { $0.id == "fxLowfi" }) {
            setU("uLowfiLutReady", lowfiAtlas != nil ? 1 : 0)
            if let strip {
                guard let sharedHalo = strip.lowfiHalo else { return nil }
                halo = sharedHalo
            } else {
                // 光暈遮罩：長邊最多 800，8 位元（跟網頁 RGBA8 一樣每一步取整）
                let k = min(1, 800 / Double(max(w, h))), mw = max(1, Int(Double(w) * k)), mh = max(1, Int(Double(h) * k))
                guard let m0 = makeTexture(mw, mh, .rgba8Unorm), let m1 = makeTexture(mw, mh, .rgba8Unorm) else { return nil }
                guard run("lowfiSeed", glSrc, nil, nil, into: m0) else { return nil }
                let radius = Float(floor(max(1, Double(mw) * 0.08 * 0.8553125 * 0.1)))
                for _ in 0..<2 {
                    var a = SIMD4<Float>(1 / Float(mw), 0, radius, 0), b = SIMD4<Float>(0, 1 / Float(mh), radius, 0)
                    guard withUnsafeBytes(of: &a, { draw("lowfiBlur", m0, nil, nil, into: m1, bytes: $0) }),
                          withUnsafeBytes(of: &b, { draw("lowfiBlur", m1, nil, nil, into: m0, bytes: $0) }) else { return nil }
                }
                halo = m0
            }
        }
        var cur = 0
        for d in act {
            let layerIn = cur
            var from = cur
            for p in d.params { setU(p.id, Float((params[p.id] ?? p.def) * p.scale)) }
            setU(d.id, Float(params[d.id] ?? 0))
            setU("uEffectAmount", Float(max(0, min(1, (params[d.id] ?? 0) / 100))))
            for pass in d.passes {
                var to = 0
                while to == from || to == layerIn { to += 1 }
                setU("uDir.x", pass.dir?.0 ?? 1); setU("uDir.y", pass.dir?.1 ?? 0)
                guard run(pass.kernel, pass.fromSource ? texs[layerIn] : texs[from], texs[layerIn], aux, into: texs[to]) else { return nil }
                if pass.preserveOutput {
                    if aux == nil { aux = makeTexture(w, h, format) }
                    guard let a = aux else { return nil }
                    copyTex(texs[to], a)
                }
                from = to
            }
            // 網頁的 auditReference 路線：每個特效最後都跟本層輸入混合（handlesAmount 的用 1）
            var to = 0
            while to == from || to == layerIn { to += 1 }
            var amount = d.handlesAmount ? Float(1) : Float(max(0, min(1, (params[d.id] ?? 0) / 100)))
            guard withUnsafeBytes(of: &amount, { draw("fxBlend", texs[from], texs[layerIn], nil, into: texs[to], bytes: $0) }) else { return nil }
            cur = to
        }
        // 出去：換回一般列序
        guard flip(texs[cur], out) else { return nil }
        cb.commit(); cb.waitUntilCompleted()
        return cb.status == .completed ? out : nil
    }
}
