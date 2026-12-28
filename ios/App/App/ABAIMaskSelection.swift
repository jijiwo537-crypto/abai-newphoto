import Foundation
import CoreImage
import Vision

/// 共用現有遮色片的 Vision 請求，讓原生編輯器和網頁入口使用同一個選取來源。
enum ABAIMaskSelection {
    enum Kind: String { case subject, person }
    enum Failure: String, LocalizedError {
        case invalidImage = "縮小失敗"
        case unavailable = "需要 iOS 17 以上"
        case notFound = "沒有找到"
        var errorDescription: String? { rawValue }
    }

    static func select(_ image: CIImage, kind: Kind, context: CIContext) throws -> CIImage {
        let extent = image.extent
        guard !extent.isEmpty, !extent.isInfinite else { throw Failure.invalidImage }
        let scale = min(1, 1536 / max(extent.width, extent.height))
        let small = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        let width = small.extent.width.rounded(), height = small.extent.height.rounded()
        let bounds = CGRect(origin: small.extent.origin, size: CGSize(width: width, height: height))
        guard width > 8, height > 8, let cg = context.createCGImage(small, from: bounds) else { throw Failure.invalidImage }
        let handler = VNImageRequestHandler(cgImage: cg, options: [:])
        let result: CVPixelBuffer?
        switch kind {
        case .person:
            let request = VNGeneratePersonSegmentationRequest()
            request.qualityLevel = .accurate
            request.outputPixelFormat = kCVPixelFormatType_OneComponent8
            try handler.perform([request])
            result = request.results?.first?.pixelBuffer
        case .subject:
            guard #available(iOS 17, macOS 14, *) else { throw Failure.unavailable }
            let request = VNGenerateForegroundInstanceMaskRequest()
            try handler.perform([request])
            guard let observation = request.results?.first, !observation.allInstances.isEmpty else { throw Failure.notFound }
            result = try observation.generateScaledMaskForImage(forInstances: observation.allInstances, from: handler)
        }
        guard let result else { throw Failure.notFound }
        let mask = CIImage(cvPixelBuffer: result)
        guard let maximum = mask.applyingFilter("CIAreaMaximum", parameters: ["inputExtent": CIVector(cgRect: mask.extent)]).cropped(to: CGRect(x: 0, y: 0, width: 1, height: 1)).renderedMaximum(using: context),
              maximum >= 40 else { throw Failure.notFound }
        return fit(mask, width: width, height: height)
    }

