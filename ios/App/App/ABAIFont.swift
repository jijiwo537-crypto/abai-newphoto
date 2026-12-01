import Foundation
import CoreText
import CoreGraphics

/// 網頁 ctx.font 字串（"italic 700 48px \"Inter\", \"Noto Sans TC\", sans-serif"）→ CoreText 字型。
/// iOS 上的網頁畫布也是用 CoreText 畫字，所以規則照 WebKit：
///  ‧ 字體清單依序找，第一個有的當主字型，其餘（加上系統預設備用清單）當逐字備用 —— 冷門符號、中文字跟網頁一樣落到同一個字型
///  ‧ 要粗體但字型沒有粗體：WebKit 合成粗體（同一行字往右 1 單位再畫一次）
///  ‧ 要斜體但字型沒有斜體：WebKit 合成斜體（傾斜 14°）
///  ‧ App 下載的字體（Google Fonts、jsdelivr；中文字體拆很多小份）用 register 登記：每一份依網頁 CSS 的順序串成同一個字體的備用清單，
///    效果等於網頁的 unicode-range（每一份涵蓋的字不重疊，CoreText 逐字找到的就是網頁會用的那一份）
final class ABAIFont {
    let ctFont: CTFont
    let size: CGFloat
    let syntheticBold: Bool
    /// 要的字重（CSS 100～900）
    let weight: Int
    var wantsBold: Bool { weight >= 600 }
    private let primaryFamily: String
    /// 字體清單依序的字型（主字型、它的分包、後面的家族與分包）：逐字選字型用（跟 WebKit 一樣）
    let chain: [CTFont]
    private var pick: [String: CTFont] = [:]
    private let pickLock = NSLock()
    /// 一個字（含後面的疊加記號）要用哪個字型：清單裡第一個整串都有字形的；都沒有就交給系統備用字型（CTFontCreateForString，WebKit 也是用它）
    func font(for cluster: String) -> CTFont {
        pickLock.lock(); if let f = pick[cluster] { pickLock.unlock(); return f }; pickLock.unlock()
        let u = Array(cluster.utf16)
        var chosen: CTFont? = nil
        for f in chain {
            var glyphs = [CGGlyph](repeating: 0, count: u.count)
            if CTFontGetGlyphsForCharacters(f, u, &glyphs, u.count), !glyphs.contains(0) { chosen = f; break }
        }
        if chosen == nil {
            // 整串沒有的話，至少讓「基本字」用清單裡有的字型（WebKit：疊加記號再各自找）
            let fb = CTFontCreateForString(ctFont, cluster as CFString, CFRange(location: 0, length: u.count))
            chosen = fb
        }
        pickLock.lock(); if pick.count > 4096 { pick.removeAll() }; pick[cluster] = chosen!; pickLock.unlock()
        return chosen!
    }
    /// 這個字型（主字型或備用字型）要不要合成粗體：要粗體、而它本身不是粗體（跟 WebKit 一樣看字型自己的字重）
    func needsFakeBold(_ font: CTFont?) -> Bool {
        guard wantsBold, let font = font else { return false }
        // 彩色字型（表情符號）WebKit 不合成粗體
        if CTFontGetSymbolicTraits(font).contains(.traitColorGlyphs) { return false }
        if (CTFontCopyFamilyName(font) as String) == primaryFamily { return syntheticBold }
        if CTFontGetSymbolicTraits(font).contains(.traitBold) { return false }
        let traits = CTFontCopyTraits(font) as NSDictionary
        let w = (traits[kCTFontWeightTrait as String] as? NSNumber)?.doubleValue ?? 0
        return w < 0.3   // CoreText：semibold ≈ 0.3、bold ≈ 0.4
    }
    var ascent: CGFloat { CTFontGetAscent(ctFont) }
    var descent: CGFloat { CTFontGetDescent(ctFont) }
    /// WebKit 的字型度量是四捨五入過的整數（實測：Inter 44px 上緣 42.63 → 43、下緣 10.61 → 11）
    var intAscent: Int { Int(ascent.rounded()) }
    var intDescent: Int { Int(descent.rounded()) }

