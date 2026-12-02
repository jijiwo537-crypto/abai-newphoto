import Foundation
let points = [
    ABAIArtSampling.Candidate(x: 1, y: 2, score: -3, sample: 0.999),
    .init(x: 4, y: 4, score: 2, sample: 0.8),
    .init(x: 5, y: 4, score: 2, sample: 0.99),
    .init(x: 60, y: 20, score: 3, sample: 0.6)
]
guard let ranked = ABAIArtSampling.rank(points), ranked.map(\.confidence) == [0.125, 0.5, 0.5, 0.875],
      let nodes = ABAIArtSampling.select(ranked, threshold: 20, limit: 3, spacing: 4),
      nodes.map(\.candidate.x) == [5, 60],
      ABAIArtSampling.select(ranked, threshold: 90, limit: 3, spacing: 4)?.isEmpty == true,
      let grid = ABAIArtSampling.mosaic(width: 181, height: 68, density: 13),
      grid.columns == 13, grid.rows == 5, abs(grid.pitch * 13 - 181) < 1e-9,
      abs(grid.cellHeight * 5 - 68) < 1e-9 else { exit(1) }
print("✅ 信心值同分、範圍、間距及完整馬賽克格線")
