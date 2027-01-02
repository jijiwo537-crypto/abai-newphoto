import UIKit
import WebKit
import Capacitor

/// App 的主畫面。跟 Capacitor 預設的一樣，只多做一件事：
/// 把放在 App 裡的自製外掛（影像核心、相簿、自製相簿畫面、預覽、相機、觸覺、影片、HEIC、RAW、記憶體警告）登記給網頁那邊用。
/// Main.storyboard 的 customClass 指向這裡。
class MainViewController: CAPBridgeViewController {
    /* 放大鏡的正解：WebKit 官方的「文字互動」開關（iOS 14.5 起）。關掉之後網頁上的選字、放大鏡、
       點兩下／點一下半選字整套都不會啟動 —— 不靠猜手勢名稱，所以 iOS 26 改名也不受影響。
       打字時（鍵盤升起）打開，文字框照常能選字、移游標；鍵盤收起就關回去。 */
    override open func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let c = super.webViewConfiguration(for: instanceConfiguration)
        if #available(iOS 14.5, *) { c.preferences.isTextInteractionEnabled = false }
        /* 網頁 → 原生的二進位通道（見 ABAIIOSchemeHandler）。已經有人登記、或是系統自己處理的協定就不登記
           （登記重複會直接丟例外），網頁那邊探不到就照舊走 base64 */
        let io = ABAIIOSchemeHandler.scheme
        if !WKWebView.handlesURLScheme(io) && c.urlSchemeHandler(forURLScheme: io) == nil {
            c.setURLSchemeHandler(ABAIIOSchemeHandler.shared, forURLScheme: io)
        }
        return c
    }
    private func setTextInteraction(_ on: Bool) {
        guard #available(iOS 14.5, *), let web = bridge?.webView else { return }
        if web.configuration.preferences.isTextInteractionEnabled != on { web.configuration.preferences.isTextInteractionEnabled = on }
    }

    /* 原生預覽、原生相機打開時網頁會變透明，透出來的是這個畫面的底色。
       系統預設底色在淺色模式是白的，狀態列那一排就會變成白色色塊 —— 一律固定黑色。 */
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        overrideUserInterfaceStyle = .dark
    }

    /* Capacitor 的「畫面」就是網頁本身；網頁變透明時透出來的是更後面的視窗底色（系統預設白色）。
       視窗和網頁的上一層也一律塗黑。 */
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        view.window?.backgroundColor = .black
        view.superview?.backgroundColor = .black
        watchKeyboardForTextInteraction()
    }

    /// 打字時（鍵盤升起）打開文字互動，文字框照常能選字、移游標；鍵盤收起就關回去
    private var keyboardObservers: [NSObjectProtocol] = []
    func watchKeyboardForTextInteraction() {
        guard keyboardObservers.isEmpty else { return }
        let nc = NotificationCenter.default
        keyboardObservers.append(nc.addObserver(forName: UIResponder.keyboardWillShowNotification, object: nil, queue: .main) { [weak self] _ in self?.setTextInteraction(true) })
        keyboardObservers.append(nc.addObserver(forName: UIResponder.keyboardDidHideNotification, object: nil, queue: .main) { [weak self] _ in self?.setTextInteraction(false) })
    }

    /// 網頁的 alert／confirm：按鈕的字用「好／取消」（Capacitor 寫死成 Ok／Cancel）
    private var panels: WebPanels?
    override open func capacitorDidLoad() {
        if let web = bridge?.webView, let old = web.uiDelegate { let p = WebPanels(old, self); panels = p; web.uiDelegate = p }
        #if DEBUG
        /* 開發版：讓 Mac 的 Safari 網頁檢閱器看得到這個 WebView（iOS 16.4 起預設關閉），
           用來讀實機量測（[abai-perf]）。正式版（Release）不會開 */
        bridge?.webView?.isInspectable = true
        #endif
        let raw = RawDecodePlugin(), preview = NativePreviewPlugin(), collage = NativeCollageLayerPlugin(), camera = NativeCameraPlugin()
        let swap = SwapThumbPlugin(), stage = CrossStagePlugin(), zoom = ToolZoomPlugin(), glass = NativeGlassPlugin()
        /* 每一個會在網頁上面或下面放原生畫面的外掛，照它自己平常離開的那條路收乾淨 */
        dropLayers = {
            func run(_ f: (CAPPluginCall) -> Void, _ o: [String: Any] = [:]) {
                if let c = CAPPluginCall(callbackId: "abai-restart", methodName: "restart", options: o, success: { _, _ in }, error: { _ in }) { f(c) }
            }
            glass.webRestarted()
            run(stage.watch, ["on": false]); run(swap.watch, ["on": false]); run(zoom.off)
            run(raw.closeEditor); run(camera.stop); run(collage.hide); run(preview.hide)
        }
        bridge?.registerPluginInstance(HeicExportPlugin())
        bridge?.registerPluginInstance(raw)
        bridge?.registerPluginInstance(MemoryPressurePlugin())
        bridge?.registerPluginInstance(NativeImagePlugin())
        bridge?.registerPluginInstance(NativePhotosPlugin())
        bridge?.registerPluginInstance(preview)
        bridge?.registerPluginInstance(collage)
        bridge?.registerPluginInstance(camera)
        bridge?.registerPluginInstance(HapticsPlugin())
        bridge?.registerPluginInstance(swap)
        bridge?.registerPluginInstance(stage)
        bridge?.registerPluginInstance(zoom)
        bridge?.registerPluginInstance(glass)
        bridge?.registerPluginInstance(VideoWriterPlugin())
        bridge?.registerPluginInstance(PhotoLibraryPlugin())
        /* 自動測試外掛只在 Debug（模擬器 CI、「更新到手機」裝到自己手機的版本）裡；
           TestFlight／App Store 的 Release 版完全不包含 */
        #if DEBUG
        bridge?.registerPluginInstance(QAPlugin())
        #endif
        bridge?.registerPluginInstance(StabilityPlugin())
        restartWatch = bridge?.webView?.observe(\.isLoading, options: [.new]) { [weak self] web, _ in
            guard let self, web.isLoading else { return }
            if self.pageStarted { self.webRestarted() } else { self.pageStarted = true }
        }
    }

    /* 網頁重新開始時，上一頁的原生按鈕還在（使用者：放到背景很久再回來，開頭 logo 還在，底下那排按鈕卻已經出現）。
       iOS 在背景把網頁程序收掉之後，Capacitor 只會重新載入網頁；原生這一側的按鈕、玻璃、預覽是 App 自己的畫面，沒有人收。
       「網頁開始載入」這件事不管是被系統收掉還是自己重新整理都會發生，所以一律在這一刻收乾淨，等新的網頁自己要才出現。 */
    private var restartWatch: NSKeyValueObservation?, pageStarted = false
    private var dropLayers: (() -> Void)?
    private(set) static var restarts = 0
    private func webRestarted() {
        Self.restarts += 1
        // 舊網頁開的系統相簿、選色視窗：結果已經沒有人收，一起關掉
        if let open = bridge?.viewController?.presentedViewController { open.dismiss(animated: false) }
        dropLayers?()
    }
}

