import WebKit

//
//  NativeGlassPlugin.swift
//  ABAI — 原生的液態玻璃按鈕（iOS 26 起系統的 Liquid Glass；更早的系統用毛玻璃）
//
//  網頁那邊排好位置（CSS px，相對於 WebView），這裡在 WebView 上面疊真正的原生按鈕：
//    show({ group, items })   一組按鈕（同一組再 show 一次＝整組換掉）
//      item：{ id, kind: 'circle' | 'capsule', x, y, w, h,
//              symbol?, title?,                     ← circle：一顆
//              buttons?: [{ id, symbol?, title? }] } ← capsule：一條膠囊裡並排好幾顆（像照片 App 下面那條）
//    update({ group, id, symbol?, tint?, enabled? })  換圖示（例如愛心填滿）、顏色、能不能按
//    hide({ group })
//    事件 tap { group, id }
//  網頁那邊：utils/nativeGlass.ts
//
//  另外放了相機設定選單（ABAISettingsPanel）用的玻璃面板，跟這些按鈕同一種材質。
//

import Foundation
import Capacitor
import UIKit
import SwiftUI
import CoreHaptics

/// 玻璃材質：iOS 26 起是系統的液態玻璃（會折射、會跟著手指亮起來），更早的系統用深色毛玻璃＋一圈細邊
enum ABAIGlass {
    static func homeHousePath() -> CGPath {
        let p = CGMutablePath()
        p.move(to: CGPoint(x: 4.05, y: 10.05))
        p.addLine(to: CGPoint(x: 12.4, y: 3.4))
        p.addQuadCurve(to: CGPoint(x: 14.6, y: 3.4), control: CGPoint(x: 13.5, y: 2.4))
        p.addLine(to: CGPoint(x: 22.95, y: 10.05))
        p.addQuadCurve(to: CGPoint(x: 23.5, y: 11.25), control: CGPoint(x: 23.5, y: 10.5))
        p.addLine(to: CGPoint(x: 23.5, y: 21.8))
        p.addQuadCurve(to: CGPoint(x: 21.8, y: 23.5), control: CGPoint(x: 23.5, y: 23.5))
        p.addLine(to: CGPoint(x: 17.35, y: 23.5))
        p.addQuadCurve(to: CGPoint(x: 16.6, y: 22.75), control: CGPoint(x: 16.6, y: 23.5))
        p.addLine(to: CGPoint(x: 16.6, y: 17.3))
        p.addQuadCurve(to: CGPoint(x: 15.4, y: 16.1), control: CGPoint(x: 16.6, y: 16.1))
        p.addLine(to: CGPoint(x: 11.6, y: 16.1))
        p.addQuadCurve(to: CGPoint(x: 10.4, y: 17.3), control: CGPoint(x: 10.4, y: 16.1))
        p.addLine(to: CGPoint(x: 10.4, y: 22.75))
        p.addQuadCurve(to: CGPoint(x: 9.65, y: 23.5), control: CGPoint(x: 10.4, y: 23.5))
        p.addLine(to: CGPoint(x: 5.2, y: 23.5))
        p.addQuadCurve(to: CGPoint(x: 3.5, y: 21.8), control: CGPoint(x: 3.5, y: 23.5))
        p.addLine(to: CGPoint(x: 3.5, y: 11.25))
        p.addQuadCurve(to: CGPoint(x: 4.05, y: 10.05), control: CGPoint(x: 3.5, y: 10.5))
        p.closeSubpath()
        return p
    }

    static func projectFolderPath() -> CGPath {
        let p = CGMutablePath()
        p.move(to: CGPoint(x: 4.05, y: 20))
        p.addLine(to: CGPoint(x: 3, y: 7))
        p.addQuadCurve(to: CGPoint(x: 5, y: 5), control: CGPoint(x: 2.85, y: 5))
        p.addLine(to: CGPoint(x: 10.4, y: 5))
        p.addQuadCurve(to: CGPoint(x: 12, y: 5.7), control: CGPoint(x: 11.5, y: 5))
        p.addLine(to: CGPoint(x: 14.3, y: 8))
        p.addLine(to: CGPoint(x: 22, y: 8))
        p.addQuadCurve(to: CGPoint(x: 24, y: 10), control: CGPoint(x: 24.2, y: 8))
        p.addLine(to: CGPoint(x: 23.05, y: 20))
        p.addQuadCurve(to: CGPoint(x: 21.05, y: 22), control: CGPoint(x: 22.85, y: 22))
        p.addLine(to: CGPoint(x: 6.05, y: 22))
        p.addQuadCurve(to: CGPoint(x: 4.05, y: 20), control: CGPoint(x: 4.2, y: 22))
        p.closeSubpath()
        return p
    }

    static func spacedDockOutline(_ id: String) -> CGPath {
        let p = CGMutablePath()
        if id == "lib" {
            // Keep the icon's outer size; add negative space between the squares.
            for y in [4.0, 14.7] {
                for x in [4.5, 15.2] {
                    p.addRoundedRect(in: CGRect(x: x, y: y, width: 7.3, height: 7.3), cornerWidth: 1.5, cornerHeight: 1.5)
                }
            }
        } else {
            p.addEllipse(in: CGRect(x: 9.375, y: 3.3, width: 8.25, height: 8.25))
            p.move(to: CGPoint(x: 5, y: 21.1))
            p.addCurve(to: CGPoint(x: 13.5, y: 14.6), control1: CGPoint(x: 5, y: 17.0), control2: CGPoint(x: 8.7, y: 14.6))
            p.addCurve(to: CGPoint(x: 22, y: 21.1), control1: CGPoint(x: 18.3, y: 14.6), control2: CGPoint(x: 22, y: 17.0))
            p.addQuadCurve(to: CGPoint(x: 20.5, y: 22.7), control: CGPoint(x: 22, y: 22.7))
            p.addLine(to: CGPoint(x: 6.5, y: 22.7))
            p.addQuadCurve(to: CGPoint(x: 5, y: 21.1), control: CGPoint(x: 5, y: 22.7))
            p.closeSubpath()
        }
        return p
    }

    static func compactDockImage(_ path: CGPath, selected: Bool) -> UIImage {
        UIGraphicsImageRenderer(size: CGSize(width: 23, height: 21)).image { output in
            let c = output.cgContext
            c.scaleBy(x: 23.0 / 27.0, y: 21.0 / 26.0)
            c.setStrokeColor(UIColor.white.cgColor)
            c.setFillColor(UIColor.white.cgColor)
            c.setLineWidth(1.8)
            c.setLineJoin(.round)
            c.addPath(path)
            c.drawPath(using: selected ? .fill : .stroke)
        }.withRenderingMode(.alwaysTemplate)
    }

    static var isLiquid: Bool {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { return true }
        #endif
        return false
    }

    /// darkAlpha：深色玻璃那層黑色的濃度（不給＝0.3）。個別地方要淺一點時才給（例如成品頁的按鈕）
    static func view(radius: CGFloat, interactive: Bool = true, dark: Bool = false, darkAlpha: CGFloat = 0.3) -> UIVisualEffectView {
        var effect: UIVisualEffect = UIBlurEffect(style: dark ? .systemUltraThinMaterialDark : .systemUltraThinMaterialDark)
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            let g = UIGlassEffect()
            g.isInteractive = interactive
            /* 黑色液態玻璃（App 的介面是黑的）：玻璃帶一層深色 */
            /* 0.55 太深（⋯ 選單、詢問框、登入面板看起來幾乎是黑的）：降到 0.3，仍是深色但透得出後面 */
            if dark { g.tintColor = UIColor(white: 0, alpha: darkAlpha) }
            effect = g
        }
        #endif
        let v = UIVisualEffectView(effect: effect)
        v.layer.cornerRadius = radius
        v.layer.cornerCurve = .continuous
        v.clipsToBounds = true
        v.overrideUserInterfaceStyle = .dark
        if !isLiquid {
            v.layer.borderWidth = 0.5
            v.layer.borderColor = UIColor(white: 1, alpha: 0.14).cgColor
        }
        return v
    }

    /// 水平儀的圖示（SF Symbols 沒有好看的）：一根水平管、中間一顆氣泡
    /// 尺：圓角長條＋三條刻度（中間長、兩邊短），簡單好認
    static func rulerIcon(size: CGFloat = 22) -> UIImage {
        UIGraphicsImageRenderer(size: CGSize(width: size, height: size)).image { ctx in
            let c = ctx.cgContext
            let u = size / 24
            c.setStrokeColor(UIColor.white.cgColor)
            c.setLineWidth(1.7 * u)
            c.setLineCap(.round)
            let body = CGRect(x: 2.5 * u, y: 8 * u, width: 19 * u, height: 8 * u)
            c.addPath(UIBezierPath(roundedRect: body, cornerRadius: 1.8 * u).cgPath)
            c.strokePath()
            for (x, len) in [(CGFloat(7.5), CGFloat(2.6)), (12, 4.2), (16.5, 2.6)] {
                c.move(to: CGPoint(x: x * u, y: body.minY)); c.addLine(to: CGPoint(x: x * u, y: body.minY + len * u))
            }
            c.strokePath()
        }.withRenderingMode(.alwaysTemplate)
    }
    /// 水平線：一條地平線，中間留一個小圓（跟專業相機的水平儀同一種語彙），簡單、跟其他線條圖示同樣粗細
    static func levelIcon(size: CGFloat = 20) -> UIImage {
        let r = UIGraphicsImageRenderer(size: CGSize(width: size, height: size))
        return r.image { ctx in
            let c = ctx.cgContext
            let u = size / 24, mid = size / 2, rad = 3.2 * u
            c.setStrokeColor(UIColor.white.cgColor)
            c.setLineWidth(1.8 * u)
            c.setLineCap(.round)
            c.move(to: CGPoint(x: 2.5 * u, y: mid)); c.addLine(to: CGPoint(x: mid - rad - 2 * u, y: mid))
            c.move(to: CGPoint(x: mid + rad + 2 * u, y: mid)); c.addLine(to: CGPoint(x: size - 2.5 * u, y: mid))
            c.strokePath()
            c.strokeEllipse(in: CGRect(x: mid - rad, y: mid - rad, width: rad * 2, height: rad * 2))
        }.withRenderingMode(.alwaysTemplate)
    }

    /// 把圖示照「圖形本身」的範圍（不含 SF Symbol 的基線留白）等比縮放進 box×box 的方框、置中：每一顆視覺上一樣大
    static func uniform(_ img: UIImage?, box: CGFloat) -> UIImage? {
        guard let img = img else { return nil }
        let a = img.alignmentRectInsets
        let content = CGRect(x: a.left, y: a.top, width: img.size.width - a.left - a.right, height: img.size.height - a.top - a.bottom)
        guard content.width > 0, content.height > 0 else { return img }
        let k = box / max(content.width, content.height)
        let size = CGSize(width: box, height: box)
        return UIGraphicsImageRenderer(size: size).image { _ in
            let w = img.size.width * k, h = img.size.height * k
            let ox = (box - content.width * k) / 2 - a.left * k, oy = (box - content.height * k) / 2 - a.top * k
            img.withTintColor(.white, renderingMode: .alwaysOriginal).draw(in: CGRect(x: ox, y: oy, width: w, height: h))
        }.withRenderingMode(.alwaysTemplate)
    }

    private static func pageIcon(_ kind: String, size d: CGFloat) -> UIImage {
        let left = kind.hasSuffix("left")
        return UIGraphicsImageRenderer(size: CGSize(width: d, height: d)).image { ctx in
            let c = ctx.cgContext
            c.scaleBy(x: d / 24, y: d / 24)
            c.setStrokeColor(UIColor.white.cgColor); c.setLineWidth(1.7); c.setLineCap(.round); c.setLineJoin(.round)
            let box = CGRect(x: left ? 1.5 : 5.5, y: 3.5, width: 17, height: 17), m = CGPoint(x: box.midX, y: box.midY)
            c.addPath(UIBezierPath(roundedRect: box, cornerRadius: 4).cgPath)
            let bar: CGFloat = left ? 22.3 : 1.7
            c.move(to: CGPoint(x: bar, y: 2)); c.addLine(to: CGPoint(x: bar, y: 22))
            c.move(to: CGPoint(x: m.x - 4, y: m.y)); c.addLine(to: CGPoint(x: m.x + 4, y: m.y))
            if kind.hasPrefix("add") {
                c.move(to: CGPoint(x: m.x, y: m.y - 4)); c.addLine(to: CGPoint(x: m.x, y: m.y + 4))
            } else {
                let tip = left ? m.x - 4 : m.x + 4, back: CGFloat = left ? 3 : -3
                c.move(to: CGPoint(x: tip + back, y: m.y - 3)); c.addLine(to: CGPoint(x: tip, y: m.y)); c.addLine(to: CGPoint(x: tip + back, y: m.y + 3))
            }
            c.strokePath()
        }.withRenderingMode(.alwaysTemplate)
    }
    static func image(_ symbol: String, pointSize: CGFloat = 19, weight: UIImage.SymbolWeight = .regular) -> UIImage? {
        // Exact ABAI Lucide glyphs, exported from the existing components.
        if symbol.hasPrefix("abai.dock.") {
            return UIImage(named: "CrosspageDock-" + String(symbol.dropFirst("abai.dock.".count)))?.withRenderingMode(.alwaysTemplate)
        }
        /* 頁面選單：方框裡一個加號或箭頭，旁邊一條直線＝原本那一頁（加在左邊／右邊一看就懂） */
        if symbol.hasPrefix("abai.page.") { return pageIcon(String(symbol.dropFirst("abai.page.".count)), size: pointSize + 4) }
        // Outlined peeled sticker, with a consistent visual size across iOS locales.
        if symbol == "abai.cross.sticker" {
            let d = pointSize + 3
            return UIGraphicsImageRenderer(size: CGSize(width:d,height:d)).image { ctx in
                let c = ctx.cgContext
                c.scaleBy(x:d/24,y:d/24)
                c.setStrokeColor(UIColor.white.cgColor)
                c.setLineWidth(1.7); c.setLineCap(.round); c.setLineJoin(.round)
                c.move(to:CGPoint(x:21,y:12))
                c.addCurve(to:CGPoint(x:12,y:3),control1:CGPoint(x:21,y:7),control2:CGPoint(x:17,y:3))
                c.addCurve(to:CGPoint(x:3,y:12),control1:CGPoint(x:7,y:3),control2:CGPoint(x:3,y:7))
                c.addCurve(to:CGPoint(x:12,y:21),control1:CGPoint(x:3,y:17),control2:CGPoint(x:7,y:21))
                c.addLine(to:CGPoint(x:21,y:12))
                c.move(to:CGPoint(x:12,y:21))
                c.addQuadCurve(to:CGPoint(x:21,y:12),control:CGPoint(x:12,y:12))
                c.strokePath()
            }.withRenderingMode(.alwaysTemplate)
        }
        // Literal T, independent of SF Symbols localization.
        if symbol == "abai.cross.text" {
            let d = pointSize + 4
            return UIGraphicsImageRenderer(size: CGSize(width: d,height: d)).image { ctx in
                let c = ctx.cgContext
                c.setStrokeColor(UIColor.white.cgColor)
                c.setLineWidth(d * 0.083)
                c.setLineCap(.round)
                c.move(to: CGPoint(x:d*0.18,y:d*0.18)); c.addLine(to: CGPoint(x:d*0.82,y:d*0.18))
                c.move(to: CGPoint(x:d*0.50,y:d*0.18)); c.addLine(to: CGPoint(x:d*0.50,y:d*0.82))
                c.move(to: CGPoint(x:d*0.38,y:d*0.82)); c.addLine(to: CGPoint(x:d*0.62,y:d*0.82))
                c.strokePath()
            }.withRenderingMode(.alwaysTemplate)
        }
        /* 水平線：一把簡單的尺（系統的 ruler 刻度太密），線條粗細跟其他圖示一樣 */
        if symbol == "abai.level" { return rulerIcon(size: pointSize + 3) }
        if symbol == "abai.pagegrip" {
            // Two horizontal, rounded lines only: do not use a generic reorder SF symbol.
            let side = pointSize
            return UIGraphicsImageRenderer(size: CGSize(width: side, height: side)).image { ctx in
                let c = ctx.cgContext
                c.setStrokeColor(UIColor.white.cgColor)
                c.setLineWidth(1.7)
                c.setLineCap(.round)
                for y in [side * 0.36, side * 0.64] {
                    c.move(to: CGPoint(x: side * 0.15, y: y))
                    c.addLine(to: CGPoint(x: side * 0.85, y: y))
                }
                c.strokePath()
            }.withRenderingMode(.alwaysTemplate)
        }
        if symbol == "abai.film" {
            /* 一格底片（直的）：左右兩條齒孔帶、每邊三個齒孔，中間是畫面。
               比 SF Symbol 大一點、線條留空隙，跟旁邊的編輯、愛心看起來一樣重 */
            let side = pointSize + 5
            let size = CGSize(width: side, height: side)
            return UIGraphicsImageRenderer(size: size).image { ctx in
                let c = ctx.cgContext
                let u = side / 24
                c.setStrokeColor(UIColor.white.cgColor)
                c.setFillColor(UIColor.white.cgColor)
                c.setLineWidth(1.6 * u)
                c.setLineCap(.round)
                c.setLineJoin(.round)
                c.addPath(UIBezierPath(roundedRect: CGRect(x: 4.5 * u, y: 3 * u, width: 15 * u, height: 18 * u), cornerRadius: 2.4 * u).cgPath)
                c.move(to: CGPoint(x: 8.5 * u, y: 3 * u)); c.addLine(to: CGPoint(x: 8.5 * u, y: 21 * u))
                c.move(to: CGPoint(x: 15.5 * u, y: 3 * u)); c.addLine(to: CGPoint(x: 15.5 * u, y: 21 * u))
                c.strokePath()
                for y: CGFloat in [7, 12, 17] {
                    for x: CGFloat in [6.5, 17.5] {
                        c.addPath(UIBezierPath(roundedRect: CGRect(x: (x - 0.9) * u, y: (y - 1.1) * u, width: 1.8 * u, height: 2.2 * u), cornerRadius: 0.5 * u).cgPath)
                    }
                }
                c.fillPath()
            }.withRenderingMode(.alwaysTemplate)
        }
        if symbol == "abai.pagedots" {
            /* 頁面下方的「⋯」：照使用者給的參考圖（圓 96、點 9、點距 19.5）換算到 28 點的按鈕：點 2.6、點距 5.7 */
            let k = pointSize / 15, r = 1.31 * k, gap = 5.69 * k
            return UIGraphicsImageRenderer(size: CGSize(width: gap * 2 + r * 2, height: r * 2)).image { ctx in
                ctx.cgContext.setFillColor(UIColor.white.cgColor)
                for i in 0..<3 { ctx.cgContext.fillEllipse(in: CGRect(x: CGFloat(i) * gap, y: 0, width: r * 2, height: r * 2)) }
            }.withRenderingMode(.alwaysTemplate)
        }
        if symbol == "abai.raw" {
            /* 24×24 的設計稿，跟著 pointSize 等比例縮放（19pt 時剛好跟其他 SF Symbol 一樣大） */
            let k = (pointSize + 3) / 24
            let size = CGSize(width: 24 * k, height: 24 * k)
            return UIGraphicsImageRenderer(size: size).image { ctx in
                let c = ctx.cgContext
                c.scaleBy(x: k, y: k)
                c.setStrokeColor(UIColor.white.cgColor)
                c.setFillColor(UIColor(white: 0.08, alpha: 1).cgColor)
                c.setLineWidth(1.7)
                c.setLineCap(.round)
                for y: CGFloat in [6, 12, 18] {
                    c.move(to: CGPoint(x: 3.5, y: y))
                    c.addLine(to: CGPoint(x: 20.5, y: y))
                }
                c.strokePath()
                for (x, y) in [(CGFloat(8), CGFloat(6)), (15, 12), (10.5, 18)] {
                    c.fillEllipse(in: CGRect(x: x - 2, y: y - 2, width: 4, height: 4))
                    c.strokeEllipse(in: CGRect(x: x - 2, y: y - 2, width: 4, height: 4))
                }
            }.withRenderingMode(.alwaysTemplate)
        }
        return UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: pointSize, weight: weight))
    }

    /// SF Symbol 的圖片框含有文字基線的留白（分享、垃圾桶這類圖示放進按鈕會看起來偏上／偏下）。
    /// 照圖形本身的範圍（alignment rect）重新畫成一張置中的圖，放進按鈕就是視覺上的正中間。
    static func opticallyCentered(_ img: UIImage) -> UIImage {
        let ins = img.alignmentRectInsets
        let w = img.size.width - ins.left - ins.right, h = img.size.height - ins.top - ins.bottom
        guard w > 0, h > 0, ins != .zero else { return img }
        let r = UIGraphicsImageRenderer(size: CGSize(width: w, height: h))
        return r.image { _ in img.draw(at: CGPoint(x: -ins.left, y: -ins.top)) }.withRenderingMode(.alwaysTemplate)
    }
}

private final class ABAIPageGripHold: UILongPressGestureRecognizer {
    var pageControlID = ""
    var groupID = ""
}
/// 只有點在按鈕（子視圖）上才接，其他地方的點擊照樣交給底下的網頁
final class ABAIPassthroughView: UIView {
    private var viewportClip: CGRect?
    private let viewportMask = CAShapeLayer()
    func setViewportClip(_ clip: CGRect) {
        guard viewportClip != clip else { return }
        viewportClip=clip
        CATransaction.begin();CATransaction.setDisableActions(true)
        viewportMask.frame=bounds
        viewportMask.path=UIBezierPath(rect:clip).cgPath
        layer.mask=viewportMask
        CATransaction.commit()
    }
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if let clip=viewportClip,!clip.contains(point) { return nil }
        if let v = super.hitTest(point, with: event), v !== self { return v }
        /* 按鈕看起來小、但手指按得到的範圍至少 44pt：沒直接按中時，給最近、範圍有蓋到的那一顆 */
        guard minimumHitSize>0,isUserInteractionEnabled else { return nil }
        var best:(UIButton,CGFloat)?
        for case let button as UIButton in subviews where !button.isHidden && button.isUserInteractionEnabled && button.transform == .identity {
            let grow=max(0,(minimumHitSize-min(button.bounds.width,button.bounds.height))/2)
            guard button.frame.insetBy(dx:-grow,dy:-grow).contains(point) else { continue }
            let d=hypot(point.x-button.center.x,point.y-button.center.y)
            if best==nil || d<best!.1 { best=(button,d) }
        }
        return best?.0
    }
    var minimumHitSize: CGFloat = 0
}

/// The dock is the only native surface over the web content. Let everything
/// outside its floating capsule and plus button pass through.
@available(iOS 26.0, *)
private final class ABAIHomeTabOverlay: UIView {
    weak var dock: UIView?
    override func layoutSubviews() {
        super.layoutSubviews()
        let safe = max(safeAreaInsets.bottom, superview?.safeAreaInsets.bottom ?? 0)
        let inset: CGFloat = 16
        dock?.frame = CGRect(x: inset, y: bounds.height - safe - 74, width: max(1, bounds.width - inset * 2), height: 71)
    }
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard isUserInteractionEnabled, let dock, dock.frame.contains(point) else { return nil }
        return dock.hitTest(convert(point, to: dock), with: event)
    }
}

// The 27+ system floating bar owns the selection lens, its optical
// material and tap/drag geometry.
@available(iOS 27.0, *)
private final class ABAISystemHomeOverlay: UIView {
    weak var bar: UITabBar?
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard isUserInteractionEnabled, let bar, !bar.isHidden, bar.alpha > 0.01 else { return nil }
        let local = convert(point, to: bar)
        return bar.hitTest(local, with: event)
    }
}

@available(iOS 27.0, *)
private final class ABAISystemHomeTabs: UITabBarController, UITabBarControllerDelegate {
    private let route: (String) -> Void
    private let titlesOnly: Bool
    static let planScaleX: CGFloat = 0.76
    static let planScaleY: CGFloat = 0.595

    init(items: [ABAIHomeDockModel.Item], selected: String, titlesOnly: Bool = false, route: @escaping (String) -> Void) {
        self.route = route
        self.titlesOnly = titlesOnly
        super.init(nibName: nil, bundle: nil)
        overrideUserInterfaceStyle = .dark
        mode = .tabBar
        tabBarMinimizeBehavior = .never
        delegate = self
        let regular = items.map { item in
            let tab = UITab(title: item.label, image: titlesOnly ? nil : Self.dockGlyph(item.id, selected: false), identifier: item.id) { _ in
                Self.transparentPage()
            }
            if !titlesOnly { tab.selectedImage = Self.dockGlyph(item.id, selected: true) }
            return tab
        }
        tabs = regular
        selectFromWeb(selected)
    }

    required init?(coder: NSCoder) { nil }

