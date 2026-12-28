//
//  ABAIPhotoZoom.swift
//  編輯頁照片縮放的手感（跟 iPhone「照片」同一種）。公式跟 utils/photoZoom.ts 一模一樣，
//  tests/native-parity/zoom 用同一串手指逐格比對。規則說明看那一份。
//
import Foundation
import CoreGraphics

final class ABAIPhotoZoom {
    struct Cam: Equatable { var k: Double, tx: Double, ty: Double }
    struct Box: Equatable { var w: Double, h: Double, pw: Double, ph: Double, ox: Double, oy: Double }
    struct Pt { var x: Double, y: Double }
    enum Mode: String { case idle, pinch, wait, pan, settle, fling }
    static let omega = 18.0, decel = 2.002, slop = 6.0, tapK = 2.5
    private static let low = 0.35, high = 0.25, soft = 0.35

    var cam = Cam(k: 1, tx: 0, ty: 0)
    var box = Box(w: 1, h: 1, pw: 1, ph: 1, ox: 0, oy: 0)
    var max = 5.0
    private(set) var mode = Mode.idle
    private var pin = (d0: 1.0, k0: 1.0, px: 0.0, py: 0.0)
    private var mid = Pt(x: 0, y: 0)
    private var pan = (x: 0.0, y: 0.0, tx: 0.0, ty: 0.0)
    private var trail: [(t: Double, x: Double, y: Double)] = []
    private var from = Cam(k: 1, tx: 0, ty: 0), to = Cam(k: 1, tx: 0, ty: 0)
    private var at = 0.0, vx = 0.0, vy = 0.0
    private var n = 0, down = 0.0, downAt = Pt(x: 0, y: 0), clean = false
    private var lastTap = -9.0, lastTapAt = Pt(x: 0, y: 0)

    var busy: Bool { mode == .pinch || mode == .pan || mode == .settle || mode == .fling }
    var held: Bool { mode == .pinch || mode == .pan || mode == .wait }

    static func rubber(_ raw: Double, _ max: Double) -> Double { raw < 1 ? 1 - (1 - raw) * low : raw > max ? max + (raw - max) * high : raw }
    static func unrubber(_ k: Double, _ max: Double) -> Double { k < 1 ? 1 - (1 - k) / low : k > max ? max + (k - max) / high : k }
    static func range(_ k: Double, _ stage: Double, _ photo: Double, _ off: Double) -> (Double, Double) {
        let free = (stage - photo * k) / 2
        if free >= 0 { let c = Swift.max(-free, Swift.min(free, off)); return (c - k * off, c - k * off) }
        return (free - k * off, -free - k * off)
    }
    private static func clamp(_ v: Double, _ r: (Double, Double)) -> Double { v < r.0 ? r.0 : v > r.1 ? r.1 : v }
    private static func edge(_ v: Double, _ r: (Double, Double)) -> Double { v < r.0 ? r.0 + (v - r.0) * soft : v > r.1 ? r.1 + (v - r.1) * soft : v }
    private static func unedge(_ v: Double, _ r: (Double, Double)) -> Double { v < r.0 ? r.0 + (v - r.0) / soft : v > r.1 ? r.1 + (v - r.1) / soft : v }
    private func rx(_ k: Double) -> (Double, Double) { Self.range(k, box.w, box.pw, box.ox) }
    private func ry(_ k: Double) -> (Double, Double) { Self.range(k, box.h, box.ph, box.oy) }

