import Foundation
import CoreGraphics
import ImageIO

@main struct ValidatePlanWave {
    static func main() throws {
        let width = 390, height = 844
        let bounds = CGRect(x: 0, y: 0, width: width, height: height)
        let glass = CGRect(x: 105, y: 64, width: 180, height: 56)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        var peakByEdge = [UInt8](repeating: 0, count: 4)
        var early: UInt8 = 0
        let path = CommandLine.arguments.dropFirst().first
        for frame in 1...46 {
            let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                    bytesPerRow: width * 4, space: colorSpace,
                                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            context.translateBy(x: 0, y: CGFloat(height))
            context.scaleBy(x: 1, y: -1)
            ABAIPlanWaveRenderer.draw(Double(frame) / 60, in: bounds, protecting: glass, on: context)
            let bytes = context.data!.assumingMemoryBound(to: UInt8.self)
            func a(_ x: Int, _ y: Int) -> UInt8 { bytes[(y * width + x) * 4 + 3] }
            if frame == 1 {
                for y in 380..<465 {
                    for x in 151..<239 { early = max(early, a(x,y)) }
                }
            }
            for x in 0..<width {
                peakByEdge[0] = max(peakByEdge[0], a(x,0))
                peakByEdge[1] = max(peakByEdge[1], a(x,height - 1))
            }
            for y in 0..<height {
                peakByEdge[2] = max(peakByEdge[2], a(0,y))
                peakByEdge[3] = max(peakByEdge[3], a(width - 1,y))
            }
            for y in 74..<110 {
                for x in 135..<255 { precondition(a(x,y) == 0, "Glass pixels must be untouched") }
            }
            if frame == 27, let path {
                let output = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, "public.png" as CFString, 1, nil)!
                CGImageDestinationAddImage(output, context.makeImage()!, nil)
                precondition(CGImageDestinationFinalize(output))
            }
        }
        precondition(early > 20, "No visible first frame")
        precondition(peakByEdge.allSatisfy { $0 > 64 }, "Wave did not reach four edges: \(peakByEdge)")
        print("PASS 46 actual raster frames; first-frame alpha \(early)/255; peaks at top/bottom/left/right \(peakByEdge); native glass zone remains transparent")
    }
}
