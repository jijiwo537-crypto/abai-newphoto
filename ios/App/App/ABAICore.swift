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
    /// 共用核心裡的畫布 → 原生 ABAICanvas2D（scripts/native-core/canvas-shim.js）
    let host = ABAICanvasHost()
    private var cache: [String: String] = [:]

    /// path：測試時直接指定檔案；App 裡從 bundle 的 public/native/abai-core.js 載入
    /// navigator：給網頁模組看的裝置資訊（有些排版依 iOS／Mac 分支）；預設跟 App 裡的 iPhone WebView 一樣
    static let iPhoneNavigator: [String: Any] = ["userAgent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", "platform": "iPhone", "maxTouchPoints": 5]
    init(path: String? = nil, navigator: [String: Any] = ABAICore.iPhoneNavigator) {
        queue.sync {
            let url = path.map { URL(fileURLWithPath: $0) } ?? Bundle.main.url(forResource: "abai-core", withExtension: "js", subdirectory: "public/native")
            // App 裡：包在 App 裡的字體先登記（跟網頁 styles.css 的 @font-face 一樣），其他字體用到時由 ABAIFontLoader 下載
            if path == nil, let fonts = Bundle.main.url(forResource: "fonts", withExtension: nil, subdirectory: "public") {
                ABAIFont.register(family: "Inter", weight: 100...900, italic: false, files: [fonts.appendingPathComponent("Inter.woff2")])
                ABAIFont.register(family: "Playfair Display", weight: 400...900, italic: false, files: [fonts.appendingPathComponent("PlayfairDisplay.woff2")])
            }
            guard let u = url, let code = try? String(contentsOf: u, encoding: .utf8), let ctx = JSContext() else { loadError = "找不到 abai-core.js"; return }
            ctx.exceptionHandler = { [weak self] _, e in self?.loadError = e?.toString() }
            host.install(in: ctx)
            // 原生畫布佔太多時：排在核心佇列上（JS 這一段跑完之後）請 JS 回收，不用的畫布會通知原生釋放
            host.onPressure = { [weak self] in
                self?.queue.async { [weak self] in
                    guard let ctx = self?.context, let c = ctx.jsGlobalContextRef else { return }
                    JSGarbageCollect(c); ctx.evaluateScript("typeof __ncSweep === 'function' && __ncSweep()")
                }
            }
            // 波浪、動畫變形改用 Metal（Metal 不能用時 JS 自動走原本路線）
            ABAIGLHost.install(in: ctx, host: host)
            installTimers(ctx)
            ctx.setObject(navigator, forKeyedSubscript: "navigator" as NSString)
            ctx.evaluateScript(code)
            ctx.exceptionHandler = { [weak self] _, e in self?.lastError = e?.toString() }
            context = ctx; core = ctx.objectForKeyedSubscript("ABAICore")
            if core?.isUndefined ?? true { loadError = loadError ?? "abai-core.js 沒有 ABAICore" }
        }
    }
    /// 最近一次呼叫丟出的例外（載入之後）
    private(set) var lastError: String?
    var ready: Bool { core != nil && !(core?.isUndefined ?? true) && loadError == nil }

    private func call(_ fn: String, _ args: [Any]) -> String? {
        queue.sync {
            guard let f = core?.objectForKeyedSubscript(fn), !f.isUndefined else { return nil }
            let r = f.call(withArguments: args)
            return r?.isString == true ? r?.toString() : nil
        }
    }
    /// 網頁模組的 setTimeout／requestIdleCallback（例如失焦模糊在空閒時間補算更好的檔）：排在同一條佇列上執行
    private var timers: [Int: JSManagedValue] = [:]
    private var nextTimer = 1
    private func installTimers(_ ctx: JSContext) {
        // 只抓 virtualMachine（不抓 ctx 本身：ctx 會持有這兩個函式，抓 ctx 就變成互相持有、永遠不釋放）
        let vm: JSVirtualMachine = ctx.virtualMachine
        let set: @convention(block) (Double, JSValue) -> Int = { [weak self] ms, fn in
            guard let self = self else { return 0 }
            let id = self.nextTimer; self.nextTimer += 1
            let mv = JSManagedValue(value: fn)
            vm.addManagedReference(mv, withOwner: self)
            self.timers[id] = mv
            self.queue.asyncAfter(deadline: .now() + max(0, ms) / 1000) { [weak self] in
                guard let self = self, let mv = self.timers.removeValue(forKey: id) else { return }
                mv.value?.call(withArguments: [])
                vm.removeManagedReference(mv, withOwner: self)
            }
            return id
        }
        let clear: @convention(block) (Int) -> Void = { [weak self] id in
            guard let self = self, let mv = self.timers.removeValue(forKey: id) else { return }
            vm.removeManagedReference(mv, withOwner: self)
        }
        ctx.setObject(set, forKeyedSubscript: "__ncTimer" as NSString)
        ctx.setObject(clear, forKeyedSubscript: "__ncClear" as NSString)
    }
    /// 在核心的佇列上執行一段工作（可以用 host 建畫布、呼叫核心函式、讀像素）
    func run<T>(_ body: (JSContext, JSValue) -> T) -> T? {
        queue.sync { guard let c = context, let k = core else { return nil }; return body(c, k) }
    }
    /// 請 JavaScriptCore 回收不用的物件（畫布回收後會通知原生釋放點陣）。不能在 JS 正在執行時呼叫：排在核心佇列上
    func collectGarbage() {
        queue.sync {
            guard let ctx = context, let c = ctx.jsGlobalContextRef else { return }
            JSGarbageCollect(c); ctx.evaluateScript("typeof __ncSweep === 'function' && __ncSweep()")
        }
    }
    private static var fontTried = Set<String>()
    private static let fontTriedLock = NSLock()
    /// 用到的字體還沒登記的，照網頁同一份 fontSource（共用核心）下載登記（跟網頁 ensureFont 一樣；檔案有快取）。
    /// 全部完成（成功或失敗）後在主執行緒呼叫 completion；下載失敗只是那個字體用系統字型代替，不會閃退
    func ensureFonts(_ families: [String], completion: @escaping () -> Void) {
        // 試過下載不到的（系統字體、Google 沒有的）這次開 App 不再重試
        Self.fontTriedLock.lock(); let tried = Self.fontTried; Self.fontTriedLock.unlock()
        let need = Array(Set(families.filter { !$0.isEmpty && !ABAIFont.isRegistered($0) && !tried.contains($0) }))
        guard !need.isEmpty else { DispatchQueue.main.async(execute: completion); return }
        let group = DispatchGroup()
        for fam in need {
            let json: String?? = run { ctx, _ in
                ctx.setObject(fam, forKeyedSubscript: "__fam" as NSString)
                return ctx.evaluateScript("JSON.stringify(ABAICore.fontSource(__fam) || null)")?.toString()
            }
            guard let str = json ?? nil, let d = str.data(using: .utf8),
                  let src = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { continue }
            let source = src.compactMapValues { $0 as? String }
            group.enter()
            ABAIFontLoader.load(family: fam, source: source) { ok in
                if !ok { Self.fontTriedLock.lock(); Self.fontTried.insert(fam); Self.fontTriedLock.unlock() }
                group.leave()
            }
        }
        group.notify(queue: .main, execute: completion)
    }
    /// 共用核心的預設字體、符號字體名稱
    var defaultFonts: [String] {
        let r: String?? = run { ctx, _ in ctx.evaluateScript("JSON.stringify([ABAICore.DEFAULT_FONT, ABAICore.SYMBOL_FONT])")?.toString() }
        guard let s = r ?? nil, let d = s.data(using: .utf8), let a = (try? JSONSerialization.jsonObject(with: d)) as? [String] else { return [] }
        return a
    }

    /// 在同一個環境再執行一段程式（測試場景之類）
    @discardableResult
    func evaluate(_ code: String) -> JSValue? { queue.sync { lastError = nil; return context?.evaluateScript(code) } }
    /// 呼叫核心函式（任何回傳型別）
    func invoke(_ fn: String, _ args: [Any]) -> JSValue? {
        queue.sync {
            lastError = nil
            guard let f = core?.objectForKeyedSubscript(fn), !f.isUndefined else { return nil }
            return f.call(withArguments: args)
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
