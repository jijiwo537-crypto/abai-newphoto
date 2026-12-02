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
