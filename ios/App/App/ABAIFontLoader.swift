import Foundation
import CryptoKit
import CoreText

/// 下載字體並登記到 ABAIFont：來源跟網頁完全一樣（utils/fonts.ts 的 fontSource：Google Fonts CSS、jsdelivr CSS 或單一字體檔）。
/// CSS 裡每個 @font-face（字重範圍、斜體、unicode-range 分包）照順序下載、登記，等於網頁同一套比對規則。
/// 檔案存在 Application Support／Caches 的 abai-fonts（下載一次之後離線可用）。
enum ABAIFontLoader {
    struct FaceRule { var family: String; var lo: Int; var hi: Int; var italic: Bool; var url: URL }

    /// 解析 @font-face 規則（Google Fonts／一般 CSS）
    static func parseCSS(_ css: String, base: URL?) -> [FaceRule] {
        var out: [FaceRule] = []
        var rest = Substring(css)
        while let r = rest.range(of: "@font-face") {
            rest = rest[r.upperBound...]
            guard let open = rest.firstIndex(of: "{"), let close = rest[open...].firstIndex(of: "}") else { break }
            let body = rest[rest.index(after: open)..<close]
            rest = rest[rest.index(after: close)...]
            var fam = "", lo = 400, hi = 400, italic = false, url: URL?
            for decl in body.split(separator: ";") {
                guard let c = decl.firstIndex(of: ":") else { continue }
                let k = decl[..<c].trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                let v = decl[decl.index(after: c)...].trimmingCharacters(in: .whitespacesAndNewlines)
                switch k {
                case "font-family": fam = v.trimmingCharacters(in: CharacterSet(charactersIn: "\"' "))
                case "font-style": italic = v.lowercased().hasPrefix("italic") || v.lowercased().hasPrefix("oblique")
                case "font-weight":
                    let ws = v.split(separator: " ").compactMap { w -> Int? in w == "normal" ? 400 : w == "bold" ? 700 : Int(w) }
                    if let a = ws.first { lo = a; hi = ws.count > 1 ? ws[1] : a }
                case "src":
                    // 取第一個 url(...)（Google 給 WebKit 的是 woff2）
                    if let u0 = v.range(of: "url(") , let u1 = v[u0.upperBound...].firstIndex(of: ")") {
                        let raw = v[u0.upperBound..<u1].trimmingCharacters(in: CharacterSet(charactersIn: "\"' "))
                        url = URL(string: raw, relativeTo: base)?.absoluteURL
                    }
                default: break
                }
            }
            if !fam.isEmpty, let u = url { out.append(FaceRule(family: fam, lo: lo, hi: hi, italic: italic, url: u)) }
        }
        return out
    }

    static var cacheDir: URL = {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("abai-fonts", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()
    /// 跟 iOS Safari 一樣的 UA：Google Fonts 依 UA 決定給哪種格式、怎麼拆分包，要跟網頁拿到同一份
    static var userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

    private static func fetch(_ url: URL, _ done: @escaping (Data?) -> Void) {
        let name = SHA256.hash(data: Data(url.absoluteString.utf8)).map { String(format: "%02x", $0) }.joined()
        let file = cacheDir.appendingPathComponent(name)
        if let d = try? Data(contentsOf: file), !d.isEmpty { done(d); return }
        var req = URLRequest(url: url, timeoutInterval: 30)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        URLSession.shared.dataTask(with: req) { d, resp, _ in
            guard let d = d, !d.isEmpty, ((resp as? HTTPURLResponse)?.statusCode ?? 200) < 400 else { done(nil); return }
            try? d.write(to: file, options: .atomic)
            done(d)
        }.resume()
    }

    /// 載入一個字體：source 是 fontSource(family) 的結果（url／css／google 其中一個），完成時回傳是否成功
    static func load(family: String, source: [String: String], completion: @escaping (Bool) -> Void) {
        if let u = source["url"].flatMap(URL.init(string:)) {
            fetch(u) { d in
                guard let d = d, let ds = CTFontManagerCreateFontDescriptorsFromData(d as CFData) as? [CTFontDescriptor] else { completion(false); return }
                // 網頁用 new FontFace(family, url) 登記：字重 normal（400），WebKit 遇到粗體會合成
                completion(ABAIFont.register(family: family, weight: 400...400, italic: false, descriptors: ds))
            }
            return
        }
        guard let cssURL = (source["css"] ?? source["google"]).flatMap(URL.init(string:)) else { completion(false); return }
        fetch(cssURL) { data in
            guard let data = data, let css = String(data: data, encoding: .utf8) else { completion(false); return }
            let rules = parseCSS(css, base: cssURL).filter { $0.family.caseInsensitiveCompare(family) == .orderedSame || source["css"] != nil }
            guard !rules.isEmpty else { completion(false); return }
            let group = DispatchGroup(); var blobs = [Data?](repeating: nil, count: rules.count); let lock = NSLock()
            for (i, r) in rules.enumerated() { group.enter(); fetch(r.url) { d in lock.lock(); blobs[i] = d; lock.unlock(); group.leave() } }
            group.notify(queue: .global()) {
                var any = false
                // 照 CSS 順序登記（同一個 @font-face 的分包串成備用清單，等於網頁的 unicode-range）
                for (i, r) in rules.enumerated() {
                    guard let d = blobs[i], let ds = CTFontManagerCreateFontDescriptorsFromData(d as CFData) as? [CTFontDescriptor] else { continue }
                    if ABAIFont.register(family: r.family, weight: r.lo...r.hi, italic: r.italic, descriptors: ds) { any = true }
                }
                completion(any)
            }
        }
    }
}
