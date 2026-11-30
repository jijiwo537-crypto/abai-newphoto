import Foundation
import CoreGraphics
import JavaScriptCore

/// 原生創意拼圖的一份作品：作品狀態（跟網頁 CollageSceneState 同欄位，草稿 JSON 互通）＋照片。
/// 畫面一律由共用核心的 renderSceneJSON 畫（跟網頁同一份程式），點擊由 pickSceneJSON 判定。
/// 照片在 JS 裡是 ABAINativeImage（原生畫布的圖片代號），狀態裡用 {__img: 代號} 指向它。
final class ABAICollageDocument {
    let core: ABAICore
    /// 作品狀態（JSON 物件）
    var state: [String: Any]
    /// 照片區每張照片的 src → 照片代號（網頁的 decodedRegionPhotos）
    var regionSrc: [String: String]
    private var images: [String: CGImage] = [:]
    private var nativeIDs: [String: Int] = [:]

    init(state: [String: Any], images: [String: CGImage], regionSrc: [String: String] = [:], core: ABAICore = .shared) {
        self.core = core; self.state = state; self.regionSrc = regionSrc
        for (k, v) in images { setImage(k, v) }
    }
    deinit {
        let ids = Array(nativeIDs.values), host = core.host
        _ = core.run { _, _ in ids.forEach { host.removeImage($0) } }
    }

    func setImage(_ key: String, _ img: CGImage) {
        images[key] = img
        let host = core.host
        if let old = nativeIDs[key] { _ = core.run { _, _ in host.removeImage(old) } }
        nativeIDs[key] = core.run { _, _ in host.addImage(img) } ?? 0
    }

    var stateJSON: String {
        guard JSONSerialization.isValidJSONObject(state), let d = try? JSONSerialization.data(withJSONObject: state) else { return "{}" }
        return String(data: d, encoding: .utf8) ?? "{}"
    }
    /// JS 物件字面值：{"代號": new ABAINativeImage(id, w, h), …}
    private var imagesJS: String {
        "{" + nativeIDs.compactMap { k, id -> String? in
            guard let img = images[k], let key = try? JSONSerialization.data(withJSONObject: [k]), let ks = String(data: key, encoding: .utf8) else { return nil }
            return "\(ks.dropFirst().dropLast()): new ABAINativeImage(\(id), \(img.width), \(img.height))"
        }.joined(separator: ",") + "}"
    }
    private var regionJS: String {
        guard let d = try? JSONSerialization.data(withJSONObject: regionSrc) else { return "{}" }
        return String(data: d, encoding: .utf8) ?? "{}"
    }

    /// 畫整張：scale＝相對於作品原始尺寸的倍率（預覽依螢幕像素、存檔依成品）。失敗回傳 nil，不會閃退
    func render(scale: Double) -> CGImage? {
        let json = stateJSON, imgs = imagesJS, region = regionJS, host = core.host
        let out: CGImage?? = core.run { ctx, _ in
            ctx.setObject(json, forKeyedSubscript: "__collageState" as NSString)
            let r = ctx.evaluateScript("ABAICore.renderSceneJSON(__collageState, \(scale.isFinite && scale > 0 ? scale : 1), \(imgs), \(region))")
            guard let id = r?.objectForKeyedSubscript("_id")?.toNumber()?.intValue else { return nil }
            return host.canvas(id)?.makeImage()
        }
        return out ?? nil
    }

    /// 作品座標 (x, y) 點到什麼：kind＝object／hole／photo／none（跟網頁同順序）
    func pick(x: Double, y: Double) -> [String: Any] {
        let json = stateJSON, imgs = imagesJS
        let s: String?? = core.run { ctx, _ in
            ctx.setObject(json, forKeyedSubscript: "__collageState" as NSString)
            return ctx.evaluateScript("ABAICore.pickSceneJSON(__collageState, \(x.isFinite ? x : -1), \(y.isFinite ? y : -1), \(imgs))")?.toString()
        }
        guard let str = s ?? nil, let d = str.data(using: .utf8), let obj = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return ["kind": "none"] }
        return obj
    }

    /// 物件的框（作品座標，旋轉角度）：選取框用
    func objectFrame(id: String) -> (rect: CGRect, rot: CGFloat)? {
        guard let objs = state["objects"] as? [[String: Any]], let o = objs.first(where: { ($0["id"] as? String) == id }) else { return nil }
        func n(_ k: String) -> CGFloat { CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }
        return (CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h")), n("rot"))
    }
}