    private static func dockGlyph(_ id: String, selected: Bool) -> UIImage {
        let size = CGSize(width: 27, height: 26)
        return UIGraphicsImageRenderer(size: size).image { output in
            let c = output.cgContext
            c.setStrokeColor(UIColor.white.cgColor)
            c.setFillColor(UIColor.white.cgColor)
            c.setLineWidth(1.8)
            c.setLineJoin(.round)
            c.setLineCap(.round)
            let p = CGMutablePath()
            switch id {
            case "home":
                p.addPath(ABAIGlass.homeHousePath())
            case "lib":
                if !selected {
                    p.addPath(ABAIGlass.spacedDockOutline(id))
                    break
                }
                for y in [4.0, 14.0] {
                    for x in [4.5, 14.5] {
                        p.addRoundedRect(in: CGRect(x: x, y: y, width: 8, height: 8),
                                         cornerWidth: 1.6, cornerHeight: 1.6)
                    }
                }
            case "projects":
                p.addPath(ABAIGlass.projectFolderPath())
            default:
                if !selected {
                    p.addPath(ABAIGlass.spacedDockOutline(id))
                    break
                }
                p.addEllipse(in: CGRect(x: 9.2, y: 3.3, width: 8.6, height: 8.6))
                p.move(to: CGPoint(x: 5, y: 21.1))
                p.addCurve(to: CGPoint(x: 13.5, y: 14.5), control1: CGPoint(x: 5, y: 16.4), control2: CGPoint(x: 8.7, y: 14.5))
                p.addCurve(to: CGPoint(x: 22, y: 21.1), control1: CGPoint(x: 18.3, y: 14.5), control2: CGPoint(x: 22, y: 16.4))
                p.addQuadCurve(to: CGPoint(x: 20.5, y: 22.7), control: CGPoint(x: 22, y: 22.7))
                p.addLine(to: CGPoint(x: 6.5, y: 22.7))
                p.addQuadCurve(to: CGPoint(x: 5, y: 21.1), control: CGPoint(x: 5, y: 22.7))
                p.closeSubpath()
            }
            c.addPath(p)
            c.drawPath(using: selected ? .fill : .stroke)
        }.withRenderingMode(.alwaysTemplate)
    }

    private static func transparentPage() -> UIViewController {
        let vc = UIViewController()
        vc.view.backgroundColor = .clear
        vc.view.isOpaque = false
        return vc
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.isOpaque = false
        tabBar.tintColor = .white
        if titlesOnly {
            let size = 15.5 / Self.planScaleY
            let descriptor = UIFont.systemFont(ofSize: size, weight: .semibold).fontDescriptor
                .withMatrix(CGAffineTransform(scaleX: Self.planScaleY / Self.planScaleX, y: 1))
            let font = UIFont(descriptor: descriptor, size: size)
            let muted = UIColor(white: 0.65, alpha: 1)
            tabBar.unselectedItemTintColor = muted
            // Keep the system's glass and interaction; style only the title states.
            func withPlanFont(_ appearance: UITabBarAppearance) -> UITabBarAppearance {
                let updated = (appearance.copy() as? UITabBarAppearance) ?? appearance
                for layout in [updated.stackedLayoutAppearance, updated.inlineLayoutAppearance, updated.compactInlineLayoutAppearance] {
                    var normal = layout.normal.titleTextAttributes
                    var selected = layout.selected.titleTextAttributes
                    normal[.font] = font
                    selected[.font] = font
                    normal[.foregroundColor] = muted
                    selected[.foregroundColor] = UIColor.white
                    layout.normal.titleTextAttributes = normal
                    layout.selected.titleTextAttributes = selected
                    // The icon-free titles start on UIKit’s icon+text baseline.
                    for state in [layout.normal, layout.selected, layout.disabled, layout.focused] {
                        state.titlePositionAdjustment = UIOffset(horizontal: 0, vertical: -5)
                    }
                }
                return updated
            }
            tabBar.standardAppearance = withPlanFont(tabBar.standardAppearance)
            if let edge = tabBar.scrollEdgeAppearance { tabBar.scrollEdgeAppearance = withPlanFont(edge) }
        }
    }

    func selectFromWeb(_ id: String) {
        guard selectedTab?.identifier != id, let next = tab(forIdentifier: id) else { return }
        selectedTab = next
    }

    func tabBarController(_ tabBarController: UITabBarController, didSelectTab selectedTab: UITab, previousTab: UITab?) {
        route(selectedTab.identifier)
    }

    func animateColdEntrance() {
        guard !UIAccessibility.isReduceMotionEnabled else { return }
        tabBar.alpha = 0
        tabBar.transform = CGAffineTransform(translationX: 0, y: 9)
        UIView.animate(withDuration: 0.24, delay: 0, options: [.curveEaseOut, .beginFromCurrentState]) {
            self.tabBar.alpha = 1
            self.tabBar.transform = .identity
        }
    }
}

@available(iOS 26.0, *)
private final class ABAIHomeDockModel: ObservableObject {
    struct Item: Identifiable {
        let id: String
        let label: String
        let symbol: String
        let selectedSymbol: String
    }
    let items: [Item]
    let tap: (String) -> Void
    @Published var active: Int
    init(items: [Item], selected: Int, tap: @escaping (String) -> Void) {
        self.items = items
        self.active = selected
        self.tap = tap
    }
    func choose(_ index: Int) {
        guard items.indices.contains(index) else { return }
        active = index
        tap(items[index].id)
    }
}

@available(iOS 26.0, *)
private struct ABAIHomeGlassDock: View {
    @ObservedObject var model: ABAIHomeDockModel
    let cold: Bool
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.scenePhase) private var scene
    @GestureState private var touching = false
    @State private var contact: Contact?
    @State private var hold: Task<Void, Never>?
    @State private var x: CGFloat?
    @State private var lifted = false
    @State private var entered = false

    private struct Contact { let start: CGFloat; let origin: CGFloat; let beganOnSelected: Bool }
    private var snap: Animation? { reduced ? nil : .snappy(duration: 0.28, extraBounce: 0.035) }
    var titlesOnly = false
    private var height: CGFloat { titlesOnly ? 36 : 56 }

    var body: some View {
        HStack(spacing: 8) {
            GeometryReader { geo in
                let count = model.items.count
                let width = max(1, geo.size.width - 4)
                let segment = width / CGFloat(count)
                let center = x ?? (CGFloat(model.active) + 0.5) * segment
                let highlight = min(count - 1, max(0, Int(center / segment)))
                ZStack(alignment: .leading) {
                    // Same two clear materials as the dock in FrameEcho:
                    // a clear track, plus a separate interactive clear lens.
                    Color.clear.glassEffect(.clear, in: .capsule)
                        .overlay { Capsule().strokeBorder(.white.opacity(0.09), lineWidth: 0.5) }
                    // Refract the photo, not the labels. Keep the lens clear
                    // in both states and add a narrow optical rim only on lift.
                    Color.clear.glassEffect(.clear.interactive(), in: .capsule)
                        .frame(width: max(1, segment - 2), height: height - 5)
                        .overlay {
                            if lifted { heldLensRim.transition(.opacity) }
                        }
                        .scaleEffect(x: lifted && !reduced ? 1.34 : 1, y: lifted && !reduced ? 1.33 : 1)
                        .offset(x: center - segment / 2 + 3, y: lifted && !reduced ? -2 : 0)
                        .animation(x == nil ? snap : nil, value: model.active)
                        .allowsHitTesting(false)
                    HStack(spacing: 0) {
                        ForEach(Array(model.items.enumerated()), id: \.element.id) { index, item in
                            Group {
                            if titlesOnly {
                                Text(item.label).font(.system(size: 15.5, weight: .semibold)).lineLimit(1)
                            } else {
                            VStack(spacing: 2) {
                                Group {
                                    if item.id == "projects" {
                                        Image(uiImage: ABAIGlass.compactDockImage(ABAIGlass.projectFolderPath(), selected: index == highlight))
                                    } else if item.id == "home" {
                                        Image(uiImage: ABAIGlass.compactDockImage(ABAIGlass.homeHousePath(), selected: index == highlight))
                                    } else if index != highlight && (item.id == "lib" || item.id == "me") {
                                        Image(uiImage: ABAIGlass.compactDockImage(ABAIGlass.spacedDockOutline(item.id), selected: false))
                                    } else {
                                        Image(systemName: index == highlight ? item.selectedSymbol : item.symbol)
                                            .font(.system(size: 18, weight: .semibold))
                                    }
                                }.frame(height: 21)
                                Text(item.label).font(.system(size: 10, weight: .semibold)).lineLimit(1)
                            }
                            }
                            }.foregroundStyle(.white)
                                .frame(maxWidth: .infinity, maxHeight: .infinity)
                        }
                    }.padding(.horizontal, 2).zIndex(1).allowsHitTesting(false)
                }
                .contentShape(Rectangle())
                .gesture(track(width: width, segment: segment))
                .accessibilityRepresentation {
                    HStack {
                        ForEach(Array(model.items.enumerated()), id: \.element.id) { index, item in
                            Button(item.label) { withAnimation(snap) { model.choose(index) } }
                                .accessibilityAddTraits(model.active == index ? .isSelected : [])
                        }
                    }
                }
            }.frame(height: height)
        }
        .opacity(!cold || entered || reduced ? 1 : 0)
        .offset(y: !cold || entered || reduced ? 0 : 9)
        .allowsHitTesting(!cold || entered || reduced)
        .accessibilityHidden(cold && !entered && !reduced)
        .task {
            guard cold, !entered else { return }
            if reduced { entered = true; return }
            // Let the transparent first frame commit before animating.
            do { try await Task.sleep(for: .milliseconds(24)) } catch { return }
            withAnimation(.timingCurve(0.18, 0.72, 0.22, 1, duration: 0.24)) {
                entered = true
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
        .preferredColorScheme(.dark)
        .onChange(of: touching) { _, value in
            if !value {
                // A normal onEnded has already committed by the next main-loop turn.
                Task { @MainActor in
                    await Task.yield()
                    if !touching { finish() }
                }
            }
        }
        .onChange(of: scene) { _, phase in if phase != .active { finish() } }
        .onDisappear { finish() }
    }

    private var heldLensRim: some View {
        let blue = Color(red: 0.38, green: 0.86, blue: 1)
        let violet = Color(red: 0.74, green: 0.62, blue: 1)
        let gold = Color(red: 1, green: 0.90, blue: 0.59)
        return Capsule()
            .strokeBorder(.black.opacity(0.27), lineWidth: 0.65)
            .overlay {
                Capsule().inset(by: 0.65).strokeBorder(
                    AngularGradient(stops: [
                        .init(color: .clear, location: 0),
                        .init(color: .white.opacity(0.28), location: 0.14),
                        .init(color: gold.opacity(0.54), location: 0.22),
                        .init(color: blue.opacity(0.68), location: 0.27),
                        .init(color: violet.opacity(0.38), location: 0.32),
                        .init(color: .clear, location: 0.47),
                        .init(color: .clear, location: 0.56),
                        .init(color: blue.opacity(0.50), location: 0.70),
                        .init(color: .white.opacity(0.65), location: 0.75),
                        .init(color: violet.opacity(0.52), location: 0.81),
                        .init(color: .clear, location: 0.94)
                    ], center: .center),
                    lineWidth: 1.35
                )
            }
            .allowsHitTesting(false)
    }

    private func index(_ raw: CGFloat, segment: CGFloat) -> Int {
        min(model.items.count - 1, max(0, Int(max(0, raw - 2) / segment)))
    }
    private func track(width: CGFloat, segment: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .local)
            .updating($touching) { _, current, _ in current = true }
            .onChanged { value in
                if contact == nil {
                    let start = value.startLocation.x
                    let selected = index(start, segment: segment) == model.active
                    contact = Contact(start: start, origin: (CGFloat(model.active) + 0.5) * segment, beganOnSelected: selected)
                    if selected {
                        hold = Task { @MainActor in
                            try? await Task.sleep(nanoseconds: 145_000_000)
                            guard !Task.isCancelled, contact != nil, x == nil else { return }
                            withAnimation(reduced ? nil : .easeOut(duration: 0.14)) { lifted = true }
                        }
                    }
                }
                guard let contact else { return }
                let dx = value.translation.width, dy = value.translation.height
                guard x != nil || (abs(dx) >= 5 && abs(dx) >= abs(dy)) else { return }
                hold?.cancel()
                let origin = contact.beganOnSelected ? contact.origin : contact.start - 2
                let pos = min(width - segment / 2, max(segment / 2, origin + dx))
                withTransaction(Transaction(animation: nil)) { x = pos }
                if !lifted { withAnimation(reduced ? nil : .easeOut(duration: 0.13)) { lifted = true } }
            }
            .onEnded { value in
                guard contact != nil else { return }
                if let x {
                    let index = min(model.items.count - 1, max(0, Int(x / segment)))
                    withAnimation(snap) { model.choose(index) }
                } else if abs(value.translation.width) < 9 && abs(value.translation.height) < 13 {
                    withAnimation(snap) { model.choose(index(value.location.x, segment: segment)) }
                }
                finish()
            }
    }
    private func finish() {
        hold?.cancel(); hold = nil; contact = nil
        if lifted || x != nil { withAnimation(snap) { lifted = false; x = nil } }
    }
}

