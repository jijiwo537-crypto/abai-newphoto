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

    /// 每張照片的檔案路徑（畫圖引擎網頁用路徑讀照片）
    private(set) var paths: [String: String] = [:]
    init(state: [String: Any], images: [String: CGImage], paths: [String: String] = [:], regionSrc: [String: String] = [:], core: ABAICore = .shared) {
        self.core = core; self.state = state; self.regionSrc = regionSrc; self.paths = paths
        for (k, v) in images { setImage(k, v) }
    }
    deinit {
        let ids = Array(nativeIDs.values), host = core.host
        _ = core.run { _, _ in ids.forEach { host.removeImage($0) } }
    }

    func setImage(_ key: String, _ img: CGImage, path: String? = nil) {
        if let p = path { paths[key] = p }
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

    /// 放掉一張照片（原生畫布的圖片代號一起收）
    func removeImage(_ key: String) {
        images[key] = nil; paths[key] = nil
        if let id = nativeIDs.removeValue(forKey: key) { let host = core.host; _ = core.run { _, _ in host.removeImage(id) } }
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

    /// 給畫圖引擎網頁的要求（JSON）：作品狀態、照片網址（abai://file/路徑）、照片區對照、倍率
    func webRenderRequest(scale: Double) -> String {
        var imgs: [String: String] = [:]
        for (k, p) in paths {
            let enc = p.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? p
            imgs[k] = "abai://file" + (enc.hasPrefix("/") ? enc : "/" + enc)
        }
        let req: [String: Any] = ["state": stateJSON, "images": imgs, "regionSrc": regionSrc, "scale": scale.isFinite && scale > 0 ? scale : 1]
        guard let d = try? JSONSerialization.data(withJSONObject: req), let s = String(data: d, encoding: .utf8) else { return "{}" }
        return s
    }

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

    // MARK: 版面操作（邏輯在共用核心 utils/collageActions、collageHoleGen：跟網頁按同一個按鈕結果一樣）
    /// 滿版與其他排版各記各的圖案數量（網頁的 fullCountRef／otherCountRef，不存進作品）
    private var fullCount: Int?, otherCount: Int?
    private func num(_ k: String, _ d: Double) -> Double { (state[k] as? NSNumber)?.doubleValue ?? d }
    private func callCore(_ fn: String, _ arg: [String: Any]) -> [String: Any]? {
        guard JSONSerialization.isValidJSONObject(arg), let d = try? JSONSerialization.data(withJSONObject: arg), let js = String(data: d, encoding: .utf8) else { return nil }
        let out: String?? = core.run { ctx, _ in
            ctx.setObject(js, forKeyedSubscript: "__arg" as NSString)
            return ctx.evaluateScript("JSON.stringify(ABAICore.\(fn)(JSON.parse(__arg)))")?.toString()
        }
        guard let s = out ?? nil, let data = s.data(using: .utf8) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }
    /// 重新灑圖案（共用核心 randomHoles）
    private func regenerateHoles(layout: String, count: Int, canvasRatio: String) {
        guard let im = state["imageState"] as? [String: Any] else { return }
        let inp: [String: Any] = ["imageState": ["baseW": im["baseW"] ?? 0, "baseH": im["baseH"] ?? 0, "globalScale": im["globalScale"] ?? 1],
                                  "holeSize": num("holeSize", 50), "layout": layout, "maskScale": num("maskScale", 0.5), "canvasRatio": canvasRatio, "count": count]
        guard JSONSerialization.isValidJSONObject(inp), let d = try? JSONSerialization.data(withJSONObject: inp), let js = String(data: d, encoding: .utf8) else { return }
        let out: String?? = core.run { ctx, _ in
            ctx.setObject(js, forKeyedSubscript: "__arg" as NSString)
            return ctx.evaluateScript("JSON.stringify(ABAICore.randomHoles(JSON.parse(__arg)))")?.toString()
        }
        guard let s = out ?? nil, let data = s.data(using: .utf8), let holes = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return }
        state["holes"] = holes
    }
    /// 呼叫共用核心的函式（參數照順序），回傳結果（JSON 能表示的值）
    func coreCall(_ fn: String, _ args: [Any]) -> Any? {
        guard JSONSerialization.isValidJSONObject(args), let d = try? JSONSerialization.data(withJSONObject: args), let js = String(data: d, encoding: .utf8) else { return nil }
        let out: String?? = core.run { ctx, _ in
            ctx.setObject(js, forKeyedSubscript: "__args" as NSString)
            return ctx.evaluateScript("(function(){ var f = ABAICore['\(fn)']; return typeof f === 'function' ? JSON.stringify([f.apply(null, JSON.parse(__args))]) : null })()")?.toString()
        }
        guard let s = out ?? nil, let data = s.data(using: .utf8), let arr = (try? JSONSerialization.jsonObject(with: data)) as? [Any] else { return nil }
        return arr.first
    }
    var maskScale: Double { num("maskScale", 0.5) }
    /// 佔比滑桿：位置、最大值、文字、是否停用（共用核心 occupancySlider）
    func occupancy() -> (value: Double, max: Double, label: String, disabled: Bool) {
        let r = coreCall("occupancySlider", [layout, maskScale]) as? [String: Any]
        return ((r?["value"] as? NSNumber)?.doubleValue ?? 0, (r?["max"] as? NSNumber)?.doubleValue ?? 100, r?["label"] as? String ?? "", r?["disabled"] as? Bool ?? false)
    }
    /// 拖佔比滑桿（拖動中每一格呼叫；開始拖之前呼叫 checkpoint 記一步）：回傳新的文字
    func setOccupancy(slider v: Double) -> String {
        guard let k = (coreCall("occupancyFromSlider", [layout, v]) as? NSNumber)?.doubleValue, k.isFinite, k > 0 else { return occupancy().label }
        state["maskScale"] = k
        return coreCall("occupancyLabel", [layout, k]) as? String ?? ""
    }
    var maskColor: String { state["maskColor"] as? String ?? "#A8C3E6" }
    /// 換遮罩顏色：跟網頁一樣發光顏色一起換成同一色（紋理顏色沒手動挑過的，畫的時候自動跟著遮罩色算）
    func setMaskColor(_ c: String) { state["maskColor"] = c; state["holeGlowColor"] = c }
    /// 紋理面板的內容（共用核心 textureModel）
    private var textureFields: [String: Any] {
        var t: [String: Any] = [:]
        for k in ["patternType", "maskColor", "dotColor", "dotSize", "dotGap", "dotSquash", "stripeN", "stripeDir", "stripeA", "stripeB", "maskImageState", "layout"] { if let v = state[k], !(v is NSNull) { t[k] = v } }
        return t
    }
    func textureModel() -> [String: Any] { coreCall("textureModel", [textureFields]) as? [String: Any] ?? [:] }
    /// 把共用核心算出來要改的欄位蓋上去
    private func patch(_ p: [String: Any]?) { for (k, v) in p ?? [:] { state[k] = v } }
    func selectTexture(_ t: String) { patch(coreCall("selectTexture", [textureFields, t]) as? [String: Any]) }
    func textureSlider(_ key: String, _ v: Double) { patch(coreCall("textureSlider", [key, v]) as? [String: Any]) }
    func setStripeDir(_ d: String) { state["stripeDir"] = d }
    /// 紋理顏色（dotColor／stripeA／stripeB：網頁存的是「手動挑的」，畫的時候沒挑就自動算）
    func setTextureColor(_ key: String, _ c: String) { state[key] = c }
    var canvasRatio: String { state["canvasRatio"] as? String ?? "4:5" }
    func ratioButtons() -> [[String: Any]] { coreCall("ratioButtons", [canvasRatio]) as? [[String: Any]] ?? [] }
    /// 按了比例按鈕（共用核心 nextCanvasRatio）：有變才記一步。照片區是橫式時預設選橫式
    @discardableResult
    func tapRatio(portrait: String, landscape: String) -> Bool {
        let regionLandscape = ((state["photoRegion"] as? [String: Any])?["landscape"] as? Bool) ?? false
        guard let next = coreCall("nextCanvasRatio", [canvasRatio, portrait, landscape, regionLandscape]) as? String, next != canvasRatio else { return false }
        checkpoint(); state["canvasRatio"] = next
        return true
    }
    /// 照片存放處（App 自己的資料夾：草稿之後還讀得到；系統選擇器給的暫存檔會被清掉）
    static func persistPhoto(_ src: URL) -> URL? {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("collage-photos", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let dst = dir.appendingPathComponent(UUID().uuidString + "." + (src.pathExtension.isEmpty ? "jpg" : src.pathExtension.lowercased()))
        do { try FileManager.default.copyItem(at: src, to: dst); return dst } catch { return nil }
    }
    /// 自訂遮罩圖（網頁 handleMaskImageUpload）：記一步、換上遮罩圖、照共用核心 customMaskTransform 鋪滿遮罩那一塊
    func setCustomMask(path: String, image: CGImage) {
        guard let im = state["imageState"] as? [String: Any] else { return }
        // 每張遮罩圖一個代號：復原回上一張時，照片代號還指向原本那張
        let key = "mask:" + UUID().uuidString
        let t = coreCall("customMaskTransform", [layout, im["baseW"] ?? 0, im["baseH"] ?? 0, maskScale, canvasRatio, image.width, image.height])
        checkpoint()
        setImage(key, image, path: path)
        state["maskImageState"] = ["src": path, "img": ["__img": key]]
        if let t = t { state["maskTransform"] = t }
    }
    /// 更換圖片（網頁版面「更換圖片」：排版不動；底圖照共用核心 placeBasePhoto 放好、重新灑圖案、復原紀錄從這裡重新開始）
    func replaceBase(path: String, image: CGImage, width w0: Int, height h0: Int) {
        let count = Int(num("holeCount", Double((state["holes"] as? [Any])?.count ?? 8)))
        let inp: [String: Any] = ["layout": layout, "canvasRatio": canvasRatio, "canvasRatioBeforeFull": state["canvasRatioBeforeFull"] ?? NSNull(),
                                  "maskScale": maskScale, "holeCount": count, "fullCount": fullCount ?? count, "otherCount": otherCount ?? count, "preserveLayout": true]
        guard let r = coreCall("placeBasePhoto", [inp, w0, h0]) as? [String: Any], var im = r["imageState"] as? [String: Any] else { return }
        let oldKey = ((state["imageState"] as? [String: Any])?["img"] as? [String: Any])?["__img"] as? String
        let key = "base:" + UUID().uuidString
        setImage(key, image, path: path)
        im["img"] = ["__img": key]; im["vid"] = false
        state["imageState"] = im
        state["imageTransform"] = r["imageTransform"] ?? NSNull()
        for k in ["canvasRatio", "canvasRatioBeforeFull", "holeCount"] { state[k] = r[k] ?? NSNull() }
        fullCount = (r["fullCount"] as? NSNumber)?.intValue; otherCount = (r["otherCount"] as? NSNumber)?.intValue
        // 照片區：這一張（網頁 setPhotoRegion：grid、第 0 個範本、直橫看照片）
        state["photoRegion"] = ["photos": [["src": path, "width": w0, "height": h0]], "arrangement": "grid", "templateIndex": 0, "multi": false, "landscape": w0 > h0] as [String: Any]
        regionSrc = [path: key]
        regenerateHoles(layout: layout, count: (r["holeCount"] as? NSNumber)?.intValue ?? count, canvasRatio: canvasRatio)
        undoStack.removeAll(); redoStack.removeAll()
        // 復原紀錄清掉了，舊的底圖不會再用到：馬上放掉（換很多次也不會越吃越多記憶體）
        if let k = oldKey, k != key { removeImage(k) }
    }
    /// 還原素色（網頁「還原素色」按鈕）
    func clearCustomMask() { guard state["maskImageState"] != nil, !(state["maskImageState"] is NSNull) else { return }; checkpoint(); state["maskImageState"] = NSNull() }
    var hasCustomMask: Bool { (state["maskImageState"] as? [String: Any]) != nil }

    // MARK: 圖案分頁（規則在共用核心 patternModel／pickPattern／rotateAllHoles，跟網頁同一份）
    private var patternFields: [String: Any] {
        var t: [String: Any] = [:]
        for k in ["layout", "holeType", "holeSize", "holeCount", "sizeJitter", "holeAngle", "holeGlow", "holeGlowColor", "linkMode", "linkColor", "maskColor", "customText"] {
            if let v = state[k], !(v is NSNull) { t[k] = v }
        }
        return t
    }
    func patternModel() -> [String: Any] { coreCall("patternModel", [patternFields]) as? [String: Any] ?? [:] }
    /// 選了圖案（每種圖案有自己的起始大小）
    func pickPattern(_ id: String) { patch(coreCall("pickPattern", [layout, id]) as? [String: Any]) }
    /// 拖圖案的滑桿：數量變了重新灑（跟網頁一樣拖的時候每一格都灑）；角度是整組一起轉
    func setPatternSlider(_ key: String, _ v: Double) {
        switch key {
        case "holeCount":
            let n = Int(v.rounded())
            guard n != Int(num("holeCount", 15)) else { return }
            state["holeCount"] = n
            regenerateHoles(layout: layout, count: n, canvasRatio: canvasRatio)
        case "holeAngle":
            let nv = v.rounded()
            if let holes = coreCall("rotateAllHoles", [state["holes"] ?? [], num("holeAngle", 0), nv]) as? [[String: Any]] { state["holes"] = holes }
            state["holeAngle"] = nv
        case "holeSize": state["holeSize"] = v
        case "sizeJitter": state["sizeJitter"] = v
        case "holeGlow": state["holeGlow"] = v.rounded()
        default: break
        }
    }
    func setLinkMode(_ m: String) { state["linkMode"] = m }
    func setCustomText(_ t: String) { state["customText"] = String(t.prefix(15)) }   // 網頁 maxLength 15
    /// 發光顏色、連線顏色
    func setPatternColor(_ key: String, _ c: String) { state[key] = c }

    /// 目前的排版
    var layout: String { state["layout"] as? String ?? "mask-bottom" }
    /// 點了排版按鈕：回傳有沒有改（有改就已經記了一步復原）
    @discardableResult
    func switchLayout(to target: String) -> Bool {
        let count = Int(num("holeCount", Double((state["holes"] as? [Any])?.count ?? 8)))
        let inp: [String: Any] = ["layout": layout, "target": target, "canvasRatio": state["canvasRatio"] as? String ?? "4:5",
                                  "canvasRatioBeforeFull": state["canvasRatioBeforeFull"] ?? NSNull(), "holeCount": count,
                                  "holeSize": num("holeSize", 50), "maskScale": num("maskScale", 0.5),
                                  "fullCount": fullCount ?? count, "otherCount": otherCount ?? count]
        guard let r = callCore("switchLayout", inp) else { return false }
        let ratioChanged = (r["canvasRatio"] as? String) != (state["canvasRatio"] as? String)
        if (r["unchanged"] as? Bool) == true && !ratioChanged { return false }
        checkpoint()
        for k in ["layout", "canvasRatio", "canvasRatioBeforeFull", "holeCount", "holeSize", "maskScale"] { state[k] = r[k] ?? NSNull() }
        if (r["unchanged"] as? Bool) == true { return true }
        fullCount = (r["fullCount"] as? NSNumber)?.intValue; otherCount = (r["otherCount"] as? NSNumber)?.intValue
        // 網頁：數量沒變就在按鈕裡重灑；數量變了由「數量改變」那條路重灑 —— 兩條路的參數都是新的排版、數量、比例
        let reg = r["regenerate"] as? [String: Any]
        regenerateHoles(layout: reg?["layout"] as? String ?? (r["layout"] as? String ?? target),
                        count: (reg?["count"] as? NSNumber)?.intValue ?? (r["holeCount"] as? NSNumber)?.intValue ?? count,
                        canvasRatio: reg?["canvasRatio"] as? String ?? (r["canvasRatio"] as? String ?? "4:5"))
        return true
    }

    /// 物件的框（作品座標，旋轉角度）：選取框用
    func objectFrame(id: String) -> (rect: CGRect, rot: CGFloat)? {
        guard let objs = state["objects"] as? [[String: Any]], let o = objs.first(where: { ($0["id"] as? String) == id }) else { return nil }
        func n(_ k: String) -> CGFloat { CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }
        return (CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h")), n("rot"))
    }
}
