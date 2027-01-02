//
//  ABAICrossStage.swift
//  ABAI — 跨頁拼圖：整排頁面的原生畫面
//
//  兩指放大縮小整個預覽時，整排頁面（照片、佈局、文字、貼圖、影子）是同一個圖層、同一個變換，
//  由 CADisplayLink 每秒 120 格直接移動，任何兩樣東西都不可能各動各的。
//  網頁畫圖片時會把每張的邊各自取整到螢幕像素，縮放途中每張照片各自跳半格到一格，就是使用者看到的抖動。
//  網頁在底下照常跟著動；這一層只是蓋在上面，放手、網頁也停在同一個位置之後才收掉。對應 utils/crossStage.ts
//

import Foundation
import Capacitor
import UIKit
import WebKit
import Accelerate
import IOSurface
import Metal

/// 一頁的圖：同一張縮成幾種大小，縮小顯示時挑最接近的那張（不會閃爍、不會糊）。
/// 放在 IOSurface 裡：畫面直接用這塊記憶體，換大小的那一格不用再複製上傳
final class ABAIStagePicture {
    let levels: [(density: CGFloat, surface: IOSurface)]
    let bytes: Int
    static func surface(_ w: Int, _ h: Int) -> IOSurface? {
        let s = IOSurface(properties: [.width: w, .height: h, .bytesPerElement: 4, .pixelFormat: kCVPixelFormatType_32BGRA])
        if let s = s, let space = CGColorSpace(name: CGColorSpace.sRGB)?.copyPropertyList() { IOSurfaceSetValue(s as IOSurfaceRef, "IOSurfaceColorSpace" as CFString, space) }
        return s
    }
    static func buffer(_ s: IOSurface) -> vImage_Buffer { vImage_Buffer(data: s.baseAddress, height: vImagePixelCount(s.height), width: vImagePixelCount(s.width), rowBytes: s.bytesPerRow) }
    /// data：RGBA 一列接一列（網頁畫布的原始像素）
    init?(rgba data: Data, w: Int, h: Int, width: CGFloat, screen: CGFloat, chain: Bool, alpha: Bool = false) {
        guard width > 0, w > 0, h > 0, data.count >= w * h * 4, let top = Self.surface(w, h) else { return nil }
        top.lock(options: [], seed: nil)
        var ok = false
        data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return }
            var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: base), height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4), dst = Self.buffer(top), map: [UInt8] = [2, 1, 0, 3]
            ok = vImagePermuteChannels_ARGB8888(&src, &dst, &map, vImage_Flags(kvImageNoFlags)) == kvImageNoError
            if ok, alpha { var same = dst; ok = vImagePremultiplyData_RGBA8888(&dst, &same, vImage_Flags(kvImageNoFlags)) == kvImageNoError }
        }
        guard ok else { top.unlock(options: [], seed: nil); return nil }
        (levels, bytes) = Self.chained(top, width: width, screen: screen, chain: chain)
    }
    /// 1/2 只換掉其中一塊：其他像素照搬，縮小的那幾張重算。做出來是新的一張，正在顯示的舊圖不會被改到一半
    init?(_ old: ABAIStagePicture, patch data: Data, x: Int, y: Int, w: Int, h: Int, screen: CGFloat) {
        guard let from = old.levels.first, w > 0, h > 0, x >= 0, y >= 0, x + w <= from.surface.width, y + h <= from.surface.height, data.count >= w * h * 4, let top = Self.surface(from.surface.width, from.surface.height) else { return nil }
        top.lock(options: [], seed: nil); from.surface.lock(options: .readOnly, seed: nil)
        var a = Self.buffer(from.surface), b = Self.buffer(top)
        var ok = vImageCopyBuffer(&a, &b, 4, vImage_Flags(kvImageNoFlags)) == kvImageNoError
        from.surface.unlock(options: .readOnly, seed: nil)
        if ok { data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { ok = false; return }
            var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: base), height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4), map: [UInt8] = [2, 1, 0, 3]
            var dst = vImage_Buffer(data: top.baseAddress + y * top.bytesPerRow + x * 4, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: top.bytesPerRow)
            ok = vImagePermuteChannels_ARGB8888(&src, &dst, &map, vImage_Flags(kvImageNoFlags)) == kvImageNoError
        } }
        guard ok else { top.unlock(options: [], seed: nil); return nil }
        (levels, bytes) = Self.chained(top, width: CGFloat(from.surface.width) / from.density, screen: screen, chain: old.levels.count > 1)
    }
    /// top 已經鎖住；做完全部解鎖
    private static func chained(_ top: IOSurface, width: CGFloat, screen: CGFloat, chain: Bool) -> ([(density: CGFloat, surface: IOSurface)], Int) {
        let w = top.width
        var list: [(CGFloat, IOSurface)] = [(CGFloat(w) / width, top)], sum = top.allocationSize
        while chain, let last = list.last, last.0 / 1.4 > screen * 0.36 {
            let nw = max(1, Int((CGFloat(last.1.width) / 1.4).rounded())), nh = max(1, Int((CGFloat(last.1.height) / 1.4).rounded()))
            guard let next = Self.surface(nw, nh) else { break }
            next.lock(options: [], seed: nil)
            var src = Self.buffer(last.1), dst = Self.buffer(next)
            guard vImageScale_ARGB8888(&src, &dst, nil, vImage_Flags(kvImageHighQualityResampling)) == kvImageNoError else { next.unlock(options: [], seed: nil); break }
            list.append((CGFloat(nw) / width, next)); sum += next.allocationSize
        }
        for l in list { l.1.unlock(options: [], seed: nil) }
        return (list.map { (density: $0.0, surface: $0.1) }, sum)
    }
    func pick(_ need: CGFloat) -> Int { var i = 0; while i + 1 < levels.count, levels[i + 1].density >= need * 0.985 { i += 1 }; return i }
}

/// 整排頁面外圍的陰影：跟網頁那一層同一組數值（0 25 60 黑 80%）。先畫好一張、拉伸著用，縮放時不必每一格重算模糊
final class ABAIStripShade: CALayer {
    private static let reach: CGFloat = 90, picture: CGImage? = {
        let m = 90, n = m * 4 + 1
        guard let c = CGContext(data: nil, width: n, height: n, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        c.setShadow(offset: CGSize(width: n * 2, height: 0), blur: 60, color: CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 0.8)); c.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1))
        c.fill(CGRect(x: m - n * 2, y: m, width: n - m * 2, height: n - m * 2)); return c.makeImage()
    }()
    override init() { super.init(); contents = Self.picture; contentsCenter = CGRect(x: 0.4995, y: 0.4995, width: 0.001, height: 0.001); zPosition = -10 }
    override init(layer: Any) { super.init(layer: layer) }
    required init?(coder: NSCoder) { nil }
    static func around(_ r: CGRect) -> CGRect { r.insetBy(dx: -reach, dy: -reach).offsetBy(dx: 0, dy: 25) }
    func hug(_ r: CGRect) { frame = Self.around(r) }
}

/// 縮放整個預覽時影片照播：網頁每畫好一格就把像素送過來（記憶體直接搬，不寫檔），換到影片那一層
final class ABAILiveFilms {
    static let shared = ABAILiveFilms()
    private let work = DispatchQueue(label: "abai.live", qos: .userInteractive, autoreleaseFrequency: .workItem)
    /// 每支影片輪流用的幾塊記憶體（只在 work 上碰）：還在螢幕上的那塊不會被改到
    private var pool: [String: [IOSurface]] = [:]
    // 以下只在主執行緒碰
    private var now: [String: IOSurface] = [:], layers: [String: CALayer] = [:]
    private(set) var frames: [String: Int] = [:], slowest = 0.0
    /// 預覽現在幾倍（網頁照它決定下一格要多細）
    var zoom: () -> CGFloat = { 0 }
    func has(_ id: String) -> Bool { now[id] != nil }
    func show(_ id: String, on layer: CALayer) { layers[id] = layer; layer.contents = now[id] }
    func detach() { layers = [:] }
    func clear() { layers = [:]; now = [:]; work.async { self.pool = [:] } }
    func reset() { frames = [:]; slowest = 0 }
    /// data：RGBA；flip＝最下面那列在前（顯示卡讀回來的順序）。done 在主執行緒
    func take(_ id: String, _ data: Data, w: Int, h: Int, flip: Bool, done: @escaping ([String: Any]) -> Void) {
        work.async {
            let t0 = CACurrentMediaTime(); var out: IOSurface?
            if !id.isEmpty, w > 0, h > 0, w <= 4096, h <= 4096, data.count >= w * h * 4 {
                var mine = (self.pool[id] ?? []).filter { $0.width == w && $0.height == h }
                let s = mine.first { !$0.isInUse } ?? ABAIStagePicture.surface(w, h)
                if let s = s {
                    mine.removeAll { $0 === s }; mine.append(s); if mine.count > 4 { mine.removeFirst() }; self.pool[id] = mine
                    s.lock(options: [], seed: nil)
                    data.withUnsafeBytes { raw in
                        guard let base = raw.baseAddress else { return }
                        var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: base), height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4), dst = ABAIStagePicture.buffer(s), map: [UInt8] = [2, 1, 0, 3]
                        var ok = vImagePermuteChannels_ARGB8888(&src, &dst, &map, vImage_Flags(kvImageNoFlags)) == kvImageNoError
                        if ok, flip {   // 上下對調：一次換兩列
                            let n = w * 4, row = s.bytesPerRow, a = s.baseAddress; let spare = UnsafeMutableRawPointer.allocate(byteCount: n, alignment: 16); defer { spare.deallocate() }
                            for y in 0..<(h / 2) { let p = a + y * row, q = a + (h - 1 - y) * row; memcpy(spare, p, n); memcpy(p, q, n); memcpy(q, spare, n) }
                        }
                        ok = ok && true; if ok { out = s }
                    }
                    s.unlock(options: [], seed: nil)
                }
            }
            let ms = (CACurrentMediaTime() - t0) * 1000
            DispatchQueue.main.async {
                if let s = out { self.now[id] = s; self.frames[id, default: 0] += 1; self.slowest = max(self.slowest, ms); if let l = self.layers[id] { ABAICrossStageView.quiet { l.contents = s } } }
                done(["ok": out != nil, "z": Double(self.zoom())])
            }
        }
    }
}
/// 影片那一塊：底下的東西、影片、上面的東西一層一層疊好，蓋在頁面那張圖上
struct ABAIFilmGroup {
    struct Film { var id = "", size = CGSize.zero, m = CGAffineTransform.identity, alpha: Float = 1, mask = "", box = CGRect.zero }
    var id = "", box = CGRect.zero, mixed = false, slabs: [String] = [], films: [Film] = []
    init?(_ o: JSObject) {
        func nums(_ v: Any?) -> [CGFloat] { (v as? [NSNumber])?.map { CGFloat($0.doubleValue) } ?? (v as? [Any])?.compactMap { ($0 as? NSNumber).map { CGFloat($0.doubleValue) } } ?? [] }
        func rect(_ v: Any?) -> CGRect? { let n = nums(v); return n.count == 4 && n[2] > 0 && n[3] > 0 ? CGRect(x: n[0], y: n[1], width: n[2], height: n[3]) : nil }
        guard let id = o["id"] as? String, let box = rect(o["box"]) else { return nil }
        self.id = id; self.box = box; mixed = o["mixed"] as? Bool ?? false; slabs = (o["slabs"] as? [Any])?.compactMap { $0 as? String } ?? []
        for f in (o["films"] as? [Any])?.compactMap({ $0 as? JSObject }) ?? [] {
            let m = nums(f["m"]); guard let fid = f["id"] as? String, let b = rect(f["box"]), m.count == 6, let w = (f["w"] as? NSNumber)?.doubleValue, let h = (f["h"] as? NSNumber)?.doubleValue else { return nil }
            films.append(Film(id: fid, size: CGSize(width: w, height: h), m: CGAffineTransform(a: m[0], b: m[1], c: m[2], d: m[3], tx: m[4], ty: m[5]), alpha: (f["alpha"] as? NSNumber)?.floatValue ?? 1, mask: f["mask"] as? String ?? "", box: b))
        }
    }
    var pictures: [String] { (slabs + films.map { $0.mask }).filter { !$0.isEmpty } }
    var feeds: [String] { mixed ? ["g:" + id] : films.map { $0.id } }
}

