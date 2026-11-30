import Foundation

/// 創意拼圖的照片區（utils/creativePhotoLayout.ts）逐行移植：版面、裁切、點擊判斷、點陣邊界。
/// 跟網頁逐位元比對（tests/native-parity/layout）。
enum ABAICollageLayout {
    struct Photo: Codable { var src: String; var width: Double; var height: Double; var zoom: Double?; var offsetX: Double?; var offsetY: Double? }
    struct Region { var photos: [Photo]; var arrangement: String = "grid"; var templateIndex: Int? = nil }
    typealias Rect = ABAILayoutTemplates.Rect

    static let PHOTO_LIMIT = 9

    static func templates(_ count: Int) -> [ABAILayoutTemplates.Template] { ABAILayoutTemplates.creative[count] ?? [] }

    static func regionRects(_ region: Region, width: Double = 1, height: Double = 1) -> [Rect] {
        guard let ti = region.templateIndex else { return photoRegionRects(region.photos.count, region.arrangement) }
        let list = templates(region.photos.count)
        guard !list.isEmpty else { return [] }
        let t = ti >= 0 && ti < list.count ? list[ti] : list[0]
        return t.rects.map { r in
            if !r.squareOverlay && r.overlayAspect == nil { return r }
            let side = min(width, height) * 0.3328 * (r.overlayAspect != nil && r.overlayAspect != 1 ? 1.2 : 1)
            let w = side / width, h = side / (r.overlayAspect ?? 1) / height
            var o = r; o.x = r.x + (r.w - w) / 2; o.y = r.y + (r.h - h) / 2; o.w = w; o.h = h
            return o
        }
    }

    static func photoCrop(_ p: Photo, _ w: Double, _ h: Double) -> (sx: Double, sy: Double, sw: Double, sh: Double) {
        let zoom = max(1, min(8, (p.zoom ?? 0) == 0 ? 1 : p.zoom!))
        let scale = max(w / p.width, h / p.height) * zoom
        let sw = w / scale, sh = h / scale
        let sx = max(0, min(p.width - sw, (p.width - sw) / 2 - (p.offsetX ?? 0) * sw))
        let sy = max(0, min(p.height - sh, (p.height - sh) / 2 - (p.offsetY ?? 0) * sh))
        return (sx, sy, sw, sh)
    }

    static func photoRegionRects(_ count: Int, _ arrangement: String = "grid") -> [Rect] {
        let n = min(PHOTO_LIMIT, max(0, count))
        if n == 0 { return [] }
        if n == 1 { return [Rect(x: 0, y: 0, w: 1, h: 1)] }
        let N = Double(n)
        if arrangement == "horizontal" || arrangement == "vertical" {
            return (0..<n).map { i in
                let a = Double(i) / N, b = Double(i + 1) / N
                return arrangement == "horizontal" ? Rect(x: a, y: 0, w: b - a, h: 1) : Rect(x: 0, y: a, w: 1, h: b - a)
            }
        }
        if arrangement == "feature" {
            let tail = photoRegionRects(n - 1, "grid")
            return [Rect(x: 0, y: 0, w: 0.6, h: 1)] + tail.map { Rect(x: 0.6 + $0.x * 0.4, y: $0.y, w: $0.w * 0.4, h: $0.h) }
        }
        let rows = Int(Double(n).squareRoot().rounded(.up))
        let perRow = n / rows, extra = n % rows
        var out: [Rect] = []
        for row in 0..<rows {
            let cols = perRow + (row < extra ? 1 : 0), C = Double(cols), R = Double(rows)
            for col in 0..<cols {
                out.append(Rect(x: Double(col) / C, y: Double(row) / R, w: Double(col + 1) / C - Double(col) / C, h: Double(row + 1) / R - Double(row) / R))
            }
        }
        return out
    }

    static func photoRegionHit(_ rects: [Rect], _ x: Double, _ y: Double) -> Int {
        if x < 0 || y < 0 || x > 1 || y > 1 { return -1 }
        for i in stride(from: rects.count - 1, through: 0, by: -1) {
            let r = rects[i]
            if x >= r.x && y >= r.y && x < r.x + r.w + 1e-10 && y < r.y + r.h + 1e-10 { return i }
        }
        return -1
    }

    /// utils/scenePixelGrid.scenePixelEdge：像素中心落在 [left, right) 才屬於這一格
    static func scenePixelEdge(_ edge: Double, _ scale: Double = 1, _ translation: Double = 0) -> Int {
        Int((edge * scale + translation - 0.5).rounded(.up))
    }
}
