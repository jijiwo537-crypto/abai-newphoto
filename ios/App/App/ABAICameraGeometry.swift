import CoreGraphics

enum ABAICameraGeometry {
    struct Viewport {
        let pixels: CGSize
        let cropX: CGFloat
        let cropY: CGFloat
    }

    /// 對應 cameraPreviewGeometry。先取實體像素大小，再求原圖中間的裁切比例。
    static func viewport(points: CGSize, displayScale: CGFloat, source: CGSize, limit: CGFloat = 8192) -> Viewport? {
        guard [points.width, points.height, displayScale, source.width, source.height, limit].allSatisfy({ $0.isFinite }),
              points.width > 0, points.height > 0, source.width > 0, source.height > 0, limit >= 1 else { return nil }
        let scale = min(max(1, displayScale), limit / max(1, points.width, points.height))
        let pixels = CGSize(width: max(1, min(limit, ceil(points.width * scale))),
                            height: max(1, min(limit, ceil(points.height * scale))))
        let ratio = (pixels.width / pixels.height) / (source.width / source.height)
        guard ratio.isFinite, ratio > 0 else { return nil }
        return Viewport(pixels: pixels, cropX: min(1, ratio), cropY: min(1, 1 / ratio))
    }

    static func crop(_ extent: CGRect, to pixels: CGSize) -> CGRect? {
        guard !extent.isNull, !extent.isInfinite,
              let layout = viewport(points: pixels, displayScale: 1, source: extent.size) else { return nil }
        let width = extent.width * layout.cropX, height = extent.height * layout.cropY
        let r = CGRect(x: extent.midX - width * 0.5, y: extent.midY - height * 0.5, width: width, height: height).integral
        return r.isEmpty ? nil : r
    }
}