final class ABAICrossStageView: UIView {
    struct Plan {
        var seq = 0, ids: [String] = [], pw: CGFloat = 1, ph: CGFloat = 1, width: CGFloat = 1
        /// 頁面中心的高度（整段縮放固定不動）、預覽正中央對到的內容位置
        var cy: CGFloat = 0, anchorC: CGFloat = 0, anchorPx: CGFloat = 0
        var plus = false, base: CGFloat = 1, startDist: CGFloat = 1, min: CGFloat = 0.4, max: CGFloat = 3
        var seam: CGFloat = 1.3
        /// 空佈局的虛線（粗細永遠一個點）：x1 y1 x2 y2、一段多長
        var lines: [[CGFloat]] = []
        var controls: [String: (page: Int, dx: CGFloat, dy: CGFloat)] = [:]
    }
    struct Pose { var x: CGFloat, y: CGFloat, sx: CGFloat, sy: CGFloat }
    private let strip = CALayer(), shade = ABAIStripShade()
    private var pageLayers: [CALayer] = [], seams: [CALayer] = [], shown: [Int] = []
    private var pictures: [ABAIStagePicture?] = []
    /// 放很大時才用的特寫：預覽正中央那一塊，比整頁的圖更密
    private let dashes = CALayer()
    private let closeUp = CALayer(); private var closeFrom: CGFloat = .infinity
    private var filmBoxes: [CALayer] = [], filmSlabs: [(layer: CALayer, picture: ABAIStagePicture, shown: Int)] = []
    private(set) var plan = Plan(), z: CGFloat = 1
    var screenScale: CGFloat { window?.screen.scale ?? UIScreen.main.scale }

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false; clipsToBounds = true; isHidden = true
        layer.addSublayer(shade); strip.anchorPoint = .zero; layer.addSublayer(strip)
        closeUp.anchorPoint = .zero; closeUp.zPosition = 1; closeUp.isHidden = true; closeUp.contentsGravity = .resize; strip.addSublayer(closeUp)
        dashes.anchorPoint = .zero; dashes.zPosition = 2; strip.addSublayer(dashes)
    }
    required init?(coder: NSCoder) { nil }

    static func quiet(_ work: () -> Void) { CATransaction.begin(); CATransaction.setDisableActions(true); work(); CATransaction.commit() }

    func load(_ p: Plan, pictures pics: [ABAIStagePicture?], close: (picture: ABAIStagePicture, rect: CGRect, from: CGFloat)?, seamColor: UIColor, back: UIColor) {
        Self.quiet {
            closeUp.contents = close?.picture.levels[0].surface; closeUp.isHidden = true; closeFrom = close?.from ?? .infinity
            if let c = close { closeUp.bounds = CGRect(origin: .zero, size: c.rect.size); closeUp.position = c.rect.origin }
            plan = p; pictures = pics; z = p.base; layer.backgroundColor = back.cgColor
            while pageLayers.count > p.ids.count { pageLayers.removeLast().removeFromSuperlayer() }
            while pageLayers.count < p.ids.count {
                let l = CALayer(); l.anchorPoint = .zero; l.contentsGravity = .resize; l.minificationFilter = .linear; l.magnificationFilter = .linear
                l.allowsEdgeAntialiasing = true; strip.addSublayer(l); pageLayers.append(l)
            }
            shown = Array(repeating: -1, count: p.ids.count)
            for (i, l) in pageLayers.enumerated() { l.bounds = CGRect(x: 0, y: 0, width: p.pw, height: p.ph); l.position = CGPoint(x: CGFloat(i) * p.pw, y: 0); l.contents = nil; l.isHidden = pics[i] == nil }
            dashes.sublayers?.forEach { $0.removeFromSuperlayer() }
            for (dash, group) in Dictionary(grouping: p.lines.filter { $0.count == 5 }, by: { $0[4] }) {
                let l = CAShapeLayer(), path = CGMutablePath(); for v in group { path.move(to: CGPoint(x: v[0], y: v[1])); path.addLine(to: CGPoint(x: v[2], y: v[3])) }
                l.path = path; l.fillColor = nil; l.strokeColor = UIColor(white: 1, alpha: 0.1).cgColor; l.lineDashPattern = [NSNumber(value: Double(dash)), NSNumber(value: Double(dash))]; dashes.addSublayer(l)
            }
            while seams.count > max(0, p.ids.count - 1) { seams.removeLast().removeFromSuperlayer() }
            while seams.count < max(0, p.ids.count - 1) { let l = CALayer(); layer.addSublayer(l); seams.append(l) }
            for l in seams { l.backgroundColor = seamColor.cgColor }
        }
    }
    /// 影片那幾塊疊在特寫上面、虛線下面
    func loadFilms(_ groups: [ABAIFilmGroup], pictures pics: @escaping (String) -> ABAIStagePicture?) {
        let live = ABAILiveFilms.shared; live.detach()
        Self.quiet {
            filmBoxes.forEach { $0.removeFromSuperlayer() }; filmBoxes = []; filmSlabs = []
            for g in groups {
                let box = CALayer(); box.anchorPoint = .zero; box.position = g.box.origin; box.bounds = CGRect(origin: .zero, size: g.box.size); box.masksToBounds = true; box.zPosition = 1.5
                let full = { () -> CALayer in let l = CALayer(); l.anchorPoint = .zero; l.bounds = CGRect(origin: .zero, size: g.box.size); l.contentsGravity = .resize; box.addSublayer(l); return l }
                let slab = { (i: Int) in if g.slabs.indices.contains(i), let p = pics(g.slabs[i]) { let l = full(); l.contents = p.levels[0].surface; self.filmSlabs.append((l, p, 0)) } }
                if g.mixed { live.show("g:" + g.id, on: full()) } else {
                    slab(0)
                    for (i, f) in g.films.enumerated() {
                        let l = CALayer(); l.anchorPoint = .zero; l.bounds = CGRect(origin: .zero, size: f.size); l.contentsGravity = .resize; l.allowsEdgeAntialiasing = true
                        var m = f.m; m.tx = 0; m.ty = 0; l.setAffineTransform(m); live.show(f.id, on: l)
                        if let p = f.mask.isEmpty ? nil : pics(f.mask) {
                            let hold = CALayer(), cut = CALayer(); hold.anchorPoint = .zero; hold.position = CGPoint(x: f.box.minX - g.box.minX, y: f.box.minY - g.box.minY); hold.bounds = CGRect(origin: .zero, size: f.box.size)
                            cut.anchorPoint = .zero; cut.bounds = hold.bounds; cut.contentsGravity = .resize; cut.contents = p.levels[0].surface; hold.mask = cut
                            l.position = CGPoint(x: f.m.tx - f.box.minX, y: f.m.ty - f.box.minY); hold.addSublayer(l); box.addSublayer(hold)
                        } else { l.opacity = f.alpha; l.position = CGPoint(x: f.m.tx - g.box.minX, y: f.m.ty - g.box.minY); box.addSublayer(l) }
                        slab(i + 1)
                    }
                }
                strip.addSublayer(box); filmBoxes.append(box)
            }
        }
    }
    /// 跟網頁同一條式子（applyStripGeometry＋zoomFrame）：預覽正中央對到的內容固定不動，左右不超出可以捲動的範圍
    func pose(_ z: CGFloat) -> Pose {
        let p = plan, n = CGFloat(p.ids.count), m = max(16, (p.width - p.pw * z) / 2), extra: CGFloat = p.plus ? 52 : 0
        let total = m + n * p.pw * z + extra + max(0, m - extra), scroll = min(max(0, total - p.width), max(0, m + p.anchorC * z - p.anchorPx))
        return Pose(x: m - scroll, y: p.cy - p.ph * z / 2, sx: z, sy: z)
    }
    /// 停著的時候網頁把整排的四條邊對齊螢幕像素（applyStripPose）
    func resting(_ z: CGFloat) -> Pose {
        let q = pose(z), d = screenScale, on = { (v: CGFloat) in (v * d).rounded() / d }, w = CGFloat(plan.ids.count) * plan.pw
        return Pose(x: on(q.x), y: on(q.y), sx: max(1 / d, on(w * z)) / w, sy: max(1 / d, on(plan.ph * z)) / plan.ph)
    }
    /// settle：0＝連續位置、1＝停好的位置
    func apply(_ v: CGFloat, settle: CGFloat) {
        z = v
        var q = pose(v)
        if settle > 0 { let r = resting(v); q.x += (r.x - q.x) * settle; q.y += (r.y - q.y) * settle; q.sx += (r.sx - q.sx) * settle; q.sy += (r.sy - q.sy) * settle }
        let d = screenScale, w = (plan.seam * d).rounded() / d
        Self.quiet {
            strip.position = CGPoint(x: q.x, y: q.y); strip.transform = CATransform3DMakeScale(q.sx, q.sy, 1); shade.hug(CGRect(x: q.x, y: q.y, width: CGFloat(plan.ids.count) * plan.pw * q.sx, height: plan.ph * q.sy))
            for (i, l) in pageLayers.enumerated() {
                guard let pic = pictures[i] else { continue }
                let k = pic.pick(q.sx * d); if shown[i] != k { shown[i] = k; l.contents = pic.levels[k].surface }
            }
            for i in filmSlabs.indices { let k = filmSlabs[i].picture.pick(q.sx * d); if filmSlabs[i].shown != k { filmSlabs[i].shown = k; filmSlabs[i].layer.contents = filmSlabs[i].picture.levels[k].surface } }
            dashes.sublayers?.forEach { ($0 as? CAShapeLayer)?.lineWidth = 1 / max(0.0001, q.sx) }
            let near = v < closeFrom; if closeUp.isHidden != near { closeUp.isHidden = near }
            for (i, l) in seams.enumerated() { l.frame = CGRect(x: q.x + CGFloat(i + 1) * plan.pw * q.sx - w / 2, y: q.y, width: w, height: plan.ph * q.sy) }
        }
    }
    // MARK: 排頁面：被抓的那一頁跟著手指，其他頁讓位

    struct SortPage { var a = "", b: String?, box = CGRect.zero }
    struct Sort {
        var pages: [SortPage] = [], from = 0, to = 0
        /// 手指、起點（邊緣自動捲動會回頭補起點）、捲了多少（螢幕的點）
        var startX: CGFloat = 0, moved = false, scroll: CGFloat = 0, low: CGFloat = 0, high: CGFloat = 0
        var endLeft = false, endRight = false
        /// 每一頁讓開多少（整排頁面的座標）、正在從哪裡滑過去
        var off: [CGFloat] = [], was: [CGFloat] = [], turnAt: CFTimeInterval = 0
        var began: CFTimeInterval = 0, seamAt: [CFTimeInterval?] = []
        /// 放手：從哪個位置、多大、捲到哪裡滑回去
        var letGo: (at: CFTimeInterval, off: CGFloat, scale: CGFloat, scroll: CGFloat, to: CGFloat)?
        /* 刪頁：from＝被刪的那一頁、scrollTo＝同時要捲幾點、ghost＝兩邊都還有頁面（被刪的那頁縮小淡出，不會突然破一個洞） */
        var gone = false, ghost = false, scrollTo: CGFloat = 0
        static let lift: CGFloat = 1.05, slide: CFTimeInterval = 0.22
    }
    private(set) var sort: Sort?
    private var overs: [CALayer?] = [], sortDashes: [CALayer] = [], sortBase = Pose(x: 0, y: 0, sx: 1, sy: 1)

    func beginSort(_ pages: [SortPage], from: Int, x: CGFloat, now: CFTimeInterval, gone: CGFloat? = nil, pictures pics: (String) -> ABAIStagePicture?) {
        var s = Sort(); s.pages = pages; s.from = from; s.to = from; s.startX = x; s.began = now; s.turnAt = -1
        s.off = Array(repeating: 0, count: pages.count); s.was = s.off; s.seamAt = Array(repeating: now - 1, count: max(0, pages.count - 1))
        let p = plan, n = CGFloat(p.ids.count), m = max(16, (p.width - p.pw * z) / 2), extra: CGFloat = p.plus ? 52 : 0
        let most = max(0, m + n * p.pw * z + extra + max(0, m - extra) - p.width), at = min(most, max(0, m + p.anchorC * z - p.anchorPx))
        s.low = -at; s.high = most - at; if let g = gone { s.gone = true; s.ghost = from > 0 && from < pages.count - 1; s.scrollTo = g }; sort = s; sortBase = resting(z)
        Self.quiet {
            dashes.isHidden = true
            for (i, q) in pages.enumerated() {
                if q.b != nil { let l = CALayer(); l.anchorPoint = .zero; l.contentsGravity = .resize; l.bounds = CGRect(origin: .zero, size: q.box.size); strip.addSublayer(l); overs.append(l) } else { overs.append(nil) }
                /* 空佈局的虛線跟著自己那一頁走（另外畫好的頁面圖裡已經有虛線） */
                let mine = q.a == p.ids[i] ? p.lines.filter { $0.count == 5 && Int(($0[0] + $0[2]) / 2 / p.pw) == i } : []
                for (dash, group) in Dictionary(grouping: mine, by: { $0[4] }) {
                    let l = CAShapeLayer(), path = CGMutablePath(), dx = CGFloat(i) * p.pw; for v in group { path.move(to: CGPoint(x: v[0] - dx, y: v[1])); path.addLine(to: CGPoint(x: v[2] - dx, y: v[3])) }
                    l.path = path; l.fillColor = nil; l.strokeColor = UIColor(white: 1, alpha: 0.1).cgColor; l.lineWidth = 1 / z; l.lineDashPattern = [NSNumber(value: Double(dash)), NSNumber(value: Double(dash))]; pageLayers[i].addSublayer(l); sortDashes.append(l)
                }
            }
        }
        sortPictures(pics); sortApply(now)
    }
    /// 拖到比較遠的頁面時，那幾頁的圖是抓起來之後才畫好送來的
    func sortPictures(_ pics: (String) -> ABAIStagePicture?) {
        guard let s = sort else { return }
        Self.quiet {
            for (i, q) in s.pages.enumerated() {
                if let pic = pics(q.a) { pictures[i] = pic; pageLayers[i].contents = pic.levels[pic.pick(z * screenScale)].surface; pageLayers[i].isHidden = false } else { pictures[i] = nil; pageLayers[i].isHidden = true }
                if let b = q.b { overs[i]?.contents = pics(b)?.levels[0].surface }
            }
        }
    }
    func endSort() {
        guard sort != nil else { return }
        sort = nil
        Self.quiet {
            pageLayers.forEach { $0.opacity = 1 }; overs.forEach { $0?.removeFromSuperlayer() }; overs = []; sortDashes.forEach { $0.removeFromSuperlayer() }; sortDashes = []; dashes.isHidden = false
            for (i, l) in pageLayers.enumerated() { l.zPosition = 0; l.transform = CATransform3DIdentity; l.position = CGPoint(x: CGFloat(i) * plan.pw, y: 0) }
            for l in seams { l.opacity = 1 }
        }
    }
    /// 手指走到 x（螢幕座標，跟 frame 同一個座標系）；dt：這一格多久
    func sortMove(_ x: CGFloat, now: CFTimeInterval, dt: CFTimeInterval) {
        guard var s = sort, s.letGo == nil else { return }
        let n = s.pages.count, stride = plan.pw * z, edge: CGFloat = 80
        if abs(x - s.startX) > 6 { s.moved = true }
        if s.moved {
            /* 靠近左右邊緣自動捲：越靠邊越快，最快每秒 780 點；捲到底就鎖住，往反方向捲過才解開 */
            var v: CGFloat = 0; if x < frame.minX + edge { v = -min(1, (frame.minX + edge - x) / edge) } else if x > frame.maxX - edge { v = min(1, (x - frame.maxX + edge) / edge) }
            if (v < 0 && s.endLeft) || (v > 0 && s.endRight) { v = 0 }
            let shift = x - s.startX, from = CGFloat(s.from)
            if v > 0, s.scroll >= s.high - 0.5 || shift >= (CGFloat(n - 1) - from) * stride + stride / 2 - 0.5 { v = 0; s.endRight = true }
            if v < 0, s.scroll <= s.low + 0.5 || shift <= -from * stride - stride / 2 + 0.5 { v = 0; s.endLeft = true }
            if v != 0, !waiting(v, s) {
                let next = min(s.high, max(s.low, s.scroll + v * 780 * CGFloat(dt))), did = next - s.scroll
                s.scroll = next; s.startX -= did; if did > 0 { s.endLeft = false }; if did < 0 { s.endRight = false }
            }
        }
        let from = CGFloat(s.from), raw = min((CGFloat(n - 1) - from) * stride + stride / 2, max(-from * stride - stride / 2, x - s.startX))
        s.off[s.from] = raw / z
        let to = min(n - 1, max(0, s.from + Int((raw / max(1, stride)).rounded())))
        if to != s.to { s.to = to; s.was = s.off; s.turnAt = now }
        sort = s
    }
    /// 要捲進來的那一頁還沒畫好：先停在它前面，不捲進一塊空白
    private func waiting(_ v: CGFloat, _ s: Sort) -> Bool {
        for i in pictures.indices where pictures[i] == nil {
            let x = sortBase.x - s.scroll + (CGFloat(i) * plan.pw + s.off[i]) * z, right = x + plan.pw * z
            if v > 0 ? (x < bounds.width + 24 && right > bounds.width / 2) : (right > -24 && x < bounds.width / 2) { return true }
        }
        return false
    }
    /// 放手：馬上決定停在哪裡。回傳（從第幾頁、到第幾頁、捲了幾點）
    func sortRelease(_ now: CFTimeInterval, cancel: Bool) -> (from: Int, to: Int, scroll: CGFloat)? {
        guard var s = sort, s.letGo == nil else { return nil }
        if cancel, s.to != s.from { s.to = s.from; s.was = s.off; s.turnAt = now }
        let to = min(s.high.rounded(.down), max(s.low, s.scroll.rounded()))   // 網頁只能停在整數點
        s.letGo = (now, s.off[s.from], sortScale(s, now), s.scroll, to); sort = s; return (s.from, s.to, to)
    }
    private func sortScale(_ s: Sort, _ now: CFTimeInterval) -> CGFloat { let u = min(1, max(0, (now - s.began) / 0.18)); return 1 + (Sort.lift - 1) * CGFloat(1 - pow(1 - u, 3)) }
    /// 跨頁的照片伸出整排頁面外面的那一截：平常（網頁）是裁掉的，原生也要裁在同一條線上，不然開始和結束會閃一截出來。
    /// free：0＝裁齊、1＝完全不裁（抓起來的那一頁隨著放大慢慢露出、放手縮回來時慢慢收進去）
    private func trim(_ o: CALayer, _ size: CGSize, at p: CGPoint, k: CGFloat, left: CGFloat, right: CGFloat, free: CGFloat) {
        let a = min(size.width, max(0, (left - p.x) / k) * (1 - free)), b = min(size.width - a, max(0, p.x / k + size.width - right / k) * (1 - free)), w = size.width - a - b
        o.isHidden = w < 0.01; guard w >= 0.01 else { return }
        o.contentsRect = CGRect(x: a / size.width, y: 0, width: w / size.width, height: 1); o.bounds = CGRect(x: 0, y: 0, width: w, height: size.height); o.position = CGPoint(x: p.x + a * k, y: p.y)
    }
    /// 回傳：放手之後已經停好
    @discardableResult func sortApply(_ now: CFTimeInterval) -> Bool {
        guard var s = sort else { return true }
        if s.gone { return removeApply(s, now) }
        let n = s.pages.count, d = screenScale; var scale = sortScale(s, now), done = false
        let slide = s.turnAt < 0 ? 1 : min(1, max(0, (now - s.turnAt) / Sort.slide)), e = CGFloat(1 - pow(1 - slide, 3))
        for i in 0..<n where i != s.from {
            let want: CGFloat = s.from < s.to && i > s.from && i <= s.to ? -plan.pw : s.to < s.from && i >= s.to && i < s.from ? plan.pw : 0
            s.off[i] = slide >= 1 ? want : s.was[i] + (want - s.was[i]) * e
        }
        if let g = s.letGo {
            let u = min(1, max(0, (now - g.at) / Sort.slide)), q = CGFloat(pow(1 - u, 3)), home = CGFloat(s.to - s.from) * plan.pw
            s.off[s.from] = home + (g.off - home) * q; scale = 1 + (g.scale - 1) * q; s.scroll = g.to + (g.scroll - g.to) * q; done = u >= 1 && slide >= 1
        }
        /* 分割線只在左右兩頁都停好的格子之間出現，格子不動、線也不動 */
        var there = Set<Int>()
        for i in 0..<n where i != s.from || done { let at = CGFloat(i) + s.off[i] / plan.pw; if abs(at - at.rounded()) < 1e-6 { there.insert(Int(at.rounded())) } }
        var homing: CGFloat?   // 放手歸位：線跟著一起淡入，停好那一刻剛好是完整的線（停好之後不再更新，淡到一半會看起來先細後粗）
        if let g = s.letGo { let u = CGFloat(min(min(1, max(0, (now - g.at) / Sort.slide)), slide)), v = max(0, (u - 0.35) / 0.65); homing = v * v * (3 - 2 * v) }
        for k in s.seamAt.indices { let on = there.contains(k) && there.contains(k + 1); if !on { s.seamAt[k] = nil } else if s.seamAt[k] == nil { s.seamAt[k] = now } }
        sort = s; heldScale = scale
        let q = sortBase, w = (plan.seam * d).rounded() / d, x0 = q.x - s.scroll
        Self.quiet {
            strip.position = CGPoint(x: x0, y: q.y); strip.transform = CATransform3DMakeScale(q.sx, q.sy, 1); shade.hug(CGRect(x: x0, y: q.y, width: CGFloat(n) * plan.pw * q.sx, height: plan.ph * q.sy))
            for (i, l) in pageLayers.enumerated() {
                let held = i == s.from, k = held ? scale : 1, mid = CGPoint(x: (CGFloat(i) + 0.5) * plan.pw, y: plan.ph / 2), t = CATransform3DMakeScale(k, k, 1)
                l.zPosition = held ? 50 : 0; l.transform = t; l.position = CGPoint(x: mid.x + s.off[i] - plan.pw / 2 * k, y: mid.y - plan.ph / 2 * k)
                if let o = overs[i] { let b = s.pages[i].box; o.zPosition = CGFloat(100 + (sortOrder[i] ?? i));   /* 跨頁的東西之間照原本的前後順序（跟網頁一樣），抓著的頁面不會蓋掉隔壁頁跨過來的照片 */
                     o.transform = t; let px = CGFloat(i) * plan.pw + s.off[i]
                     trim(o, b.size, at: CGPoint(x: mid.x + s.off[i] + (b.minX - mid.x) * k, y: mid.y + (b.minY - mid.y) * k), k: k, left: min(0, px), right: max(CGFloat(n) * plan.pw, px + plan.pw), free: held ? min(1, max(0, (scale - 1) / (Sort.lift - 1))) : 0) }
            }
            for (i, l) in seams.enumerated() {
                l.zPosition = 500; l.frame = CGRect(x: x0 + CGFloat(i + 1) * plan.pw * q.sx - w / 2, y: q.y, width: w, height: plan.ph * q.sy)
                let u = s.seamAt[i].map { min(1, max(0, (now - $0) / 0.16)) } ?? 0; l.opacity = max(Float(u * u * (3 - 2 * u)), Float(homing ?? 0))
            }
        }
        return done
    }
    /// 刪頁：後面的頁往前補（或前面的頁滑過來），被刪的那頁留在原地縮小淡出、墊在下面被蓋過去
    private func removeApply(_ old: Sort, _ now: CFTimeInterval) -> Bool {
        var s = old; let n = s.pages.count, d = screenScale, q = sortBase, u = min(1, max(0, (now - s.began) / (s.ghost ? 0.3 : Sort.slide))), e = CGFloat(1 - pow(1 - u, 3)), f = CGFloat(1 - pow(1 - min(1, u / 0.7), 2))
        s.scroll = s.scrollTo * e; for i in 0..<n { s.off[i] = i == s.from ? s.scroll / q.sx : i > s.from ? -plan.pw * e : 0 }
        sort = s; removed = e; let w = (plan.seam * d).rounded() / d, x0 = q.x - s.scroll
        Self.quiet {
            strip.position = CGPoint(x: x0, y: q.y); strip.transform = CATransform3DMakeScale(q.sx, q.sy, 1); shade.hug(CGRect(x: x0, y: q.y, width: (CGFloat(n) - e) * plan.pw * q.sx, height: plan.ph * q.sy))
            for (i, l) in pageLayers.enumerated() {
                let dead = i == s.from, k = dead ? 1 - 0.1 * f : 1, mid = CGPoint(x: (CGFloat(i) + 0.5) * plan.pw, y: plan.ph / 2), t = CATransform3DMakeScale(k, k, 1), a: Float = dead ? (s.ghost ? Float(1 - f) : 0) : 1
                l.zPosition = dead ? -1 : 0; l.opacity = a; l.transform = t; l.position = CGPoint(x: mid.x + s.off[i] - plan.pw / 2 * k, y: mid.y - plan.ph / 2 * k)
                if let o = overs[i] { let b = s.pages[i].box; o.zPosition = CGFloat(100 + (sortOrder[i] ?? i)); o.opacity = a; o.transform = t; let px = CGFloat(i) * plan.pw + s.off[i]
                     trim(o, b.size, at: CGPoint(x: mid.x + s.off[i] + (b.minX - mid.x) * k, y: mid.y + (b.minY - mid.y) * k), k: k, left: min(0, px), right: max((CGFloat(n) - e) * plan.pw, px + plan.pw), free: 0) }
            }
            /* 分割線跟著右邊那一頁走；新接在一起的那條慢慢出現 */
            for (i, l) in seams.enumerated() {
                let right = i + 1 == s.from ? i + 2 : i + 1, on = i != s.from && right < n
                l.zPosition = 500; l.opacity = !on ? 0 : right == i + 2 ? Float(e) : 1
                if on { l.frame = CGRect(x: x0 + (CGFloat(right) * plan.pw + s.off[right]) * q.sx - w / 2, y: q.y, width: w, height: plan.ph * q.sy) }
            }
        }
        return u >= 1
    }
    private var removed: CGFloat = 0
    /// 刪頁時頁面下方的按鈕、右邊的加號跟著各自的頁面走
    func removeCentres() -> [String: CGPoint] {
        guard let s = sort, s.gone else { return [:] }
        let q = sortBase, x0 = frame.minX + q.x - s.scroll, n = CGFloat(plan.ids.count), bottom = frame.minY + q.y + plan.ph * q.sy
        var out: [String: CGPoint] = [:]
        for (id, c) in plan.controls where c.page != s.from {
            out[id] = c.page < 0 ? CGPoint(x: x0 + (n - removed) * plan.pw * q.sx + c.dx, y: frame.minY + plan.cy + c.dy)
                : CGPoint(x: x0 + ((CGFloat(c.page) + 0.5) * plan.pw + s.off[c.page]) * q.sx + c.dx, y: bottom + c.dy)
        }
        return out
    }
    /// 抓著的那顆握把：跟著自己那一頁走（含放大一點時往下的位移）
    func gripCentre() -> [String: CGPoint] {
        guard let s = sort, let c = plan.controls["drag:" + plan.ids[s.from]] else { return [:] }
        let q = sortBase, k = heldScale
        return ["drag:" + plan.ids[s.from]: CGPoint(x: frame.minX + q.x - s.scroll + ((CGFloat(s.from) + 0.5) * plan.pw + s.off[s.from]) * q.sx + c.dx, y: frame.minY + q.y + plan.ph * q.sy * (0.5 + 0.5 * k) + c.dy)]
    }
    private(set) var heldScale: CGFloat = 1
    var sortStripX: CGFloat { frame.minX + sortBase.x - (sort?.scroll ?? 0) }
    /// 跨到隔壁頁的東西之間誰在上面
    var sortOrder: [Int: Int] = [:]

    func controlCentres() -> [String: CGPoint] {
        let q = pose(z), right = q.x + CGFloat(plan.ids.count) * plan.pw * z, bottom = q.y + plan.ph * z
        return plan.controls.mapValues { c in
            c.page < 0 ? CGPoint(x: frame.minX + right + c.dx, y: frame.minY + plan.cy + c.dy)
                : CGPoint(x: frame.minX + q.x + (CGFloat(c.page) + 0.5) * plan.pw * z + c.dx, y: frame.minY + bottom + c.dy)
        }
    }
}