    /// 合成斜體：跟 WebKit 一樣只在畫的時候把字形斜 14°，字寬照正體（實測網頁斜體字寬跟正體完全一樣）
    private(set) var fakeItalic = false
    static let obliqueMatrix = CGAffineTransform(a: 1, b: 0, c: tan(14 * .pi / 180), d: 1, tx: 0, ty: 0)
    private init(_ f: CTFont, size: CGFloat, syntheticBold: Bool, weight: Int, chain: [CTFont]) { ctFont = f; self.size = size; self.syntheticBold = syntheticBold; self.weight = weight; primaryFamily = CTFontCopyFamilyName(f) as String; self.chain = chain }

    struct Spec: Hashable { var families: [String]; var size: CGFloat; var weight: Int; var italic: Bool }

    private static let lock = NSLock()
    private static var cache: [String: ABAIFont] = [:]
    /// 已登記的下載字體：家族名 → [(字重, 斜體, 依 CSS 順序的每一份字型描述)]
    struct Face { var lo: Int; var hi: Int; var italic: Bool; var parts: [CTFontDescriptor] }
    private static var registered: [String: [Face]] = [:]

    /// 登記字體檔（woff2／ttf／otf）：對應網頁的一個 @font-face（字重範圍 lo～hi、斜體與否）。
    /// 同一個 @font-face 有很多份（中文字體的 unicode-range 分包）時，照網頁 CSS 的順序全部給
    /// 這個家族登記過了沒（下載字體用）
    static func isRegistered(_ family: String) -> Bool { lock.lock(); defer { lock.unlock() }; return !(registered[family.lowercased()] ?? []).isEmpty }

    @discardableResult
    static func register(family: String, weight: ClosedRange<Int>, italic: Bool, files: [URL]) -> Bool {
        var parts: [CTFontDescriptor] = []
        for u in files {
            guard let d = try? Data(contentsOf: u), let arr = CTFontManagerCreateFontDescriptorsFromData(d as CFData) as? [CTFontDescriptor] else { continue }
            parts.append(contentsOf: arr)
        }
        return register(family: family, weight: weight, italic: italic, descriptors: parts)
    }
    @discardableResult
    static func register(family: String, weight: ClosedRange<Int>, italic: Bool, descriptors parts: [CTFontDescriptor]) -> Bool {
        guard !parts.isEmpty else { return false }
        lock.lock(); defer { lock.unlock() }
        var list = registered[family.lowercased()] ?? []
        if let i = list.firstIndex(where: { $0.lo == weight.lowerBound && $0.hi == weight.upperBound && $0.italic == italic }) { list[i].parts.append(contentsOf: parts) }
        else { list.append(Face(lo: weight.lowerBound, hi: weight.upperBound, italic: italic, parts: parts)) }
        registered[family.lowercased()] = list
        cache.removeAll()
        return true
    }
    static func isRegistered(_ family: String) -> Bool { lock.lock(); defer { lock.unlock() }; return registered[family.lowercased()] != nil }

    /// CSS font 縮寫：[style] [variant] [weight] size[/line-height] family-list
    static func parseSpec(_ css: String) -> Spec? {
        var weight = 400, italic = false, size: CGFloat? = nil
        var rest = Substring(css.trimmingCharacters(in: .whitespaces))
        while let sp = rest.firstIndex(of: " ") {
            let tok = rest[..<sp].lowercased()
            if tok == "italic" || tok == "oblique" { italic = true }
            else if tok == "bold" || tok == "bolder" { weight = 700 }
            else if tok == "lighter" { weight = 300 }
            else if tok == "normal" || tok == "small-caps" { }
            else if let w = Int(tok), w >= 1, w <= 1000 { weight = w }
            else if tok.hasSuffix("px") || tok.contains("px/") {
                let num = tok.split(separator: "/")[0].dropLast(2)
                guard let v = Double(num), v > 0 else { return nil }
                size = CGFloat(v); rest = rest[rest.index(after: sp)...]; break
            } else { return nil }
            rest = rest[rest.index(after: sp)...]
        }
        guard let sz = size else { return nil }
        // CSS：有引號的是字型的名稱（"sans-serif" 就是找一個叫 sans-serif 的字型，找不到就跳過），沒引號的才是泛用字體。
        // 泛用字體記成「?sans-serif」，跟真的名稱分開
        let fams = rest.split(separator: ",").map { part -> String in
            let t = part.trimmingCharacters(in: .whitespaces)
            if t.hasPrefix("\"") || t.hasPrefix("'") { return t.trimmingCharacters(in: CharacterSet(charactersIn: "\"'")) }
            return generic(t) != nil ? "?" + t : t
        }.filter { !$0.isEmpty && $0 != "?" }
        guard !fams.isEmpty else { return nil }
        return Spec(families: fams, size: sz, weight: weight, italic: italic)
    }