    /// 去背：主體留下、背景透明，裁到主體的範圍。回傳圖與「主體佔原圖的哪一塊」（0～1，原點左上）。
    /// 遮罩用照片本身的解析度算（最長 3072），邊緣半透明的地方（頭髮、毛）用旁邊主體的顏色補回來，
    /// 不然會帶著一圈原本背景的顏色。
    @available(iOS 17, macOS 14, *)
    static func cutout(_ image: CIImage, context: CIContext, maxSide: CGFloat = 3072) throws -> (image: CIImage, box: CGRect) {
        let extent = image.extent
        guard !extent.isEmpty, !extent.isInfinite else { throw Failure.invalidImage }
        let scale = min(1, maxSide / max(extent.width, extent.height))
        let small = image.transformed(by: CGAffineTransform(translationX: -extent.minX, y: -extent.minY))
            .applyingFilter("CILanczosScaleTransform", parameters: ["inputScale": scale, "inputAspectRatio": 1])
        let full = CGRect(x: 0, y: 0, width: (extent.width * scale).rounded(.down), height: (extent.height * scale).rounded(.down))
        guard full.width > 8, full.height > 8, let cg = context.createCGImage(scale < 1 ? small : image.transformed(by: CGAffineTransform(translationX: -extent.minX, y: -extent.minY)), from: full,
            format: .RGBA8, colorSpace: image.colorSpace?.model == .rgb ? image.colorSpace : CGColorSpace(name: CGColorSpace.sRGB)) else { throw Failure.invalidImage }
        let handler = VNImageRequestHandler(cgImage: cg, options: [:])
        let request = VNGenerateForegroundInstanceMaskRequest()
        try handler.perform([request])
        guard let found = request.results?.first, !found.allInstances.isEmpty else { throw Failure.notFound }
        let buffer = try found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler)
        /* 遮罩是數值不是顏色：不能讓系統當成有色彩空間的灰階去換算 */
        let raw = CIImage(cvPixelBuffer: buffer, options: [.colorSpace: NSNull()])
        /* 主體切到照片邊框時，系統給的遮罩在最外面一兩格會淡掉，貼到別的底上就是一條細線：邊框那兩格改用往內兩格的值 */
        let inset = raw.extent.insetBy(dx: 2, dy: 2)
        let mask = fit(raw.cropped(to: inset).clampedToExtent().cropped(to: raw.extent), width: full.width, height: full.height, clampEdges: true)
        /* 主體的範圍：在長邊 512 的小圖上找，四周多留一點給半透明的邊 */
        let k = min(1, 512 / max(full.width, full.height)), tw = max(1, Int(full.width * k)), th = max(1, Int(full.height * k))
        var tiny = [UInt8](repeating: 0, count: tw * th * 4)
        context.render(mask.transformed(by: CGAffineTransform(scaleX: CGFloat(tw) / full.width, y: CGFloat(th) / full.height)), toBitmap: &tiny, rowBytes: tw * 4,
                       bounds: CGRect(x: 0, y: 0, width: tw, height: th), format: .RGBA8, colorSpace: nil)
        var x0 = tw, x1 = -1, y0 = th, y1 = -1
        for y in 0..<th { for x in 0..<tw where tiny[(y * tw + x) * 4] > 12 { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) } }
        guard x1 >= x0, y1 >= y0 else { throw Failure.notFound }
        let left = CGFloat(max(0, x0 - 2)) / CGFloat(tw), right = CGFloat(min(tw, x1 + 3)) / CGFloat(tw)
        let top = CGFloat(max(0, y0 - 2)) / CGFloat(th), bottom = CGFloat(min(th, y1 + 3)) / CGFloat(th)
        /* render 出來的列是由上往下，CIImage 的 y 是由下往上 */
        let crop = CGRect(x: left * full.width, y: (1 - bottom) * full.height, width: (right - left) * full.width, height: (bottom - top) * full.height).integral.intersection(full)
        let photo = CIImage(cgImage: cg)
        guard let solid = solidKernel?.apply(extent: full, arguments: [photo, mask]) else { throw Failure.invalidImage }
        let near = solid.clampedToExtent().applyingGaussianBlur(sigma: max(2, max(full.width, full.height) / 420)).cropped(to: full)
        /* 毛邊寬的地方，最外圈離主體太遠、近的那份補不到：再用範圍大四倍的那一份 */
        let far = solid.clampedToExtent().applyingGaussianBlur(sigma: max(8, max(full.width, full.height) / 105)).cropped(to: full)
        guard let clean = cleanKernel?.apply(extent: full, arguments: [photo, mask, near, far]) else { throw Failure.invalidImage }
        let box = CGRect(x: crop.minX / full.width, y: 1 - crop.maxY / full.height, width: crop.width / full.width, height: crop.height / full.height)
        return (clean.cropped(to: crop).transformed(by: CGAffineTransform(translationX: -crop.minX, y: -crop.minY)), box)
    }
    private static let solidKernel = CIColorKernel(source: """
        kernel vec4 solid(__sample p, __sample m) { float w = smoothstep(0.9, 1.0, m.r); return vec4(p.rgb * w, w); }
        """)
    private static let cleanKernel = CIColorKernel(source: """
        kernel vec4 clean(__sample p, __sample m, __sample n, __sample f) {
            float a = clamp(m.r, 0.0, 1.0);
            vec3 inside = mix(f.rgb / max(f.a, 0.0001), n.rgb / max(n.a, 0.0001), smoothstep(0.01, 0.12, n.a));
            float t = (1.0 - smoothstep(0.8, 1.0, a)) * smoothstep(0.0, 0.01, f.a);
            return vec4(mix(p.rgb, inside, t) * a, a);
        }
        """)

    static func fit(_ mask: CIImage, width: CGFloat, height: CGFloat, clampEdges: Bool = false) -> CIImage {
        let extent = mask.extent
        let source = clampEdges ? mask.clampedToExtent() : mask
        return source.transformed(by: CGAffineTransform(translationX: -extent.minX, y: -extent.minY))
            .transformed(by: CGAffineTransform(scaleX: width / extent.width, y: height / extent.height))
            .cropped(to: CGRect(x: 0, y: 0, width: width, height: height))
    }

    static func coverage(_ mask: CIImage, width: Int, height: Int, context: CIContext) -> Data? {
        guard (1...16384).contains(width), (1...16384).contains(height), width * height <= 25_000_000,
              !mask.extent.isEmpty, !mask.extent.isInfinite,
              let srgb = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        let image = fit(mask, width: CGFloat(width), height: CGFloat(height), clampEdges: true)
        let rows = max(1, 262_144 / width)
        var alpha = Data(count: width * height)
        var band = [UInt8](repeating: 0, count: rows * width * 4)
        for top in stride(from: 0, to: height, by: rows) {
            let count = min(rows, height - top)
            let bounds = CGRect(x: 0, y: height - top - count, width: width, height: count)
            context.render(image, toBitmap: &band, rowBytes: width * 4, bounds: bounds, format: .RGBA8, colorSpace: srgb)
            for row in 0..<count {
                for x in 0..<width {
                    alpha[(top + row) * width + x] = band[(row * width + x) * 4]
                }
            }
        }
        return alpha
    }
}

private extension CIImage {
    func renderedMaximum(using context: CIContext) -> UInt8? {
        guard !extent.isEmpty else { return nil }
        var pixel = [UInt8](repeating: 0, count: 4)
        context.render(self, toBitmap: &pixel, rowBytes: 4, bounds: extent, format: .RGBA8, colorSpace: nil)
        return pixel[0]
    }
}
