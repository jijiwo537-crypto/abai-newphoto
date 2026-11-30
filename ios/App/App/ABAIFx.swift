import Foundation
import Metal

/// 原生特效執行器：跑 ABAIFxShaders（從網頁 utils/glEffects.ts 的 FX_DEFS 產生）的每一個 pass。
///
/// 流程跟網頁 applyGlEffects 不帶快取的那條（auditReference）一樣：
///   來源 → 複製到第 0 張 → 每個開著的特效依序跑它的 pass（三張貼圖輪流用；fromSource 的 pass 讀本層輸入；
///   preserveOutput 的 pass 結果另存一份給 uAux）→ 跟本層輸入依強度混合（handlesAmount 的特效自己套強度）
/// 柔光ll（fxExposureSpill）要的亮部門檻：整張來源的亮度直方圖，跟網頁 highlightSelection 同一套。
/// 中間的貼圖用 8 位元，跟網頁一樣：特效是風格效果，網頁每一段的 8 位元取整是外觀的一部分（變形光斑在 16 位元浮點下
/// 擷取到的亮部範圍不同，ΔE 差到 9）。色彩流程（ABAIDevelop）照樣全程浮點。
final class ABAIFx {
    static let shared = ABAIFx()
    let device: MTLDevice?
    private let queue: MTLCommandQueue?
    private var pipes: [String: MTLComputePipelineState] = [:]
    private var sampler: MTLSamplerState?
    private(set) var setupError: String?

    private init() {
        device = MTLCreateSystemDefaultDevice()
        queue = device?.makeCommandQueue()
        guard let d = device else { setupError = "沒有 Metal 裝置"; return }
        do {
            let opts = MTLCompileOptions()
            // 雜湊（hash11／hash21…）對 fract 的精度很敏感：不准編譯器用近似的快速數學，結果才跟網頁（IEEE 單精度）一樣
            if #available(iOS 18.0, macOS 15.0, *) { opts.mathMode = .safe } else { opts.fastMathEnabled = false }
            let lib = try d.makeLibrary(source: ABAIFxShaders.source, options: opts)
            var names = ["fxCopy", "fxBlend", "lowfiSeed", "lowfiBlur"]
            for e in ABAIFxShaders.effects { names += e.passes.map { $0.kernel } }
            for n in names { pipes[n] = try d.makeComputePipelineState(function: lib.makeFunction(name: n)!) }
        } catch { setupError = "特效著色器：\(error)" }
        let sd = MTLSamplerDescriptor()
        sd.minFilter = .linear; sd.magFilter = .linear; sd.sAddressMode = .clampToEdge; sd.tAddressMode = .clampToEdge
        sampler = d.makeSamplerState(descriptor: sd)
    }
    var ready: Bool { setupError == nil && sampler != nil && queue != nil }

    /// params：跟網頁 EditorParams 同一組鍵（特效強度 0…100＋各自的細項；沒給的用預設值）
    static func active(_ params: [String: Double]) -> [ABAIFxShaders.Effect] {
        ABAIFxShaders.effects.filter { (params[$0.id] ?? 0) > 0 }
    }

    /// 柔光ll 的亮部選取（utils/highlightSelection）：來源 RGBA8 → (cutoff, tie)
    static func highlightSelection(_ rgba: [UInt8], coverage: Double) -> (Float, Float) {
        var bins = [Double](repeating: 0, count: 256)
        var i = 0
        while i < rgba.count {
            let v = 0.299 * Double(rgba[i]) + 0.587 * Double(rgba[i + 1]) + 0.114 * Double(rgba[i + 2])
            bins[max(0, min(255, Int((v + 0.5).rounded(.down))))] += Double(rgba[i + 3]) / 255
            i += 4
        }
        let total = bins.reduce(0, +), fraction = max(0, min(1, coverage / 100))
        if total == 0 || fraction == 0 { return (255, 0) }
        var remaining = total * fraction
        for k in stride(from: 255, through: 0, by: -1) {
            if bins[k] >= remaining { return (Float(k), Float(remaining / bins[k])) }
            remaining -= bins[k]
        }
        return (0, 1)
    }

