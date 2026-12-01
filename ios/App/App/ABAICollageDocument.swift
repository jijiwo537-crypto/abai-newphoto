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

    /// 作品用到的字體（物件的 fontFamily＋預設字體、符號字體）
    var fontFamilies: [String] {
        let objs = state["objects"] as? [[String: Any]] ?? []
        return objs.compactMap { $0["fontFamily"] as? String } + core.defaultFonts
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

    /// 要畫的內容（在主執行緒拍下來，背景畫的時候不會跟正在進行的編輯同時讀寫同一份資料）
    struct Snapshot { let json: String; let imgs: String; let region: String }
    func snapshot() -> Snapshot { Snapshot(json: stateJSON, imgs: imagesJS, region: regionJS) }

    /// 畫整張：scale＝相對於作品原始尺寸的倍率（預覽依螢幕像素、存檔依成品）。失敗回傳 nil，不會閃退。可以在背景呼叫（只讀快照）
    func render(_ snap: Snapshot, scale: Double) -> CGImage? {
        let host = core.host
        let out: CGImage?? = core.run { ctx, _ in
            ctx.setObject(snap.json, forKeyedSubscript: "__collageState" as NSString)
            let r = ctx.evaluateScript("ABAICore.renderSceneJSON(__collageState, \(scale.isFinite && scale > 0 ? scale : 1), \(snap.imgs), \(snap.region))")
            guard let id = r?.objectForKeyedSubscript("_id")?.toNumber()?.intValue else { return nil }
            return host.canvas(id)?.makeImage()
        }
        return out ?? nil
    }
    func render(scale: Double) -> CGImage? { render(snapshot(), scale: scale) }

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

    // MARK: 編輯＋復原／重做（跟網頁一樣只記作品內容，不記選取）
    private var undoStack: [[String: Any]] = [], redoStack: [[String: Any]] = []
    var canUndo: Bool { !undoStack.isEmpty }
    var canRedo: Bool { !redoStack.isEmpty }
    /// 記一步（改之前呼叫）：最多 100 步
    func checkpoint() { undoStack.append(state); if undoStack.count > 100 { undoStack.removeFirst() }; redoStack.removeAll() }
    func undo() -> Bool { guard let prev = undoStack.popLast() else { return false }; redoStack.append(state); state = prev; return true }
    func redo() -> Bool { guard let next = redoStack.popLast() else { return false }; undoStack.append(state); state = next; return true }

    /// 改一個物件的欄位（patch 裡的值直接蓋上去）
    func updateObject(id: String, _ patch: [String: Any]) {
        guard var objs = state["objects"] as? [[String: Any]], let i = objs.firstIndex(where: { ($0["id"] as? String) == id }) else { return }
        for (k, v) in patch { objs[i][k] = v }
        state["objects"] = objs
    }
    /// 物件目前的位置（作品座標）
    func objectOrigin(id: String) -> CGPoint? {
        guard let objs = state["objects"] as? [[String: Any]], let o = objs.first(where: { ($0["id"] as? String) == id }) else { return nil }
        return CGPoint(x: (o["x"] as? NSNumber)?.doubleValue ?? 0, y: (o["y"] as? NSNumber)?.doubleValue ?? 0)
    }

    /// 物件的框（作品座標，旋轉角度）：選取框用
    func objectFrame(id: String) -> (rect: CGRect, rot: CGFloat)? {
        guard let objs = state["objects"] as? [[String: Any]], let o = objs.first(where: { ($0["id"] as? String) == id }) else { return nil }
        func n(_ k: String) -> CGFloat { CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }
        return (CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h")), n("rot"))
    }
}