@objc(NativeGlassPlugin)
public class NativeGlassPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeGlassPlugin"
    public let jsName = "NativeGlass"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showPlanCTA", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lifetimeMembership", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hidePlanCTA", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "homeTabs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hideHomeTabs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "over", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "overReport", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "menu", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeMenu", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dialog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeDialog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "systemAlert", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeSystemAlert", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "alertWords", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tip", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "header", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exportPage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "offset", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sliderKnob", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sheetFast", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reposition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haltScroll", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "glideTo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "crosspagePanel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "crosspageGlass", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeCrosspagePanel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sheet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeSheet", returnType: CAPPluginReturnPromise),
    ]

    private static let lifetimeMembershipKey = "abai.membership.lifetime"
    private var planCTAToken: String?
    private var planSubscribeButton: UIButton?
    private var planClaimedTitle = "已解鎖終身會員"
    private var planLoadingTitle = "解鎖中"
    private var planClaimWork: DispatchWorkItem?
    private var planClaimSpinner: UIView?
    private static let planSpinDuration: Double = 0.56
    private var planRefraction: UIViewController?
    private var planWaveWork: DispatchWorkItem?
    private var planImpact: ABAIPlanImpact?
    private var planWarmup: DispatchWorkItem?
    private var planCaptureID = UUID()
    private var planSnapshot: UIImage?
    private var planSnapshotRect: CGRect = .zero
    private var planDisclosure: CGRect = .zero

    private func invalidatePlanWarmup() {
        planCaptureID = UUID()
        planWarmup?.cancel()
        planWarmup = nil
        planSnapshot = nil
        planSnapshotRect = .zero
    }

    private func finishPlanWave() {
        planWaveWork?.cancel()
        planWaveWork = nil
        if let wave = planRefraction {
            wave.willMove(toParent: nil)
            wave.view.removeFromSuperview()
            wave.removeFromParent()
        }
        planRefraction = nil
        planImpact?.stop()
        planImpact = nil
    }

    private func preparePlanWave(token: String, web: WKWebView, parent: UIView, delay: Double, capture: Bool) {
        // Do not let the claimed-state bridge layout cancel a wave already waiting to start.
        guard !UserDefaults.standard.bool(forKey: Self.lifetimeMembershipKey) else { return }
        invalidatePlanWarmup()
        let version = planCaptureID
        let work = DispatchWorkItem { [weak self, weak web, weak parent] in
            guard let self, let web, let parent, self.planCTAToken == token,
                  self.planCaptureID == version, parent.window != nil,
                  UIApplication.shared.applicationState == .active else { return }
            self.planWarmup = nil
            if self.planImpact == nil { self.planImpact = ABAIPlanImpact() }
            guard capture, !UIAccessibility.isReduceMotionEnabled, !UIAccessibility.isVoiceOverRunning else { return }
            let rect = web.convert(web.bounds, to: parent)
            let configuration = WKSnapshotConfiguration()
            configuration.rect = web.bounds
            configuration.afterScreenUpdates = true
            web.takeSnapshot(with: configuration) { [weak self, weak web, weak parent] image, _ in
                guard let self, let web, let parent, let image, image.size.width > 0,
                      self.planCaptureID == version, self.planCTAToken == token,
                      rect == web.convert(web.bounds, to: parent) else { return }
                self.planSnapshot = image
                self.planSnapshotRect = rect
            }
        }
        planWarmup = work
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }

    private func startPlanWave() {
        guard #available(iOS 17.0, *), let host = bridge?.viewController,
              let parent = host.viewIfLoaded, let web = bridge?.webView,
              parent.window != nil, UIApplication.shared.applicationState == .active else { return }
        let rect = web.convert(web.bounds, to: parent)
        let prepared = planSnapshotRect == rect ? planSnapshot : nil
        let oldDisclosure = planDisclosure
        invalidatePlanWarmup()
        let version = planCaptureID

        func playImpact() {
            if planImpact?.start() != true {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred(intensity: 0.39)
            }
        }
        func finishLater() {
            let finish = DispatchWorkItem { [weak self] in self?.finishPlanWave() }
            planWaveWork = finish
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.76, execute: finish)
        }

        guard !UIAccessibility.isReduceMotionEnabled, !UIAccessibility.isVoiceOverRunning,
              rect.width > 0, rect.height > 0, parent.bounds.width > 0, parent.bounds.height > 0 else {
            playImpact()
            finishLater()
            return
        }
        let show: (UIImage?) -> Void = { [weak self, weak host, weak parent] bitmap in
            guard let self, let host, let parent, parent.window != nil,
                  self.planCaptureID == version, self.planCTAToken != nil,
                  UIApplication.shared.applicationState == .active else { return }
            guard let bitmap, bitmap.size.width > 0, bitmap.size.height > 0 else {
                playImpact()
                finishLater()
                return
            }
            let bounds = parent.bounds
            let surface = UIGraphicsImageRenderer(size: bounds.size).image { context in
                let c = context.cgContext
                let bg = UIColor(white: 0.039, alpha: 1).cgColor
                c.translateBy(x: -bounds.minX, y: -bounds.minY)
                c.setFillColor(bg)
                c.fill(bounds)
                bitmap.draw(in: rect)
                // The warm frame predates the claim. Match the live footer rather than
                // briefly bringing back the disclosure that has just disappeared.
                if prepared != nil, !oldDisclosure.isEmpty { c.fill(oldDisclosure) }
                if let button = self.planSubscribeButton, !button.isHidden {
                    // Draw the already-updated title with the same native metrics, without a stale layer snapshot.
                    let frame = button.convert(button.bounds, to: parent)
                    c.setFillColor(bg)
                    c.fill(frame.insetBy(dx: -1, dy: -1))
                    UIColor.white.setFill()
                    UIBezierPath(roundedRect: frame, cornerRadius: frame.height / 2).fill()
                    let title = NSAttributedString(string: self.planClaimedTitle, attributes: [
                        .font: UIFont.systemFont(ofSize: 16, weight: .semibold),
                        .foregroundColor: UIColor(white: 0.031, alpha: 1)
                    ])
                    let size = title.size()
                    title.draw(at: CGPoint(x: frame.midX - size.width / 2, y: frame.midY - size.height / 2))
                }
            }
            let wave = UIHostingController(rootView: ABAIPlanOriginalRefraction(snapshot: surface, started: .now))
            guard let view = wave.view else {
                playImpact()
                finishLater()
                return
            }
            wave.safeAreaRegions = []
            view.frame = bounds
            view.backgroundColor = .clear
            view.isOpaque = false
            view.isUserInteractionEnabled = false
            view.accessibilityElementsHidden = true
            // The original shader covers the whole scheme, including the live CTA's fresh state.
            host.addChild(wave)
            parent.addSubview(view)
            wave.didMove(toParent: host)
            self.planRefraction = wave
            playImpact()
            finishLater()
        }
        if let prepared {
            show(prepared)
        } else {
            // A very early tap still plays the original shader, never a different-looking fallback.
            let configuration = WKSnapshotConfiguration()
            configuration.rect = web.bounds
            configuration.afterScreenUpdates = true
            web.takeSnapshot(with: configuration) { image, _ in show(image) }
        }
    }

    private func removePlanCTA() {
        stopPlanClaimSpinner()
        invalidatePlanWarmup()
        finishPlanWave()
        planSubscribeButton?.removeFromSuperview()
        planSubscribeButton = nil
        planCTAToken = nil
        planDisclosure = .zero
    }

    @objc func showPlanCTA(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, let web = self.bridge?.webView,
                  let parent = host.viewIfLoaded, let token = call.getString("token") else {
                call.resolve(["shown": false]); return
            }
            let reuse = self.planCTAToken == token
            if !reuse { self.removePlanCTA() }
            self.planCTAToken = token
            let shown = self.placePlanSubscribe(call, web: web, parent: parent, reuse: reuse)
            if let note = call.getObject("waveNote"),
               let nx = note["x"] as? CGFloat, let ny = note["y"] as? CGFloat,
               let nw = note["width"] as? CGFloat, let nh = note["height"] as? CGFloat,
               nw > 0, nh > 0 {
                self.planDisclosure = web.convert(CGRect(x: nx, y: ny, width: nw, height: nh), to: parent)
                    .insetBy(dx: -4, dy: -3)
            }
            if shown {
                self.preparePlanWave(token: token, web: web, parent: parent,
                    delay: 0.045, capture: call.getBool("priceReady") == true)
            } else { self.invalidatePlanWarmup() }
            call.resolve(["shown": shown])
        }
    }

    @objc func lifetimeMembership(_ call: CAPPluginCall) {
        let key = Self.lifetimeMembershipKey
        let store = UserDefaults.standard
        if call.getBool("reset") == true {
            #if DEBUG
            guard ABAIVariant.diagnostics else {
                call.reject("QA reset unavailable")
                return
            }
            store.removeObject(forKey: key)
            #else
            call.reject("QA reset unavailable")
            return
            #endif
        } else if call.getBool("claim") == true, !store.bool(forKey: key) {
            store.set(true, forKey: key)
            DispatchQueue.main.async { [weak self] in
                guard let self, self.planCTAToken != nil else { return }
                self.startPlanWave()
            }
        }
        call.resolve(["active": store.bool(forKey: key)])
    }

    private func stopPlanClaimSpinner() {
        planClaimWork?.cancel()
        planClaimWork = nil
        planClaimSpinner?.removeFromSuperview()
        planClaimSpinner = nil
    }

    @objc private func claimPlan(_ sender: UIButton) {
        guard sender === planSubscribeButton, let token = planCTAToken, planClaimWork == nil,
              !UserDefaults.standard.bool(forKey: Self.lifetimeMembershipKey) else { return }
        sender.isEnabled = false
        sender.setAttributedTitle(nil, for: .normal)
        sender.setAttributedTitle(nil, for: .disabled)
        sender.setTitle(nil, for: .normal)
        sender.setTitle(nil, for: .disabled)
        sender.accessibilityLabel = planLoadingTitle
        let spinner = UIView(frame: CGRect(x: sender.bounds.midX - 9, y: sender.bounds.midY - 9, width: 18, height: 18))
        spinner.autoresizingMask = [.flexibleLeftMargin, .flexibleRightMargin, .flexibleTopMargin, .flexibleBottomMargin]
        spinner.isUserInteractionEnabled = false
        spinner.accessibilityElementsHidden = true
        let ring = UIBezierPath(ovalIn: spinner.bounds.insetBy(dx: 1, dy: 1)).cgPath
        let track = CAShapeLayer()
        track.path = ring
        track.fillColor = UIColor.clear.cgColor
        track.strokeColor = UIColor(white: 0.03, alpha: 0.17).cgColor
        track.lineWidth = 2
        spinner.layer.addSublayer(track)
        let arc = CAShapeLayer()
        arc.path = ring
        arc.fillColor = UIColor.clear.cgColor
        arc.strokeColor = UIColor(white: 0.03, alpha: 1).cgColor
        arc.lineWidth = 2
        arc.lineCap = .round
        arc.strokeStart = 0.03
        arc.strokeEnd = 0.31
        spinner.layer.addSublayer(arc)
        sender.addSubview(spinner)
        planClaimSpinner = spinner
        if !UIAccessibility.isReduceMotionEnabled {
            let rotate = CABasicAnimation(keyPath: "transform.rotation.z")
            rotate.fromValue = 0
            rotate.toValue = 2 * Double.pi
            rotate.timingFunction = CAMediaTimingFunction(name: .linear)
            rotate.duration = Self.planSpinDuration
            spinner.layer.add(rotate, forKey: "membership.claim.spin")
        }

        let work = DispatchWorkItem { [weak self, weak sender] in
            guard let self, let sender, self.planSubscribeButton === sender,
                  self.planCTAToken == token else { return }
            self.stopPlanClaimSpinner()
            UserDefaults.standard.set(true, forKey: Self.lifetimeMembershipKey)
            self.stylePlanSubscribe(sender, title: self.planClaimedTitle, enabled: false)
            sender.accessibilityHint = nil
            self.notifyListeners("planClaim", data: ["token": token])
            self.startPlanWave()
        }
        planClaimWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.planSpinDuration, execute: work)
    }

    private func placePlanSubscribe(_ call: CAPPluginCall, web: UIView, parent: UIView, reuse: Bool) -> Bool {
        guard let model = call.getObject("subscribe"),
              let x = model["x"] as? CGFloat, let y = model["y"] as? CGFloat,
              let width = model["width"] as? CGFloat, let height = model["height"] as? CGFloat,
              width > 0, height > 0, let title = model["title"] as? String else {
            stopPlanClaimSpinner()
            planSubscribeButton?.removeFromSuperview()
            planSubscribeButton = nil
            return false
        }
        let frame = web.convert(CGRect(x: x, y: y, width: width, height: height), to: parent)
        let button = (reuse ? planSubscribeButton : nil) ?? UIButton(type: .custom)
        button.frame = frame
        planClaimedTitle = model["claimedTitle"] as? String ?? planClaimedTitle
        planLoadingTitle = model["loadingTitle"] as? String ?? planLoadingTitle
        if planClaimWork != nil && button === planSubscribeButton { return true }
        let claimed = UserDefaults.standard.bool(forKey: Self.lifetimeMembershipKey) || model["claimed"] as? Bool == true
        let displayedTitle = claimed ? planClaimedTitle : title
        stylePlanSubscribe(button, title: displayedTitle, enabled: !claimed && model["enabled"] as? Bool == true)
        if button.superview == nil { button.addTarget(self, action: #selector(claimPlan(_:)), for: .touchUpInside) }
        button.adjustsImageWhenDisabled = false
        button.accessibilityLabel = displayedTitle
        button.accessibilityHint = claimed ? nil : model["hint"] as? String
        if button.superview == nil { parent.addSubview(button) }
        planSubscribeButton = button
        return true
    }

    private func stylePlanSubscribe(_ button: UIButton, title: String, enabled: Bool) {
        button.accessibilityLabel = title
        button.backgroundColor = .white
        button.layer.cornerRadius = button.bounds.height / 2
        button.layer.cornerCurve = .circular
        let label = NSAttributedString(string: title, attributes: [
            .font: UIFont.systemFont(ofSize: 16, weight: .semibold),
            .foregroundColor: UIColor(white: 0.031, alpha: 1)
        ])
        button.setAttributedTitle(label, for: .normal)
        button.setAttributedTitle(label, for: .disabled)
        button.isEnabled = enabled
    }

    @objc func hidePlanCTA(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if call.getString("token") == self.planCTAToken { self.removePlanCTA() }
            call.resolve()
        }
    }

    /// 貼在網頁按鈕上的原生玻璃（見 ABAIOverButtons）
    var overGroups: [String: ABAIOverGroup] = [:]
    var groups: [String: ABAIPassthroughView] = [:] { didSet { Self.live = self } }
    private static weak var live: NativeGlassPlugin?
    /// 測試用：這一組裡每顆按鈕的字
    static func qaTitles(_ group: String) -> [String] {
        func walk(_ v: UIView) -> [String] { v.isHidden ? [] : (v as? UIButton).map { [$0.accessibilityLabel ?? $0.configuration?.title ?? $0.currentTitle ?? "?"] } ?? v.subviews.flatMap(walk) }
        return live?.groups[group].map(walk) ?? []
    }
    /// 整排頁面由原生縮放時，頁面下方的按鈕跟右邊的加號由同一格的位置決定（網頁送來的位置先不套）
    private static var pinned: [String: CGPoint]?
    /* 左右滑頁面由系統的捲動負責（WebKit 為那一塊建立的 UIScrollView，跟相簿同一個引擎）。
       按鈕記的是「在整排頁面裡的位置」，系統每捲一格就在同一格把按鈕擺過去 → 永遠跟頁面、分割線一起動，不必等網頁算好再送過來 */
    private var follow: [String: CGPoint] = [:], followLeft: CGFloat = 0, followSeen: [NSKeyValueObservation] = []
    private weak var scroller: UIScrollView?
    /// 欄位升降中：頁面已經先擺在終點、由動畫帶著走，系統的捲動區塊卻還停在舊位置，縮小到不用捲時還會直接被拆掉
    /// （12/31 使用者錄影：加號一路偏掉，動畫完才彈回來）→ 這段時間照網頁說的終點算，手指真的在捲才照系統的
    private var slideHold = false, slideTurn = 0
    private var scrolledTo: CGFloat {
        guard let s = scroller, s.window != nil else { return followLeft }
        return slideHold && !s.isTracking && !s.isDecelerating ? followLeft : s.layer.bounds.origin.x
    }
    /// 網頁在升降途中不會送沒有 slide 的位置，所以收到就代表走完了（或被手指打斷）
    private func endSlide(_ box: UIView) {
        guard slideHold else { return }
        slideHold = false; slideTurn += 1; ABAISheetClock.shared.stopWaiting()
        box.subviews.forEach { $0.layer.removeAnimation(forKey: "sheetSlide") }
        followScroll()
    }
    private var scrollerRect = CGRect.zero, scrollerTries = 0
    private func fitsScroller(_ s: UIScrollView, _ web: UIView) -> Bool {
        let r = s.convert(s.bounds, to: web), q = scrollerRect
        return abs(r.minX - q.minX) < 1.5 && abs(r.width - q.width) < 1.5 && abs(r.minY - q.minY) < 1.5 && s.contentSize.width > s.bounds.width + 1
    }
    private func trackScroller(_ o: [String: Any]?, _ web: UIView) {
        guard let o = o else { return }
        func n(_ k: String) -> CGFloat { CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }
        followLeft = n("left"); scrollerRect = CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h"))
        scrollerTries = 0; seekScroller(web)
    }
    /// 網頁剛加頁時，系統的捲動區塊要晚一點點才建好／變寬：找不到就隔一下再找，不能只問一次
    private func seekScroller(_ web: UIView) {
        if let s = scroller, s.window != nil, fitsScroller(s, web) { return }
        func find(_ v: UIView) -> UIScrollView? { if v !== web, let s = v as? UIScrollView, fitsScroller(s, web) { return s }; for c in v.subviews { if let s = find(c) { return s } }; return nil }
        followSeen = []; scroller = find(web)
        guard let s = scroller else {
            let mine = scrollerTries + 1; guard mine <= 8 else { return }; scrollerTries = mine
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.03 * Double(mine)) { [weak self, weak web] in guard let self, let web, self.scrollerTries == mine, self.scroller == nil, !self.follow.isEmpty else { return }; self.seekScroller(web) }
            return
        }
        followSeen = [s.observe(\.contentOffset, options: [.new]) { [weak self] _, _ in self?.followScroll() }, s.layer.observe(\.bounds, options: [.new]) { [weak self] _, _ in self?.followScroll() }]
        followScroll()
    }
    /// 測試用：找不到時，畫面上有哪些捲動區塊
    private var qaScrollers: String {
        guard let web = bridge?.webView else { return "" }; var out: [String] = []
        func walk(_ v: UIView) { if let s = v as? UIScrollView { let r = s.convert(s.bounds, to: web); out.append("\(Int(r.minX)),\(Int(r.minY)) \(Int(r.width))x\(Int(r.height)) 內容 \(Int(s.contentSize.width))x\(Int(s.contentSize.height))") }; v.subviews.forEach(walk) }
        walk(web); return "要找 \(scrollerRect)；有 " + out.joined(separator: "｜")
    }
    private func outer(_ button: UIView, in box: UIView) -> UIView? { var v = button; while let up = v.superview, up !== box { v = up }; return v.superview === box ? v : nil }
    private func followScroll() {
        guard Self.pinned == nil, !follow.isEmpty, let g = groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = groups[g] else { return }
        let x = scrolledTo
        UIView.performWithoutAnimation { for (id, p) in follow { guard let b = buttons[g]?[id], let v = outer(b, in: box) else { continue }; let c = CGPoint(x: p.x - x, y: p.y); if v.center != c { v.center = c } } }
    }
    /// 測試用：建立過幾顆頁面按鈕（刪頁、加頁時留著的不可以重做，重做玻璃會閃一下）
    private(set) static var qaMade = 0
    /// 測試用：滑動時主執行緒上做了什麼 [時間, 花多久毫秒, 名稱]
    static var qaWork: [(CFTimeInterval, Double, String)]?
    static func qaTime(_ name: String, _ from: CFTimeInterval) { if qaWork != nil { qaWork?.append((from, (CACurrentMediaTime() - from) * 1000, name)) } }
    /// 測試用：照指定的速度用系統的捲動走一段，逐格記下 [時間（毫秒，1970 起算）, 捲到哪, 按鈕偏離頁面最多幾點]
    private var qaPanLink: CADisplayLink?, qaPanStep: ((CADisplayLink) -> Void)?
    @objc private func qaPanTick(_ l: CADisplayLink) { qaPanStep?(l) }
    static func qaPan(to: CGFloat, ms: Double, done: @escaping ([String: Any]) -> Void) {
        guard let me = live, let s = me.scroller, let g = me.groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = me.groups[g] else { done(["ok": false]); return }
        let from = s.contentOffset.x, t0 = CACurrentMediaTime(); var rows: [[Double]] = [], last: CFTimeInterval = 0, slow = 0.0, late: [String] = [], mine = 0.0; qaWork = []
        me.qaPanLink?.invalidate(); let l = CADisplayLink(target: me, selector: #selector(qaPanTick(_:))); l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
        me.qaPanStep = { [weak me] l in guard let me = me else { l.invalidate(); return }
            let began = CACurrentMediaTime(); defer { mine = max(mine, (CACurrentMediaTime() - began) * 1000) }
            let u = min(1, (l.targetTimestamp - t0) * 1000 / ms), e = CGFloat(1 - pow(1 - u, 3)); s.contentOffset = CGPoint(x: ((from + (to - from) * e) * 3).rounded() / 3, y: s.contentOffset.y)
            var off = 0.0; for (id, p) in me.follow { guard let b = me.buttons[g]?[id], let v = me.outer(b, in: box), !v.isHidden else { continue }; off = max(off, abs(Double(v.center.x + s.layer.bounds.origin.x - p.x))) }
            if last > 0 { let gap = (l.targetTimestamp - last) * 1000; slow = max(slow, gap); if gap > 10 { let did = (qaWork ?? []).filter { $0.0 > began - gap / 1000 - 0.004 && $0.1 > 0.3 }.map { "\($0.2) \(String(format: "%.1f", $0.1))" }.joined(separator: "+"); late.append("\(Int((began - t0) * 1000))毫秒處停 \(Int(gap))\(did.isEmpty ? "" : "（\(did)）")") } }; last = l.targetTimestamp; rows.append([Date().timeIntervalSince1970 * 1000, Double(s.contentOffset.x), off])
            if u >= 1 { l.invalidate(); me.qaPanLink = nil; me.qaPanStep = nil; qaWork = nil; done(["ok": true, "late": late, "tick": mine, "rows": rows, "slowest": slow, "ms": (CACurrentMediaTime() - t0) * 1000, "maxHz": UIScreen.main.maximumFramesPerSecond]) } }
        l.add(to: .main, forMode: .common); me.qaPanLink = l
    }
    static var qaFollow: [String: Any] { guard let me = live else { return [:] }; return ["system": me.scroller != nil, "left": Double(me.scrolledTo), "why": me.scroller == nil ? me.qaScrollers : "", "made": qaMade, "ids": Array(me.follow.keys), "now": me.qaNow] }
    /// 每顆按鈕現在真的畫成多大（1＝正常、0＝看不到）
    private var qaNow: [String: Double] {
        guard let g = groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = groups[g] else { return [:] }
        return (buttons[g] ?? [:]).compactMapValues { b in guard let v = outer(b, in: box), v.window != nil else { return 0 }; let p = v.layer.presentation() ?? v.layer; return v.isHidden ? 0 : Double(p.opacity) * Double(p.transform.m11) }
    }
    static func pinCrossControls(_ at: [String: CGPoint]?) {
        pinned = at
        guard let at = at, let me = live, let group = me.groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = me.groups[group] else { return }
        UIView.performWithoutAnimation {
            for (id, p) in at { guard let button = me.buttons[group]?[id] else { continue }
                var v: UIView = button; while let up = v.superview, up !== box { v = up }
                if v.superview === box { v.center = p } }
        }
    }
    /// 頁面下方按鈕、加號真正在動的那一層（切換比例時跟頁面一起走）
    static func crossControlLayers() -> [String: CALayer] {
        guard let me = live, let g = me.groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = me.groups[g] else { return [:] }
        return (me.buttons[g] ?? [:]).compactMapValues { button in var v: UIView = button; while let up = v.superview, up !== box { v = up }; return v.superview === box ? v.layer : nil }
    }
    /// 那一頁被刪了：它下面的兩顆按鈕先收起來（網頁之後會整組換掉）
    static func hideCrossControls(_ page: String) {
        guard let me = live, let g = me.groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = me.groups[g] else { return }
        for id in [page, "drag:" + page] { guard var v: UIView = me.buttons[g]?[id] else { continue }; while let up = v.superview, up !== box { v = up }; if v.superview === box { setPageControlShown(v, false, animated: true) } }
    }
    private var crosspageMenuView: ABAICrosspageMenu?
    var buttons: [String: [String: UIButton]] = [:]
    private let tapFeedback = UIImpactFeedbackGenerator(style: .light)

    private var homeTabController: UIViewController?
    private var homeTabOverlay: UIView?
    private var homeTabModel: AnyObject?
    private var homeTabHasAppeared = false
    private var homeTabEpoch = 0
    private var homeTabExiting = false

    private let dockEntranceAnimationKey = "abai.home-dock.entrance"

    /// Explicit initial and final frames guarantee the warm entrance plays
    /// even when the overlay was attached in the same run-loop turn.
    private func playHomeDockEntrance(_ overlay: UIView, reversing: Bool = false) {
        let visible = reversing ? overlay.layer.presentation() : nil
        let opacity = visible?.opacity ?? (reversing ? Float(overlay.alpha) : 0)
        let offset = visible?.transform.m42 ?? (reversing ? overlay.transform.ty : 9)
        overlay.layer.removeAllAnimations()
        UIView.performWithoutAnimation {
            overlay.alpha = 1
            overlay.transform = .identity
        }
        guard !UIAccessibility.isReduceMotionEnabled else { return }
        let fade = CABasicAnimation(keyPath: "opacity")
        fade.fromValue = opacity
        fade.toValue = 1
        fade.duration = 0.28
        let slide = CABasicAnimation(keyPath: "transform.translation.y")
        slide.fromValue = offset
        slide.toValue = 0
        slide.duration = fade.duration
        let entrance = CAAnimationGroup()
        entrance.animations = [fade, slide]
        entrance.duration = fade.duration
        entrance.timingFunction = CAMediaTimingFunction(controlPoints: 0.18, 0.72, 0.22, 1)
        overlay.layer.add(entrance, forKey: dockEntranceAnimationKey)
    }

    private func showHomeTabsIfExiting() {
        guard homeTabExiting, let overlay = homeTabOverlay else { return }
        homeTabEpoch += 1
        homeTabExiting = false
        overlay.isUserInteractionEnabled = true
        playHomeDockEntrance(overlay, reversing: true)
    }

    @objc func homeTabs(_ call: CAPPluginCall) {
        let items = (call.getArray("items") ?? []).compactMap { $0 as? [String: Any] }
        let active = call.getString("selected") ?? "home"
        let interactive = call.getBool("interactive") ?? true
        DispatchQueue.main.async {
            guard #available(iOS 26.0, *), items.count == 4,
                let bridge = self.bridge, let web = bridge.webView,
                let host = bridge.viewController, let hostView = host.viewIfLoaded,
                hostView === web || web.isDescendant(of: hostView)
            else { call.resolve(["shown": false]); return }
            let specs: [ABAIHomeDockModel.Item] = items.compactMap {
                guard let id = $0["id"] as? String, let label = $0["label"] as? String,
                      let symbol = $0["symbol"] as? String else { return nil }
                return .init(id: id, label: label, symbol: symbol, selectedSymbol: $0["selectedSymbol"] as? String ?? symbol)
            }
            guard specs.count == 4 else { call.resolve(["shown": false]); return }
            let index = specs.firstIndex { $0.id == active } ?? 0
            let cold = !self.homeTabHasAppeared
            self.homeTabHasAppeared = true
            if #available(iOS 27.0, *) {
                if let controller = self.homeTabController as? ABAISystemHomeTabs {
                    self.showHomeTabsIfExiting()
                    controller.selectFromWeb(active)
                } else {
                    let controller = ABAISystemHomeTabs(items: specs, selected: active) { [weak self] id in
                        self?.notifyListeners("tap", data: ["group": "home-tabs", "id": id])
                    }
                    let overlay = ABAISystemHomeOverlay(frame: web.convert(web.bounds, to: hostView))
                    overlay.backgroundColor = .clear
                    overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                    host.addChild(controller)
                    hostView.addSubview(overlay)
                    controller.view.frame = overlay.bounds
                    controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                    overlay.addSubview(controller.view)
                    overlay.bar = controller.tabBar
                    controller.didMove(toParent: host)
                    overlay.layoutIfNeeded()
                    if cold { controller.animateColdEntrance() }
                    else { self.playHomeDockEntrance(overlay) }
                    self.homeTabOverlay = overlay
                    self.homeTabController = controller
                    if ABAIVariant.diagnostics {
                        DispatchQueue.main.async { [weak overlay, weak controller] in
                            guard let overlay, let controller, controller.view.window != nil else { return }
                            let bar = overlay.convert(controller.tabBar.bounds, from: controller.tabBar)
                            let proof: [String: Any] = [
                                "implementation": "system-uitabbarcontroller",
                                "tabs": controller.tabs.map(\.identifier),
                                "prominent": controller.prominentTabIdentifier ?? "",
                                "symbolsPaired": controller.tabs.allSatisfy { $0.image != nil && $0.selectedImage != nil },
                                "glyphDesign": "matched-outline-fill",
                                "pickerTransition": "animated-after-dismissal",
                                "coldEntrance": cold,
                                "barX": bar.minX, "barY": bar.minY, "barWidth": bar.width, "barHeight": bar.height,
                                "viewportHeight": overlay.bounds.height,
                                "at": Date().timeIntervalSince1970
                            ]
                            if let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
                               let data = try? JSONSerialization.data(withJSONObject: proof) {
                                try? data.write(to: dir.appendingPathComponent("abai-home-dock-check.json"), options: .atomic)
                            }
                        }
                    }
                }
                self.homeTabOverlay?.isUserInteractionEnabled = interactive
                self.homeTabOverlay?.accessibilityElementsHidden = !interactive
                call.resolve(["shown": true])
                return
            }
            if let model = self.homeTabModel as? ABAIHomeDockModel, self.homeTabController != nil {
                self.showHomeTabsIfExiting()
                if model.active != index { model.active = index }
            } else {
                let model = ABAIHomeDockModel(items: specs, selected: index) { [weak self] id in
                    self?.notifyListeners("tap", data: ["group": "home-tabs", "id": id])
                }
                let controller = UIHostingController(rootView: ABAIHomeGlassDock(model: model, cold: cold))
                controller.safeAreaRegions = []
                controller.overrideUserInterfaceStyle = .dark
                controller.view.backgroundColor = .clear
                controller.view.isOpaque = false
                // Capacitor can use WKWebView itself as the controller's root.
                // A child view may not be a sibling of its parent's root view.
                let overlay = ABAIHomeTabOverlay(frame: web.convert(web.bounds, to: hostView))
                overlay.backgroundColor = .clear
                overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                host.addChild(controller)
                hostView.addSubview(overlay)
                overlay.addSubview(controller.view)
                overlay.dock = controller.view
                controller.didMove(toParent: host)
                overlay.setNeedsLayout()
                overlay.layoutIfNeeded()
                if !cold { self.playHomeDockEntrance(overlay) }
                self.homeTabOverlay = overlay
                self.homeTabController = controller
                self.homeTabModel = model
                if ABAIVariant.diagnostics {
                    DispatchQueue.main.async { [weak overlay, weak controller] in
                        guard let overlay, let view = controller?.view, view.window != nil,
                              overlay.bounds.width > 0, view.bounds.height > 0 else { return }
                        let proof: [String: Any] = ["implementation": "swiftui-clear-track-and-lens", "tabs": specs.map { $0.id },
                            "width": view.bounds.width, "height": view.bounds.height, "at": Date().timeIntervalSince1970,
                            "heldMaterial": "native-clear-prismatic-rim",
                            "thermalState": ProcessInfo.processInfo.thermalState.rawValue,
                            "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled]
                        if let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
                           let data = try? JSONSerialization.data(withJSONObject: proof) {
                            try? data.write(to: dir.appendingPathComponent("abai-home-dock-check.json"), options: .atomic)
                        }
                    }
                }
            }
            self.homeTabOverlay?.isUserInteractionEnabled = interactive
            self.homeTabOverlay?.accessibilityElementsHidden = !interactive
            call.resolve(["shown": true])
        }
    }

    @objc func hideHomeTabs(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let controller = self.homeTabController, !self.homeTabExiting else { call.resolve(); return }
            self.homeTabEpoch += 1
            let epoch = self.homeTabEpoch
            self.homeTabExiting = true
            self.homeTabOverlay?.isUserInteractionEnabled = false
            let removeIfStillHidden: () -> Void = { [weak self, weak controller] in
                guard let self, let controller, self.homeTabEpoch == epoch,
                      self.homeTabController === controller else { return }
                controller.willMove(toParent: nil)
                controller.view.removeFromSuperview()
                controller.removeFromParent()
                self.homeTabOverlay?.removeFromSuperview()
                self.homeTabController = nil
                self.homeTabOverlay = nil
                self.homeTabModel = nil
                self.homeTabExiting = false
            }
            if UIAccessibility.isReduceMotionEnabled {
                removeIfStillHidden()
            } else {
                guard let overlay = self.homeTabOverlay else { removeIfStillHidden(); call.resolve(); return }
                let opacity = overlay.layer.presentation()?.opacity ?? Float(overlay.alpha)
                let dy = overlay.layer.presentation()?.transform.m42 ?? overlay.transform.ty
                overlay.layer.removeAnimation(forKey: self.dockEntranceAnimationKey)
                UIView.performWithoutAnimation {
                    overlay.alpha = CGFloat(opacity)
                    overlay.transform = CGAffineTransform(translationX: 0, y: dy)
                }
                UIView.animate(withDuration: 0.18, delay: 0, options: [.curveEaseIn, .beginFromCurrentState]) {
                    overlay.alpha = 0
                    overlay.transform = CGAffineTransform(translationX: 0, y: 9)
                } completion: { _ in removeIfStillHidden() }
            }
            call.resolve()
        }
    }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": true, "liquid": ABAIGlass.isLiquid]) }

    @objc func show(_ call: CAPPluginCall) {
        let group = call.getString("group") ?? "default"
        let items = (call.getArray("items") ?? []).compactMap { $0 as? [String: Any] }
        let animate = call.getBool("animate") ?? true
        let clip = call.getObject("clip")
        let enter = call.getObject("enter")
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有畫面"); return }
            let old = self.groups[group], pages = group.hasPrefix("crosspage-page-chrome-v4")
            if pages { self.trackScroller(call.getObject("scroller"), web) }
            if pages, let box = old { self.refreshPageButtons(items, group: group, box: box, clip: clip); call.resolve(["system": self.scroller != nil]); return }
            if pages { self.follow = [:]; for i in items { if let id = i["id"] as? String { self.follow[id] = self.pageCentre(i) } } }
            let box = ABAIPassthroughView(frame: web.frame)
            box.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            if let clip,group.hasPrefix("crosspage-page-chrome-v4") {
                box.setViewportClip(Self.crosspageClipRect(clip))
                box.minimumHitSize = 44
            }
            parent.insertSubview(box, aboveSubview: web)
            var map: [String: UIButton] = [:]
            for item in items {
                let v = (item["kind"] as? String) == "tile" ? self.makeTile(item, group: group, into: &map) : self.makeItem(item, group: group, into: &map)
                v.isHidden = (item["hidden"] as? Bool) ?? false
                if pages { Self.qaMade += 1; v.center = self.placed(item["id"] as? String ?? "") ?? v.center; Self.setPageControlShown(v, ((item["opacity"] as? NSNumber)?.doubleValue ?? 1) > 0.5, animated: false) }
                box.addSubview(v)
            }
            self.groups[group] = box
            self.buttons[group] = map
            if let o = old { o.removeFromSuperview() }
            if old == nil, let enter {
                /* 只用位移進場：玻璃一旦半透明，系統會先畫成另一種材質，變回不透明那一刻就看得到「換材質」 */
                Self.slide(box, enter, hiding: false)
            } else if animate && old == nil {
                box.alpha = 0
                box.transform = CGAffineTransform(translationX: 0, y: 10)
                UIView.animate(withDuration: 0.42, delay: 0, usingSpringWithDamping: 0.86, initialSpringVelocity: 0, options: [.allowUserInteraction]) {
                    box.alpha = 1; box.transform = .identity
                }
            }
            call.resolve(["system": pages && self.scroller != nil])
        }
    }

    /// 網頁給的 x 已經加上捲動量＝在整排頁面裡的位置
    private func pageCentre(_ f: [String: Any]) -> CGPoint { func n(_ k: String) -> CGFloat { CGFloat((f[k] as? NSNumber)?.doubleValue ?? 0) }; return CGPoint(x: n("x") + max(1, n("w")) / 2, y: n("y") + max(1, n("h")) / 2) }
    private func placed(_ id: String) -> CGPoint? { Self.pinned?[id] ?? follow[id].map { CGPoint(x: $0.x - scrolledTo, y: $0.y) } }
    /// 頁數、順序變了：還在的頁沿用同一顆按鈕，只拿掉不見的、補上新的。整組重做的話玻璃會重新長出來，全部的按鈕一起閃一下
    private func refreshPageButtons(_ items: [[String: Any]], group: String, box: ABAIPassthroughView, clip: [String: Any]?) {
        if let clip { box.setViewportClip(Self.crosspageClipRect(clip)) }
        let ids = Set(items.compactMap { $0["id"] as? String }); var map = buttons[group] ?? [:]
        for (id, b) in map where !ids.contains(id) {
            map[id] = nil; follow[id] = nil; guard let v = outer(b, in: box) else { continue }
            v.isUserInteractionEnabled = false; let gone = v.isHidden || (v.layer.value(forKey: "abaiShown") as? Bool) == false
            if gone { v.removeFromSuperview() } else { Self.setPageControlShown(v, false, animated: true); DispatchQueue.main.asyncAfter(deadline: .now() + 0.16) { v.removeFromSuperview() } }
        }
        for item in items {
            guard let id = item["id"] as? String else { continue }
            follow[id] = pageCentre(item); let shown = ((item["opacity"] as? NSNumber)?.doubleValue ?? 1) > 0.5, hidden = (item["hidden"] as? Bool) ?? false
            if let b = map[id], let v = outer(b, in: box) {
                if let m = b as? ABAIPageMenuButton, let rows = item["menu"] as? [[String: Any]], !rows.isEmpty { dress(m, rows, group) }
                UIView.performWithoutAnimation { v.isHidden = hidden; if let p = placed(id) { v.center = p } }
                Self.setPageControlShown(v, shown, animated: true)
            } else {
                let v = makeItem(item, group: group, into: &map); Self.qaMade += 1; v.isHidden = hidden; if let p = placed(id) { v.center = p }
                Self.setPageControlShown(v, false, animated: false); box.addSubview(v); Self.setPageControlShown(v, shown, animated: true)
            }
        }
        buttons[group] = map
    }
    private func dress(_ button: ABAIPageMenuButton, _ rows: [[String: Any]], _ group: String) {
        button.setRows(rows) { [weak self] choice in self?.notifyListeners("tap", data: ["group": group, "id": choice]) }
        button.onMissing = { [weak self, weak button] in if let self, let button { self.showCrosspageMenu(anchor: button, group: group, items: rows) } }
    }

    @objc func update(_ call: CAPPluginCall) {
        let group = call.getString("group") ?? "default", id = call.getString("id") ?? ""
        let symbol = call.getString("symbol"), tint = call.getString("tint"), enabled = call.getBool("enabled"), title = call.getString("title")
        DispatchQueue.main.async {
            if let b = self.buttons[group]?[id] {
                /* 只換字（例如「儲存中…」→「已存到相簿」）：原地換，不重建整組（重建時玻璃會重新長出來、閃一下） */
                if let t = title { UIView.performWithoutAnimation { b.setTitle(t, for: .normal); b.layoutIfNeeded() } }
                if let s = symbol { b.setImage(ABAIGlass.image(s), for: .normal) }
                if let t = tint { b.tintColor = Self.color(t) }
                if let e = enabled { b.isEnabled = e; b.alpha = e ? 1 : 0.35 }
            }
            call.resolve()
        }
    }

    /// menu({ anchor, items, width? })：各工具「儲存」旁邊 ⋯ 的選項面板（黑色液態玻璃，跟相機設定面板同一套）。
    /// items 跟相機設定面板一樣（choice：分段按鈕，options 可帶 enabled:false）。事件 menu { id, value }、menuClosed。
    /// 面板開著時再呼叫一次＝收起來
    private var menuPanel: ABAISettingsPanel?
    private var projectMenuToken: String?

    private func presentProjectGlass(_ call: CAPPluginCall, items: [[String: Any]], anchor: CGRect, web: WKWebView, container: UIView) {
        guard let token = call.getString("projectToken"), items.count == 2 else {
            call.reject("Invalid project menu")
            return
        }
        removeProjectPanel()
        let p = ABAISettingsPanel(frame: web.convert(web.bounds, to: container), items: items, anchor: anchor, bounds: web.bounds, dark: true, width: 250, projectStyle: true)
        p.onChange = { [weak self, weak p] id, value in
            guard let self, self.menuPanel === p, self.projectMenuToken == token else { return }
            self.notifyListeners("menu", data: ["id": id, "value": value, "projectToken": token])
        }
        p.onClose = { [weak self, weak p] in
            guard let self, self.menuPanel === p, self.projectMenuToken == token else { return }
            self.menuPanel = nil
            self.projectMenuToken = nil
            self.notifyListeners("menuClosed", data: ["projectToken": token])
        }
        container.addSubview(p)
        menuPanel = p
        projectMenuToken = token
        p.present()
        call.resolve(["opened": true])
    }

    private func removeProjectPanel() {
        guard let panel = menuPanel, panel.projectStyle, let token = projectMenuToken else { return }
        panel.removeFromSuperview()
        menuPanel = nil
        projectMenuToken = nil
        notifyListeners("menuClosed", data: ["projectToken": token])
    }

    @objc func menu(_ call: CAPPluginCall) {
        let subtle = call.getBool("subtle") ?? false
        let items = (call.getArray("items") ?? []).compactMap { $0 as? [String: Any] }
        let o = call.getObject("anchor")
        let anchor = CGRect(x: (o?["x"] as? NSNumber)?.doubleValue ?? 0, y: (o?["y"] as? NSNumber)?.doubleValue ?? 0,
                            width: (o?["w"] as? NSNumber)?.doubleValue ?? 1, height: (o?["h"] as? NSNumber)?.doubleValue ?? 1)
        let width = CGFloat(call.getDouble("width") ?? 264)
        let pl = call.getObject("place")
        let place: CGRect? = pl.map { CGRect(x: ($0["x"] as? NSNumber)?.doubleValue ?? 0, y: ($0["y"] as? NSNumber)?.doubleValue ?? 0,
                                               width: ($0["w"] as? NSNumber)?.doubleValue ?? 264, height: 1) }
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有畫面"); return }
            if call.getBool("projectMenu") == true {
                let root = self.bridge?.viewController?.viewIfLoaded ?? parent
                self.presentProjectGlass(call, items: items, anchor: anchor, web: web, container: root)
                return
            }
            let container = subtle ? (self.bridge?.viewController?.viewIfLoaded ?? parent) : parent
            if let open = self.menuPanel { open.dismiss(); call.resolve(["opened": false]); return }
            let p = ABAISettingsPanel(frame: subtle ? web.convert(web.bounds, to: container) : web.frame, items: items, anchor: anchor, bounds: web.bounds, dark: true, width: width, place: place, subtle: subtle)
            p.onChange = { [weak self] id, value in self?.notifyListeners("menu", data: ["id": id, "value": value]) }
            p.onClose = { [weak self, weak p] in
                if self?.menuPanel === p { self?.menuPanel = nil }
                self?.notifyListeners("menuClosed", data: [:])
            }
            container.addSubview(p)
            self.menuPanel = p
            p.present()
            call.resolve(["opened": true])
        }
    }
    /// dialog({ title, message?, buttons: [{ id, title, role?: 'primary' | 'normal' }], style: 'clear' | 'dark' })
    /// 畫面正中間的詢問框（原生）：每一顆按鈕都是一條玻璃膠囊。按了哪一顆就回傳 { id }（框跟著收起來）。
    /// style：clear＝透明的玻璃面板（不帶黑色）；dark＝跟「儲存」旁 ⋯ 選單同一種深色玻璃
    private var dialogView: ABAIDialog?
    @objc func dialog(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        let message = call.getString("message")
        let buttons = (call.getArray("buttons") ?? []).compactMap { $0 as? [String: Any] }
        let dark = call.getString("style") == "dark"
        let bottom = call.getBool("bottom") ?? false
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有畫面"); return }
            self.dialogView?.dismiss(nil)
            let d = ABAIDialog(frame: web.frame, title: title, message: message, buttons: buttons, dark: dark, bottom: bottom, safeBottom: web.safeAreaInsets.bottom)
            d.onPick = { [weak self, weak d] id in
                if self?.dialogView === d { self?.dialogView = nil }
                call.resolve(["id": id ?? ""])
            }
            /* 放在最上層：主頁、成品頁那些原生按鈕也是疊在網頁上的，詢問框一定要蓋過它們 */
            // 僅跨頁匯出覆層存在時，草稿詢問須疊在它上方；其他頁面層級不變。
            if let export = self.exportView, export.superview === parent { d.layer.zPosition = export.layer.zPosition + 2 }
            parent.addSubview(d)
            self.dialogView = d
            d.present()
        }
    }
    @objc func closeDialog(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.dialogView?.dismiss(nil); self.dialogView = nil; call.resolve() }
    }
    /* 一行字的小膠囊（相機）：系統玻璃，自己出現、自己消失，不擋手指。tip({ text, x, y, angle, ms })：x、y 是中心；text 空的＝馬上收掉 */
    private var tipView: ABAITip?
    /// 跨頁拼圖的頂部按鈕列、匯出頁（ABAICrossHeader.swift、ABAIExportPage.swift）
    var crossHeader: ABAICrossHeader?, exportView: ABAIExportPage?
    @objc func tip(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? "", x = call.getDouble("x") ?? 0, y = call.getDouble("y") ?? 0, angle = call.getDouble("angle") ?? 0, ms = call.getDouble("ms") ?? 2000
        #if DEBUG
        /* 測試用：現在顯示的字、位置、玻璃有沒有整塊在畫面裡 */
        if call.getBool("read") == true { DispatchQueue.main.async {
            guard let t = self.tipView, let web = self.bridge?.webView, t.window != nil else { call.resolve(["text": ""]); return }
            let r = t.convert(t.bounds, to: web); call.resolve(["text": t.text, "x": r.minX, "y": r.minY, "w": r.width, "h": r.height, "fits": t.fits, "touch": web.superview?.hitTest(t.center, with: nil).map { $0 === t || $0.isDescendant(of: t) } ?? false])
        }; return }
        #endif
        DispatchQueue.main.async {
            defer { call.resolve(["w": Double(self.tipView?.bounds.width ?? 0), "h": Double(self.tipView?.bounds.height ?? 0)]) }
            let old = self.tipView; self.tipView = nil
            guard !text.isEmpty, let web = self.bridge?.webView, let root = web.superview else { old?.leave(); return }
            let t = ABAITip(text, limit: (abs(angle) == 90 ? web.bounds.height : web.bounds.width) - 48)
            t.center = web.convert(CGPoint(x: x, y: y), to: root); t.transform = CGAffineTransform(rotationAngle: angle * .pi / 180)
            old?.removeFromSuperview()   // 連續兩個提示：直接換字，不要疊在一起
            // 匯出頁獨立於編輯器疊層；這一頁的提示仍須在自己的控制項上方。
            if let export = self.exportView, export.superview === root { t.layer.zPosition = export.layer.zPosition + 1 }
            root.addSubview(t); self.tipView = t; t.enter(quick: old != nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + ms / 1000) { [weak self, weak t] in guard let t else { return }; t.leave(); if self?.tipView === t { self?.tipView = nil } }
        }
    }
    /* 系統提示框（iOS 26 起是玻璃的那一種）：跟 alert() 長得一樣，但按鈕的字自己決定、不會把網頁停住。
       一定會回答：按了哪一顆回那顆的 id，被程式收掉回空字串 */
    private weak var alertView: UIAlertController?
    private var alertAnswer: ((String) -> Void)?
    @objc func systemAlert(_ call: CAPPluginCall) {
        let title = call.getString("title"), message = call.getString("message")
        let buttons = (call.getArray("buttons") ?? []).compactMap { $0 as? [String: Any] }
        DispatchQueue.main.async {
            self.dropAlert("")
            let a = UIAlertController(title: title, message: message, preferredStyle: .alert)
            self.alertAnswer = { call.resolve(["id": $0]) }
            for b in buttons {
                let id = b["id"] as? String ?? ""
                a.addAction(UIAlertAction(title: b["title"] as? String ?? "", style: .default) { [weak self] _ in
                    let f = self?.alertAnswer; self?.alertAnswer = nil; f?(id)
                })
            }
            self.alertView = a
            self.showAlert(a, tries: 8)
        }
    }
    /// 上一個系統畫面（相簿、分享）還在收的時候跳不出來：等它收完再跳
    private func showAlert(_ a: UIAlertController, tries: Int) {
        guard alertAnswer != nil, alertView === a || alertView == nil else { return }
        guard var top = bridge?.viewController else { dropAlert(""); return }
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        if top.presentedViewController != nil || top.view.window == nil {
            guard tries > 0 else { dropAlert(""); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.showAlert(a, tries: tries - 1) }
            return
        }
        top.present(a, animated: true)
    }
    private func dropAlert(_ id: String) {
        let f = alertAnswer; alertAnswer = nil
        if let a = alertView, a.presentingViewController != nil { a.dismiss(animated: true) }
        alertView = nil; f?(id)
    }
    /// pick：當成按了那一顆（自動測試用，網頁點不到系統的按鈕）
    /// alertWords({ ok, cancel })：網頁自己的 alert／confirm 那兩顆按鈕的字（跟著 App 的語言）
    @objc func alertWords(_ call: CAPPluginCall) {
        let ok = call.getString("ok") ?? "", no = call.getString("cancel") ?? ""
        DispatchQueue.main.async { if !ok.isEmpty { WebPanels.ok = ok }; if !no.isEmpty { WebPanels.cancel = no }; call.resolve() }
    }
    @objc func closeSystemAlert(_ call: CAPPluginCall) {
        let id = call.getString("pick") ?? ""
        DispatchQueue.main.async { self.dropAlert(id); call.resolve() }
    }
    // Crosspage-only UIKit segmented controls. No child hosting controller,
    // no changes to WKWebView opacity, parent background, or view hierarchy.
    private var crosspagePanelToken: String?
    private var crosspageBar: ABAICrosspageMotionBar?
    /// 欄位底下那一片真正的系統玻璃（見 crosspageGlass）
    /// 測試用：現在還看得到的那顆握把真正在哪裡
    static var qaGripCentre: CGPoint? {
        guard let me = live, let g = me.groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = me.groups[g] else { return nil }
        let on = (me.buttons[g] ?? [:]).filter { !$0.value.isHidden && $0.value.window != nil && me.shownNow($0.value, box) }
        guard on.count == 1, let b = on.first(where: { $0.key.hasPrefix("drag:") })?.value else { return nil }
        return b.superview?.convert(b.center, to: box.superview)
    }
    /// 收起來是縮小不是變透明（setPageControlShown），兩種都要看
    private func shownNow(_ v: UIView, _ box: UIView) -> Bool { var n: UIView? = v; while let x = n, x !== box { if x.isHidden || x.alpha <= 0.5 || x.transform.a < 0.5 { return false }; n = x.superview }; return true }
    /// 測試用：頁面按鈕那一組在不在 over 上面、幾顆看得到
    static func qaCrossButtons(over v: UIView?) -> [String: Any] {
        guard let me = live, let g = me.groups.keys.first(where: { $0.hasPrefix("crosspage-page-chrome-v4") }), let box = me.groups[g], let all = box.superview?.subviews, let at = all.firstIndex(of: box) else { return [:] }
        let under = v.flatMap { all.firstIndex(of: $0) } ?? -1
        return ["above": at > under, "buttons": (me.buttons[g] ?? [:]).values.filter { !$0.isHidden && $0.alpha > 0.5 && $0.window != nil }.count]
    }
    /// 測試用：欄位玻璃現在這一格真正畫在哪個高度
    static var qaPanelTop: CGFloat? { guard let v = live?.crosspageGlassView, let w = v.window, let p = v.layer.presentation() else { return nil }; return p.convert(p.bounds, to: w.layer.presentation() ?? w.layer).minY }
    private weak var crosspageGlassView: UIVisualEffectView?
    private var crosspageGlassSize: NSKeyValueObservation?
    private var crosspagePanelOverlay: ABAIPassthroughView?
    private var crosspageSegments: [String: UISegmentedControl] = [:]
    private var crosspageSegmentOptions: [String: [String]] = [:]
    private var crosspageSegmentIDs: [String: [String]] = [:]
    private var crosspageClose: UIButton?

    private func clearCrosspagePanel(_ token: String? = nil) {
        if let token, crosspagePanelToken != token { return }
        crosspagePanelOverlay?.removeFromSuperview()
        crosspagePanelOverlay=nil
        crosspageSegments.removeAll()
        crosspageSegmentOptions.removeAll()
        crosspageSegmentIDs.removeAll()
        crosspageClose=nil
        crosspagePanelToken=nil
        crosspageBar=nil
    }

    @objc func crosspagePanel(_ call: CAPPluginCall) {
        guard let token=call.getString("token"),token.hasPrefix("crosspage-panel-v12-") else {
            call.reject("Invalid crosspage segment group");return
        }
        let rows=(call.getArray("segments") ?? []).compactMap{$0 as? [String:Any]}
        let interactive=call.getBool("interactive") ?? true
        let motion=call.getObject("motion")
        let closeBox=call.getObject("close").map(Self.crosspageClipRect)
        let bar=call.getObject("bar"),barBox=bar.map(Self.crosspageClipRect)
        DispatchQueue.main.async {
            guard #available(iOS 26.0,*),let web=self.bridge?.webView,
                  let hostView=self.bridge?.viewController?.viewIfLoaded,
                  hostView === web || web.isDescendant(of:hostView) else {
                call.resolve(["shown":false]);return
            }
            if rows.isEmpty && closeBox == nil && barBox == nil {
                self.clearCrosspagePanel(token)
                call.resolve(["shown":true]); return
            }
            if self.crosspagePanelToken != token {
                self.clearCrosspagePanel()
                self.crosspagePanelToken=token
                let overlay=ABAIPassthroughView(frame:web.convert(web.bounds,to:hostView))
                overlay.backgroundColor = .clear
                overlay.autoresizingMask=[.flexibleWidth,.flexibleHeight]
                // The root is often the WKWebView itself. Only plain UIViews
                // go in this overlay, never a wrongly-parented controller view.
                hostView.addSubview(overlay)
                self.crosspagePanelOverlay=overlay
            }
            guard let overlay=self.crosspagePanelOverlay else{call.resolve(["shown":false]);return}
            // Restrict the native overlay to the actual segments. A full-screen sibling
            // can intercept indirect scroll input even when touch hit-testing passes through.
            let segmentBounds=(rows.map(Self.crosspageClipRect)+(closeBox.map{[$0]} ?? [])+(barBox.map{[$0]} ?? [])).reduce(CGRect.null){$0.union($1)}
            guard !segmentBounds.isNull,!segmentBounds.isEmpty else {
                self.clearCrosspagePanel(token);call.resolve(["shown":false]);return
            }
            overlay.autoresizingMask=[]
            let hostRect=web.convert(segmentBounds,to:hostView)
            if overlay.frame != hostRect {UIView.performWithoutAnimation{overlay.frame=hostRect}}
            overlay.isUserInteractionEnabled=interactive
            let ids=Set(rows.compactMap{$0["id"] as? String})
            for id in Array(self.crosspageSegments.keys) where !ids.contains(id) {
                self.crosspageSegments.removeValue(forKey:id)?.removeFromSuperview()
                self.crosspageSegmentOptions.removeValue(forKey:id)
                self.crosspageSegmentIDs.removeValue(forKey:id)
            }
            for row in rows {
                guard let id=row["id"] as? String,let options=row["options"] as? [[String:Any]],options.count>1 else{continue}
                let labels=options.map{$0["label"] as? String ?? ""}
                let keys=options.map{$0["id"] as? String ?? ""}
                let index=keys.firstIndex(of:row["selected"] as? String ?? "") ?? 0
                let segment:UISegmentedControl
                if let existing=self.crosspageSegments[id],self.crosspageSegmentIDs[id]==keys {
                    segment=existing
                    if self.crosspageSegmentOptions[id] != labels {
                        for (i,label) in labels.enumerated(){segment.setTitle(label,forSegmentAt:i)}
                    }
                }else{
                    self.crosspageSegments[id]?.removeFromSuperview()
                    segment=UISegmentedControl(items:labels)
                    segment.overrideUserInterfaceStyle = .dark
                    segment.apportionsSegmentWidthsByContent=false
                    segment.accessibilityIdentifier="crosspage-native-"+id
                    segment.addAction(UIAction{[weak self,weak segment] _ in
                        guard let self,let segment,self.crosspagePanelToken==token,
                              let ids=self.crosspageSegmentIDs[id],ids.indices.contains(segment.selectedSegmentIndex) else{return}
                        self.notifyListeners("tap",data:["group":token,"id":ids[segment.selectedSegmentIndex]])
                    },for:.valueChanged)
                    overlay.addSubview(segment)
                    self.crosspageSegments[id]=segment
                }
                self.crosspageSegmentOptions[id]=labels;self.crosspageSegmentIDs[id]=keys
                // Do not write the DOM's previous selection back while UIKit
                // is tracking a drag; the native thumb owns the interaction.
                if !segment.isTracking && segment.selectedSegmentIndex != index { segment.selectedSegmentIndex=index }
                let rect=Self.crosspageClipRect(row).offsetBy(dx:-segmentBounds.minX,dy:-segmentBounds.minY)
                if segment.frame != rect {UIView.performWithoutAnimation{segment.frame=rect}}
            }
            #if compiler(>=6.2)
            if let closeBox {
                let button:UIButton
                if let existing=self.crosspageClose { button=existing } else {
                    button=UIButton(type:.system)
                    /* 使用者 12/29 附參考圖：深灰 #1A1A1A 的圓、一圈細亮邊、白色細叉。固定底色，不隨後面的畫面變深變淺 */
                    var config=UIButton.Configuration.plain()
                    config.cornerStyle = .capsule;config.contentInsets = .zero;config.baseForegroundColor = .white
                    config.image=ABAICircleRim.cross
                    config.background.customView=ABAICircleRim()
                    button.configurationUpdateHandler={ b in
                        (b.configuration?.background.customView as? ABAICircleRim)?.pressed=b.isHighlighted
                        UIView.animate(withDuration:b.isHighlighted ? 0.1:0.32,delay:0,usingSpringWithDamping:0.7,initialSpringVelocity:0,options:[.allowUserInteraction,.beginFromCurrentState]){b.transform=b.isHighlighted ? CGAffineTransform(scaleX:1.08,y:1.08):.identity}
                    }
                    button.overrideUserInterfaceStyle = .dark
                    button.configuration=config
                    button.accessibilityLabel="關閉面板"
                    button.accessibilityIdentifier="crosspage-native-close"
                    button.addAction(UIAction{[weak self] _ in
                        guard let self,self.crosspagePanelToken==token else{return}
                        self.notifyListeners("tap",data:["group":token,"id":"close"])
                    },for:.touchUpInside)
                    overlay.addSubview(button);self.crosspageClose=button
                }
                overlay.minimumHitSize=44
                let rect=closeBox.offsetBy(dx:-segmentBounds.minX,dy:-segmentBounds.minY)
                if button.frame != rect {UIView.performWithoutAnimation{button.frame=rect}}
            } else { self.crosspageClose?.removeFromSuperview();self.crosspageClose=nil }
            #endif
            if let bar, let barBox {
                let view: ABAICrosspageMotionBar
                if let existing = self.crosspageBar { view = existing } else {
                    view = ABAICrosspageMotionBar()
                    view.onTap = { [weak self] id in
                        guard let self, self.crosspagePanelToken == token else { return }
                        self.notifyListeners("tap", data: ["group": token, "id": id])
                    }
                    view.onSlide = { [weak self] value, done in
                        guard let self, self.crosspagePanelToken == token else { return }
                        self.notifyListeners("slide", data: ["group": token, "id": "motion:hold", "value": value, "done": done])
                    }
                    overlay.addSubview(view); self.crosspageBar = view
                }
                view.update(bar)
                let rect = barBox.offsetBy(dx: -segmentBounds.minX, dy: -segmentBounds.minY)
                if view.frame != rect { UIView.performWithoutAnimation { view.frame = rect; view.layoutIfNeeded() } }
            } else { self.crosspageBar?.removeFromSuperview(); self.crosspageBar = nil }
            if let motion { Self.followSheet(overlay, motion) }
            call.resolve(["shown":true])
        }
    }
    /// 分段按鈕跟著網頁面板一起升降：同一條曲線、同樣長度，從網頁動畫已經走到的時間點接上。
    /// 從第一格到最後一格都是同一個原生元件，不會中途換材質。
    private static func followSheet(_ overlay: UIView, _ m: [String: Any]) {
        func n(_ k: String) -> Double { (m[k] as? NSNumber)?.doubleValue ?? 0 }
        let leaving = (m["dir"] as? String) == "out", duration = n("duration") / 1000, travel = n("travel")
        let elapsed = max(0, Date().timeIntervalSince1970 - n("startedAt") / 1000)
        overlay.layer.removeAnimation(forKey: "sheet")
        guard duration > 0, travel > 0 else { return }
        if !leaving && elapsed >= duration { return }
        let c = (m["curve"] as? [Any] ?? []).compactMap { ($0 as? NSNumber)?.floatValue }
        let a = CABasicAnimation(keyPath: "transform.translation.y")
        a.fromValue = leaving ? 0 : travel
        a.toValue = leaving ? travel : 0
        a.duration = duration
        a.beginTime = overlay.layer.convertTime(CACurrentMediaTime(), from: nil) - elapsed
        a.timingFunction = c.count == 4 ? CAMediaTimingFunction(controlPoints: c[0], c[1], c[2], c[3]) : CAMediaTimingFunction(name: .easeOut)
        a.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
        a.fillMode = .both
        a.isRemovedOnCompletion = !leaving     // 收下去後停在畫面外，等網頁把這層拿掉
        overlay.layer.add(a, forKey: "sheet")
    }

    /// 欄位的底：深色毛玻璃（跟系統欄位同一種材質，邊緣自帶一圈反光）。
    /// 網頁在欄位最底層放一個空的捲動區塊，系統會為它建立一個真正的 UIScrollView；玻璃就放進那裡面，
    /// 所以層次是「預覽 → 玻璃 → 欄位內容」，模糊的是後面真正的畫面，升降也跟網頁內容同一格一起動
    /// （跟 Google 官方地圖外掛把原生地圖放進網頁裡是同一種做法）。
    /// 只認「內容剛好比框高 extra 點」的那一個捲動區塊，不碰其他的。找不到就回 attached: false，網頁自己畫。
    @objc func crosspageGlass(_ call: CAPPluginCall) {
        let extra = CGFloat(call.getDouble("extra") ?? 37), alpha = CGFloat(call.getDouble("alpha") ?? 0.6)
        let top = CGFloat(call.getDouble("top") ?? 34), bottom = CGFloat(call.getDouble("bottom") ?? 40)
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView else { call.resolve(["attached": false]); return }
            func find(_ v: UIView) -> UIScrollView? {
                if v !== web.scrollView, let s = v as? UIScrollView, s.bounds.width > 200,
                   abs(s.contentSize.height - s.bounds.height - extra) < 0.6, abs(s.contentSize.width - s.bounds.width) < 1 { return s }
                for c in v.subviews { if let s = find(c) { return s } }
                return nil
            }
            guard let host = find(web.scrollView) else { call.resolve(["attached": false]); return }
            let glass: UIVisualEffectView, was = self.crosspageGlassView?.superview === host ? self.crosspageGlassView!.frame.height : -1
            if let old = self.crosspageGlassView, old.superview === host { glass = old } else {
                self.crosspageGlassView?.removeFromSuperview()
                glass = ABAIGlass.view(radius: top, interactive: false, dark: true, darkAlpha: alpha)
                glass.isUserInteractionEnabled = false
                glass.accessibilityIdentifier = "crosspage-sheet-glass"
                host.insertSubview(glass, at: 0)
                self.crosspageGlassView = glass; self.warmCrosspagePanel(web)
                /* 網頁改這塊的高度時，系統是直接改圖層、不一定會通知裡面的東西跟著變大：自己盯著圖層的大小，同一刻就跟上 */
                self.crosspageGlassSize = host.layer.observe(\.bounds, options: [.new]) { [weak glass] layer, _ in
                    guard let glass, glass.frame != layer.bounds else { return }
                    UIView.performWithoutAnimation { glass.frame = layer.bounds }
                }
            }
            #if compiler(>=6.2)
            if #available(iOS 26.0, *) {
                if let e = glass.effect as? UIGlassEffect, e.tintColor != UIColor(white: 0, alpha: alpha) {
                    let g = UIGlassEffect(); g.isInteractive = false; g.tintColor = UIColor(white: 0, alpha: alpha); glass.effect = g
                }
                glass.clipsToBounds = false
                glass.layer.cornerRadius = 0
                glass.cornerConfiguration = .corners(topLeftRadius: .fixed(top), topRightRadius: .fixed(top), bottomLeftRadius: .fixed(bottom), bottomRightRadius: .fixed(bottom))
            }
            #endif
            UIView.performWithoutAnimation { glass.frame = CGRect(origin: host.contentOffset, size: host.bounds.size) }
            glass.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            call.resolve(["attached": true, "liquid": ABAIGlass.isLiquid, "w": glass.bounds.width, "h": glass.bounds.height, "was": was, "bottom": glass.convert(glass.bounds, to: web).maxY])
        }
    }

    /// 第一次打開欄位時才建立分段按鈕、關閉鈕會停 50 毫秒：進來就先做一組看不見的，讓系統把材質、圖示都載好
    private static var warmed = false
    private func warmCrosspagePanel(_ web: UIView) {
        guard !Self.warmed, let host = web.superview else { return }; Self.warmed = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            let box = UIView(frame: CGRect(x: 0, y: 0, width: 300, height: 44)); box.alpha = 0.011; box.isUserInteractionEnabled = false; box.overrideUserInterfaceStyle = .dark
            let seg = UISegmentedControl(items: ["貼圖", "符號"]); seg.selectedSegmentIndex = 0; seg.frame = CGRect(x: 0, y: 0, width: 200, height: 36); box.addSubview(seg)
            let b = UIButton(type: .system); var c = UIButton.Configuration.plain(); c.image = ABAICircleRim.cross; c.background.customView = ABAICircleRim(); b.configuration = c; b.frame = CGRect(x: 220, y: 0, width: 44, height: 44); box.addSubview(b)
            /* 玻璃第一次出現時系統要準備效果，也會停一下：一起先畫一次。濃度不到千分之五，螢幕上一階都不會變 */
            let big = ABAIGlass.view(radius: 34, interactive: false, dark: true, darkAlpha: 0.6); big.frame = CGRect(x: 8, y: web.bounds.height - 300, width: web.bounds.width - 16, height: 340); big.alpha = 0.004; big.isUserInteractionEnabled = false
            box.alpha = 0.004; host.insertSubview(big, aboveSubview: web); host.insertSubview(box, aboveSubview: big)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { box.removeFromSuperview(); big.removeFromSuperview() }
        }
    }
    @objc func closeCrosspagePanel(_ call: CAPPluginCall) {
        guard let token=call.getString("token"),token.hasPrefix("crosspage-panel-v12-") else{call.resolve();return}
        DispatchQueue.main.async{self.clearCrosspagePanel(token);call.resolve()}
    }

    /// Move existing circle effect views; no rebuilding or material flash on canvas scrolling.
    private static func crosspageClipRect(_ data: [String:Any]) -> CGRect {
        func n(_ key:String)->CGFloat { CGFloat((data[key] as? NSNumber)?.doubleValue ?? 0) }
        return CGRect(x:n("x"),y:n("y"),width:max(0,n("w")),height:max(0,n("h")))
    }
    /// 自動捲到某一頁（新增、移動頁面後）：每秒 120 格由系統的捲動區塊走，按鈕、加號同一格跟著。
    /// 剛加頁時內容要晚一點才變寬：最多等 0.15 秒；等不到就回 ok=false，由網頁自己捲
    private var glide: CADisplayLink?, glideStep: ((CADisplayLink) -> Void)?, glideDone: ((Bool) -> Void)?
    @objc private func glideTick(_ l: CADisplayLink) { glideStep?(l) }
    private func stopGlide(_ finished: Bool) { glide?.invalidate(); glide = nil; glideStep = nil; let d = glideDone; glideDone = nil; d?(finished) }
    @objc func glideTo(_ call: CAPPluginCall) {
        let from = CGFloat(call.getDouble("from") ?? 0), to = CGFloat(call.getDouble("to") ?? 0), ms = call.getDouble("ms") ?? 330, stop = call.getBool("stop") ?? false
        DispatchQueue.main.async {
            self.stopGlide(false); if stop { call.resolve(["ok": true]); return }
            let asked = CACurrentMediaTime(); var t0 = 0.0, ticks = 0, slow = 0.0, last = 0.0
            self.glideDone = { done in call.resolve(["ok": true, "finished": done, "ticks": ticks, "slowest": slow]) }
            let l = CADisplayLink(target: self, selector: #selector(self.glideTick(_:))); l.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
            self.glideStep = { [weak self] l in
                guard let self else { l.invalidate(); return }
                guard let s = self.scroller, s.window != nil, s.contentSize.width - s.bounds.width >= to - 1.5, t0 > 0 || abs(s.contentOffset.x - from) < 1.5 else {
                    if t0 > 0 { self.stopGlide(false); return }   // 走到一半區塊沒了：網頁那邊會補到終點
                    if CACurrentMediaTime() - asked > 0.15 { self.glideDone = nil; self.stopGlide(false); call.resolve(["ok": false]) } else if let web = self.bridge?.webView { self.scrollerTries = 9; self.seekScroller(web) }
                    return
                }
                if s.isTracking || s.isDragging { self.stopGlide(false); return }   // 手指放上來：聽手指的
                if t0 == 0 { t0 = l.timestamp } else if last > 0 { slow = max(slow, (l.targetTimestamp - last) * 1000) }
                last = l.targetTimestamp; ticks += 1
                let u = min(1, max(0, (l.targetTimestamp - t0) * 1000 / ms)), e = CGFloat(1 - pow(1 - u, 3)), q = UIScreen.main.scale
                s.contentOffset = CGPoint(x: u >= 1 ? to : ((from + (to - from) * e) * q).rounded() / q, y: s.contentOffset.y)
                if u >= 1 { self.stopGlide(true) }
            }
            l.add(to: .main, forMode: .common); self.glide = l
        }
    }
    /// 還在滑的時候要做別的事（刪頁、排頁）：讓系統停在現在這裡
    @objc func haltScroll(_ call: CAPPluginCall) { DispatchQueue.main.async { if let s = self.scroller, s.isDecelerating { s.setContentOffset(s.contentOffset, animated: false) }; call.resolve() } }
    /// 欄位開關：頁面由系統動畫縮放（ABAISheetClock），按鈕已經擺在終點；這裡用同一條曲線、頁面動畫真正的開始時間從剛剛的位置滑過去。
    /// 位移是「加上去」的（isAdditive），中途系統捲動改了中心也不會打架。
    private func slideControls(_ o: [String: Any], in box: UIView, _ group: String) {
        guard let from = o["from"] as? [String: Any], !UIAccessibility.isReduceMotionEnabled, let web = bridge?.webView else { return }
        let duration = ((o["duration"] as? NSNumber)?.doubleValue ?? 0) / 1000
        let c = (o["curve"] as? [Any] ?? []).compactMap { ($0 as? NSNumber)?.floatValue }
        guard duration > 0 else { return }
        var moves: [(CALayer, CGPoint)] = []
        for (id, value) in from {
            guard let p = (value as? [Any])?.compactMap({ ($0 as? NSNumber)?.doubleValue }), p.count == 2, let b = buttons[group]?[id], let v = outer(b, in: box) else { continue }
            moves.append((v.layer, CGPoint(x: p[0], y: p[1])))
            #if DEBUG
            if id == "plus" { ABAISheetClock.shared.plusLayer = v.layer }
            #endif
        }
        func add(_ at: CFTimeInterval) {
            for (l, p) in moves {
                let a = CABasicAnimation(keyPath: "position")
                a.isAdditive = true; a.fromValue = p; a.toValue = CGPoint.zero; a.duration = duration
                a.beginTime = l.convertTime(at, from: nil); a.fillMode = .backwards   // 頁面還沒開始動之前停在原地
                a.timingFunction = c.count == 4 ? CAMediaTimingFunction(controlPoints: c[0], c[1], c[2], c[3]) : CAMediaTimingFunction(name: .easeOut)
                a.preferredFrameRateRange = ABAISheetClock.fast
                l.add(a, forKey: "sheetSlide")
            }
        }
        add(CACurrentMediaTime() + 1)
        ABAISheetClock.shared.follow(web.layer, duration: duration, page: o["page"] as? Bool ?? false) { add($0) }
        /* 保險：網頁沒有回報走完也要放掉 */
        let turn = slideTurn
        DispatchQueue.main.asyncAfter(deadline: .now() + duration + 1.2) { [weak self, weak box] in guard let self, let box, self.slideTurn == turn else { return }; self.endSlide(box) }
    }
    /// sheetFast({ ms })：欄位升降剛開始 → 讓系統用 120 播
    @objc func sheetFast(_ call: CAPPluginCall) {
        let ms = call.getDouble("ms") ?? 320
        DispatchQueue.main.async {
            #if DEBUG
            let k = ABAISheetClock.shared
            if call.getBool("reset") == true { k.resetStats(); call.resolve(); return }
            if call.getBool("read") == true { call.resolve(["found": k.found, "was": Double(k.wanted), "kinds": k.kinds, "tree": k.tree, "late": k.late * 1000, "ios": UIDevice.current.systemVersion, "samples": k.samples.map { [$0.at, Double($0.page), Double($0.plus), Double($0.base), Double($0.zoom), Double($0.left), Double($0.wide)] }, "pre": k.pre]); return }
            #endif
            if let web = self.bridge?.webView, !UIAccessibility.isReduceMotionEnabled { ABAISheetClock.shared.follow(web.layer, duration: ms / 1000) }
            call.resolve()
        }
    }
    @objc func reposition(_ call: CAPPluginCall) {
        let group = call.getString("group") ?? ""
        let frames = (call.getArray("frames") ?? []).compactMap { $0 as? [String: Any] }
        let clip=call.getObject("clip")
        DispatchQueue.main.async { let qa0 = CACurrentMediaTime(); defer { Self.qaTime("擺按鈕", qa0) }
            if let container = self.groups[group] {
                let pageGroup=group.hasPrefix("crosspage-page-chrome-v4")
                if pageGroup, let web = self.bridge?.webView {
                    if call.getObject("slide") != nil { self.slideHold = true; self.slideTurn += 1 }
                    self.trackScroller(call.getObject("scroller"), web)
                    if call.getObject("slide") == nil { self.endSlide(container) }
                }
                if pageGroup,let clip { container.setViewportClip(Self.crosspageClipRect(clip)) }
                var shows: [(UIView,Bool)] = []
                UIView.performWithoutAnimation {
                    for frame in frames {
                        guard let id = frame["id"] as? String, let button = self.buttons[group]?[id] else { continue }
                        var view: UIView = button
                        while let parent = view.superview, parent !== container { view = parent }
                        guard view.superview === container else { continue }
                        func n(_ key: String) -> CGFloat { CGFloat((frame[key] as? NSNumber)?.doubleValue ?? 0) }
                        // 縮小藏起來時 transform 不是原樣，不能寫 frame；用 bounds＋center 永遠是對的
                        view.bounds = CGRect(x: 0, y: 0, width: max(1, n("w")), height: max(1, n("h")))
                        if pageGroup { self.follow[id] = self.pageCentre(frame) }
                        view.center = (pageGroup ? self.placed(id) : nil) ?? CGPoint(x: n("x") + max(1, n("w")) / 2, y: n("y") + max(1, n("h")) / 2)
                        if button !== view { button.frame = view.bounds }
                        view.isHidden = (frame["hidden"] as? Bool) ?? false
                        if pageGroup, let alpha=frame["opacity"] as? NSNumber {
                            shows.append((view,alpha.doubleValue>0.5))
                        }
                    }
                }
                if pageGroup, let slide = call.getObject("slide") { self.slideControls(slide, in: container, group) }
                for (view,shown) in shows { Self.setPageControlShown(view, shown, animated: true) }
            }
            call.resolve(["system": group.hasPrefix("crosspage-page-chrome-v4") && self.scroller != nil])
        }
    }

    /// offset({ group, x, y })：整組按鈕跟著網頁捲動位移（不重建按鈕）
    /// 網頁滑桿按住時的那顆鈕（見 ABAISliderKnob、utils/sliderKnob.ts）。整個 App 同時只會按一根，所以只有一顆。
    /// phase：warm 先做好、down 按住、move 換位置、up 放手（彈完才回覆）、hide 收掉。x、y＝鈕的中心（網頁座標）
    private let sliderKnobView = ABAISliderKnob()
    private var sliderKnobTurn = UUID()
    @objc func sliderKnob(_ call: CAPPluginCall) {
        let phase = call.getString("phase") ?? "", p = CGPoint(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0)
        DispatchQueue.main.async {
            let k = self.sliderKnobView
            guard let web = self.bridge?.webView, let host = web.superview else { call.resolve(["shown": false]); return }
            switch phase {
            case "warm": call.resolve(["shown": true])
            case "down":
                self.sliderKnobTurn = UUID(); k.held = false; k.removeFromSuperview(); k.size(CGFloat(call.getDouble("w") ?? Double(ABAISliderKnob.plain))); host.addSubview(k); k.center = web.convert(p, to: host); k.held = true; call.resolve(["shown": true])
            case "move": if k.superview != nil { k.center = web.convert(p, to: host) }; call.resolve()
            case "up":
                guard k.superview != nil, !k.resting else { call.resolve(); return }
                k.onRest = { [weak self] in
                    call.resolve()
                    /* 正常是網頁那顆出現後（約 0.06 秒）叫這裡收；網頁正忙著換頁、沒空回應時自己收，不在別的頁面上留一顆白點 */
                    let turn = UUID(); self?.sliderKnobTurn = turn
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { if let s = self, s.sliderKnobTurn == turn, !s.sliderKnobView.held { s.sliderKnobView.removeFromSuperview() } }
                }; k.held = false
            default: k.held = false; k.removeFromSuperview(); call.resolve()
            }
        }
    }

    @objc func offset(_ call: CAPPluginCall) {
        let group = call.getString("group") ?? "default"
        let x = CGFloat(call.getDouble("x") ?? 0), y = CGFloat(call.getDouble("y") ?? 0)
        DispatchQueue.main.async {
            self.groups[group]?.transform = CGAffineTransform(translationX: x, y: y)
            call.resolve()
        }
    }

    /// sheet({ title, back, rows?: [{ id, title, checked? }], sections?: [{ head?, body }], note? })
    /// 畫面正中間的深色玻璃面板（跟 ⋯ 選單同一種材質）：設定、語言、條款這類「一頁一頁」的內容。
    /// 已經開著時再呼叫＝換成新的那一頁（面板原地換內容、調整高度）。事件 sheet { id }：點了哪一列，或 __back（左上返回）、__close（右上關閉、點面板外面）
    private var sheetView: ABAISheet?
    @objc func sheet(_ call: CAPPluginCall) {
        let o = call.options as? [String: Any] ?? [:]
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let parent = web.superview else { call.reject("沒有畫面"); return }
            if let open = self.sheetView, open.superview != nil { open.update(o); call.resolve(); return }
            let v = ABAISheet(frame: web.frame, content: o)
            v.onEvent = { [weak self] id in self?.notifyListeners("sheet", data: ["id": id]) }
            v.onGone = { [weak self, weak v] in if self?.sheetView === v { self?.sheetView = nil } }
            parent.addSubview(v)
            self.sheetView = v
            v.present()
            call.resolve()
        }
    }
    @objc func closeSheet(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.sheetView?.dismiss(); self.sheetView = nil; call.resolve() }
    }

    /// 網頁重新開始（見 MainViewController）：所有原生按鈕、面板、對話框立刻拿掉，不播退場動畫、不通知網頁
    func webRestarted() {
        homeTabEpoch += 1; homeTabExiting = false
        homeTabController?.willMove(toParent: nil); homeTabController?.view.removeFromSuperview(); homeTabController?.removeFromParent()
        homeTabOverlay?.removeFromSuperview(); homeTabController = nil; homeTabOverlay = nil; homeTabModel = nil
        stopGlide(false); follow = [:]; followSeen = []; scroller = nil; Self.pinned = nil
        groups.values.forEach { $0.layer.removeAllAnimations(); $0.removeFromSuperview() }; groups = [:]; buttons = [:]; overGroups = [:]
        clearCrosspagePanel(); crosspageGlassView?.removeFromSuperview(); crosspageGlassView = nil; crosspageGlassSize = nil
        for v in [crosspageMenuView, menuPanel, dialogView, sheetView] as [UIView?] { v?.layer.removeAllAnimations(); v?.removeFromSuperview() }
        crosspageMenuView = nil; menuPanel = nil; projectMenuToken = nil; dialogView = nil; sheetView = nil
        removePlanCTA(); sliderKnobView.removeFromSuperview(); tipView?.removeFromSuperview(); tipView = nil
        if crossHeader != nil, let web = bridge?.webView { Self.topShade(web, hidden: false) }
        crossHeader?.removeFromSuperview(); crossHeader = nil; exportView?.stopFilms(); exportView?.removeFromSuperview(); exportView = nil
    }
    /// 測試用：這個外掛現在還有幾塊畫面掛在網頁旁邊
    /// 測試用：真的按下某組的某一顆（跟手指放開走同一條路）
    static func qaPress(_ group: String, _ id: String) -> Bool { guard let b = live?.buttons[group]?[id], b.isEnabled else { return false }; b.sendActions(for: .touchDown); b.sendActions(for: .touchUpInside); return true }
    static var qaLeft: Int { live?.qaLayers ?? -1 }
    var qaLayers: Int { groups.count + [homeTabOverlay, crosspagePanelOverlay, crosspageGlassView, crosspageMenuView, menuPanel, dialogView, sheetView, planSubscribeButton, crossHeader, exportView].filter { ($0 as UIView?)?.superview != nil }.count }

    @objc func closeMenu(_ call: CAPPluginCall) {
        let projectOnly = call.getBool("projectOnly") == true
        DispatchQueue.main.async {
            self.removeProjectPanel()
            if !projectOnly { self.menuPanel?.dismiss() }
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        let group = call.getString("group") ?? "default"
        let animate = call.getBool("animate") ?? true
        let exit = call.getObject("exit")
        DispatchQueue.main.async {
            if self.crosspageMenuView?.groupID == group { self.crosspageMenuView?.removeFromSuperview(); self.crosspageMenuView = nil }

            if group.hasPrefix("crosspage-page-chrome-v4"), self.groups[group] != nil { self.follow = [:]; self.followSeen = []; self.scroller = nil }
            self.overGroups[group] = nil
            if let box = self.groups.removeValue(forKey: group) {
                self.buttons.removeValue(forKey: group)
                if let exit {
                    box.isUserInteractionEnabled = false
                    Self.slide(box, exit, hiding: true) { box.removeFromSuperview() }
                } else if animate {
                    UIView.animate(withDuration: 0.18, animations: { box.alpha = 0 }, completion: { _ in box.removeFromSuperview() })
                } else { box.removeFromSuperview() }
            }
            call.resolve()
        }
    }

    /// 整組原生玻璃滑進／滑出（dy＝往下多少點、delay／duration＝毫秒）。全程不透明，材質不會變；打斷時從目前位置接著走
    private static func slide(_ box: UIView, _ spec: [String: Any], hiding: Bool, done: (() -> Void)? = nil) {
        func n(_ k: String) -> Double { (spec[k] as? NSNumber)?.doubleValue ?? 0 }
        if UIAccessibility.isReduceMotionEnabled { done?(); return }
        let away = CGAffineTransform(translationX: 0, y: CGFloat(n("dy")))
        if !hiding { UIView.performWithoutAnimation { box.transform = away } }
        let timing = hiding ? UICubicTimingParameters(controlPoint1: CGPoint(x: 0.4, y: 0), controlPoint2: CGPoint(x: 1, y: 1))
            : UICubicTimingParameters(controlPoint1: CGPoint(x: 0.2, y: 0.9), controlPoint2: CGPoint(x: 0.4, y: 1))
        let run = UIViewPropertyAnimator(duration: max(0.01, n("duration") / 1000), timingParameters: timing)
        run.addAnimations { box.transform = hiding ? away : .identity }
        run.addCompletion { _ in done?() }
        run.startAnimation(afterDelay: max(0, n("delay") / 1000))
    }

    /// 頁面下方的按鈕出現／消失：用大小，不用透明度（玻璃半透明會換材質）。視圖一直留著，正在拖的手勢不會斷
    private static func setPageControlShown(_ view: UIView, _ shown: Bool, animated: Bool) {
        let key = "abaiShown"
        if let now = view.layer.value(forKey: key) as? Bool, now == shown { return }
        view.layer.setValue(shown, forKey: key)
        let goal: CGAffineTransform = shown ? .identity : CGAffineTransform(scaleX: 0.01, y: 0.01)
        guard animated, !UIAccessibility.isReduceMotionEnabled else { view.transform = goal; return }
        UIView.animate(withDuration: shown ? 0.22 : 0.14, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction, .curveEaseOut]) { view.transform = goal }
    }

    private static func color(_ name: String) -> UIColor {
        switch name {
        case "red": return .systemRed
        case "pink": return .systemPink
        case "yellow": return .systemYellow
        default: return .white
        }
    }

    private func makeButton(_ spec: [String: Any], group: String, into map: inout [String: UIButton]) -> UIButton {
        let id = spec["id"] as? String ?? ""
        let b = UIButton(type: .system)
        b.tintColor = Self.color(spec["tint"] as? String ?? "white")
        /* pointSize：這顆圖示多大（不給＝19）。有指定的就照圖形本身置中（見 opticallyCentered） */
        let ps = (spec["pointSize"] as? NSNumber).map { CGFloat($0.doubleValue) }
        if let s = spec["symbol"] as? String, let img = ABAIGlass.image(s, pointSize: ps ?? 19) {
            b.setImage(ps != nil ? ABAIGlass.opticallyCentered(img) : img, for: .normal)
        }
        b.imageView?.contentMode = .center
        if let label = spec["accessibilityLabel"] as? String { b.accessibilityLabel = label }
        if let t = spec["title"] as? String {
            b.setTitle(t, for: .normal)
            b.titleLabel?.font = .systemFont(ofSize: 15, weight: .semibold)
            /* titleColor: "black"＝白底按鈕上的黑字（見 makeItem 的 fill） */
            b.setTitleColor((spec["titleColor"] as? String) == "black" ? .black : .white, for: .normal)
            if (spec["titleColor"] as? String) == "black" { b.tintColor = .black; b.titleLabel?.font = .systemFont(ofSize: 15, weight: .bold) }
        }
        if spec["stacked"] as? Bool == true {
            // Explicit UIKit subviews: UIButton.Configuration scales attributed titles back
            // to the system default on presentation/return, causing the observed size jump.
            let icon = UIImageView(image: b.image(for: .normal))
            icon.tintColor = .white; icon.contentMode = .scaleAspectFit
            let label = UILabel()
            label.text = spec["title"] as? String
            label.font = .systemFont(ofSize: 10.5, weight: .medium)
            label.textColor = .white; label.textAlignment = .center
            label.adjustsFontForContentSizeCategory = false
            b.setImage(nil, for: .normal); b.setTitle(nil, for: .normal)
            let stack = UIStackView(arrangedSubviews: [icon,label])
            stack.axis = .vertical; stack.alignment = .center; stack.spacing = 3
            stack.translatesAutoresizingMaskIntoConstraints = false
            stack.isUserInteractionEnabled = false
            b.addSubview(stack)
            NSLayoutConstraint.activate([
                stack.centerXAnchor.constraint(equalTo: b.centerXAnchor),
                stack.centerYAnchor.constraint(equalTo: b.centerYAnchor),
                icon.widthAnchor.constraint(equalToConstant: 22),
                icon.heightAnchor.constraint(equalToConstant: 21),
                label.heightAnchor.constraint(equalToConstant: 12)
            ])
            b.accessibilityLabel = label.text
        }
        if let e = spec["enabled"] as? Bool, !e { b.isEnabled = false; b.alpha = 0.35 }
        if let menu = spec["menu"] as? [[String: Any]], !menu.isEmpty,
           group.hasPrefix("crosspage-page-chrome-v4") || group == "crosspage-dock-v4" {
            // On device the floating overlay's UIButton UIMenu did not present. The
            // editor's context menu is instead an actual UIKit effect view & UIButtons.
            b.addAction(UIAction { [weak self,weak b] _ in
                guard let self,let b else { return }
                self.showCrosspageMenu(anchor: b, group: group, items: menu)
            }, for: .touchUpInside)
        } else if let menu = spec["menu"] as? [[String: Any]], !menu.isEmpty {
            func elements(_ rows: [[String: Any]]) -> [UIMenuElement] {
                rows.compactMap { row in
                    let title = row["title"] as? String ?? ""
                    let image = (row["symbol"] as? String).flatMap { UIImage(systemName: $0) }
                    if let children = row["children"] as? [[String: Any]] {
                        let options: UIMenu.Options = row["inline"] as? Bool == true ? .displayInline : []
                        return UIMenu(title: title, image: image, options: options, children: elements(children))
                    }
                    guard let actionID = row["id"] as? String else { return nil }
                    var attributes: UIMenuElement.Attributes = []
                    if row["enabled"] as? Bool == false { attributes.insert(.disabled) }
                    if row["destructive"] as? Bool == true { attributes.insert(.destructive) }
                    return UIAction(title: title, image: image, attributes: attributes, state: row["checked"] as? Bool == true ? .on : .off) { [weak self] _ in
                        self?.tapFeedback.impactOccurred(intensity: 0.42)
                        self?.notifyListeners("tap", data: ["group": group, "id": actionID])
                    }
                }
            }
            b.menu = UIMenu(children: elements(menu))
            b.showsMenuAsPrimaryAction = true
        } else if !(group.hasPrefix("crosspage-page-chrome-v4") && id.hasPrefix("drag:")) {
            b.addAction(UIAction { [weak self] _ in
                self?.tapFeedback.impactOccurred(intensity: 0.6)
                self?.notifyListeners("tap", data: ["group": group, "id": id])
            }, for: .touchUpInside)
        }
        map[id] = b
        return b
    }

    /// tile：主頁那種「一整塊」的按鈕（編輯、相機、四個工具、藝術效果卡）。玻璃底（dark／fill white）、圓角 radius，
    /// 裡面的圖示、文字、白色小膠囊照網頁量好的位置畫（parts：相對這一塊的 x、y、w、h）。
    /// enterDelay（ms）：有給就播進場 —— 玻璃從無長出來（材質本身的動畫，不是透明度）＋從下方浮上來、微微放大到原尺寸，內容跟著淡入
    private func makeTile(_ item: [String: Any], group: String, into map: inout [String: UIButton]) -> UIView {
        func n(_ d: [String: Any], _ k: String) -> CGFloat { CGFloat((d[k] as? NSNumber)?.doubleValue ?? 0) }
        let id = item["id"] as? String ?? ""
        let frame = CGRect(x: n(item, "x"), y: n(item, "y"), width: max(1, n(item, "w")), height: max(1, n(item, "h")))
        let white = (item["fill"] as? String) == "white"
        let glass = ABAIGlass.view(radius: n(item, "radius"), interactive: true, dark: (item["dark"] as? Bool) ?? false,
                                   darkAlpha: CGFloat((item["darkAlpha"] as? NSNumber)?.doubleValue ?? 0.3))
        glass.frame = frame
        if white { glass.contentView.backgroundColor = .white; glass.layer.borderWidth = 0 }
        let b = UIButton(type: .custom)
        b.frame = glass.bounds
        b.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        glass.contentView.addSubview(b)
        let content = UIView(frame: glass.bounds)
        content.isUserInteractionEnabled = false
        glass.contentView.addSubview(content)
        func color(_ d: [String: Any]) -> UIColor {
            let c = d["color"] as? [Any] ?? [255, 255, 255, 1]
            func f(_ i: Int) -> CGFloat { CGFloat((c.count > i ? c[i] as? NSNumber : nil)?.doubleValue ?? 1) }
            return UIColor(red: f(0) / 255, green: f(1) / 255, blue: f(2) / 255, alpha: f(3))
        }
        for case let p as [String: Any] in item["parts"] as? [Any] ?? [] {
            let r = CGRect(x: n(p, "x"), y: n(p, "y"), width: n(p, "w"), height: n(p, "h"))
            switch p["type"] as? String {
            case "symbol":
                let iv = UIImageView(image: ABAIGlass.uniform(ABAIGlass.image(p["symbol"] as? String ?? "", pointSize: n(p, "size"), weight: .regular), box: n(p, "size")))
                iv.tintColor = color(p)
                iv.contentMode = .center
                iv.frame = r
                content.addSubview(iv)
            case "pill":
                /* 白色小膠囊（立即使用 ›） */
                let pill = UIView(frame: r)
                pill.backgroundColor = .white
                pill.layer.cornerRadius = r.height / 2
                pill.layer.cornerCurve = .continuous
                let l = UILabel()
                l.attributedText = NSAttributedString(string: p["text"] as? String ?? "", attributes: [
                    .font: UIFont.systemFont(ofSize: n(p, "size"), weight: .black), .foregroundColor: UIColor.black, .kern: n(p, "kern")])
                let ch = UIImageView(image: UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(pointSize: n(p, "size") - 1, weight: .bold)))
                ch.tintColor = .black
                let row = UIStackView(arrangedSubviews: [l, ch])
                row.spacing = 3
                row.alignment = .center
                row.frame = CGRect(x: n(p, "padL"), y: 0, width: r.width - n(p, "padL") - n(p, "padR"), height: r.height)
                pill.addSubview(row)
                content.addSubview(pill)
            default:
                let l = UILabel(frame: r)
                let w = n(p, "weight")
                let weight: UIFont.Weight = w >= 850 ? .black : w >= 750 ? .heavy : w >= 650 ? .bold : w >= 550 ? .semibold : .regular
                l.attributedText = NSAttributedString(string: p["text"] as? String ?? "", attributes: [
                    .font: UIFont.systemFont(ofSize: n(p, "size"), weight: weight), .foregroundColor: color(p), .kern: n(p, "kern")])
                l.textAlignment = (p["align"] as? String) == "center" ? .center : .left
                l.lineBreakMode = .byTruncatingTail
                content.addSubview(l)
            }
        }
        /* 按下去：整塊輕輕縮一點（跟網頁原本的 active:scale 一樣） */
        b.addAction(UIAction { [weak glass] _ in UIView.animate(withDuration: 0.12) { glass?.transform = CGAffineTransform(scaleX: 0.98, y: 0.98) } }, for: .touchDown)
        for ev: UIControl.Event in [.touchUpInside, .touchUpOutside, .touchCancel] {
            b.addAction(UIAction { [weak glass] _ in UIView.animate(withDuration: 0.25, delay: 0, usingSpringWithDamping: 0.7, initialSpringVelocity: 0) { glass?.transform = .identity } }, for: ev)
        }
        b.addAction(UIAction { [weak self] _ in
            self?.tapFeedback.impactOccurred(intensity: 0.6)
            self?.notifyListeners("tap", data: ["group": group, "id": id])
        }, for: .touchUpInside)
        map[id] = b
        if let d = item["enterDelay"] as? NSNumber {
            let effect = glass.effect
            let bg = glass.contentView.backgroundColor
            glass.effect = nil
            glass.contentView.backgroundColor = bg?.withAlphaComponent(0)
            content.alpha = 0
            glass.transform = CGAffineTransform(translationX: 0, y: 22).scaledBy(x: 0.94, y: 0.94)
            UIView.animate(withDuration: 0.7, delay: d.doubleValue / 1000, usingSpringWithDamping: 0.82, initialSpringVelocity: 0, options: [.allowUserInteraction]) {
                glass.effect = effect
                glass.contentView.backgroundColor = bg
                glass.transform = .identity
            }
            UIView.animate(withDuration: 0.45, delay: d.doubleValue / 1000 + 0.12, options: [.curveEaseOut, .allowUserInteraction]) { content.alpha = 1 }
        }
        return glass
    }

    private func showCrosspageMenu(anchor: UIButton, group: String, items: [[String: Any]]) {
        guard let web = bridge?.webView, let parent = web.superview else { return }
        crosspageMenuView?.removeFromSuperview()
        let rect = anchor.convert(anchor.bounds, to: parent)
        let menu = ABAICrosspageMenu(frame: parent.bounds, anchor: rect, groupID: group, items: items)
        menu.onPick = { [weak self] id in
            self?.tapFeedback.impactOccurred(intensity: 0.42)
            self?.notifyListeners("tap", data: ["group": group, "id": id])
        }
        menu.onDismiss = { [weak self,weak menu] in
            if self?.crosspageMenuView === menu { self?.crosspageMenuView = nil }
        }
        crosspageMenuView = menu
        parent.addSubview(menu)
        tapFeedback.impactOccurred(intensity: 0.42)
        menu.present()
    }

    /// 抓著頁面的那根手指：原生整排頁面（CrossStagePlugin）直接讀，不繞網頁
    private(set) static var gripX: CGFloat = 0, gripDown = false
    static var onGrip: ((String, CGFloat) -> Void)?
    static func grip(_ phase: String, _ x: CGFloat) { gripX = x; gripDown = phase == "begin" || phase == "move"; onGrip?(phase, x) }

    @objc private func crosspageGripHold(_ pan: ABAIPageGripHold) {
        guard let web = bridge?.webView else { return }
        let x = pan.location(in: web).x
        let phase: String
        switch pan.state {
        case .began: phase = "begin"
        case .changed: phase = "move"
        case .ended: phase = "end"
        case .cancelled, .failed: phase = "cancel"
        default: return
        }
        Self.grip(phase, x)
        notifyListeners("pageDrag", data: ["group": pan.groupID, "id": pan.pageControlID, "phase": phase, "x": Double(x)])
    }

    private func installCrosspageGrip(_ item: [String: Any], group: String, button: UIButton) {
        guard group.hasPrefix("crosspage-page-chrome-v4"), let id = item["id"] as? String, id.hasPrefix("drag:") else { return }
        let pan = ABAIPageGripHold(target: self, action: #selector(crosspageGripHold(_:)))
        pan.pageControlID = id; pan.groupID = group
        pan.minimumPressDuration = 0.18
        pan.allowableMovement = 16
        pan.numberOfTouchesRequired = 1
        pan.cancelsTouchesInView = true
        button.addGestureRecognizer(pan)
        button.accessibilityLabel = "拖曳調整頁面順序"
    }

    private func makeItem(_ item: [String: Any], group: String, into map: inout [String: UIButton]) -> UIView {
        func n(_ k: String) -> CGFloat { CGFloat((item[k] as? NSNumber)?.doubleValue ?? 0) }
        let frame = CGRect(x: n("x"), y: n("y"), width: max(1, n("w")), height: max(1, n("h")))
        #if compiler(>=6.2)
        if #available(iOS 26.0, *), group.hasPrefix("crosspage-page-chrome-v4"), (item["kind"] as? String) == "circle",
           let rows = item["menu"] as? [[String: Any]], !rows.isEmpty {
            /* 每一頁的「⋯」：系統選單。新增、移動頁面後整組按鈕會重建，同一頁的沿用同一顆，選單才能好好縮回去 */
            let id = item["id"] as? String ?? ""
            let button: ABAIPageMenuButton
            if let kept = buttons[group]?[id] as? ABAIPageMenuButton { button = kept; kept.leaveController() } else {
                button = ABAIPageMenuButton(type: .system)
                button.applyGlass(ABAIGlass.image(item["symbol"] as? String ?? "ellipsis", pointSize: CGFloat((item["pointSize"] as? NSNumber)?.doubleValue ?? 15)))
                button.accessibilityIdentifier = "crosspage-native-" + id
            }
            button.bounds = CGRect(origin: .zero, size: frame.size)
            button.center = CGPoint(x: frame.midX, y: frame.midY)
            button.controller = bridge?.viewController
            dress(button, rows, group)
            map[id] = button
            return button
        }
        if #available(iOS 26.0, *),
           group == "crosspage-dock-v4",
           (item["kind"] as? String) == "circle",
           let rows = item["menu"] as? [[String: Any]], !rows.isEmpty,
           let vc = bridge?.viewController {
            let id = item["id"] as? String ?? ""
            let symbol = item["symbol"] as? String ?? "ellipsis"
            let icon = ABAIGlass.image(symbol, pointSize: CGFloat((item["pointSize"] as? NSNumber)?.doubleValue ?? 18)) ?? UIImage(systemName:"ellipsis")!
            let model = rows.map { row in
                ABAICrosspageSystemMenu.Row(id:row["id"] as? String ?? "", title:row["title"] as? String ?? "", symbol:row["symbol"] as? String ?? "", enabled:row["enabled"] as? Bool != false, destructive:row["destructive"] as? Bool == true)
            }
            let root = ABAICrosspageSystemMenu(rows:model, icon:icon, diameter:frame.height) { [weak self] choice in
                self?.notifyListeners("tap", data:["group":group,"id":choice])
            }
            let holder = ABAICrosspageMenuHolder(frame:frame, parent:vc, root:root)
            holder.accessibilityIdentifier = "crosspage-system-menu-" + id
            // Hidden geometry proxy for the existing native-control reposition API.
            let proxy = UIButton(frame:holder.bounds)
            proxy.isUserInteractionEnabled=false;proxy.isHidden=true;holder.addSubview(proxy);map[id]=proxy
            return holder
        }
        #endif
        if group.hasPrefix("crosspage-page-chrome-v4") && (item["kind"] as? String) == "circle" {
            #if compiler(>=6.2)
            if #available(iOS 26.0, *) {
                let button = makeButton(item, group: group, into: &map)
                var config = UIButton.Configuration.glass()
                config.cornerStyle = .capsule
                config.baseForegroundColor = .white
                config.contentInsets = .zero
                config.image = button.image(for: .normal)
                button.overrideUserInterfaceStyle = .dark
                button.configuration = config
                button.frame = frame
                button.accessibilityIdentifier = "crosspage-native-" + (item["id"] as? String ?? "")
                installCrosspageGrip(item, group: group, button: button)
                return button
            }
            #endif
        }
        /* dark：深色玻璃（跟 ⋯ 選單同一種）；fill "white"：白底（成品頁的主要按鈕，例如「儲存圖片」） */
        let glass = ABAIGlass.view(radius: (item["shape"] as? String) == "roundedSquare" ? 11 : frame.height / 2,
                                   interactive: group != "camera-viewer", dark: (item["dark"] as? Bool) ?? false,
                                   darkAlpha: CGFloat((item["darkAlpha"] as? NSNumber)?.doubleValue ?? 0.3))
        glass.frame = frame
        if (item["fill"] as? String) == "white" {
            /* fillAlpha：白底的濃度（不給＝1，完全不透明）。成品頁的儲存給 0.85：白色、但透一點點後面的玻璃 */
            glass.contentView.backgroundColor = UIColor(white: 1, alpha: CGFloat((item["fillAlpha"] as? NSNumber)?.doubleValue ?? 1))
            glass.layer.borderWidth = 0
        }
        let specs: [[String: Any]] = (item["kind"] as? String) == "capsule"
            ? (item["buttons"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
            : [item]
        let content = glass.contentView
        let count = max(1, specs.count)
        /* 膠囊左右內距：不給＝8（給 pad 的話照給的，例如相簿大圖把三顆平均分滿整條膠囊） */
        let pad: CGFloat = specs.count > 1 ? ((item["pad"] as? NSNumber).map { CGFloat($0.doubleValue) } ?? 8) : 0
        let w = (frame.width - pad * 2) / CGFloat(count)
        for (i, s) in specs.enumerated() {
            let b = makeButton(s, group: group, into: &map)
            installCrosspageGrip(s, group: group, button: b)
            b.frame = CGRect(x: pad + CGFloat(i) * w, y: 0, width: w, height: frame.height)
            b.autoresizingMask = [.flexibleHeight]
            content.addSubview(b)
        }
        return glass
    }
}

/// 頁面下方的「⋯」。選單的角落貼齊按鈕的角落展開：右邊放得下就往右（左緣對齊），放不下才往左（右緣對齊）。
final class ABAIPageMenuButton: UIButton {
    static let menuWidth: CGFloat = 250, margin: CGFloat = 8
    /// 純計算：要不要往右展開。兩邊都放不下（按鈕在螢幕正中間附近）選超出比較少的那邊，系統會自己推回畫面裡
    static func opensRight(button: CGRect, width: CGFloat) -> Bool {
        let overRight = button.minX + menuWidth + margin - width, overLeft = margin - (button.maxX - menuWidth)
        return overRight <= 0 || overRight <= overLeft
    }
    @available(iOS 26.0, *)
    func applyGlass(_ icon: UIImage?) {
        #if compiler(>=6.2)
        var config = UIButton.Configuration.glass()
        config.cornerStyle = .capsule
        config.baseForegroundColor = .white
        config.contentInsets = .zero
        config.image = icon
        overrideUserInterfaceStyle = .dark
        configuration = config
        #endif
        accessibilityLabel = "更多"
        showsMenuAsPrimaryAction = true
        addTarget(self, action: #selector(lifted), for: .touchUpInside)
        /* 選單往上開時，系統預設會把順序倒過來（刪除跑到最上面）→ 固定照我們排的順序 */
        preferredMenuElementOrder = .fixed
    }
    func setRows(_ rows: [[String: Any]], pick: @escaping (String) -> Void) {
        var sections: [(Int, [UIMenuElement])] = []
        for row in rows {
            guard let id = row["id"] as? String else { continue }
            var attributes: UIMenuElement.Attributes = []
            if row["enabled"] as? Bool == false { attributes.insert(.disabled) }
            if row["destructive"] as? Bool == true { attributes.insert(.destructive) }
            let action = UIAction(title: row["title"] as? String ?? "", image: ABAIGlass.image(row["symbol"] as? String ?? "", pointSize: 18), attributes: attributes) { _ in pick(id) }
            let section = (row["section"] as? NSNumber)?.intValue ?? 0
            if sections.last?.0 == section { sections[sections.count - 1].1.append(action) } else { sections.append((section, [action])) }
        }
        menu = UIMenu(children: sections.map { UIMenu(options: .displayInline, children: $0.1) })
    }
    /// 選單真的跳出來／收起來幾次
    private(set) var shown = 0, hiddenCount = 0
    /* 這一層玻璃按鈕直接掛在視窗上，往上找不到畫面控制器 —— 系統選單就不會出現（12/28 使用者：點了完全沒反應）。
       給它一個掛在主畫面底下的控制器，跟 SwiftUI 版（ABAICrosspageMenuHolder）同一招 */
    weak var controller: UIViewController?
    private var host: UIViewController?
    private func joinController() {
        guard window != nil, host == nil, let controller else { return }
        let h = UIViewController(); h.view = self; controller.addChild(h); h.didMove(toParent: controller); host = h
    }
    /// 離開畫面時一定要放掉（控制器和按鈕互相抓著會漏記憶體）
    func leaveController() { guard let h = host else { return }; host = nil; h.willMove(toParent: nil); h.removeFromParent(); h.view = nil }
    override func didMoveToWindow() { super.didMoveToWindow(); if window == nil { leaveController() } else { joinController() } }
    override func didMoveToSuperview() { super.didMoveToSuperview(); joinController() }
    /// 保險：手指點了、系統選單卻沒出來時改開自己的玻璃選單，絕不會「點了沒反應」
    var onMissing: (() -> Void)?
    private var shownAtTouch = 0
    override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool { shownAtTouch = shown; return super.beginTracking(touch, with: event) }
    @objc private func lifted() {
        let before = shownAtTouch
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in guard let self, self.window != nil, self.shown == before else { return }; self.onMissing?() }
    }
    override func contextMenuInteraction(_ interaction: UIContextMenuInteraction, willDisplayMenuFor configuration: UIContextMenuConfiguration, animator: (any UIContextMenuInteractionAnimating)?) {
        super.contextMenuInteraction(interaction, willDisplayMenuFor: configuration, animator: animator); shown += 1
    }
    override func contextMenuInteraction(_ interaction: UIContextMenuInteraction, willEndFor configuration: UIContextMenuConfiguration, animator: (any UIContextMenuInteractionAnimating)?) {
        super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator); hiddenCount += 1
    }
    override func menuAttachmentPoint(for configuration: UIContextMenuConfiguration) -> CGPoint {
        var point = super.menuAttachmentPoint(for: configuration)
        guard let window else { return point }
        point.x = Self.opensRight(button: convert(bounds, to: window), width: window.bounds.width) ? bounds.minX : bounds.maxX
        return point
    }
}

