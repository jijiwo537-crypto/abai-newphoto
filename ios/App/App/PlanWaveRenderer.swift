import Foundation
import CoreGraphics

/// The same outward travel and asymmetry as FrameEcho's pressure front. Uses
/// Core Graphics so a missing snapshot or Metal drawable cannot hide the wave.
enum ABAIPlanWaveRenderer {
    static let duration: Double = 0.76
    static let travelDuration: Double = 0.65
    private static func smooth(_ x: Double) -> Double {
        let t = min(1, max(0, x))
        return t * t * (3 - 2 * t)
    }
    private static func radius(_ angle: Double, front: Double) -> Double {
        front * (1 + sin(angle * 3 + 0.7) * 0.044 + sin(angle * 5 - 0.4) * 0.019)
    }

    static func draw(_ age: Double, in bounds: CGRect, protecting glass: CGRect, on c: CGContext) {
        guard age >= 0, age < duration, bounds.width > 0, bounds.height > 0 else { return }
        let w = Double(bounds.width), h = Double(bounds.height)
        let cx = Double(bounds.midX), cy = Double(bounds.midY)
        let phase = min(1, age / travelDuration)
        let front = (hypot(w * 0.52, h * 0.46) + 42) * (1 - pow(1 - phase, 1.31))
        let attack = 0.2 + 0.8 * smooth(age / 0.065)
        let gain = attack * (1 - smooth((age - 0.59) / 0.17))
        c.saveGState()
        if !glass.isEmpty {
            let outside = CGMutablePath()
            outside.addRect(bounds)
            let hole = glass.intersection(bounds)
            if !hole.isEmpty {
                outside.addRoundedRect(in: hole, cornerWidth: hole.height / 2, cornerHeight: hole.height / 2)
            }
            c.addPath(outside)
            c.clip(using: .evenOdd)
        }
        // Layered soft crest and narrow specular peak. The wake is weaker and wider.
        let profile: [(Double, Double, Double, Double, Double, Double)] = [
            (-14, 24, 0.050, 0.60, 0.72, 0.91),
            (0, 33, 0.065, 0.65, 0.78, 0.95),
            (0, 19, 0.095, 0.69, 0.81, 0.99),
            (0, 10, 0.145, 0.63, 0.77, 1.00),
            (1, 4.5, 0.19, 0.73, 0.84, 1.00),
            (2, 1.5, 0.24, 0.91, 0.95, 1.00),
        ]
        c.setLineJoin(.round)
        for (delta, thickness, opacity, r, g, b) in profile {
            let path = CGMutablePath()
            for step in 0..<96 {
                let angle = Double(step) * 2 * .pi / 96
                let waveRadius = max(3, radius(angle, front: front) + delta)
                let point = CGPoint(x: cx + cos(angle) * waveRadius / 1.04, y: cy + sin(angle) * waveRadius / 0.92)
                if step == 0 { path.move(to: point) } else { path.addLine(to: point) }
            }
            path.closeSubpath()
            c.addPath(path)
            c.setLineWidth(thickness)
            c.setStrokeColor(red: r, green: g, blue: b, alpha: opacity * gain)
            c.strokePath()
        }
        // Ignite the four edges locally as the wave actually reaches them.
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        for side in 0..<4 {
            let horizontal = side < 2
            let span = horizontal ? w : h
            let cells = max(1, Int(ceil(span / 22)))
            let length = span / Double(cells)
            for i in 0..<cells {
                let coordinate = (Double(i) + 0.5) * length
                let x = horizontal ? Double(bounds.minX) + coordinate : (side == 2 ? Double(bounds.minX) : Double(bounds.maxX))
                let y = horizontal ? (side == 0 ? Double(bounds.minY) : Double(bounds.maxY)) : Double(bounds.minY) + coordinate
                let dx = (x - cx) * 1.04, dy = (y - cy) * 0.92
                let angle = atan2(dy, dx)
                let delta = (hypot(dx, dy) - radius(angle, front: front) + 4) / 25
                let opacity = 0.31 * exp(-delta * delta) * gain
                guard opacity >= 0.015,
                      let light = CGGradient(colorSpace: colorSpace,
                          colorComponents: [0.64, 0.79, 1, opacity, 0.64, 0.79, 1, 0],
                          locations: [0, 1], count: 2) else { continue }
                // Neighboring blooms overlap with soft tails; no lit rectangular segments.
                let start = CGPoint(x: x, y: y)
                c.drawRadialGradient(light, startCenter: start, startRadius: 0,
                    endCenter: start, endRadius: 30, options: [])
            }
        }
        c.restoreGState()
    }
}
