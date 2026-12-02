import Foundation
let source = CGSize(width: 4032, height: 3024)
guard let portrait = ABAICameraGeometry.viewport(points: CGSize(width: 390, height: 844), displayScale: 3, source: source),
      portrait.pixels == CGSize(width: 1170, height: 2532), portrait.cropY == 1,
      abs(portrait.cropX - (1170.0 / 2532 / (4032.0 / 3024))) < 1e-12,
      let landscape = ABAICameraGeometry.viewport(points: CGSize(width: 800, height: 450), displayScale: 3, source: source),
      landscape.cropX == 1, abs(landscape.cropY - 0.75) < 1e-12,
      let limit = ABAICameraGeometry.viewport(points: CGSize(width: 10000, height: 5111), displayScale: 4, source: source),
      limit.pixels.width == 8192, limit.pixels.height == 4187,
      ABAICameraGeometry.crop(CGRect(x: 30, y: 20, width: 400, height: 300), to: CGSize(width: 500, height: 500)) ==
        CGRect(x: 80, y: 20, width: 300, height: 300),
      ABAICameraGeometry.viewport(points: .zero, displayScale: 1, source: source) == nil else { exit(1) }
print("✅ 相機預覽直式／橫式、置中裁切與實體像素上限")