// MARK: - Native SwiftUI contextual menu hosted by UIKit.
@available(iOS 26.0, *)
private struct ABAICrosspageSystemMenu: View {
    struct Row: Identifiable {
        let id: String
        let title: String
        let symbol: String
        let enabled: Bool
        let destructive: Bool
    }
    let rows: [Row]
    let icon: UIImage
    let diameter: CGFloat
    let pick: (String) -> Void
    var body: some View {
        Menu {
            ForEach(rows) { row in
                Button(role:row.destructive ? .destructive : nil) {
                    pick(row.id)
                } label: {
                    Label(row.title, systemImage:row.symbol)
                }
                .disabled(!row.enabled)
            }
        } label: {
            Image(uiImage:icon).renderingMode(.template)
                .foregroundStyle(.white)
                .frame(width:max(12,diameter-14),height:max(12,diameter-14))
                .contentShape(Circle())
        }
        .buttonStyle(.glass)
        .buttonBorderShape(.circle)
        .frame(width:diameter,height:diameter)
        .preferredColorScheme(.dark)
        .environment(\.colorScheme,.dark)
        .accessibilityLabel("更多")
    }
}
@available(iOS 26.0, *)
private final class ABAICrosspageMenuHolder: UIView {
    private weak var parentController: UIViewController?
    private let host: UIHostingController<ABAICrosspageSystemMenu>
    init(frame:CGRect,parent:UIViewController,root:ABAICrosspageSystemMenu) {
        parentController=parent;host=UIHostingController(rootView:root)
        super.init(frame:frame)
        /* 這顆只有 28 點、跟著頁面到處移動：不關掉的話，系統會替它避開瀏海、底部橫條和鍵盤，
           圖示就自己往旁邊推，跟左邊那顆握把錯開（12/28 使用者截圖：低了約 33 點） */
        host.safeAreaRegions = []
        backgroundColor = .clear
        host.view.backgroundColor = .clear
        host.view.frame=bounds
        host.view.autoresizingMask=[.flexibleWidth,.flexibleHeight]
        addSubview(host.view)
    }
    required init?(coder:NSCoder){fatalError()}
    override func didMoveToWindow(){
        super.didMoveToWindow()
        if window != nil,host.parent == nil,let parent=parentController {
            parent.addChild(host);host.didMove(toParent:parent)
        } else if window == nil,host.parent != nil {
            host.willMove(toParent:nil);host.removeFromParent()
        }
    }
}
// MARK: - Older iOS contextual menu fallback (UIKit).
private final class ABAICrosspageMenu: UIView {
    let groupID: String
    private let glass: UIVisualEffectView
    private let stack = UIStackView()
    private let source: CGRect
    private var dismissing = false
    var onPick: ((String) -> Void)?
    var onDismiss: (() -> Void)?