    static func parse(_ css: String) -> ABAIFont? {
        lock.lock(); if let f = cache[css] { lock.unlock(); return f }; lock.unlock()
        guard let spec = parseSpec(css) else { return nil }
        let f = resolve(spec)
        lock.lock(); if cache.count > 256 { cache.removeAll() }; cache[css] = f; lock.unlock()
        return f
    }

    /// WebKit 的 CSS 泛用字體名稱（iOS／macOS）
    private static func generic(_ name: String) -> String? {
        switch name.lowercased() {
        case "sans-serif": return "Helvetica"
        case "serif": return "Times"
        case "monospace": return "Courier"
        case "cursive": return "Snell Roundhand"
        case "fantasy": return "Papyrus"
        case "system-ui", "-apple-system", "ui-sans-serif": return ".AppleSystemUIFont"
        default: return nil
        }
    }

    /// 一個家族名在這個字重／斜體下的字型描述（下載字體：多份串成備用清單）
    private static func descriptors(_ fam: String, _ spec: Spec) -> (primary: CTFontDescriptor, extra: [CTFontDescriptor], isBold: Bool, isItalic: Bool)? {
        lock.lock(); let reg = registered[fam.lowercased()]; lock.unlock()
        if let faces = reg, !faces.isEmpty {
            // CSS 字型比對（跟 WebKit 一樣）：同斜體優先，字重在範圍內就用，否則找最接近的
            let sameStyle = faces.filter { $0.italic == spec.italic }
            let pool = sameStyle.isEmpty ? faces : sameStyle
            func dist(_ f: Face) -> Int { spec.weight >= f.lo && spec.weight <= f.hi ? 0 : min(cssWeightDistance(f.lo, spec.weight), cssWeightDistance(f.hi, spec.weight)) }
            let best = pool.min { dist($0) < dist($1) }!
            // 這個 face 實際用的字重：要的字重夾在 face 的範圍裡（可變字體照這個值設 wght 軸）
            let used = min(max(spec.weight, best.lo), best.hi)
            let parts = best.parts.map { d -> CTFontDescriptor in
                let probe = CTFontCreateWithFontDescriptor(d, 12, nil)
                guard let axes = CTFontCopyVariationAxes(probe) as? [[CFString: Any]],
                      axes.contains(where: { ($0[kCTFontVariationAxisIdentifierKey] as? NSNumber)?.uint32Value == 0x7767_6874 }) else { return d }
                return CTFontDescriptorCreateCopyWithVariation(d, NSNumber(value: 0x7767_6874) as CFNumber, CGFloat(used))
            }
            return (parts[0], Array(parts.dropFirst()), used >= 600, best.italic)
        }
        let name = fam.hasPrefix("?") ? (generic(String(fam.dropFirst())) ?? String(fam.dropFirst())) : fam
        var traits: [CFString: Any] = [:]
        var sym: CTFontSymbolicTraits = []
        if spec.weight >= 600 { sym.insert(.traitBold) }
        if spec.italic { sym.insert(.traitItalic) }
        traits[kCTFontSymbolicTrait] = sym.rawValue
        let attrs: [CFString: Any] = [kCTFontFamilyNameAttribute: name, kCTFontTraitsAttribute: traits]
        let d = CTFontDescriptorCreateWithAttributes(attrs as CFDictionary)
        // 確認系統真的有這個家族（CoreText 找不到時會悄悄換成別的字型）
        let probe = CTFontCreateWithFontDescriptor(d, 12, nil)
        let got = CTFontCopyFamilyName(probe) as String
        guard got.caseInsensitiveCompare(name) == .orderedSame || name.hasPrefix(".") else { return nil }
        let t = CTFontGetSymbolicTraits(probe)
        return (d, [], t.contains(.traitBold), t.contains(.traitItalic))
    }