    func legal(_ c: Cam, _ p: Pt) -> Cam {
        let k = Swift.max(1, Swift.min(max, c.k))
        return Cam(k: k, tx: Self.clamp(p.x - (p.x - c.tx) / c.k * k, rx(k)), ty: Self.clamp(p.y - (p.y - c.ty) / c.k * k, ry(k)))
    }
    func set(_ c: Cam) { cam = c; mode = .idle }
    func go(_ t: Cam) {
        let a = cam; vx = 0; vy = 0
        if abs(a.k - t.k) < 0.0005 && abs(a.tx - t.tx) < 0.1 && abs(a.ty - t.ty) < 0.1 { cam = t; mode = .idle; return }
        from = a; to = t; at = 0; mode = .settle
    }
    func fingers(_ p: [Pt], _ t: Double) {
        let was = n; n = p.count
        if p.count >= 2 {
            clean = false; if mode == .pinch && was >= 2 && p.count > was { return }
            let c = cam, mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2
            pin = (Swift.max(1, hypot(p[0].x - p[1].x, p[0].y - p[1].y)), Self.unrubber(c.k, max), (mx - c.tx) / c.k, (my - c.ty) / c.k)
            mid = Pt(x: mx, y: my); mode = .pinch; return
        }
        if p.count == 1 {
            if was == 0 { down = t; downAt = p[0]; clean = mode == .idle }
            if mode == .pinch { if cam.k > 1.001 { grab(p[0], t, true) } else { go(legal(cam, mid)) }; return }
            if mode != .settle && cam.k > 1.001 { grab(p[0], t, false) }
            return
        }
        if mode == .pinch { go(legal(cam, mid)); return }
        if mode == .pan {
            let l = trail[trail.count - 1], f = trail.first { t - $0.t <= 0.1 } ?? l, dt = l.t - f.t
            let still = t - l.t > 0.06 || dt < 0.004
            vx = still ? 0 : (l.x - f.x) / dt; vy = still ? 0 : (l.y - f.y) / dt; mode = .fling; return
        }
        if mode == .wait { mode = .idle }
        if was == 1 && clean && t - down < 0.28 && mode == .idle {
            let d = downAt, q = lastTapAt
            if t - lastTap < 0.35 && hypot(d.x - q.x, d.y - q.y) < 40 { lastTap = -9; doubleTap(d) } else { lastTap = t; lastTapAt = d }
        }
    }
    private func doubleTap(_ p: Pt) {
        if cam.k > 1.05 { go(Cam(k: 1, tx: 0, ty: 0)); return }
        let c = cam, k = Swift.min(max, Self.tapK)
        go(legal(Cam(k: k, tx: p.x - (p.x - c.tx) / c.k * k, ty: p.y - (p.y - c.ty) / c.k * k), p))
    }
    private func grab(_ p: Pt, _ t: Double, _ now: Bool) {
        pan = (p.x, p.y, Self.unedge(cam.tx, rx(cam.k)), Self.unedge(cam.ty, ry(cam.k)))
        trail = [(t, p.x, p.y)]; mode = now ? .pan : .wait
    }
    func move(_ p: [Pt], _ t: Double) {
        if clean, let a = p.first, hypot(a.x - downAt.x, a.y - downAt.y) > Self.slop { clean = false }
        if mode == .pinch && p.count >= 2 {
            let k = Self.rubber(pin.k0 * Swift.max(1, hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / pin.d0, max)
            let mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2; mid = Pt(x: mx, y: my)
            cam = Cam(k: k, tx: mx - pin.px * k, ty: my - pin.py * k); return
        }
        guard let a = p.first else { return }
        if mode == .wait {
            if hypot(a.x - pan.x, a.y - pan.y) <= Self.slop { return }
            pan.x = a.x; pan.y = a.y; mode = .pan; trail = []
        }
        if mode == .pan {
            trail.append((t, a.x, a.y)); if trail.count > 24 { trail.removeFirst() }
            cam = Cam(k: cam.k, tx: Self.edge(pan.tx + a.x - pan.x, rx(cam.k)), ty: Self.edge(pan.ty + a.y - pan.y, ry(cam.k)))
        }
    }
    func step(_ dt: Double) -> Bool {
        if mode == .settle {
            at += dt; let w = Self.omega * at, left = (1 + w) * exp(-w), a = from, b = to
            if left < 0.0004 { cam = b; mode = .idle; return false }
            cam = Cam(k: b.k + (a.k - b.k) * left, tx: b.tx + (a.tx - b.tx) * left, ty: b.ty + (a.ty - b.ty) * left); return true
        }
        if mode == .fling {
            let x = Self.axis(cam.tx, vx, rx(cam.k), dt), y = Self.axis(cam.ty, vy, ry(cam.k), dt)
            cam = Cam(k: cam.k, tx: x.0, ty: y.0); vx = x.1; vy = y.1
            if x.2 && y.2 { mode = .idle; return false }
            return true
        }
        return false
    }
    private static func axis(_ x: Double, _ v: Double, _ r: (Double, Double), _ dt: Double) -> (Double, Double, Bool) {
        let b = clamp(x, r), d = x - b
        if d == 0 && r.0 != r.1 {
            let e = exp(-decel * dt), nx = x + v / decel * (1 - e), nv = v * e
            return abs(nv) < 8 ? (clamp(nx, r), 0, true) : (nx, nv, false)
        }
        if r.0 == r.1 && d == 0 { return (b, 0, true) }
        let e = exp(-omega * dt), q = v + omega * d, nd = (d + q * dt) * e, nv = (v - omega * q * dt) * e
        if nd * d <= 0 || abs(nd) < 0.1 && abs(nv) < 8 { return (b, 0, true) }
        return (b + nd, nv, false)
    }
}