/// 網頁的 alert／confirm 換成自己的按鈕字（跟著 App 的語言，見 utils/nativeGlass 的 alertWords）；其他事情原封不動交給 Capacitor。
/// 樣子跟原本一樣是系統的 UIAlertController。不管框是怎麼不見的（沒有地方可以跳、網頁重新載入時被收掉），一定會回答網頁 ——
/// 沒回答的話 WebKit 會直接讓 App 閃退。
final class WebPanels: NSObject, WKUIDelegate {
    static var ok = "好", cancel = "取消"
    /// 只回答一次；整個框被丟掉時當成取消
    final class Answer { private var f: ((Bool) -> Void)?; init(_ f: @escaping (Bool) -> Void) { self.f = f }; func give(_ v: Bool) { let g = f; f = nil; g?(v) }
        deinit { if let f { DispatchQueue.main.async { f(false) } } } }
    static weak var open: Answer?
    private weak var old: (NSObjectProtocol & WKUIDelegate)?, host: UIViewController?
    init(_ old: WKUIDelegate, _ host: UIViewController) { self.old = old; self.host = host }
    override func responds(to s: Selector!) -> Bool { super.responds(to: s) || (old?.responds(to: s) ?? false) }
    override func forwardingTarget(for s: Selector!) -> Any? { old }
    private func ask(_ text: String, _ both: Bool, _ done: @escaping (Bool) -> Void) {
        let answer = Answer(done); Self.open = answer
        let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        if both { a.addAction(UIAlertAction(title: Self.cancel, style: .default) { _ in answer.give(false) }) }
        a.addAction(UIAlertAction(title: Self.ok, style: .default) { _ in answer.give(true) })
        show(a, answer, 12)
    }
    /// 上一個框正在收的那一瞬間跳不出來：等它收完再跳，不會默默不見
    private func show(_ a: UIAlertController, _ answer: Answer, _ tries: Int) {
        guard var top = host else { answer.give(false); return }
        while let p = top.presentedViewController, !p.isBeingDismissed { top = p }
        if top.presentedViewController != nil {
            guard tries > 0 else { answer.give(false); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.show(a, answer, tries - 1) }
        } else { top.present(a, animated: true) }
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) { ask(message, false) { _ in completionHandler() } }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) { ask(message, true, completionHandler) }
}

