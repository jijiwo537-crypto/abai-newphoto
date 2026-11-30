import Foundation
import JavaScriptCore

/// 原生共用核心：用 JavaScriptCore 執行跟網頁同一份的純幾何程式（public/native/abai-core.js，由 scripts/build-native-core.mjs 產生）。
/// 只做計算、不碰畫面（沒有 WebView、沒有 DOM）：圖形的 SVG 路徑之類「網頁跟原生一定要一模一樣」的東西，兩邊永遠同一份來源。
/// JSContext 不是執行緒安全的：所有呼叫都排在同一條佇列上。結果有快取（同樣的參數只算一次）。
final class ABAICore {
    static let shared = ABAICore()
    private let queue = DispatchQueue(label: "abai.core")
    private var context: JSContext?
    private var core: JSValue?
    private(set) var loadError: String?
    private var cache: [String: String] = [:]

    /// path：測試時直接指定檔案；App 裡從 bundle 的 public/native/abai-core.js 載入
    init(path: String? = nil) {
        queue.sync {
            let url = path.map { URL(fileURLWithPath: $0) } ?? Bundle.main.url(forResource: "public/native/abai-core", withExtension: "js")
            guard let u = url, let code = try? String(contentsOf: u, encoding: .utf8), let ctx = JSContext() else { loadError = "找不到 abai-core.js"; return }
            ctx.exceptionHandler = { [weak self] _, e in self?.loadError = e?.toString() }
            ctx.evaluateScript(code)
            context = ctx; core = ctx.objectForKeyedSubscript("ABAICore")
            if core?.isUndefined ?? true { loadError = loadError ?? "abai-core.js 沒有 ABAICore" }
        }
    }
    var ready: Bool { core != nil && !(core?.isUndefined ?? true) && loadError == nil }

    private func call(_ fn: String, _ args: [Any]) -> String? {
        queue.sync {
            guard let f = core?.objectForKeyedSubscript(fn), !f.isUndefined else { return nil }
            let r = f.call(withArguments: args)
            return r?.isString == true ? r?.toString() : nil
        }
    }
    /// 挖洞圖案（utils/holeShapes.fillShapePath）錄下來的路徑指令，交給 ABAICanvas2D.replay 畫
    func holeShapeOps(_ type: String, _ cx: Double, _ cy: Double, _ size: Double) -> [[Any]]? {
        guard let json = call("holeShapeOps", [type, cx, cy, size]), let d = json.data(using: .utf8) else { return nil }
        return try? JSONSerialization.jsonObject(with: d) as? [[Any]]
    }
    /// 網頁 shapePathD（utils/shapePaths）：圖形的 SVG d 字串
    func shapePathD(_ kind: String, _ w: Double, _ h: Double, gridBaseW: Double? = nil, gridBaseH: Double? = nil, gridDotRadius: Double? = nil, ringReveal: Double? = nil) -> String? {
        var args: [Any] = [kind, w, h]
        for v in [gridBaseW, gridBaseH, gridDotRadius, ringReveal] { if let v = v { args.append(v) } else { args.append(JSValue(undefinedIn: context) as Any) } }
        let key = "\(kind)|\(w)|\(h)|\(gridBaseW ?? -1)|\(gridBaseH ?? -1)|\(gridDotRadius ?? -1)|\(ringReveal ?? -1)"
        if let c = queue.sync(execute: { cache[key] }) { return c }
        let d = call("shapePathD", args)
        if let d = d { queue.sync { if cache.count > 512 { cache.removeAll() }; cache[key] = d } }
        return d
    }
}