    init(frame: CGRect, anchor: CGRect, groupID: String, items: [[String: Any]]) {
        self.groupID = groupID
        source = anchor
        glass = ABAIGlass.view(radius: 28, interactive: false, dark: true, darkAlpha: 0.20)
        super.init(frame: frame)
        overrideUserInterfaceStyle = .dark
        backgroundColor = .clear
        autoresizingMask = [.flexibleWidth,.flexibleHeight]

        let width = min(250,frame.width - 24)
        let rowH: CGFloat = 42
        func section(_ i: Int) -> Int { (items[i]["section"] as? NSNumber)?.intValue ?? 0 }
        let lines = items.indices.dropFirst().filter { section($0) != section($0 - 1) }.count
        let height = CGFloat(items.count) * rowH + 24 + CGFloat(lines) * 0.5
        /* 角落貼齊按鈕的角落：右邊放得下就往右，放不下才往左 */
        let right = ABAIPageMenuButton.opensRight(button: source, width: frame.width)
        let x = min(max(8, right ? source.minX : source.maxX - width), frame.width - width - 8)
        let above = source.maxY-height
        let y = above>safeAreaInsets.top+12 ? above : min(frame.height-height-16,source.maxY+4)
        glass.frame = CGRect(x:x,y:max(12,y),width:width,height:height)
        addSubview(glass)
        stack.axis = .vertical; stack.spacing = 0
        stack.frame = glass.bounds.insetBy(dx:16,dy:12)
        stack.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        glass.contentView.addSubview(stack)
        for (idx,item) in items.enumerated() {
            let row = UIButton(type:.system)
            let name = item["title"] as? String ?? ""
            let id = item["id"] as? String ?? ""
            let destructive = item["destructive"] as? Bool == true
            let enabled = item["enabled"] as? Bool != false
            let tint: UIColor = destructive ? .systemRed : .white
            let icon = UIImageView(image: (item["symbol"] as? String).flatMap{ABAIGlass.image($0,pointSize:19)})
            icon.tintColor=tint;icon.contentMode = .center;icon.isUserInteractionEnabled=false
            icon.translatesAutoresizingMaskIntoConstraints=false
            let title=UILabel();title.text=name;title.font = .systemFont(ofSize:16,weight:.regular);title.textColor=tint;title.translatesAutoresizingMaskIntoConstraints=false
            title.isUserInteractionEnabled=false
            row.addSubview(icon);row.addSubview(title)
            NSLayoutConstraint.activate([row.heightAnchor.constraint(equalToConstant:rowH),icon.leadingAnchor.constraint(equalTo:row.leadingAnchor,constant:3),icon.centerYAnchor.constraint(equalTo:row.centerYAnchor),icon.widthAnchor.constraint(equalToConstant:25),icon.heightAnchor.constraint(equalToConstant:25),title.leadingAnchor.constraint(equalTo:icon.trailingAnchor,constant:11),title.centerYAnchor.constraint(equalTo:row.centerYAnchor),title.trailingAnchor.constraint(lessThanOrEqualTo:row.trailingAnchor,constant:-3)])
            row.accessibilityLabel=name;row.isEnabled=enabled;row.alpha=enabled ? 1 : 0.34
            row.addAction(UIAction { [weak self] _ in self?.dismiss(picked:id) },for:.touchUpInside)
            stack.addArrangedSubview(row)
            if idx<items.count-1, section(idx) != section(idx+1) {
                let line=UIView();line.backgroundColor=UIColor.white.withAlphaComponent(0.10)
                line.heightAnchor.constraint(equalToConstant:0.5).isActive=true
                stack.addArrangedSubview(line)
            }
        }
        let outside=UITapGestureRecognizer(target:self,action:#selector(outsideTapped(_:)))
        outside.cancelsTouchesInView=false
        addGestureRecognizer(outside)
    }
    required init?(coder: NSCoder) { fatalError() }
    @objc private func outsideTapped(_ gesture: UITapGestureRecognizer) {
        if !glass.frame.contains(gesture.location(in:self)) { dismiss() }
    }
    func present() {
        let frame = glass.frame
        glass.layer.anchorPoint=CGPoint(x:max(0,min(1,(source.midX-frame.minX)/frame.width)),y:max(0,min(1,(source.midY-frame.minY)/frame.height)))
        glass.frame=frame
        guard !UIAccessibility.isReduceMotionEnabled else{return}
        glass.alpha=0.70
        glass.transform=CGAffineTransform(scaleX:0.18,y:0.10)
        glass.layer.cornerRadius=frame.height*0.42
        stack.alpha=0
        UIView.animate(withDuration:0.44,delay:0,usingSpringWithDamping:0.78,initialSpringVelocity:0,options:[.beginFromCurrentState,.allowUserInteraction]) {
            self.glass.transform = .identity; self.glass.alpha=1;self.glass.layer.cornerRadius=28
        }
        UIView.animate(withDuration:0.22,delay:0.08,options:[.curveEaseOut,.beginFromCurrentState]) {self.stack.alpha=1}
    }
    func dismiss(picked:String?=nil) {
        guard !dismissing else{return};dismissing=true;isUserInteractionEnabled=false
        let finish = { self.removeFromSuperview(); self.onDismiss?(); if let picked { self.onPick?(picked) } }
        if UIAccessibility.isReduceMotionEnabled{finish();return}
        UIView.animate(withDuration:0.22,delay:0,options:[.curveEaseInOut,.beginFromCurrentState],animations:{
            self.stack.alpha=0;self.glass.alpha=0
            self.glass.transform=CGAffineTransform(scaleX:0.22,y:0.12)
            self.glass.layer.cornerRadius=self.glass.bounds.height*0.35
        },completion:{_ in finish()})
    }
}

// MARK: - 相機設定面板

/// 相機右上「⋯」的設定面板：玻璃面板（液態玻璃）、原生開關與分段按鈕。
/// 貼在觀景窗右上角裡面（不超出相機畫面）、沒有箭頭；點面板外面就收起來。
final class ABAISettingsPanel: UIView {
    var onChange: ((String, Any) -> Void)?
    var onClose: (() -> Void)?
    var onExternalDismiss: (() -> Void)?
    private let panel: UIVisualEffectView
    private let subtle: Bool
    private let exportMorph: Bool
    private let exportAnchor: CGRect
    private var exportExpandedFrame = CGRect.zero
    private var exportContentFrame = CGRect.zero
    private weak var panelStack: UIStackView?
    fileprivate let projectStyle: Bool
    private var dismissing = false
    private let menuAnchorPoint: CGPoint