/// 選中的物件：畫面拆成「下面、物件、上面」，手指一動就只移動物件那一層（規則與手勢在 ABAIObjectLift，跟創意拼圖同一套）
final class ABAICrossLiftView: UIView {
    let lift = ABAIObjectLift()
    /// guideHost：對齊線那一層，永遠在分割線上面
    private let below = CALayer(), host = CALayer(), guideHost = CALayer(), shade = ABAIStripShade()
    private var seams: [CALayer] = []
    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false; clipsToBounds = true; isHidden = true
        layer.addSublayer(shade); below.contentsGravity = .resize; layer.addSublayer(below); layer.addSublayer(host); guideHost.zPosition = 1; layer.addSublayer(guideHost); lift.attach(to: host, guides: guideHost)
        lift.guideColor = UIColor(red: 0x3b / 255, green: 0x82 / 255, blue: 0xf6 / 255, alpha: 1)
    }
    required init?(coder: NSCoder) { nil }
    /// strip：整排頁面在這個畫面裡的位置；region：下面、上面那兩張圖蓋住的範圍（以整排左上角為準）
    func arrange(strip: CGRect, region: CGRect, below pic: ABAIStagePicture, seams xs: [CGFloat], seamWidth: CGFloat, seamColor: UIColor, back: UIColor, mix: ABAIMixLayer?) {
        ABAICrossStageView.quiet {
            layer.backgroundColor = back.cgColor; host.frame = strip; guideHost.frame = strip; shade.hug(strip)
            lift.blend(mix); below.isHidden = mix != nil; below.contents = mix == nil ? pic.levels[0].surface : nil; below.frame = region.offsetBy(dx: strip.minX, dy: strip.minY)
            while seams.count > xs.count { seams.removeLast().removeFromSuperlayer() }
            while seams.count < xs.count { let l = CALayer(); layer.addSublayer(l); seams.append(l) }
            for (l, x) in zip(seams, xs) { l.backgroundColor = seamColor.cgColor; l.frame = CGRect(x: strip.minX + x - seamWidth / 2, y: strip.minY, width: seamWidth, height: strip.height) }
            lift.aboveBox = region; lift.seams = xs; lift.seamWidth = seamWidth
        }
    }
}