    /// CSS 字重 → CoreText 的字重值（-1～1）
    static func ctWeight(_ w: Int) -> CGFloat {
        let t: [(Int, CGFloat)] = [(100, -0.8), (200, -0.6), (300, -0.4), (400, 0), (500, 0.23), (600, 0.3), (700, 0.4), (800, 0.56), (900, 0.62)]
        if w <= 100 { return -0.8 }; if w >= 900 { return 0.62 }
        for i in 1..<t.count where w <= t[i].0 { let (a, va) = t[i - 1], (b, vb) = t[i]; return va + (vb - va) * CGFloat(w - a) / CGFloat(b - a) }
        return 0
    }
    /// 備用字型：照要求的字重、斜體找同一家族最接近的那一款
    private static func withWeight(_ d: CTFontDescriptor, _ spec: Spec) -> CTFontDescriptor {
        if spec.weight == 400 { return d }
        var traits: [CFString: Any] = [kCTFontWeightTrait: ctWeight(spec.weight)]
        return CTFontDescriptorCreateCopyWithAttributes(d, [kCTFontTraitsAttribute: traits] as CFDictionary)
    }
    private static func cssWeightDistance(_ have: Int, _ want: Int) -> Int {
        if have == want { return 0 }
        if want > 500 { return have > want ? have - want : 1000 + want - have }
        if want < 400 { return have < want ? want - have : 1000 + have - want }
        // 400／500：先 400～500，再往輕，最後往重
        if have >= want && have <= 500 { return have - want }
        return have < want ? 500 + want - have : 1500 + have - want
    }

    private static func resolve(_ spec: Spec) -> ABAIFont {
        var found: [(CTFontDescriptor, [CTFontDescriptor], Bool, Bool)] = []
        for fam in spec.families { if let r = descriptors(fam, spec) { found.append((r.primary, r.extra, r.isBold, r.isItalic)) } }
        if found.isEmpty, let r = descriptors("?sans-serif", spec) { found.append((r.primary, r.extra, r.isBold, r.isItalic)) }
        let (primary, extra, isBold, isItalic) = found[0]
        // 備用清單：主字型其餘的分包 → 後面的家族（含它們的分包）→ 系統預設備用清單（CoreText 本身會接上）
        var cascade = extra
        for f in found.dropFirst() { cascade.append(f.0); cascade.append(contentsOf: f.1) }
        let base = CTFontCreateWithFontDescriptor(primary, spec.size, nil)
        var desc = CTFontCopyFontDescriptor(base)
        do {
            let sys = (CTFontCopyDefaultCascadeListForLanguages(base, nil) as? [CTFontDescriptor] ?? []).map { withWeight($0, spec) }
            desc = CTFontDescriptorCreateCopyWithAttributes(desc, [kCTFontCascadeListAttribute: cascade + sys] as CFDictionary)
        }
        let fakeItalic = spec.italic && !isItalic
        let font = CTFontCreateWithFontDescriptor(desc, spec.size, nil)
        // 清單依序的字型：主字型（含合成斜體）放第一個，其餘照 CSS 順序
        var chain: [CTFont] = [font]
        for d in (extra + found.dropFirst().flatMap { [$0.0] + $0.1 }) {
            chain.append(CTFontCreateWithFontDescriptor(d, spec.size, nil))
        }
        let out = ABAIFont(font, size: spec.size, syntheticBold: spec.weight >= 600 && !isBold, weight: spec.weight, chain: chain)
        out.fakeItalic = fakeItalic
        return out
    }
}