    /// items 跟 NativeCameraPlugin.showMenu 一樣；anchor＝那顆按鈕、bounds＝觀景窗（面板不會超出它）
    /// place：給了就照它擺（x、y、寬，CSS px）—— 儲存旁的選單照原本網頁選單的位置與寬度
    init(frame: CGRect, items: [[String: Any]], anchor: CGRect, bounds: CGRect, dark: Bool = false, width: CGFloat = 248, place: CGRect? = nil, subtle: Bool = false, projectStyle: Bool = false, exportMorph: Bool = false) {
        self.subtle = subtle; self.exportMorph = exportMorph
        self.exportAnchor = anchor
        self.projectStyle = projectStyle
        let width: CGFloat = projectStyle ? min(width, bounds.width - 16) : place?.width ?? width
        let rowsH = items.reduce(CGFloat(0)) { $0 + (($1["type"] as? String) == "choice" ? 76 : 46) }
        let height = projectStyle ? CGFloat(items.count) * 42 + 18 : rowsH + 16
        let right = min(bounds.maxX, frame.width) - 8
        let x = projectStyle ? max(8, min(right-width, anchor.minX-2)) : place?.minX ?? max(bounds.minX + 8, right - width)
        let y = projectStyle ? (anchor.minY + height < bounds.maxY - 79 ? anchor.minY : max(bounds.minY + 8, anchor.maxY - height)) : place.map { min($0.minY, frame.height - height - 8) } ?? min(anchor.maxY + 6, max(bounds.minY + 8, frame.height - height - 8))
        panel = ABAIGlass.view(radius: projectStyle ? 30 : (subtle ? 20 : 24), interactive: false, dark: dark, darkAlpha: projectStyle ? 0.16 : (subtle ? 0.45 : 0.3))
        panel.frame = CGRect(x: x, y: y, width: width, height: height)
        menuAnchorPoint = CGPoint(x: anchor.midX, y: anchor.midY)
        super.init(frame: frame)
        backgroundColor = .clear
        autoresizingMask = [.flexibleWidth, .flexibleHeight]

        let stack = UIStackView(); panelStack = stack
        stack.axis = .vertical
        stack.frame = panel.bounds.insetBy(dx: projectStyle ? 29 : 16, dy: projectStyle ? 9 : 8)
        stack.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        panel.contentView.addSubview(stack)
        for item in items { stack.addArrangedSubview(row(item)) }
        if exportMorph {
            panel.contentView.backgroundColor = UIColor.black.withAlphaComponent(0.42)
        }
        addSubview(panel)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    // Export only: move the existing controls into UIKit's own popover.
    func exportRowsForGlass() -> UIView? {
        guard exportMorph, let stack = panelStack else { return nil }
        stack.removeFromSuperview()
        stack.autoresizingMask = []
        return stack
    }

    /* 點面板外面：收起來（這一下不會傳到底下的相機，跟系統選單一樣） */
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        if let t = touches.first, !panel.frame.contains(t.location(in: self)) { dismiss() }
    }