@objc(CrossStagePlugin)
public class CrossStagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CrossStagePlugin"
    public let jsName = "ABAICrossStage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "page", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "patch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaSame", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaFingers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lift", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaPan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaPatience", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "grab", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "redrawn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sort", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sortDone", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "qaGrip", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ride", returnType: CAPPluginReturnPromise),
    ]
    private var touches: NativeCollageLayerPlugin.TouchTap?
    private var order: [ObjectIdentifier] = [], points: [ObjectIdentifier: CGPoint] = [:], starts: [ObjectIdentifier: CGPoint] = [:]
    private var fake: [CGPoint]?
    private var pictures: [String: ABAIStagePicture] = [:]
    private var close: (picture: ABAIStagePicture, rect: CGRect, from: CGFloat)?
    private var stage: ABAICrossStageView?
    private var link: CADisplayLink?, last: CFTimeInterval = 0
    private enum Phase { case off, fingers, settling(CFTimeInterval, CGFloat, CGFloat, CFTimeInterval), waiting, sorting }
    private var phase = Phase.off
    private var beganAt: CFTimeInterval = 0, ticks = 0, slowest: CFTimeInterval = 0, hitches: [[Double]] = [], lasted: CFTimeInterval = 0, drawn: [[Double]] = []

    public override func load() {
        NativeGlassPlugin.onGrip = { [weak self] phase, _ in if phase == "end" || phase == "cancel" { self?.sortEnd(cancel: phase == "cancel") } }
        NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.sortEnd(cancel: true); self?.tellSorted(); self?.stop(); self?.riding.drop(); self?.liftView?.lift.cancel(); self?.liftView?.isHidden = true }
        NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self else { return }
            if case .off = self.phase { self.pictures = [:]; self.close = nil; self.stage?.removeFromSuperview(); self.stage = nil; self.closeLift(); self.notifyListeners("dropped", data: [:]) }
        }
    }
    private final class Relay { weak var p: CrossStagePlugin?; init(_ p: CrossStagePlugin) { self.p = p }
        @objc func tick(_ l: CADisplayLink) { if let p { p.tick(l) } else { l.invalidate() } } }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true]) }
    /// 跨頁拼圖開著時才看手指（只看、不攔，網頁照常收到觸控）
    @objc func watch(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView else { call.resolve(); return }
            if on, self.touches == nil {
                let r = NativeCollageLayerPlugin.TouchTap(target: nil, action: nil)
                r.onTouches = { [weak self, weak web] phase, set in
                    guard let self = self, let web = web else { return }
                    for t in set { let id = ObjectIdentifier(t)
                        if phase == 2 { self.points[id] = nil; self.order.removeAll { $0 == id } } else { if self.points[id] == nil { self.order.append(id); self.starts[id] = t.location(in: web) }; self.points[id] = t.location(in: web) } }
                    self.feedLift(phase != 1)
                }
                r.onReset = { [weak self] in self?.points = [:]; self?.starts = [:]; self?.order = []; self?.feedLift(true) }
                web.addGestureRecognizer(r); self.touches = r
            } else if !on {
                self.stop(); self.riding.drop(); if let r = self.touches { web.removeGestureRecognizer(r) }
                self.touches = nil; self.points = [:]; self.order = []; self.pictures = [:]; self.close = nil; self.stage?.removeFromSuperview(); self.stage = nil; self.closeLift()
            }
            call.resolve()
        }
    }
    /// id 是頁面編號；'close'＝預覽正中央的特寫（x、y、h＝在整排裡的位置，from＝放到幾倍以上才用）
    @objc func page(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let path = call.getString("path"), let w = call.getDouble("w"), let pw = call.getInt("pw"), let ph = call.getInt("ph") else { call.reject("缺參數"); return }
        let screen = UIScreen.main.scale, close = id == "close", alpha = call.getBool("alpha") ?? false, single = call.getBool("single") ?? false
        let rect = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: w, height: call.getDouble("h") ?? 0), from = CGFloat(call.getDouble("from") ?? 2)
        DispatchQueue.global(qos: .userInitiated).async {
            let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path), t0 = CACurrentMediaTime()
            let pic = (try? Data(contentsOf: url, options: .alwaysMapped)).flatMap { ABAIStagePicture(rgba: $0, w: pw, h: ph, width: CGFloat(w), screen: screen, chain: !close && !single, alpha: alpha) }
            try? FileManager.default.removeItem(at: url)
            let ms = (CACurrentMediaTime() - t0) * 1000
            DispatchQueue.main.async {
                if self.touches != nil, let pic = pic { if close { self.close = (pic, rect, from) } else { self.pictures[id] = pic; if case .sorting = self.phase { self.stage?.sortPictures { self.pictures[$0] } } } }
                call.resolve(["ok": pic != nil, "ms": ms, "mb": Double(pic?.bytes ?? 0) / 1_048_576])
            }
        }
    }
    private var qaMarked: [String: ABAIStagePicture] = [:]
    /// 測試用：mark＝記住現在手上的圖；再叫一次＝跟現在的逐點比（補一小塊跟整張重畫要一模一樣）
    @objc func qaSame(_ call: CAPPluginCall) {
        let mark = call.getBool("mark") ?? false
        DispatchQueue.main.async {
            var now = self.pictures; if let c = self.close { now["close"] = c.picture }
            if mark { self.qaMarked = now; call.resolve(["count": now.count]); return }
            let was = self.qaMarked; self.qaMarked = [:]
            DispatchQueue.global(qos: .userInitiated).async {
                var list: [[String: Any]] = []
                for (id, a) in was { guard let b = now[id], a !== b else { continue }
                    let p = a.levels[0].surface, q = b.levels[0].surface; guard p.width == q.width, p.height == q.height else { continue }
                    p.lock(options: .readOnly, seed: nil); q.lock(options: .readOnly, seed: nil); var most = 0, over = 0
                    for y in 0..<p.height { let u = (p.baseAddress + y * p.bytesPerRow).assumingMemoryBound(to: UInt8.self), v = (q.baseAddress + y * q.bytesPerRow).assumingMemoryBound(to: UInt8.self)
                        if memcmp(u, v, p.width * 4) == 0 { continue }
                        for x in 0..<(p.width * 4) { let d = abs(Int(u[x]) - Int(v[x])); if d > most { most = d }; if d > 2 { over += 1 } } }
                    p.unlock(options: .readOnly, seed: nil); q.unlock(options: .readOnly, seed: nil); list.append(["id": id, "most": most, "over": over]) }
                call.resolve(["list": list])
            }
        }
    }
    /// 只換掉某一張的其中一塊（x、y、pw、ph、W、H 都是那張圖的像素）
    @objc func patch(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let path = call.getString("path"), let x = call.getInt("x"), let y = call.getInt("y"), let pw = call.getInt("pw"), let ph = call.getInt("ph"), let W = call.getInt("W"), let H = call.getInt("H") else { call.reject("缺參數"); return }
        let screen = UIScreen.main.scale, close = id == "close", url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
        DispatchQueue.main.async {
            let old = close ? self.close?.picture : self.pictures[id]
            guard let old = old, let top = old.levels.first?.surface, top.width == W, top.height == H else { try? FileManager.default.removeItem(at: url); call.resolve(["ok": false]); return }
            DispatchQueue.global(qos: .userInitiated).async {
                let t0 = CACurrentMediaTime(), pic = (try? Data(contentsOf: url, options: .alwaysMapped)).flatMap { ABAIStagePicture(old, patch: $0, x: x, y: y, w: pw, h: ph, screen: screen) }
                try? FileManager.default.removeItem(at: url); let ms = (CACurrentMediaTime() - t0) * 1000
                DispatchQueue.main.async {
                    /* 途中那張被換掉、被收掉了：這一塊就不能用 */
                    var ok = false
                    if self.touches != nil, let pic = pic { if close { if let c = self.close, c.picture === old { self.close = (pic, c.rect, c.from); ok = true } } else if self.pictures[id] === old { self.pictures[id] = pic; ok = true } }
                    call.resolve(["ok": ok, "ms": ms])
                }
            }
        }
    }
    @objc func keep(_ call: CAPPluginCall) {
        let ids = Set((call.getArray("ids") ?? []).compactMap { $0 as? String })
        DispatchQueue.main.async { self.pictures = self.pictures.filter { ids.contains($0.key) }; call.resolve() }
    }
    private var fingers: [CGPoint] { fake ?? order.compactMap { points[$0] } }

    private func readPlan(_ call: CAPPluginCall) -> (plan: ABAICrossStageView.Plan, need: [String], box: CGRect, seam: UIColor, back: UIColor) {
        let n = { (k: String) in CGFloat(call.getDouble(k) ?? 0) }
        var p = ABAICrossStageView.Plan()
        p.seq = call.getInt("seq") ?? 0; p.ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        p.pw = n("pw"); p.ph = n("ph"); p.width = n("w"); p.cy = n("cy") - n("t"); p.anchorC = n("anchorC"); p.anchorPx = n("anchorPx")
        p.plus = call.getBool("plus") ?? false; p.base = n("base"); p.startDist = n("startDist"); p.min = n("min"); p.max = n("max"); p.seam = n("seam")
        for (id, v) in call.getObject("controls") ?? [:] { if let a = v as? [NSNumber], a.count == 3 { p.controls[id] = (page: a[0].intValue, dx: CGFloat(a[1].doubleValue), dy: CGFloat(a[2].doubleValue)) } }
        p.lines = (call.getArray("lines") ?? []).compactMap { ($0 as? [NSNumber])?.map { CGFloat($0.doubleValue) } }
        let need = (call.getArray("need") ?? []).compactMap { $0 as? String }, box = CGRect(x: n("l"), y: n("t"), width: n("w"), height: n("h"))
        return (p, need, box, UIColor(hexString: call.getString("seamColor") ?? "#2C2C2C"), UIColor(hexString: call.getString("back") ?? "#070707"))
    }
    /// 把那一層放到位、開始每秒 120 格
    private func raise(_ p: ABAICrossStageView.Plan, _ box: CGRect, _ seam: UIColor, _ back: UIColor, _ web: UIView, _ parent: UIView, films: [ABAIFilmGroup] = []) -> ABAICrossStageView {
        let v = stage ?? ABAICrossStageView(frame: .zero); stage = v; v.endSort()
        /* 每次都重排：頁面按鈕那一組重建後會插在網頁正上方，不重排就會被這一層蓋住（縮放時按鈕不見） */
        parent.insertSubview(v, aboveSubview: web)
        v.frame = web.convert(box, to: parent)
        v.load(p, pictures: p.ids.map { self.pictures[$0] }, close: close, seamColor: seam, back: back); v.loadFilms(films) { self.pictures[$0] }
        beganAt = CACurrentMediaTime(); ticks = 0; slowest = 0; hitches = []; last = 0; drawn = []; lasted = 0
        return v
    }
    private func run() {
        guard link == nil else { return }
        let l = CADisplayLink(target: Relay(self), selector: #selector(Relay.tick(_:)))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120); l.add(to: .main, forMode: .common); link = l
    }
    @objc func begin(_ call: CAPPluginCall) {
        let (p, need, box, seam, back) = readPlan(call), given = (call.getArray("films") ?? []).compactMap { $0 as? JSObject }, films = given.compactMap { ABAIFilmGroup($0) }
        DispatchQueue.main.async {
            if self.stage?.sort != nil { call.resolve(["ok": false, "why": "正在排頁面"]); return }
            guard let web = self.bridge?.webView, let parent = web.superview, p.pw > 0, p.ph > 0, p.base > 0, p.startDist > 0, box.width > 0, box.height > 0 else { call.resolve(["ok": false, "why": "參數"]); return }
            guard self.fingers.count >= 2 else { call.resolve(["ok": false, "why": "手指已經放開"]); return }
            guard need.allSatisfy({ self.pictures[$0] != nil }), self.close != nil else { call.resolve(["ok": false, "why": "還沒有圖"]); return }
            guard films.count == given.count, films.allSatisfy({ $0.pictures.allSatisfy { self.pictures[$0] != nil } && $0.feeds.allSatisfy { ABAILiveFilms.shared.has($0) } }) else { call.resolve(["ok": false, "why": "影片的圖還沒到"]); return }
            ABAILiveFilms.shared.reset(); ABAILiveFilms.shared.zoom = { [weak self] in self?.stage?.z ?? 0 }
            let v = self.raise(p, box, seam, back, web, parent, films: films)
            self.phase = .fingers; self.step(CACurrentMediaTime(), 1); v.isHidden = false; self.run()
            call.resolve(["ok": true])
        }
    }

    // MARK: 切換比例
    private let riding = ABAICrossRide()
    /// hold＝蓋上跟現在一樣的畫面、go＝開始走、drop＝收掉（after＝走完才收）
    @objc func ride(_ call: CAPPluginCall) {
        let what = call.getString("do") ?? "", id = call.getInt("id") ?? 0, back = UIColor(hexString: call.getString("back") ?? "#070707")
        let v = (call.getArray("stage") ?? []).compactMap { ($0 as? NSNumber)?.doubleValue }, box = v.count == 4 ? CGRect(x: v[0], y: v[1], width: v[2], height: v[3]) : .zero
        let spots = (call.getObject("controls") ?? [:]).compactMapValues { ($0 as? [NSNumber])?.map { CGFloat($0.doubleValue) } }
        switch what {
        case "hold":
            DispatchQueue.main.async {
                guard let web = self.bridge?.webView, case .off = self.phase, self.liftView?.lift.active != true else { call.resolve(["ok": false, "why": "正在動"]); return }
                call.resolve(["ok": self.riding.hold(id: id, box: box, back: back, web: web, controls: spots.filter { $0.value.count == 2 }.mapValues { CGPoint(x: $0[0], y: $0[1]) })])
            }
        case "go":
            guard let plan = ABAICollageRatio.Plan(call.options ?? [:]) else { call.resolve(["ok": false, "why": "資料不對"]); return }
            let path = call.getString("sheet") ?? "", w = call.getInt("sw") ?? 0, h = call.getInt("sh") ?? 0
            DispatchQueue.global(qos: .userInteractive).async {
                var sheet: ABAICollageRatio.Sheet?
                if !path.isEmpty {
                    let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
                    if let s = (try? Data(contentsOf: url, options: .alwaysMapped)).flatMap({ ABAIStagePicture(rgba: $0, w: w, h: h, width: CGFloat(w), screen: 1, chain: false, alpha: true) })?.levels.first?.surface { sheet = .init(s) }
                    try? FileManager.default.removeItem(at: url)
                }
                DispatchQueue.main.async {
                    guard let web = self.bridge?.webView, id == self.riding.id, self.riding.active else { call.resolve(["ok": false, "why": "已經收掉了"]); return }
                    guard sheet != nil || !plan.needsSheet else { call.resolve(["ok": false, "why": "圖讀不到"]); return }
                    let left = self.riding.go(box: box, back: back, plan: plan, sheet: sheet, web: web, controls: spots.filter { $0.value.count == 4 }.mapValues { (CGPoint(x: $0[0], y: $0[1]), CGPoint(x: $0[2], y: $0[3])) })
                    call.resolve(["ok": left > 0, "ms": left * 1000, "layers": plan.count])
                }
            }
        case "drop":
            DispatchQueue.main.async {
                guard id == 0 || id == self.riding.id else { call.resolve(["ok": true]); return }
                let left = call.getBool("after") ?? false ? self.riding.left : 0
                if left <= 0 { self.riding.drop(); call.resolve(["ok": true]); return }
                DispatchQueue.main.asyncAfter(deadline: .now() + left) { if id == 0 || id == self.riding.id { self.riding.drop() }; call.resolve(["ok": true]) }
            }
        default: DispatchQueue.main.async { call.resolve(self.riding.stat(reset: call.getBool("reset") ?? false)) }
        }
    }

    // MARK: 排頁面
    private var sortSeq = 0, webReady = false
    private var path: (from: CGFloat, to: CGFloat, at: CFTimeInterval, ms: Double)?
    /// 長按抓起一頁：整排交給原生。手指從 NativeGlassPlugin 的握把直接來
    @objc func sort(_ call: CAPPluginCall) {
        let (p, need, box, seam, back) = readPlan(call), from = call.getInt("idx") ?? -1
        let pages: [ABAICrossStageView.SortPage] = (call.getArray("pages") ?? []).compactMap { $0 as? JSObject }.map { o in .init(a: o["a"] as? String ?? "", b: o["b"] as? String, box: Self.rect(o["box"])) }
        let gone = call.getDouble("gone").map { CGFloat($0) }
        let order = (call.getArray("order") ?? []).compactMap { ($0 as? NSNumber)?.intValue }
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview, p.pw > 0, p.ph > 0, p.base > 0, box.width > 0, box.height > 0, pages.count == p.ids.count, pages.indices.contains(from) else { call.resolve(["ok": false, "why": "參數"]); return }
            guard gone != nil || NativeGlassPlugin.gripDown else { call.resolve(["ok": false, "why": "手指已經放開"]); return }
            if case .off = self.phase {} else { call.resolve(["ok": false, "why": "正在動"]); return }
            guard need.allSatisfy({ self.pictures[$0] != nil }) else { call.resolve(["ok": false, "why": "還沒有圖"]); return }
            let v = self.raise(p, box, seam, back, web, parent), now = CACurrentMediaTime()
            v.sortOrder = Dictionary(uniqueKeysWithValues: order.enumerated().map { ($1, $0) })
            self.sortSeq = p.seq; self.webReady = false; self.path = nil; self.phase = .sorting
            /* 先釘住握把：網頁這時候還會照舊位置更新它 */
            v.apply(p.base, settle: 1); v.beginSort(pages, from: from, x: gone == nil ? self.gripAt(v) : 0, now: now, gone: gone) { self.pictures[$0] }; v.isHidden = false; self.run()
            if gone != nil { NativeGlassPlugin.hideCrossControls(p.ids[from]) }
            call.resolve(["ok": true])
        }
    }
    private func gripAt(_ v: UIView) -> CGFloat { guard let web = bridge?.webView else { return NativeGlassPlugin.gripX }; return web.convert(CGPoint(x: NativeGlassPlugin.gripX, y: 0), to: v.superview).x }
    private func sortEnd(cancel: Bool) {
        /* 刪頁動畫中途離開 App：照樣刪掉 */
        if case .sorting = phase, let s = stage?.sort, s.gone { released = (s.from, -1, s.scrollTo); return }
        guard case .sorting = phase, let r = stage?.sortRelease(CACurrentMediaTime(), cancel: cancel) else { return }
        path = nil; released = r
    }
    private var released: (from: Int, to: Int, scroll: CGFloat)?
    private func tellSorted() {
        guard let r = released else { return }; released = nil
        notifyListeners("sorted", data: ["seq": sortSeq, "from": r.from, "to": r.to, "scroll": Double(r.scroll)])
    }
    /// 網頁也換好順序、畫好了：停好就收掉
    @objc func sortDone(_ call: CAPPluginCall) {
        let seq = call.getInt("seq") ?? 0
        DispatchQueue.main.async { if seq == self.sortSeq { self.webReady = true; if case .waiting = self.phase, self.stage?.sort != nil { self.stop() } }; call.resolve() }
    }
    private func v0(_ v: ABAICrossStageView?) -> CGFloat { v?.sortStripX ?? 0 }
    /// 測試用：假裝抓著握把的手指（x；to＋ms＝自己走過去；phase＝end 放手）
    @objc func qaGrip(_ call: CAPPluginCall) {
        let x = CGFloat(call.getDouble("x") ?? 0), to = call.getDouble("to"), ms = call.getDouble("ms") ?? 600, phase = call.getString("phase") ?? "move"
        DispatchQueue.main.async {
            if let to = to { self.path = (x, CGFloat(to), CACurrentMediaTime(), ms) } else { NativeGlassPlugin.grip(phase, phase == "end" ? NativeGlassPlugin.gripX : x) }
            call.resolve()
        }
    }
    static func rubber(_ raw: CGFloat, _ lo: CGFloat, _ hi: CGFloat) -> CGFloat { raw < lo ? lo * pow(raw / lo, 0.35) : raw > hi ? hi * pow(raw / hi, 0.35) : raw }

    /// follow：這一格往手指的位置走多少（1＝直接到）
    private func step(_ now: CFTimeInterval, _ follow: CGFloat) {
        guard let v = stage else { return }
        let p = v.plan
        switch phase {
        case .off, .waiting: return
        case .sorting:
            if let g = path { let u = min(1, max(0, (now - g.at) * 1000 / g.ms)), e = CGFloat(u * u * (3 - 2 * u)); NativeGlassPlugin.grip("move", g.from + (g.to - g.from) * e); if u >= 1 { path = nil } }
            if let s = v.sort, s.gone {
                let rested = v.sortApply(now); NativeGlassPlugin.pinCrossControls(v.removeCentres())
                if rested { lasted = now - beganAt; phase = .waiting; released = (s.from, -1, s.scrollTo); tellSorted() }
                return
            }
            v.sortMove(gripAt(v), now: now, dt: min(0.05, max(0.004, last > 0 ? stepped : 1 / 120)))
            let rested = v.sortApply(now); NativeGlassPlugin.pinCrossControls(v.gripCentre())
            if rested { lasted = now - beganAt; phase = .waiting; tellSorted() }
            return
        case .fingers:
            let f = fingers
            if f.count >= 2 {
                let want = Self.rubber(p.base * max(1, hypot(f[0].x - f[1].x, f[0].y - f[1].y)) / p.startDist, p.min, p.max)
                /* 剛接手的 0.1 秒：從網頁停好的位置（對齊螢幕像素）平順過渡到連續的位置，第一格不會跳半個像素 */
                v.apply(v.z + (want - v.z) * follow, settle: CGFloat(max(0, 1 - (now - beganAt) / 0.1)))
            } else {
                let to = min(p.max, max(p.min, v.z)); phase = .settling(now, v.z, to, abs(to - v.z) < 1e-4 ? 0.09 : 0.32); step(now, follow); return
            }
        case let .settling(t0, from, to, dur):
            let u = min(1, max(0, (now - t0) / dur)), e = CGFloat(1 - pow(1 - u, 3))
            v.apply(from + (to - from) * e, settle: e)
            if u >= 1 { phase = .waiting; lasted = now - beganAt; notifyListeners("end", data: ["seq": p.seq, "z": Double(to)]) }
        }
        NativeGlassPlugin.pinCrossControls(v.controlCentres())
    }
    /// 保險：手指放開後網頁應該 0.1 秒左右就來收掉這一層。超過時間還沒收，一定是漏了，自己收（寧可早一點換回網頁，也不能留一張不會動的圖蓋在上面）。
    /// 正常情況一次都不該發生，測試會看 rescued
    private var rescued = 0, patience = 1.0, liftIdle = 0
    private func watchLift() {
        liftIdle += 1; let n = liftIdle
        DispatchQueue.main.asyncAfter(deadline: .now() + patience) { [weak self] in
            guard let self = self, n == self.liftIdle, let v = self.liftView, !v.isHidden, !v.lift.active else { return }
            v.isHidden = true; self.rescued += 1; CAPLog.print("ABAI 拿著的那一層沒人收，自己收掉")
        }
    }
    private func watchStage() {
        let at = beganAt
        DispatchQueue.main.asyncAfter(deadline: .now() + patience + 1.2) { [weak self] in
            guard let self = self, case .waiting = self.phase, self.beganAt == at else { return }
            self.stop(); self.rescued += 1; CAPLog.print("ABAI 整排那一層沒人收，自己收掉")
        }
    }
    @objc func qaPan(_ call: CAPPluginCall) { let to = CGFloat(call.getDouble("to") ?? 0), ms = call.getDouble("ms") ?? 600; DispatchQueue.main.async { NativeGlassPlugin.qaPan(to: to, ms: ms) { call.resolve($0) } } }
    /// 測試用：要停下來比對畫面時先等久一點
    @objc func qaPatience(_ call: CAPPluginCall) { let s = call.getDouble("s") ?? 1; DispatchQueue.main.async { self.patience = s; call.resolve() } }
    private var stepped: CFTimeInterval = 1 / 120
    private func tick(_ l: CADisplayLink) {
        let now = l.targetTimestamp, dt = last > 0 ? min(0.05, now - last) : l.duration; stepped = dt
        if last > 0 { slowest = max(slowest, now - last); if now - last > 0.013, hitches.count < 80 { hitches.append([(now - beganAt) * 1000, (now - last) * 1000]) } }; last = now; ticks += 1
        let s0 = CACurrentMediaTime(); step(now, 1 - pow(0.28, CGFloat(dt * 60)))
        if let v = stage, drawn.count < 2400 { drawn.append([now, Double(v.z), (CACurrentMediaTime() - s0) * 1000]) }
        if case .waiting = phase { link?.invalidate(); link = nil; watchStage() }
    }
    private var filmIdle = 0
    private func stop() {
        link?.invalidate(); link = nil; phase = .off; stage?.isHidden = true; stage?.endSort(); NativeGlassPlugin.pinCrossControls(nil)
        /* 影片那幾塊：馬上又縮放時還要用，停兩秒沒用才收掉記憶體 */
        filmIdle += 1; let n = filmIdle
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in guard let self = self, n == self.filmIdle, case .off = self.phase else { return }; self.stage?.loadFilms([]) { _ in nil }; ABAILiveFilms.shared.clear() }
    }
    /// 網頁也停在同一個位置、畫好了：收掉
    @objc func finish(_ call: CAPPluginCall) {
        let seq = call.getInt("seq") ?? 0
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.034) {
            if let v = self.stage, v.plan.seq == seq { if case .waiting = self.phase { self.stop() } else if call.getBool("force") == true { self.stop() } }
            call.resolve()
        }
    }
    @objc func stats(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var o: [String: Any] = ["ticks": self.ticks, "slowest": self.slowest * 1000, "ms": self.lasted * 1000, "maxHz": UIScreen.main.maximumFramesPerSecond, "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
                                    "showing": self.stage?.isHidden == false, "pages": self.pictures.count, "mb": Double(self.pictures.values.reduce(self.close?.picture.bytes ?? 0) { $0 + $1.bytes }) / 1_048_576, "hitches": self.hitches, "work": (self.drawn.map { $0[2] }.max() ?? 0)]
            o["films"] = ABAILiveFilms.shared.frames; o["filmMs"] = ABAILiveFilms.shared.slowest
            o["rescued"] = self.rescued; o["follow"] = NativeGlassPlugin.qaFollow
            if let v = self.liftView { o["lift"] = ["shown": !v.isHidden, "active": v.lift.active, "gen": self.liftReady, "cx": v.lift.cfg.cx, "cy": v.lift.cfg.cy, "w": v.lift.cfg.w, "h": v.lift.cfg.h, "rot": v.lift.cfg.rot, "snaps": v.lift.snaps, "mixed": v.lift.mix?.frames ?? -1, "missed": v.lift.mix?.missed ?? 0] }
            if let s = self.stage?.sort { o["sort"] = ["from": s.from, "to": s.to, "scroll": Double(s.scroll), "x": Double(self.v0(self.stage)), "grip": NativeGlassPlugin.qaGripCentre.map { [Double($0.x), Double($0.y)] } ?? [], "off": s.off.map { Double($0) }, "released": s.letGo != nil, "scale": Double(self.stage?.heldScale ?? 1)] }
            if let m = self.liftView?.lift.mix, var l = o["lift"] as? [String: Any] { l["gpuErr"] = m.errors; l["onScreen"] = m.shown; if let on = call.getBool("stand") { m.stand(on) }; if call.getBool("shot") == true, let c = m.shot() { l["shot"] = c }; o["lift"] = l }
            o["buttons"] = NativeGlassPlugin.qaCrossButtons(over: self.stage)
            if let v = self.stage { let q = v.pose(v.z); o["pose"] = ["x": Double(v.frame.minX + q.x), "y": Double(v.frame.minY + q.y), "z": Double(v.z)] }
            call.resolve(o)
        }
    }
    /// 測試用：假裝有兩根手指（真的手指網頁送不出來）
    @objc func qaFingers(_ call: CAPPluginCall) {
        let pts = (call.getArray("pts") ?? []).compactMap { $0 as? [NSNumber] }.map { CGPoint(x: $0[0].doubleValue, y: $0[1].doubleValue) }, off = call.getBool("off") ?? false
        DispatchQueue.main.async { let n = self.fake?.count ?? 0; self.fake = off ? nil : pts; self.feedLift(off || pts.count != n); call.resolve() }
    }

    // MARK: 選中的物件

    private var liftView: ABAICrossLiftView?, liftSeq = 0, liftReady = 0
    private lazy var snapTap = UIImpactFeedbackGenerator(style: .light)
    private func feedLift(_ changed: Bool) {
        guard let l = liftView?.lift, l.active, l.drive == nil else { return }
        if changed { l.fingers(fingers) } else { l.move(fingers) }
    }
    private func closeLift() { liftMix = false; liftView?.lift.detach(); liftView?.removeFromSuperview(); liftView = nil; liftReady = 0 }
    /// 網頁畫布的原始像素（沒有預乘）→ 可以疊在別的東西上的圖
    private static func overlayImage(_ o: JSObject?) -> CGImage? {
        guard let o = o, let path = o["path"] as? String, let w = (o["pw"] as? NSNumber)?.intValue, let h = (o["ph"] as? NSNumber)?.intValue, w > 0, h > 0 else { return nil }
        let url = URL(fileURLWithPath: path.hasPrefix("file://") ? String(path.dropFirst(7)) : path)
        defer { try? FileManager.default.removeItem(at: url) }
        guard let data = try? Data(contentsOf: url, options: .alwaysMapped), data.count >= w * h * 4,
              let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue), let out = c.data else { return nil }
        let ok: Bool = data.withUnsafeBytes { raw in
            guard let base = raw.baseAddress else { return false }
            var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: base), height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4)
            var dst = vImage_Buffer(data: out, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: c.bytesPerRow), map: [UInt8] = [2, 1, 0, 3]
            guard vImagePermuteChannels_ARGB8888(&src, &dst, &map, vImage_Flags(kvImageNoFlags)) == kvImageNoError else { return false }
            var same = dst; return vImagePremultiplyData_RGBA8888(&dst, &same, vImage_Flags(kvImageNoFlags)) == kvImageNoError
        }
        return ok ? c.makeImage() : nil
    }
    private static func rect(_ a: Any?) -> CGRect { let v = (a as? [NSNumber])?.map { CGFloat($0.doubleValue) } ?? []; return v.count == 4 ? CGRect(x: v[0], y: v[1], width: v[2], height: v[3]) : .zero }
    private static func nums(_ a: Any?) -> [Double] { (a as? [NSNumber])?.map { $0.doubleValue } ?? [] }
    private func config(_ o: JSObject, _ old: ABAIObjectLift.Config) -> ABAIObjectLift.Config {
        var c = old; let n = { (k: String, d: Double) in (o[k] as? NSNumber)?.doubleValue ?? d }
        c.id = o["id"] as? String ?? old.id; c.cw = n("cw", old.cw); c.ch = n("ch", old.ch); c.cx = n("cx", old.cx); c.cy = n("cy", old.cy); c.w = n("w", old.w); c.h = n("h", old.h); c.rot = n("rot", old.rot)
        c.kMin = n("kMin", 0.15); c.kMax = n("kMax", 8); c.slop = n("slop", 3); c.snap = (o["snap"] as? Bool) ?? true
        let ink = Self.nums(o["ink"]); if ink.count == 4 { c.ink = ink }
        c.lines = .init(cw: c.cw, ch: c.ch, xs: Self.nums(o["xs"]), ys: Self.nums(o["ys"]), seamXs: Self.nums(o["seamXs"]), seamYs: [], midXs: Self.nums(o["midXs"]), midYs: Self.nums(o["midYs"]))
        c.scaleXs = c.lines.seamXs; c.mates = []; c.redraw = (o["redraw"] as? Bool) ?? old.redraw; c.grip = ABAIObjectGesture.grip(o["grip"] as? [String: Any]); c.cell = nil
        if let q = o["cell"] as? [String: Any] {
            let v = { (k: String) in (q[k] as? NSNumber)?.doubleValue ?? 0 }
            c.cell = .init(x: v("x"), y: v("y"), w: v("w"), h: v("h"), pw: v("pw"), ph: v("ph"), rot: v("rot"))
        }
        return c
    }
    /// 停手時先準備好三層。gen：第幾次準備（grab 時要對得上）
    @objc func lift(_ call: CAPPluginCall) {
        guard let gen = call.getInt("gen"), let cfg = call.getObject("config"), let low = call.getObject("below"), let obj = call.getObject("object") else { DispatchQueue.main.async { self.liftReady = 0; call.resolve(["ok": false]) }; return }
        let top = call.getObject("above"), shape = call.getObject("mask"), big = call.getObject("big"), box = Self.rect(call.getArray("box")), strip = Self.rect(call.getArray("strip")), region = Self.rect(call.getArray("region"))
        let seams = Self.nums(call.getArray("seams")).map { CGFloat($0) }, seamWidth = CGFloat(call.getDouble("seam") ?? 1.3), seamColor = UIColor(hexString: call.getString("seamColor") ?? "#2C2C2C"), back = UIColor(hexString: call.getString("back") ?? "#070707"), blend = call.getObject("mix")
        DispatchQueue.global(qos: .userInitiated).async {
            let t0 = CACurrentMediaTime(), url = URL(fileURLWithPath: ((low["path"] as? String) ?? "").replacingOccurrences(of: "file://", with: ""))
            let pic = (try? Data(contentsOf: url, options: .alwaysMapped)).flatMap { ABAIStagePicture(rgba: $0, w: (low["pw"] as? NSNumber)?.intValue ?? 0, h: (low["ph"] as? NSNumber)?.intValue ?? 0, width: region.width, screen: 1, chain: false, alpha: blend != nil) }
            try? FileManager.default.removeItem(at: url)
            let o = blend?["glass"] != nil ? Self.speck : Self.overlayImage(obj), a = Self.overlayImage(top), b = Self.overlayImage(big), m = Self.overlayImage(shape)
            /* 會透出底下的東西：每一層先變成貼圖，拖動時每格重新合成 */
            let stack = blend.flatMap { Self.stack($0, below: pic, object: o, big: b, mask: m) }, ms = (CACurrentMediaTime() - t0) * 1000
            DispatchQueue.main.async {
                if blend != nil, stack == nil { self.liftReady = 0; call.resolve(["ok": false, "why": "合成畫不出來"]); return }
                guard self.touches != nil, let web = self.bridge?.webView, let parent = web.superview, let pic = pic, let o = o, top == nil || a != nil, shape == nil || m != nil else { self.liftReady = 0; call.resolve(["ok": false, "why": "圖讀不到"]); return }
                if let v = self.liftView, v.lift.active || !v.isHidden { call.resolve(["ok": false, "why": "正在動"]); return }
                let v = self.liftView ?? self.makeLiftView(); self.liftView = v
                if v.superview !== parent { parent.insertSubview(v, aboveSubview: web) }
                v.frame = web.convert(box, to: parent); stack.map { $0.0.set(below: $0.1, above: $0.2, mine: $0.3, mask: $0.4, region: region) }
                v.arrange(strip: strip, region: region, below: pic, seams: seams, seamWidth: seamWidth, seamColor: seamColor, back: back, mix: stack?.0); self.liftMix = stack != nil
                let c = self.config(cfg, .init())
                v.lift.cellMask = m
                v.lift.update(c, object: .init(image: o, at: Self.rect(obj["at"]), tex: stack?.5), above: .some(a)); if let b = b { v.lift.sharpen(.init(image: b, at: Self.rect(big?["at"]), tex: stack?.6), id: c.id) }
                self.liftReady = gen
                let pictures: [CGImage?] = [o, a, b, m]; var bytes = 0
                for i in pictures { if let i = i { bytes += i.bytesPerRow * i.height } }
                /* 合成時每張圖另外有一份貼圖 */
                let sum: Int = pic.bytes + (stack == nil ? bytes : bytes * 2) + (stack?.7 ?? 0)
                call.resolve(["ok": true, "ms": ms, "mb": Double(sum) / 1_048_576])
            }
        }
    }
    private var liftMix = false
    private static let speck: CGImage? = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)?.makeImage()
    /// 網頁交來的疊放順序 → 合成要用的貼圖。最後一個數字是上面那幾層佔多少記憶體
    private static func stack(_ q: JSObject, below: ABAIStagePicture?, object: CGImage?, big: CGImage?, mask: CGImage?) -> (ABAIMixLayer, MTLTexture, [ABAIMixLayer.Above], ABAIMixLayer.Mine, MTLTexture?, MTLTexture?, MTLTexture?, Int)? {
        guard let e = ABAIMixEngine.shared, let l = ABAIMixLayer(), let s = below?.levels.first?.surface, let object = object else { return nil }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: s.width, height: s.height, mipmapped: false); d.usage = .shaderRead
        guard let low = e.device.makeTexture(descriptor: d, iosurface: s as IOSurfaceRef, plane: 0) else { return nil }
        func mode(_ o: JSObject) -> Int { ABAIMixEngine.blends.firstIndex(of: o["blend"] as? String ?? "normal") ?? 0 }
        var list: [ABAIMixLayer.Above] = [], bytes = 0
        for a in (q["above"] as? [Any])?.compactMap({ $0 as? JSObject }) ?? [] {
            if a["glass"] != nil {
                let p = nums(a["pose"]); guard let g = ABAIMixEngine.Glass(nums(a["glass"])), p.count == 5 else { return nil }
                list.append(.glass(g, .init(cx: p[0], cy: p[1], w: p[2], h: p[3], rot: p[4])))
            } else { guard let i = overlayImage(a), let t = ABAIMixLayer.texture(i) else { return nil }; bytes += i.bytesPerRow * i.height; list.append(.picture(t, rect(a["at"]), blend: mode(a))) }
        }
        var mine = ABAIMixLayer.Mine.picture(blend: mode(q)), t: MTLTexture?, sharp: MTLTexture?
        if q["glass"] != nil { guard let g = ABAIMixEngine.Glass(nums(q["glass"])) else { return nil }; mine = .glass(g) } else {
            t = ABAIMixLayer.texture(object, chain: true); if t == nil { return nil }
            if let b = big { sharp = ABAIMixLayer.texture(b, chain: true); if sharp == nil { return nil } }
        }
        let m = mask.flatMap { ABAIMixLayer.texture($0) }; if mask != nil, m == nil { return nil }
        return (l, low, list, mine, m, t, sharp, bytes)
    }
    private func makeLiftView() -> ABAICrossLiftView {
        let v = ABAICrossLiftView(frame: .zero), l = v.lift
        l.onSnap = { [weak self] in self?.snapTap.impactOccurred(intensity: 0.7); self?.snapTap.prepare() }
        l.onMoved = { [weak self, weak v] in guard let self = self, let v = v else { return }; if let web = self.bridge?.webView, let parent = web.superview { parent.insertSubview(v, aboveSubview: web) }; v.isHidden = false; self.notifyListeners("lifted", data: ["seq": self.liftSeq, "pinch": v.lift.mode == .pinch]) }
        l.onRedraw = { [weak self] k, grown, rot in guard let self = self else { return }; var d: [String: Any] = ["seq": self.liftSeq, "k": k, "grown": grown, "rot": rot]; if let s = self.liftView?.lift.stretch { d["stretch"] = s }; self.notifyListeners("redraw", data: d) }
        l.onEnd = { [weak self] mode, cx, cy, k, rot in guard let self = self else { return }; self.notifyListeners("object", data: ["seq": self.liftSeq, "mode": mode, "cx": cx, "cy": cy, "k": k, "rot": rot, "w": self.liftView?.lift.cfg.w ?? 0, "h": self.liftView?.lift.cfg.h ?? 0, "fingers": self.fingers.count]) }
        l.onIdle = { [weak self] in guard let self = self else { return }; self.watchLift(); self.notifyListeners("object", data: ["seq": self.liftSeq, "mode": "end", "fingers": 0]) }
        return v
    }
    /// 手指按在選中的物件上：從現在起由原生移動它
    @objc func grab(_ call: CAPPluginCall) {
        let gen = call.getInt("gen") ?? 0, seq = call.getInt("seq") ?? 0, cfg = call.getObject("config") ?? [:]
        DispatchQueue.main.async {
            guard let v = self.liftView, gen > 0, gen == self.liftReady else { call.resolve(["ok": false, "why": "原生還沒有圖"]); return }
            let l = v.lift, now = self.fingers; if l.active || (!v.isHidden && l.cfg.id != cfg["id"] as? String) { call.resolve(["ok": false, "why": "上一次還沒收好"]); return }
            guard !now.isEmpty, now.count <= 2 else { call.resolve(["ok": false, "why": "手指已經放開"]); return }
            let c = self.config(cfg, l.cfg)
            /* 位置以網頁為準（剛復原、剛對齊時只有位置變了，圖還是同一張）；大小、角度不同就要重畫，不能接 */
            guard abs(c.w - l.cfg.w) < 0.05, abs(c.rot - l.cfg.rot) < 0.05, c.id == l.cfg.id else { call.resolve(["ok": false, "why": "樣子不同 \(c.w)/\(l.cfg.w) \(c.rot)/\(l.cfg.rot)"]); return }
            l.update(c, object: nil, above: .none); self.liftSeq = seq; self.snapTap.prepare()
            call.resolve(["ok": l.grab(starts: self.fake ?? self.order.compactMap { self.starts[$0] ?? self.points[$0] }, now: now)])
        }
    }
    /// 縮放途中照目前大小重畫好的那張（佈局裡空格的虛線、加號粗細固定，不能只把舊圖放大）
    @objc func redrawn(_ call: CAPPluginCall) {
        let o = call.getObject("object"), id = call.getString("id") ?? "", grown = call.getDouble("grown") ?? 0, rot = call.getDouble("rot") ?? 0, stretch = (call.getObject("stretch"))?.compactMapValues { ($0 as? NSNumber)?.doubleValue }
        DispatchQueue.global(qos: .userInteractive).async { let img = Self.overlayImage(o), tex = self.liftMix ? img.flatMap { ABAIMixLayer.texture($0) } : nil; DispatchQueue.main.async { self.liftView?.lift.redrawn(img.map { .init(image: $0, at: Self.rect(o?["at"]), tex: tex) }, k: grown, rot: rot, id: id, stretch: stretch); call.resolve() } }
    }
    /// 網頁也畫在新位置了：收掉（又開始動了就不收）。force：長按互換等別的動作要接手
    @objc func drop(_ call: CAPPluginCall) {
        let seq = call.getInt("seq") ?? 0, force = call.getBool("force") ?? false
        DispatchQueue.main.asyncAfter(deadline: .now() + (force ? 0 : 0.034)) {
            if let v = self.liftView, force || seq == self.liftSeq { if force { v.lift.cancel() }; if !v.lift.active { v.isHidden = true } }
            call.resolve(["hidden": self.liftView?.isHidden ?? true])
        }
    }
    /// 測試用：自動走的手指，回傳每秒幾格、最久一格、跟手指差多少
    @objc func drive(_ call: CAPPluginCall) {
        let read = { (k: String) in (call.getArray(k) ?? []).compactMap { $0 as? [NSNumber] }.map { CGPoint(x: $0[0].doubleValue, y: $0[1].doubleValue) } }, a = read("from"), b = read("to"), ms = call.getDouble("ms") ?? 800
        DispatchQueue.main.async {
            guard let l = self.liftView?.lift, l.active, !a.isEmpty, a.count == b.count else { call.resolve(["ok": false, "why": "沒有接手"]); return }
            l.drive = .init(from: a, to: b, ms: ms, done: { call.resolve($0) })
        }
    }
}
