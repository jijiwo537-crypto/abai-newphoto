import Foundation

/// 遮罩格線與視覺追蹤的取樣規則，與向量呈現分開。
enum ABAIArtSampling {
    struct Grid: Equatable {
        let columns: Int
        let rows: Int
        let pitch: Double
        let cellHeight: Double
    }

    static func mosaic(width: Double, height: Double, density: Double) -> Grid? {
        guard width.isFinite, height.isFinite, density.isFinite, width > 0, height > 0,
              (0...8192).contains(density) else { return nil }
        let columns = max(1, Int(density.rounded()))
        let rowCount = Double(columns) * height / max(0.01, width)
        guard rowCount <= 8192 else { return nil }
        let rows = max(1, Int(rowCount.rounded()))
        return Grid(columns: columns, rows: rows, pitch: width / Double(columns), cellHeight: height / Double(rows))
    }

    struct Candidate: Equatable {
        let x: Double
        let y: Double
        let score: Double
        let sample: Double
    }

    struct Ranked: Equatable {
        let candidate: Candidate
        let confidence: Double
    }

    static func rank(_ candidates: [Candidate]) -> [Ranked]? {
        guard candidates.count <= 1_048_576,
              candidates.allSatisfy({ $0.score.isFinite && $0.sample.isFinite && $0.x.isFinite && $0.y.isFinite }) else { return nil }
        let order = candidates.indices.sorted { candidates[$0].score < candidates[$1].score }
        var confidence = [Double](repeating: 0, count: order.count)
        var i = 0
        while i < order.count {
            var end = i + 1
            while end < order.count && candidates[order[end]].score == candidates[order[i]].score { end += 1 }
            let rank = Double(i + end) / (2 * Double(order.count))
            for j in i..<end { confidence[order[j]] = rank }
            i = end
        }
        return candidates.indices.map { Ranked(candidate: candidates[$0], confidence: confidence[$0]) }
    }

    static func select(_ ranked: [Ranked], threshold: Double, limit: Int, spacing: Double) -> [Ranked]? {
        guard threshold.isFinite, (0...10000).contains(limit), (0.01...1_000_000).contains(spacing),
              ranked.allSatisfy({
                  let point = $0.candidate
                  return (0...1).contains($0.confidence) && point.sample.isFinite &&
                      abs(point.x) <= 1_000_000_000 && abs(point.y) <= 1_000_000_000
              }) else { return nil }
        let cutoff = min(1, max(0, threshold / 100))
        let prioritized = ranked.filter { $0.confidence >= cutoff }.map { node in
            (node, log(max(1e-9, node.candidate.sample)) / (0.025 + node.confidence - cutoff))
        }.sorted { $0.1 > $1.1 }
        struct Cell: Hashable { let x: Int; let y: Int }
        var grid = [Cell: [Candidate]]()
        var selected = [Ranked]()
        let squared = spacing * spacing
        for (node, _) in prioritized {
            if selected.count >= limit { break }
            let p = node.candidate
            let col = Int(floor(p.x / spacing)), row = Int(floor(p.y / spacing))
            var isNear = false
            for dy in -1...1 {
                for dx in -1...1 {
                    if grid[Cell(x: col + dx, y: row + dy)]?.contains(where: {
                        let x = $0.x - p.x, y = $0.y - p.y
                        return x * x + y * y < squared
                    }) == true { isNear = true; break }
                }
                if isNear { break }
            }
            if !isNear {
                selected.append(node)
                grid[Cell(x: col, y: row), default: []].append(p)
            }
        }
        return selected
    }
}