    func present() {
        if exportMorph {
            guard !UIAccessibility.isReduceMotionEnabled else { return }
            // 匯出專用：實際改變原生玻璃的圓角與尺寸，不縮放材質或文字。
            // 從齒輪的真實圓形開始，向左下連續伸展至原本設定面板的位置。
            exportExpandedFrame = panel.frame
            exportContentFrame = panelStack?.frame ?? .zero
            panelStack?.autoresizingMask = []
            panelStack?.alpha = 0
            panelStack?.isUserInteractionEnabled = false
            panel.frame = exportAnchor
            panel.layer.cornerRadius = min(exportAnchor.width, exportAnchor.height) / 2
            panelStack?.frame = exportContentFrame.offsetBy(dx: exportAnchor.width - exportExpandedFrame.width, dy: 0)
            panel.layoutIfNeeded()
            UIView.animate(withDuration: 0.26, delay: 0, usingSpringWithDamping: 0.92, initialSpringVelocity: 0,
                           options: [.beginFromCurrentState, .allowUserInteraction], animations: {
                self.panel.frame = self.exportExpandedFrame
                self.panel.layer.cornerRadius = 24
                self.panelStack?.frame = self.exportContentFrame
                self.panel.layoutIfNeeded()
            }, completion: { _ in
                if !self.dismissing { self.panelStack?.isUserInteractionEnabled = true }
            })
            UIView.animate(withDuration: 0.24, delay: 0.10, options: [.curveEaseInOut, .beginFromCurrentState, .allowUserInteraction]) {
                self.panelStack?.alpha = 1
            }
            return
        }
        if projectStyle && UIAccessibility.isReduceMotionEnabled { return }
        if subtle {
            guard !UIAccessibility.isReduceMotionEnabled else { return }
            panel.alpha = 0
            panel.transform = CGAffineTransform(translationX: 0, y: -3)
            UIView.animate(withDuration: 0.17, delay: 0, options: [.curveEaseOut, .beginFromCurrentState, .allowUserInteraction]) {
                self.panel.alpha = 1
                self.panel.transform = .identity
            }
            return
        }
        /* 從那顆按鈕的位置長出來 */
        let p = panel.frame
        panel.layer.anchorPoint = CGPoint(x: min(1, max(0, (menuAnchorPoint.x - p.minX) / p.width)), y: min(1, max(0, (menuAnchorPoint.y - p.minY) / p.height)))
        panel.frame = p
        panel.alpha = 0
        panel.transform = CGAffineTransform(scaleX: 0.6, y: 0.6)
        UIView.animate(withDuration: 0.42, delay: 0, usingSpringWithDamping: 0.82, initialSpringVelocity: 0.2, options: [.allowUserInteraction]) {
            self.panel.alpha = 1
            self.panel.transform = .identity
        }
    }

    func dismiss(after: (() -> Void)? = nil) {
        if let external = onExternalDismiss { external(); return }
        guard !dismissing else { return }
        dismissing = true
        if projectStyle { isUserInteractionEnabled = false }
        let finish = {
            self.removeFromSuperview()
            self.onClose?()
            after?()
        }
        if exportMorph {
            // 收合的玻璃只負責顯示，立即將下一次點擊交回齒輪。
            let closed = onClose
            onClose = nil
            isUserInteractionEnabled = false
            closed?()
            if UIAccessibility.isReduceMotionEnabled { finish(); return }
            UIView.animate(withDuration: 0.12, delay: 0, options: [.curveEaseIn, .beginFromCurrentState]) { self.panelStack?.alpha = 0 }
            UIView.animate(withDuration: 0.18, delay: 0, usingSpringWithDamping: 0.94, initialSpringVelocity: 0,
                           options: [.beginFromCurrentState], animations: {
                self.panel.frame = self.exportAnchor
                self.panel.layer.cornerRadius = min(self.exportAnchor.width, self.exportAnchor.height) / 2
                self.panelStack?.frame = self.exportContentFrame.offsetBy(dx: self.exportAnchor.width - self.exportExpandedFrame.width, dy: 0)
                self.panel.layoutIfNeeded()
            }, completion: { _ in finish() })
            return
        }
        if subtle && UIAccessibility.isReduceMotionEnabled { finish(); return }
        UIView.animate(withDuration: subtle ? 0.13 : 0.2, delay: 0, options: [.curveEaseIn, .beginFromCurrentState], animations: {
            self.panel.alpha = 0
            self.panel.transform = self.subtle ? CGAffineTransform(translationX: 0, y: -2) : CGAffineTransform(scaleX: 0.7, y: 0.7)
        }, completion: { _ in finish() })
    }

    private func row(_ item: [String: Any]) -> UIView {
        let id = item["id"] as? String ?? ""
        /* 圖示一律放進同一個 18×18 的方框、照圖形本身的範圍等比縮到剛好（SF Symbol 每個圖形本身大小不一：
           細長的定位箭頭看起來小、方方的格線看起來大），視覺上每一顆一樣大 */
        let sym = item["symbol"] as? String
        let icon = UIImageView(image: sym.flatMap { ABAIGlass.uniform(ABAIGlass.image($0, pointSize: 17, weight: .medium), box: 18) })
        let tone: UIColor = item["destructive"] as? Bool == true ? .systemRed : .white
        icon.tintColor = tone
        icon.contentMode = .center
        icon.widthAnchor.constraint(equalToConstant: sym == nil ? 0 : 22).isActive = true
        icon.isHidden = sym == nil
        let label = UILabel()
        label.text = item["title"] as? String
        label.font = .systemFont(ofSize: projectStyle ? 17 : 15, weight: .regular)
        label.textColor = tone
        label.setContentHuggingPriority(.defaultLow, for: .horizontal)
        /* action：點一下就做事、面板收起來（例如拼圖 ⋯ 裡的「預覽」） */
        if (item["type"] as? String) == "action" {
            let b = UIButton(type: .system)
            b.contentHorizontalAlignment = .leading
            b.accessibilityLabel = label.text
            b.addAction(UIAction { [weak self] _ in
                UISelectionFeedbackGenerator().selectionChanged()
                guard let self, !self.dismissing else { return }
                if self.projectStyle {
                    // Stop intercepting taps before JavaScript updates the card grid.
                    self.isUserInteractionEnabled = false
                }
                self.onChange?(id, "tap")
                self.dismiss()
            }, for: .touchUpInside)
            let r = UIStackView(arrangedSubviews: [icon, label])
            r.spacing = projectStyle ? 12 : 10
            r.alignment = .center
            r.isUserInteractionEnabled = false
            let wrap = UIView()
            wrap.heightAnchor.constraint(equalToConstant: projectStyle ? 42 : 46).isActive = true
            r.translatesAutoresizingMaskIntoConstraints = false
            b.translatesAutoresizingMaskIntoConstraints = false
            wrap.addSubview(r); wrap.addSubview(b)
            if item["centered"] as? Bool == true {
                NSLayoutConstraint.activate([
                    r.centerXAnchor.constraint(equalTo: wrap.centerXAnchor),
                    r.leadingAnchor.constraint(greaterThanOrEqualTo: wrap.leadingAnchor),
                    r.trailingAnchor.constraint(lessThanOrEqualTo: wrap.trailingAnchor),
                ])
            } else {
                NSLayoutConstraint.activate([
                    r.leadingAnchor.constraint(equalTo: wrap.leadingAnchor),
                    r.trailingAnchor.constraint(equalTo: wrap.trailingAnchor),
                ])
            }
            NSLayoutConstraint.activate([
                r.topAnchor.constraint(equalTo: wrap.topAnchor), r.bottomAnchor.constraint(equalTo: wrap.bottomAnchor),
                b.leadingAnchor.constraint(equalTo: wrap.leadingAnchor), b.trailingAnchor.constraint(equalTo: wrap.trailingAnchor),
                b.topAnchor.constraint(equalTo: wrap.topAnchor), b.bottomAnchor.constraint(equalTo: wrap.bottomAnchor),
            ])
            return wrap
        }
        if (item["type"] as? String) == "choice" {
            let options = (item["options"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
            let seg = UISegmentedControl(items: options.map { $0["label"] as? String ?? "" })
            let current = item["value"] as? String
            seg.selectedSegmentIndex = options.firstIndex { ($0["value"] as? String) == current } ?? 0
            for (i, o) in options.enumerated() where (o["enabled"] as? Bool) == false { seg.setEnabled(false, forSegmentAt: i) }
            /* 選中的不要系統藍／白底黑字：淡淡的白，跟面板同一個調性 */
            seg.selectedSegmentTintColor = UIColor(white: 1, alpha: 0.24)
            seg.backgroundColor = UIColor(white: 1, alpha: 0.06)
            seg.setTitleTextAttributes([.foregroundColor: UIColor(white: 1, alpha: 0.7), .font: UIFont.systemFont(ofSize: 13, weight: .medium)], for: .normal)
            seg.setTitleTextAttributes([.foregroundColor: UIColor.white, .font: UIFont.systemFont(ofSize: 13, weight: .semibold)], for: .selected)
            seg.addAction(UIAction { [weak self, weak seg] _ in
                guard let s = seg, s.selectedSegmentIndex >= 0, s.selectedSegmentIndex < options.count else { return }
                UISelectionFeedbackGenerator().selectionChanged()
                self?.onChange?(id, options[s.selectedSegmentIndex]["value"] as? String ?? "")
            }, for: .valueChanged)
            let head = UIStackView(arrangedSubviews: [icon, label])
            head.spacing = 10
            head.alignment = .center
            head.heightAnchor.constraint(equalToConstant: 30).isActive = true
            seg.heightAnchor.constraint(equalToConstant: 32).isActive = true
            let col = UIStackView(arrangedSubviews: [head, seg])
            col.axis = .vertical
            col.spacing = 6
            col.heightAnchor.constraint(equalToConstant: 76).isActive = true
            col.layoutMargins = UIEdgeInsets(top: 2, left: 0, bottom: 6, right: 0)
            col.isLayoutMarginsRelativeArrangement = true
            return col
        }
        let sw = UISwitch()
        sw.isOn = item["value"] as? Bool ?? false
        /* 開著的顏色不要系統綠：半透明的白（跟相機其他地方的開關一樣） */
        sw.onTintColor = UIColor(white: 1, alpha: 0.42)
        sw.transform = CGAffineTransform(scaleX: 0.86, y: 0.86)
        sw.addAction(UIAction { [weak self, weak sw] _ in self?.onChange?(id, sw?.isOn ?? false) }, for: .valueChanged)
        let r = UIStackView(arrangedSubviews: [icon, label, sw])
        r.spacing = 10
        r.alignment = .center
        r.heightAnchor.constraint(equalToConstant: 46).isActive = true
        return r
    }
}

/// 畫面正中間的詢問框：標題、說明、直排的玻璃膠囊按鈕（主要的那顆白底黑字）。點框外面不會關（一定要選一個）
final class ABAIDialog: UIView {
    var onPick: ((String?) -> Void)?
    private let panel: UIVisualEffectView
    private let dim = UIView()
    private var picked = false
    private let bottom: Bool

    /// bottom：從畫面下方升上來的面板（登入），點面板外面＝關掉（回傳空字串）；不是 bottom 的一定要選一個
    init(frame: CGRect, title: String, message: String?, buttons: [[String: Any]], dark: Bool, bottom: Bool = false, safeBottom: CGFloat = 0) {
        self.bottom = bottom
        let width = bottom ? min(430, frame.width) : min(320, frame.width - 64)
        let btnH: CGFloat = bottom ? 50 : 48, gap: CGFloat = bottom ? 10 : 8, pad: CGFloat = 24
        let btnR: CGFloat = bottom ? 14 : btnH / 2
        let titleL = UILabel()
        titleL.text = title
        titleL.font = .systemFont(ofSize: bottom ? 22 : 17, weight: bottom ? .heavy : .bold)
        titleL.textColor = .white
        titleL.textAlignment = bottom ? .left : .center
        titleL.numberOfLines = 0
        let msgL = UILabel()
        msgL.text = message
        msgL.font = .systemFont(ofSize: 13, weight: .regular)
        msgL.textColor = UIColor(white: 1, alpha: 0.55)
        msgL.textAlignment = bottom ? .left : .center
        /* 置中的詢問框：說明一行放完（字太長就自動縮小，不換行，跟原本網頁版一樣）；登入面板的錯誤訊息可以換行 */
        msgL.numberOfLines = bottom ? 0 : 1
        if !bottom { msgL.adjustsFontSizeToFitWidth = true; msgL.minimumScaleFactor = 0.6; msgL.font = .systemFont(ofSize: 12, weight: .regular) }
        let inner = width - pad * 2
        let tH = ceil(titleL.sizeThatFits(CGSize(width: inner, height: .greatestFiniteMagnitude)).height)
        let mH = message == nil ? 0 : ceil(msgL.sizeThatFits(CGSize(width: inner, height: .greatestFiniteMagnitude)).height)
        let head = tH + (message == nil ? 0 : 8 + mH)
        let height = pad + head + 24 + CGFloat(buttons.count) * btnH + CGFloat(max(0, buttons.count - 1)) * gap + pad + (bottom ? safeBottom + 20 : 0)
        panel = ABAIGlass.view(radius: bottom ? 24 : 28, interactive: false, dark: dark)
        panel.frame = bottom
            ? CGRect(x: (frame.width - width) / 2, y: frame.height - height, width: width, height: height + 40)
            : CGRect(x: (frame.width - width) / 2, y: (frame.height - height) / 2, width: width, height: height)
        super.init(frame: frame)
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
        dim.frame = bounds
        dim.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        dim.backgroundColor = UIColor(white: 0, alpha: dark ? 0.45 : 0.3)
        addSubview(dim)
        titleL.frame = CGRect(x: pad, y: pad, width: inner, height: tH)
        panel.contentView.addSubview(titleL)
        if message != nil { msgL.frame = CGRect(x: pad, y: pad + tH + 8, width: inner, height: mH); panel.contentView.addSubview(msgL) }
        if bottom {
            /* 右上角關閉 */
            let x = UIButton(type: .system)
            x.setImage(UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 15, weight: .regular)), for: .normal)
            x.tintColor = UIColor(white: 1, alpha: 0.4)
            x.frame = CGRect(x: width - pad - 30, y: pad - 6, width: 36, height: 36)
            x.addAction(UIAction { [weak self] _ in self?.dismiss("") }, for: .touchUpInside)
            panel.contentView.addSubview(x)
            titleL.frame.size.width = inner - 40
        }
        var y = pad + head + 24
        for spec in buttons {
            let id = spec["id"] as? String ?? ""
            let primary = (spec["role"] as? String) == "primary"
            let b = UIButton(type: .system)
            b.frame = CGRect(x: pad, y: y, width: inner, height: btnH)
            b.setTitle(spec["title"] as? String, for: .normal)
            b.titleLabel?.font = .systemFont(ofSize: 15, weight: primary ? .bold : .semibold)
            /* 按鈕前面的圖示：SF Symbol，或網頁畫好的圖（data URL，例如 Google 的四色標誌，照原色畫） */
            var icon: UIImage?
            /* iconSize：圖示的視覺大小（pt）。每個圖形本身的比例不同（蘋果標誌細長、信封扁），各自給一個值，看起來才一樣大 */
            let isz = CGFloat((spec["iconSize"] as? NSNumber)?.doubleValue ?? 18)
            if let sym = spec["symbol"] as? String { icon = ABAIGlass.uniform(ABAIGlass.image(sym, pointSize: 17, weight: .medium), box: isz) }
            if let du = spec["image"] as? String, let comma = du.firstIndex(of: ","), let data = Data(base64Encoded: String(du[du.index(after: comma)...])),
               let img = UIImage(data: data) {
                icon = UIGraphicsImageRenderer(size: CGSize(width: isz, height: isz)).image { _ in img.draw(in: CGRect(x: 0, y: 0, width: isz, height: isz)) }.withRenderingMode(.alwaysOriginal)
            }
            if let ic = icon {
                b.setImage(ic, for: .normal)
                b.tintColor = primary ? .black : .white
                b.imageEdgeInsets = UIEdgeInsets(top: 0, left: -5, bottom: 0, right: 5)
                b.titleEdgeInsets = UIEdgeInsets(top: 0, left: 5, bottom: 0, right: -5)
            }
            if primary {
                b.backgroundColor = .white
                b.setTitleColor(.black, for: .normal)
                b.layer.cornerRadius = btnR
                b.layer.cornerCurve = .continuous
                panel.contentView.addSubview(b)
            } else {
                /* 其他按鈕：一條玻璃膠囊（跟 App 裡其他原生按鈕同一種材質） */
                let g = ABAIGlass.view(radius: btnR, interactive: true, dark: false)
                g.frame = b.frame
                b.frame = g.bounds
                b.setTitleColor(UIColor(white: 1, alpha: 0.85), for: .normal)
                g.contentView.addSubview(b)
                panel.contentView.addSubview(g)
            }
            b.addAction(UIAction { [weak self] _ in
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                self?.dismiss(id)
            }, for: .touchUpInside)
            y += btnH + gap
        }
        addSubview(panel)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        if bottom, let t = touches.first, !panel.frame.contains(t.location(in: self)) { dismiss("") }
    }

