// Append to the extracted coveredTransform in an enum named Projection.
let viewport = CGRect(x: 0, y: 0, width: 390, height: 448)
var count = 0
for k in [1.0, 1.15, 1.5, 2, 3, 4] {
    for next in [1.0, 1.05, 1.5, 2.5, 3, 4] {
        for pan in [-1.0, 0, 1] {
            let a = CGRect(x: 195 - 166*k, y: 224 - 208*k, width: 332*k, height: 416*k)
            let b = CGRect(x: 195 - 166*next + 80*(next-1)*pan, y: 224 - 208*next - 120*(next-1)*pan, width: 332*next, height: 416*next)
            let (s,x,y) = Projection.coveredTransform(from:a,to:b,viewport:viewport)
            let src = a.intersection(viewport), dst = b.intersection(viewport)
            let crop = CGRect(x:src.minX*s+x, y:src.minY*s+y,width:src.width*s,height:src.height*s)
            precondition(crop.insetBy(dx:-1e-6,dy:-1e-6).contains(dst))
            if viewport.contains(a) || a == b { precondition(abs(s-next/k)<1e-6) }
            count += 1
        }
    }
}
print(count,"viewport cases")

let scene = CGRect(x: 15, y: 44, width: 360, height: 360)
let tile = CGRect(x: 50, y: 60, width: 170, height: 200)
precondition(Projection.overscanBounds(canvas: scene, scene: scene, margin: 28) == scene)
precondition(Projection.overscanBounds(canvas: tile, scene: scene, margin: 28)
             == CGRect(x: 22, y: 44, width: 226, height: 244))
precondition(Projection.overscanBounds(canvas: scene.insetBy(dx:-30,dy:-30), scene:scene, margin:28) == scene)
precondition(Projection.overscanBounds(canvas:tile.offsetBy(dx:500,dy:0),scene:scene,margin:28).isNull)
print("4 overscan cases")

for offset in [-400,-28,0,45,250,370] {
    let box = CGRect(x:offset, y:offset, width:160, height:160)
    let strips = Projection.outerStrips(box, outside:scene)
    let overlap = box.intersection(scene)
    var area = overlap.isEmpty ? 0 : overlap.width * overlap.height
    for (i, strip) in strips.enumerated() {
        precondition(box.contains(strip) && strip.intersection(scene).isEmpty)
        precondition(strips.prefix(i).allSatisfy { $0.intersection(strip).isEmpty })
        area += strip.width * strip.height
    }
    precondition(abs(area - box.width * box.height) < 0.001)
}
print("6 perimeter cases")
