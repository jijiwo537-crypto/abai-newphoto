import Foundation

/// 創意拼圖的版面幾何（utils/collageGeometry.ts）逐行移植：畫布比例、遮罩區、照片區、四周包圍、自訂遮罩照片的位置。
/// 跟網頁逐位元比對（tests/native-parity/layout）。
enum ABAICollageGeometry {
    static let AROUND = "mask-around", FULL = "image-full"
    static let ratioValues: [String: Double] = ["1:1": 1, "3:4": 3.0 / 4, "4:3": 4.0 / 3, "2:3": 2.0 / 3, "3:2": 3.0 / 2, "4:5": 4.0 / 5, "5:4": 5.0 / 4, "9:16": 9.0 / 16, "16:9": 16.0 / 9]
    static func canvasRatioValue(_ r: String?) -> Double { r.flatMap { ratioValues[$0] } ?? 1 }
    static func cropSizeToRatio(_ w: Double, _ h: Double, _ ratio: String?) -> (w: Double, h: Double) {
        let r = canvasRatioValue(ratio)
        if w / max(1, h) > r { return (h * r, h) }
        return (w, w / r)
    }
    static func aroundK(_ b: Double) -> Double { 1 / (1 + 2 * max(0, b)) }
    static func aroundB(_ k: Double) -> Double { max(0, (1 / max(0.01, k) - 1) / 2) }
    /// JavaScript 的 Math.round：.5 往正無窮
    static func jsRound(_ v: Double) -> Double { (v + 0.5).rounded(.down) }

    struct MaskDims { var mw, mh, padX, padY: Double }
    static func maskDims(_ layout: String, _ bw: Double, _ bh: Double, _ maskScale: Double) -> MaskDims {
        if layout == AROUND {
            let k = max(0.05, min(1, maskScale))
            return MaskDims(mw: jsRound(bw), mh: jsRound(bh), padX: jsRound(bw * (1 - k) / 2), padY: jsRound(bh * (1 - k) / 2))
        }
        return MaskDims(mw: jsRound(bw * (layout.contains("left") || layout.contains("right") ? maskScale : 1)),
                        mh: jsRound(bh * (layout.contains("top") || layout.contains("bottom") ? maskScale : 1)), padX: 0, padY: 0)
    }

    struct Geometry: Equatable { var cw, ch, iw, ih, mw, mh, ix, iy, mx, my, padX, padY: Double }
    static func layoutGeometry(_ layout: String, _ bw: Double, _ bh: Double, _ maskScale: Double, _ ratio: String? = nil) -> Geometry {
        let legacy = maskDims(layout, bw, bh, maskScale)
        let native: (w: Double, h: Double) = layout == "mask-bottom" || layout == "mask-top" ? (bw, bh + legacy.mh)
            : layout == "mask-right" || layout == "mask-left" ? (bw + legacy.mw, bh)
            : layout == AROUND ? (legacy.mw, legacy.mh) : (bw, bh)
        let size = (ratio?.isEmpty == false) ? cropSizeToRatio(native.w, native.h, ratio) : native
        let cw = size.w, ch = size.h
        if layout == FULL { return Geometry(cw: cw, ch: ch, iw: cw, ih: ch, mw: 0, mh: 0, ix: 0, iy: 0, mx: 0, my: 0, padX: 0, padY: 0) }
        if layout == AROUND {
            let k = max(0.05, min(1, maskScale)), iw = cw * k, ih = ch * k, padX = (cw - iw) / 2, padY = (ch - ih) / 2
            return Geometry(cw: cw, ch: ch, iw: iw, ih: ih, mw: cw, mh: ch, ix: padX, iy: padY, mx: 0, my: 0, padX: padX, padY: padY)
        }
        let m = max(0.01, maskScale)
        if layout == "mask-bottom" || layout == "mask-top" {
            let iw = cw, ih = ch / (1 + m), mw = cw, mh = ch - ih
            return layout == "mask-bottom"
                ? Geometry(cw: cw, ch: ch, iw: iw, ih: ih, mw: mw, mh: mh, ix: 0, iy: 0, mx: 0, my: ih, padX: 0, padY: 0)
                : Geometry(cw: cw, ch: ch, iw: iw, ih: ih, mw: mw, mh: mh, ix: 0, iy: mh, mx: 0, my: 0, padX: 0, padY: 0)
        }
        let iw = cw / (1 + m), ih = ch, mw = cw - iw, mh = ch
        return layout == "mask-right"
            ? Geometry(cw: cw, ch: ch, iw: iw, ih: ih, mw: mw, mh: mh, ix: 0, iy: 0, mx: iw, my: 0, padX: 0, padY: 0)
            : Geometry(cw: cw, ch: ch, iw: iw, ih: ih, mw: mw, mh: mh, ix: mw, iy: 0, mx: 0, my: 0, padX: 0, padY: 0)
    }
    static func creativePreviewFit(_ stageW: Double, _ stageH: Double, _ w: Double, _ h: Double) -> Double {
        min(max(1, stageW - 32) / w, max(1, stageH - 32) / h)
    }
    struct MaskPhoto { var x, y, w, h, frameW, frameH: Double }
    /// t：舊草稿沒有 frameW／frameH 時給 nil
    static func resolveMaskPhotoTransform(_ t: MaskPhoto?, _ iw: Double, _ ih: Double, _ fw: Double, _ fh: Double) -> MaskPhoto {
        let cover = max(fw / max(1, iw), fh / max(1, ih))
        guard let t = t, t.frameW != 0, t.frameH != 0 else {
            let w = iw * cover, h = ih * cover
            return MaskPhoto(x: (fw - w) / 2, y: (fh - h) / 2, w: w, h: h, frameW: fw, frameH: fh)
        }
        let k = max(fw / t.frameW, fh / t.frameH), w = t.w * k, h = t.h * k
        return MaskPhoto(x: min(0, max(fw - w, fw / 2 + (t.x - t.frameW / 2) * k)), y: min(0, max(fh - h, fh / 2 + (t.y - t.frameH / 2) * k)), w: w, h: h, frameW: fw, frameH: fh)
    }
}