    func makeTexture(_ w: Int, _ h: Int, _ format: MTLPixelFormat) -> MTLTexture? {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: w, height: h, mipmapped: false)
        td.usage = [.shaderRead, .shaderWrite]; td.storageMode = .private
        return device?.makeTexture(descriptor: td)
    }

    /// 跑所有開著的特效：src → 回傳結果貼圖（nil＝沒有開著的特效或失敗）。
    /// sourceRGBA：柔光ll 需要整張來源的亮度直方圖；沒開柔光ll 可以不給
    /// 低保真的色階圖（網頁 lowfiLut 修補後的 1024² 圖，第 0 列＝上緣；App 裡從 public/native/lowfi-lut.png 載入）
    var lowfiAtlas: MTLTexture?
    func makeAtlas(_ rgba: [UInt8], _ w: Int, _ h: Int) -> MTLTexture? {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        td.usage = .shaderRead; td.storageMode = .shared
        guard let t = device?.makeTexture(descriptor: td) else { return nil }
        rgba.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) }
        return t
    }

    func apply(_ params: [String: Double], src: MTLTexture, sourceRGBA: [UInt8]? = nil, format: MTLPixelFormat = .rgba8Unorm) -> MTLTexture? {
        let act = ABAIFx.active(params)
        guard ready, !act.isEmpty, let q = queue, let cb = q.makeCommandBuffer() else { return nil }
        let w = src.width, h = src.height
        guard let t0 = makeTexture(w, h, format), let t1 = makeTexture(w, h, format), let t2 = makeTexture(w, h, format), let blank = makeTexture(1, 1, format) else { return nil }
        let texs = [t0, t1, t2]
        var aux: MTLTexture? = nil
        guard let blank8 = makeTexture(1, 1, .rgba8Unorm) else { return nil }
        var halo: MTLTexture? = nil
        var U = [Float](repeating: 0, count: ABAIFxShaders.uniformCount)
        func setU(_ k: String, _ v: Float) { if let i = ABAIFxShaders.uniformIndex[k] { U[i] = v } }
        let REF: Float = 1000
        setU("uRes.x", Float(w)); setU("uRes.y", Float(h))
        setU("uTexel.x", 1 / REF); setU("uTexel.y", (Float(w) / Float(h)) / REF)
        setU("uRefRes.x", REF); setU("uRefRes.y", REF * Float(h) / Float(w))
        if act.contains(where: { $0.id == "fxExposureSpill" }) {
            guard let px = sourceRGBA else { return nil }
            let sel = ABAIFx.highlightSelection(px, coverage: params["fxSpillRange"] ?? 20)
            setU("uHighlightReady", 1); setU("uHighlightCut", sel.0); setU("uHighlightTie", sel.1)
        }
        func dispatch(_ name: String, _ a: MTLTexture, _ b: MTLTexture, _ c: MTLTexture?, _ out: MTLTexture, bytes: (UnsafeRawPointer, Int)) -> Bool {
            guard let p = pipes[name], let enc = cb.makeComputeCommandEncoder() else { return false }
            enc.setComputePipelineState(p)
            enc.setTexture(a, index: 0); enc.setTexture(b, index: 1); enc.setTexture(c ?? blank, index: 2); enc.setTexture(blank, index: 3); enc.setTexture(out, index: 4)
            enc.setTexture(lowfiAtlas ?? blank8, index: 5); enc.setTexture(halo ?? blank8, index: 6)
            enc.setSamplerState(sampler!, index: 0)
            enc.setBytes(bytes.0, length: bytes.1, index: 0)
            let tw = p.threadExecutionWidth, th = max(1, p.maxTotalThreadsPerThreadgroup / tw), ow = out.width, oh = out.height
            enc.dispatchThreadgroups(MTLSize(width: (ow + tw - 1) / tw, height: (oh + th - 1) / th, depth: 1), threadsPerThreadgroup: MTLSize(width: tw, height: th, depth: 1))
            enc.endEncoding(); return true
        }
        func run(_ name: String, _ a: MTLTexture, _ b: MTLTexture, _ c: MTLTexture?, _ out: MTLTexture) -> Bool {
            U.withUnsafeBytes { dispatch(name, a, b, c, out, bytes: ($0.baseAddress!, $0.count)) }
        }
        func blend(_ a: MTLTexture, _ b: MTLTexture, _ amount: Float, _ out: MTLTexture) -> Bool {
            var v = amount; return withUnsafeBytes(of: &v) { dispatch("fxBlend", a, b, nil, out, bytes: ($0.baseAddress!, 4)) }
        }
        func copyTex(_ from: MTLTexture, _ to: MTLTexture) {
            if let bl = cb.makeBlitCommandEncoder() { bl.copy(from: from, to: to); bl.endEncoding() }
        }
        guard run("fxCopy", src, src, nil, texs[0]) else { return nil }
        if act.contains(where: { $0.id == "fxLowfi" }) {
            setU("uLowfiLutReady", lowfiAtlas != nil ? 1 : 0)
            // 光暈遮罩：長邊最多 800，8 位元（跟網頁 RGBA8 一樣每一步取整）
            let k = min(1, 800 / Double(max(w, h))), mw = max(1, Int(Double(w) * k)), mh = max(1, Int(Double(h) * k))
            guard let m0 = makeTexture(mw, mh, .rgba8Unorm), let m1 = makeTexture(mw, mh, .rgba8Unorm) else { return nil }
            guard U.withUnsafeBytes({ dispatch("lowfiSeed", src, src, nil, m0, bytes: ($0.baseAddress!, $0.count)) }) else { return nil }
            let radius = Float(floor(max(1, Double(mw) * 0.08 * 0.8553125 * 0.1)))
            for _ in 0..<2 {
                var a: (Float, Float, Float, Float) = (1 / Float(mw), 0, radius, 0)
                guard withUnsafeBytes(of: &a, { dispatch("lowfiBlur", m0, m0, nil, m1, bytes: ($0.baseAddress!, 16)) }) else { return nil }
                var b: (Float, Float, Float, Float) = (0, 1 / Float(mh), radius, 0)
                guard withUnsafeBytes(of: &b, { dispatch("lowfiBlur", m1, m1, nil, m0, bytes: ($0.baseAddress!, 16)) }) else { return nil }
            }
            halo = m0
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
                guard run(pass.kernel, pass.fromSource ? texs[layerIn] : texs[from], texs[layerIn], aux, texs[to]) else { return nil }
                if pass.preserveOutput {
                    if aux == nil { aux = makeTexture(w, h, format) }
                    if let a = aux { copyTex(texs[to], a) }
                }
                from = to
            }
            // 網頁的 auditReference 路線：每個特效最後都跟本層輸入混合（handlesAmount 的用 1）
            var to = 0
            while to == from || to == layerIn { to += 1 }
            guard blend(texs[from], texs[layerIn], d.handlesAmount ? 1 : Float(max(0, min(1, (params[d.id] ?? 0) / 100))), texs[to]) else { return nil }
            cur = to
        }
        cb.commit(); cb.waitUntilCompleted()
        return cb.status == .completed ? texs[cur] : nil
    }
}