/// 網頁 → 原生的二進位通道：`fetch("abai-io://local/put?ext=png", { method: "POST", body: 位元組 })`
/// 直接把位元組寫成暫存檔，回傳 { path, size }。帶 `&path=` 就接在那個檔後面（分段上傳）。
///
/// 以前網頁交檔案給原生只能走外掛的 JSON 訊息：位元組先轉成 base64 字串（大 33%），一段一段送過去再解回來，
/// 一張 2000 多萬像素的成品光是搬過去就要好幾百毫秒。這條通道走 WebKit 自己的資源載入，位元組原封不動。
///
/// 安全與穩定：
/// ‧ 只會寫進 App 自己的暫存資料夾（ABAIImageCore.tempDir），`path` 指到別處一律當成新檔
/// ‧ 寫檔在自己的背景佇列做，不跟影像編碼搶同一條佇列
/// ‧ WKURLSchemeTask 被網頁取消（stop）之後再回應會直接丟例外閃退：所有回應都在主執行緒做，
///   回應前先查是否已經被取消
/// ‧ 網頁那邊會先送一小段探測、讀回比對每個位元組，對不上就整條不用（照舊走 base64），所以這裡出任何問題都只是變慢、不會壞
final class ABAIIOSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "abai-io"
    static let shared = ABAIIOSchemeHandler()
    private let io = DispatchQueue(label: "abai.io", qos: .userInitiated, autoreleaseFrequency: .workItem)
    private let live = DispatchQueue(label: "abai.io.live", qos: .userInteractive, attributes: .concurrent, autoreleaseFrequency: .workItem)
    /// 剛好 size 個位元組（多的不收）
    private static func read(_ s: InputStream, _ size: Int) -> Data {
        guard size > 0 else { return Data() }
        var d = Data(count: size), got = 0; s.open(); defer { s.close() }
        d.withUnsafeMutableBytes { raw in guard let p = raw.bindMemory(to: UInt8.self).baseAddress else { return }
            while got < size { let n = s.read(p + got, maxLength: size - got); if n <= 0 { break }; got += n } }
        return got == size ? d : Data()
    }
    /// 已經被網頁取消的請求（只在主執行緒讀寫）
    private var stopped = Set<ObjectIdentifier>()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task)
        let req = task.request
        guard let url = req.url else { respond(task, id, status: 400, json: ["error": "no url"]); return }
        let method = (req.httpMethod ?? "GET").uppercased()
        if method == "OPTIONS" { respond(task, id, status: 204, body: Data()); return }
        /* 縮放中的影片：一格的像素直接進記憶體，不寫檔 */
        if method == "POST", url.path == "/live" {
            let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? [], get = { (k: String) in q.first { $0.name == k }?.value ?? "" }
            let w = Int(get("w")) ?? 0, h = Int(get("h")) ?? 0, name = get("id"), flip = get("flip") == "1", size = w > 0 && h > 0 && w <= 4096 && h <= 4096 ? w * h * 4 : 0
            let give = { [weak self] (d: Data) in ABAILiveFilms.shared.take(name, d, w: w, h: h, flip: flip) { self?.respond(task, id, status: 200, json: $0) } }
            if let b = req.httpBody { give(b); return }
            let stream = req.httpBodyStream
            live.async { give(stream.map { Self.read($0, size) } ?? Data()) }
            return
        }
        guard method == "POST" || method == "PUT", url.path == "/put" else {
            respond(task, id, status: 404, json: ["error": "not found"]); return
        }
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let rawExt = items.first(where: { $0.name == "ext" })?.value ?? "bin"
        let ext = String(rawExt.lowercased().filter { $0.isLetter || $0.isNumber }.prefix(8))
        let given = items.first(where: { $0.name == "path" })?.value
        let body = req.httpBody
        let stream = body == nil ? req.httpBodyStream : nil
        io.async { [weak self] in
            var out: [String: Any]
            var status = 200
            do {
                let fm = FileManager.default
                var dest = ABAIImageCore.newFileURL(ext: ext.isEmpty ? "bin" : ext)
                var append = false
                if let g = given, let u = ABAIImageCore.fileURL(from: g), Self.inTemp(u), fm.fileExists(atPath: u.path) { dest = u; append = true }
                if !append { fm.createFile(atPath: dest.path, contents: nil) }
                let h = try FileHandle(forWritingTo: dest)
                defer { try? h.close() }
                try h.seekToEnd()
                var got = 0
                if let b = body {
                    if !b.isEmpty { try h.write(contentsOf: b) }
                    got = b.count
                } else if let s = stream {
                    s.open()
                    defer { s.close() }
                    let cap = 1 << 20
                    var buf = [UInt8](repeating: 0, count: cap)
                    while true {
                        let n = s.read(&buf, maxLength: cap)
                        if n < 0 { throw s.streamError ?? ABAIImageCore.CoreError.decode }
                        if n == 0 { break }
                        try h.write(contentsOf: Data(buf[0..<n]))
                        got += n
                    }
                }
                let size = ((try? fm.attributesOfItem(atPath: dest.path))?[.size] as? NSNumber)?.intValue ?? -1
                out = ["path": dest.path, "size": size, "got": got]
            } catch {
                status = 500
                out = ["error": error.localizedDescription]
            }
            DispatchQueue.main.async { self?.respond(task, id, status: status, json: out) }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        stopped.insert(ObjectIdentifier(task))
    }

    private static func inTemp(_ u: URL) -> Bool {
        let root = ABAIImageCore.tempDir.standardizedFileURL.resolvingSymlinksInPath().path
        let p = u.standardizedFileURL.resolvingSymlinksInPath().path
        return p.hasPrefix(root + "/")
    }

    private func respond(_ task: WKURLSchemeTask, _ id: ObjectIdentifier, status: Int, json: [String: Any]) {
        let data = (try? JSONSerialization.data(withJSONObject: json)) ?? Data("{}".utf8)
        respond(task, id, status: status, body: data)
    }

    /// 一律在主執行緒呼叫：已被取消的請求不能再回應（WebKit 會丟例外）
    private func respond(_ task: WKURLSchemeTask, _ id: ObjectIdentifier, status: Int, body: Data) {
        if stopped.remove(id) != nil { return }
        guard let url = task.request.url,
              let r = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: [
                "Content-Type": "application/json",
                "Content-Length": String(body.count),
                "Cache-Control": "no-store",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "POST, PUT, OPTIONS",
                "Access-Control-Allow-Headers": "*",
              ]) else { return }
        task.didReceive(r)
        if !body.isEmpty { task.didReceive(body) }
        task.didFinish()
    }
}