    func present() {
        dim.alpha = 0
        if bottom {
            panel.transform = CGAffineTransform(translationX: 0, y: panel.frame.height)
            UIView.animate(withDuration: 0.45, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: [.allowUserInteraction]) {
                self.dim.alpha = 1
                self.panel.transform = .identity
            }
            return
        }
        panel.alpha = 0
        panel.transform = CGAffineTransform(scaleX: 0.92, y: 0.92)
        UIView.animate(withDuration: 0.38, delay: 0, usingSpringWithDamping: 0.86, initialSpringVelocity: 0, options: [.allowUserInteraction]) {
            self.dim.alpha = 1
            self.panel.alpha = 1
            self.panel.transform = .identity
        }
    }

    /// id：按了哪一顆（nil＝被網頁那邊收掉）
    func dismiss(_ id: String?) {
        if picked { return }
        picked = true
        isUserInteractionEnabled = false
        onPick?(id)
        UIView.animate(withDuration: bottom ? 0.26 : 0.18, delay: 0, options: [.curveEaseIn], animations: {
            self.dim.alpha = 0
            if self.bottom { self.panel.transform = CGAffineTransform(translationX: 0, y: self.panel.frame.height) }
            else { self.panel.alpha = 0; self.panel.transform = CGAffineTransform(scaleX: 0.95, y: 0.95) }
        }, completion: { _ in self.removeFromSuperview() })
    }
}

/// 設定這類的面板：深色玻璃、標題列（返回／關閉）、下面是一列一列的選項或一段可以捲動的文字
final class ABAISheet: UIView {
    var onEvent: ((String) -> Void)?
    var onGone: (() -> Void)?
    private let panel: UIVisualEffectView
    private var body = UIView()
    private let width: CGFloat
    private var closing = false

    init(frame: CGRect, content: [String: Any]) {
        width = min(384, frame.width - 48)
        panel = ABAIGlass.view(radius: 24, interactive: false, dark: true)
        super.init(frame: frame)
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
        backgroundColor = UIColor(white: 0, alpha: 0.35)
        addSubview(panel)
        build(content)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        if let t = touches.first, !panel.frame.contains(t.location(in: self)) { onEvent?("__close") }
    }

    private func iconButton(_ symbol: String, _ id: String) -> UIButton {
        let b = UIButton(type: .system)
        b.setImage(UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 15, weight: .regular)), for: .normal)
        b.tintColor = UIColor(white: 1, alpha: 0.7)
        b.addAction(UIAction { [weak self] _ in self?.onEvent?(id) }, for: .touchUpInside)
        return b
    }

    /// 依內容排好面板（第一次、或換頁）
    private func build(_ c: [String: Any]) {
        let pad: CGFloat = 20, inner = width - pad * 2
        let v = UIView()
        var y: CGFloat = pad
        /* 標題列 */
        let back = (c["back"] as? Bool) ?? false
        let title = UILabel()
        title.text = c["title"] as? String
        title.font = .systemFont(ofSize: 14, weight: .medium)
        title.textColor = UIColor(white: 1, alpha: 0.9)
        let tx: CGFloat = back ? pad + 26 : pad + 8
        title.frame = CGRect(x: tx, y: y, width: inner - 60, height: 36)
        v.addSubview(title)
        if back { let b = iconButton("chevron.left", "__back"); b.frame = CGRect(x: pad - 6, y: y, width: 32, height: 36); v.addSubview(b) }
        let x = iconButton("xmark", "__close"); x.frame = CGRect(x: width - pad - 36, y: y, width: 36, height: 36); v.addSubview(x)
        y += 36 + 16
        let maxH = bounds.height * 0.72
        if let rows = c["rows"] as? [Any] {
            for case let r as [String: Any] in rows {
                let id = r["id"] as? String ?? ""
                let checked = (r["checked"] as? Bool) ?? false
                let b = UIButton(type: .custom)
                b.frame = CGRect(x: pad, y: y, width: inner, height: 48)
                b.backgroundColor = UIColor(white: 1, alpha: 0.06)
                b.layer.cornerRadius = 12
                b.layer.cornerCurve = .continuous
                b.layer.borderWidth = 0.5
                b.layer.borderColor = UIColor(white: 1, alpha: checked ? 0.9 : 0.1).cgColor
                /* 有圖示的列（問題反饋的信箱、IG）：左邊一顆小圓底圖示 */
                var lx: CGFloat = 16
                if let sym = r["symbol"] as? String {
                    let dot = UIView(frame: CGRect(x: 10, y: 8, width: 32, height: 32))
                    dot.backgroundColor = UIColor(white: 1, alpha: 0.08)
                    dot.layer.cornerRadius = 16
                    dot.isUserInteractionEnabled = false
                    let ic = UIImageView(image: ABAIGlass.uniform(ABAIGlass.image(sym, pointSize: 15, weight: .regular), box: 16))
                    ic.tintColor = .white
                    ic.contentMode = .center
                    ic.frame = dot.bounds
                    dot.addSubview(ic)
                    b.addSubview(dot)
                    lx = 52
                }
                let l = UILabel(frame: CGRect(x: lx, y: 0, width: inner - lx - 36, height: 48))
                l.text = r["title"] as? String
                l.adjustsFontSizeToFitWidth = true
                l.minimumScaleFactor = 0.75
                l.font = .systemFont(ofSize: 13, weight: .regular)
                l.textColor = .white
                b.addSubview(l)
                if checked {
                    let ck = UIImageView(image: UIImage(systemName: "checkmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 14, weight: .medium)))
                    ck.tintColor = .white
                    ck.frame = CGRect(x: inner - 34, y: 14, width: 20, height: 20)
                    ck.contentMode = .center
                    b.addSubview(ck)
                }
                b.addAction(UIAction { [weak b] _ in
                    UIView.animate(withDuration: 0.08, animations: { b?.alpha = 0.6 }) { _ in UIView.animate(withDuration: 0.15) { b?.alpha = 1 } }
                }, for: .touchDown)
                b.addAction(UIAction { [weak self] _ in self?.onEvent?(id) }, for: .touchUpInside)
                v.addSubview(b)
                y += 48 + 8
            }
            /* 列表下面的一行小字（例如「已複製」） */
            if let foot = c["foot"] as? String, !foot.isEmpty {
                let f = UILabel(frame: CGRect(x: pad, y: y, width: inner, height: 18))
                f.text = foot
                f.font = .systemFont(ofSize: 11, weight: .regular)
                f.textColor = UIColor(white: 1, alpha: 0.45)
                f.textAlignment = .center
                v.addSubview(f)
                y += 18 + 8
            }
            y += pad - 8
        } else if let secs = c["sections"] as? [Any] {
            /* 一段長文字（條款、隱私權）：放在可以捲動的區塊裡 */
            let text = NSMutableAttributedString()
            let para = NSMutableParagraphStyle(); para.lineSpacing = 5; para.paragraphSpacing = 10
            let headStyle = NSMutableParagraphStyle(); headStyle.paragraphSpacing = 4
            if let intro = c["intro"] as? String, !intro.isEmpty {
                text.append(NSAttributedString(string: intro + "\n", attributes: [.font: UIFont.systemFont(ofSize: 12), .foregroundColor: UIColor(white: 1, alpha: 0.75), .paragraphStyle: para]))
            }
            if let note = c["note"] as? String, !note.isEmpty {
                text.append(NSAttributedString(string: note + "\n", attributes: [.font: UIFont.systemFont(ofSize: 10), .foregroundColor: UIColor(white: 1, alpha: 0.35), .paragraphStyle: para]))
            }
            for case let sec as [String: Any] in secs {
                if let h = sec["head"] as? String { text.append(NSAttributedString(string: h + "\n", attributes: [.font: UIFont.systemFont(ofSize: 12, weight: .bold), .foregroundColor: UIColor(white: 1, alpha: 0.85), .paragraphStyle: headStyle])) }
                text.append(NSAttributedString(string: (sec["body"] as? String ?? "") + "\n", attributes: [.font: UIFont.systemFont(ofSize: 12), .foregroundColor: UIColor(white: 1, alpha: 0.7), .paragraphStyle: para]))
            }
            let tv = UITextView()
            tv.attributedText = text
            tv.isEditable = false
            tv.backgroundColor = .clear
            tv.textContainerInset = .zero
            tv.textContainer.lineFragmentPadding = 0
            tv.showsVerticalScrollIndicator = false
            let need = ceil(tv.sizeThatFits(CGSize(width: inner - 8, height: .greatestFiniteMagnitude)).height)
            let h = min(need, max(120, maxH - y - pad))
            tv.frame = CGRect(x: pad + 8, y: y, width: inner - 8, height: h)
            v.addSubview(tv)
            y += h + pad
        }
        let height = min(y, maxH)
        body.removeFromSuperview()
        body = v
        v.frame = CGRect(x: 0, y: 0, width: width, height: height)
        panel.contentView.addSubview(v)
        panel.bounds = CGRect(x: 0, y: 0, width: width, height: height)
        panel.center = CGPoint(x: bounds.midX, y: bounds.midY)
    }

    /// 換頁：舊的內容淡出、面板改成新的高度、新的內容淡入
    func update(_ c: [String: Any]) {
        let old = body
        UIView.animate(withDuration: 0.12, animations: { old.alpha = 0 }) { _ in
            self.build(c)
            self.body.alpha = 0
            UIView.animate(withDuration: 0.18) { self.body.alpha = 1 }
        }
    }

    func present() {
        alpha = 0
        panel.transform = CGAffineTransform(scaleX: 0.6, y: 0.6)
        UIView.animate(withDuration: 0.42, delay: 0, usingSpringWithDamping: 0.82, initialSpringVelocity: 0.2, options: [.allowUserInteraction]) {
            self.alpha = 1
            self.panel.transform = .identity
        }
    }

    func dismiss() {
        if closing { return }
        closing = true
        isUserInteractionEnabled = false
        UIView.animate(withDuration: 0.2, delay: 0, options: [.curveEaseIn], animations: {
            self.alpha = 0
            self.panel.transform = CGAffineTransform(scaleX: 0.7, y: 0.7)
        }, completion: { _ in self.removeFromSuperview(); self.onGone?() })
    }
}

// Same 650ms travel and continuous envelope as FrameEcho cleanup success.
private struct ABAIPlanImpact {
    let engine: CHHapticEngine
    let player: any CHHapticPatternPlayer
    init?() {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return nil }
        do {
            let engine = try CHHapticEngine()
            engine.playsHapticsOnly = true
            engine.isAutoShutdownEnabled = true
            let event = CHHapticEvent(eventType: .hapticContinuous, parameters: [
                .init(parameterID: .hapticIntensity, value: 0.67),
                .init(parameterID: .hapticSharpness, value: 0.18)
            ], relativeTime: 0, duration: 0.65)
            let points = (0...32).map { step in
                let t = Double(step) / 32
                let edge = min(1, min(t, 1 - t) / 0.26)
                return CHHapticParameterCurve.ControlPoint(relativeTime: t * 0.65,
                    value: Float(0.82 * (0.5 - 0.5 * cos(.pi * edge))))
            }
            let gain = CHHapticParameterCurve(parameterID: .hapticIntensityControl, controlPoints: points, relativeTime: 0)
            let pattern = try CHHapticPattern(events: [event], parameterCurves: [gain])
            try engine.start()
            self.engine = engine
            player = try engine.makePlayer(with: pattern)
        } catch { return nil }
    }
    func start() -> Bool {
        do { try player.start(atTime: CHHapticTimeImmediate); return true }
        catch { return false }
    }
    func stop() {
        try? player.stop(atTime: CHHapticTimeImmediate)
        engine.stop(completionHandler: nil)
    }
}

@available(iOS 17.0, *)
private struct ABAIPlanOriginalRefraction: View {
    let snapshot: UIImage
    let started: ContinuousClock.Instant

    var body: some View {
        GeometryReader { geo in
            TimelineView(.animation) { _ in
                let elapsed = started.duration(to: .now).components
                let age = Double(elapsed.seconds) + Double(elapsed.attoseconds) / 1e18
                let phase = min(1, max(0, age / 0.65))
                Image(uiImage: snapshot)
                    .resizable()
                    .frame(width: geo.size.width, height: geo.size.height)
                    .layerEffect(ShaderLibrary.cleanupRipple(.boundingRect,
                        .float2(Float(geo.size.width * 0.5), Float(geo.size.height * 0.5)),
                        .float(Float(age)), .float(Float(1 - pow(1 - phase, 1.31)))),
                        maxSampleOffset: CGSize(width: 60, height: 60))
            }
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

/// 動畫頁欄位上方那一排：播放／暫停、從頭播、循環間隔。
/// 底是系統玻璃；按鈕與滑桿照 App 原本的外觀（12/30 使用者：不要換成系統的樣子）：方角外框按鈕、細線＋白點滑桿，尺寸顏色跟網頁那份一樣。
final class ABAICrosspageMotionBar: UIView {
    var onTap: ((String) -> Void)?
    var onSlide: ((Double, Bool) -> Void)?
    private let glass = ABAIGlass.view(radius: 28, interactive: false, dark: true, darkAlpha: 0.6)
    private let play = ABAIPressButton(type: .custom), replay = ABAIPressButton(type: .custom)
    private let name = UILabel(), value = UILabel(), slider = ABAILoopSlider()
    private var unit = 1.0, digits = 1, step = 1.0, playing: Bool?

    override init(frame: CGRect) {
        super.init(frame: frame)
        overrideUserInterfaceStyle = .dark
        accessibilityIdentifier = "crosspage-motion-bar"
        addSubview(glass)
        for (b, id, label) in [(play, "motion:play", "播放"), (replay, "motion:replay", "從頭播")] {
            b.layer.cornerRadius = 8; b.layer.cornerCurve = .continuous; b.layer.borderWidth = 1
            b.adjustsImageWhenHighlighted = false
            b.accessibilityLabel = label
            b.accessibilityIdentifier = "crosspage-" + id
            b.addAction(UIAction { [weak self] _ in self?.onTap?(id) }, for: .touchUpInside)
            glass.contentView.addSubview(b)
        }
        replay.setImage(UIImage(named: "CrosspageMotion-replay")?.withRenderingMode(.alwaysTemplate), for: .normal)
        replay.tintColor = UIColor(white: 1, alpha: 0.7); replay.layer.borderColor = UIColor(white: 1, alpha: 0.15).cgColor
        name.textColor = UIColor(red: 0x88 / 255, green: 0x88 / 255, blue: 0x88 / 255, alpha: 1)
        value.textColor = .white; value.textAlignment = .right
        slider.accessibilityIdentifier = "crosspage-motion-hold"
        slider.addAction(UIAction { [weak self] _ in self?.slid(false) }, for: .valueChanged)
        slider.addAction(UIAction { [weak self] _ in self?.slid(true) }, for: .editingDidEnd)
        for v in [name, value, slider] as [UIView] { glass.contentView.addSubview(v) }
    }
    required init?(coder: NSCoder) { nil }

    private var stepped: Double { (slider.value / step).rounded() * step }
    private func show(_ v: Double) { value.attributedText = NSAttributedString(string: String(format: "%.\(digits)fS", v * unit), attributes: [.font: UIFont.monospacedDigitSystemFont(ofSize: 10, weight: .bold), .kern: 1.0]) }
    private func slid(_ done: Bool) { let v = stepped; show(v); onSlide?(v, done) }

    func update(_ o: [String: Any]) {
        func n(_ k: String, _ d: Double) -> Double { (o[k] as? NSNumber)?.doubleValue ?? d }
        unit = n("unit", 1); step = max(0.0001, n("step", 1))
        name.attributedText = NSAttributedString(string: o["label"] as? String ?? "", attributes: [.font: UIFont.systemFont(ofSize: 10, weight: .bold), .kern: 1.0])
        slider.accessibilityLabel = name.text
        let on = (o["playing"] as? Bool) ?? false
        if playing != on {
            play.setImage(UIImage(named: on ? "CrosspageMotion-pause" : "CrosspageMotion-play")?.withRenderingMode(.alwaysTemplate), for: .normal)
            play.backgroundColor = on ? .clear : .white; play.tintColor = on ? .white : .black; play.layer.borderColor = UIColor.white.cgColor
            play.accessibilityLabel = on ? "暫停" : "播放"
            playing = on
        }
        let enabled = !((o["disabled"] as? Bool) ?? false)
        slider.isEnabled = enabled; for v in [name, value, slider] as [UIView] { v.alpha = enabled ? 1 : 0.45 }
        slider.minimumValue = n("min", 0); slider.maximumValue = max(n("min", 0) + 0.001, n("max", 1))
        // 手指正在拖的時候以手指為準，網頁晚一步送回來的舊值不能蓋掉
        if !slider.isTracking { let v = n("value", 0); if abs(slider.value - v) > 0.0001 { slider.value = v }; show(v) }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        glass.frame = bounds
        let h = bounds.height
        play.frame = CGRect(x: 16, y: (h - 36) / 2, width: 44, height: 36)
        replay.frame = CGRect(x: 68, y: (h - 36) / 2, width: 44, height: 36)
        let x: CGFloat = 120, w = max(40, bounds.width - x - 16), top = (h - 39) / 2
        name.frame = CGRect(x: x, y: top, width: w * 0.6, height: 15)
        value.frame = CGRect(x: x + w * 0.6, y: top, width: w * 0.4 + 1, height: 15)   // 字距讓最後一個字右邊多 1 點
        slider.bounds = CGRect(x: 0, y: 0, width: w, height: 44)
        slider.center = CGPoint(x: x + w / 2, y: top + 31)
    }
}

/// 按下去縮到 0.9，看起來 36 高、按得到 44
final class ABAIPressButton: UIButton {
    override var isHighlighted: Bool { didSet {
        guard isHighlighted != oldValue else { return }
        UIView.animate(withDuration: 0.15, delay: 0, options: [.allowUserInteraction, .beginFromCurrentState]) { self.transform = self.isHighlighted ? CGAffineTransform(scaleX: 0.9, y: 0.9) : .identity }
    } }
    override func point(inside p: CGPoint, with e: UIEvent?) -> Bool { bounds.insetBy(dx: -4, dy: -4).contains(p) }
}
/// 欄位右上角叉叉的底：深灰圓＋上下較亮的細邊
final class ABAICircleRim: UIView {
    private let face = CALayer()
    var pressed = false { didSet { face.opacity = pressed ? 0.8 : 1 } }
    override init(frame: CGRect) {
        super.init(frame: frame); isUserInteractionEnabled = false; backgroundColor = .clear
        face.contents = Self.picture; face.contentsScale = 3; layer.addSublayer(face)
    }
    required init?(coder: NSCoder) { nil }
    override func layoutSubviews() { super.layoutSubviews(); CATransaction.begin(); CATransaction.setDisableActions(true); face.frame = bounds; CATransaction.commit() }
    /// 使用者給的參考圖逐點量出來的：底 #1A1A1A，亮邊只在上下（正上方最亮 95、45 度約一半、左右沒有），往內 8 點慢慢收掉
    private static let picture: CGImage? = {
        let n = 132, c = 65.5, steps: [(Double, Double)] = [(0, 69), (0.33, 69), (0.67, 31), (1, 31), (1.33, 14), (1.67, 9), (2, 9), (3, 6), (4, 3.5), (6, 1), (8, 0)]
        var px = [UInt8](repeating: 0, count: n * n * 4)
        for y in 0..<n { for x in 0..<n {
            let dx = Double(x) - c, dy = Double(y) - c, r = (dx * dx + dy * dy).squareRoot(), d = max(0, (66 - r) / 3 - 0.17), a = min(1, max(0, 66 - r))
            guard a > 0 else { continue }
            var light = 0.0; for k in 1..<steps.count where d <= steps[k].0 { let p = steps[k - 1], q = steps[k]; light = p.1 + (q.1 - p.1) * (d - p.0) / (q.0 - p.0); break }
            let v = UInt8(((26 + light * pow(abs(dy) / max(1, r), 2.4)) * a).rounded()), o = (y * n + x) * 4
            px[o] = v; px[o + 1] = v; px[o + 2] = v; px[o + 3] = UInt8((a * 255).rounded())
        } }
        return CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage()
    }()
    /// 叉叉：整個 16.7 點寬、線粗 2.1、圓頭（同一張參考圖）
    static let cross: UIImage = UIGraphicsImageRenderer(size: CGSize(width: 18, height: 18)).image { _ in
        let p = UIBezierPath(), e = 7.28; for s in [1.0, -1.0] { p.move(to: CGPoint(x: 9 - e, y: 9 - e * s)); p.addLine(to: CGPoint(x: 9 + e, y: 9 + e * s)) }
        p.lineWidth = 2.1; p.lineCapStyle = .round; UIColor.white.setStroke(); p.stroke()
    }.withRenderingMode(.alwaysOriginal)
}

/// 一行字的玻璃膠囊（NativeGlassPlugin.tip）。玻璃用「效果從無到有」出現，這是系統玻璃正規的淡入方式（直接改透明度玻璃會先變成一塊灰）
final class ABAITip: UIView {
    private let glass: UIVisualEffectView, label = UILabel(), effect: UIVisualEffect?
    init(_ text: String, limit: CGFloat) {
        glass = ABAIGlass.view(radius: 17, interactive: false, dark: true); effect = glass.effect
        super.init(frame: .zero)
        label.text = text; label.font = .systemFont(ofSize: 13, weight: .semibold); label.textColor = .white; label.textAlignment = .center
        label.numberOfLines = 1; label.adjustsFontSizeToFitWidth = true; label.minimumScaleFactor = 0.8
        let w = min(limit, ceil(label.intrinsicContentSize.width) + 32)
        bounds = CGRect(x: 0, y: 0, width: w, height: 34); glass.frame = bounds; label.frame = bounds.insetBy(dx: 16, dy: 0)
        addSubview(glass); glass.contentView.addSubview(label); isUserInteractionEnabled = false
    }
    required init?(coder: NSCoder) { nil }
    var text: String { label.text ?? "" }
    /// 整句放得下、沒有縮小也沒有變成「…」
    var fits: Bool { label.intrinsicContentSize.width <= label.bounds.width + 0.5 }
    func enter(quick: Bool) {
        if quick { return }
        glass.effect = nil; label.alpha = 0
        UIView.animate(withDuration: 0.22, delay: 0, options: .curveEaseOut) { self.glass.effect = self.effect; self.label.alpha = 1 }
    }
    func leave() {
        UIView.animate(withDuration: 0.25, delay: 0, options: [.curveEaseIn, .beginFromCurrentState]) { self.glass.effect = nil; self.label.alpha = 0 } completion: { _ in self.removeFromSuperview() }
    }
}
