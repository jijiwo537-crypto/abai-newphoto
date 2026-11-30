import Foundation
import JavaScriptCore
import Metal

struct Fixture: Decodable {
    let name: String, kind: String
    let sw: Int, sh: Int, w: Int, h: Int
    let values: [Float]
    let input: Data, expected: Data
    let jobs: [Job]?
    struct Job: Decodable {
        let sw: Int, sh: Int
        let input: Data
        let values: [Float]
    }
}

func run() throws -> Bool {
    let fixtures = try JSONDecoder().decode([Fixture].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1] + "/cases.json")))
    guard !fixtures.isEmpty, let context = JSContext() else { return false }
    let host = ABAICanvasHost()
    host.install(in: context)
    ABAIGLHost.install(in: context, host: host)
    let warp = context.objectForKeyedSubscript("__ncWarp")
    guard let warp, !warp.isUndefined else {
        print("Metal 裝置或著色器無法使用")
        return false
    }
    var passed = true
    let allocate = context.objectForKeyedSubscript("__nc")
    func sourceID(_ w: Int, _ h: Int, _ rgba: Data) -> Int32? {
        guard rgba.count == w * h * 4,
              let id = allocate?.call(withArguments: ["new", 0, [w, h]])?.toInt32(),
              let source = host.canvas(Int(id)) else { return nil }
        var input = [UInt8](rgba)
        for i in stride(from: 0, to: input.count, by: 4) {
            for c in 0..<3 { input[i + c] = UInt8((Int(input[i + c]) * Int(input[i + 3]) + 127) / 255) }
        }
        input.withUnsafeBytes { if let base = $0.baseAddress { source.data.copyMemory(from: base, byteCount: $0.count) } }
        return id
    }
    for f in fixtures {
        guard let targetID = allocate?.call(withArguments: ["new", 0, [f.w, f.h]])?.toInt32(),
              let target = host.canvas(Int(targetID)), f.expected.count == f.w * f.h * 4 else { return false }
        let rendered: Bool?
        if let jobs = f.jobs {
            var draws: [[NSNumber]] = []
            for job in jobs {
                guard let id = sourceID(job.sw, job.sh, job.input) else { return false }
                draws.append([NSNumber(value: id)] + job.values.map { NSNumber(value: $0) })
            }
            rendered = context.objectForKeyedSubscript("__ncWaveBatch")?.call(withArguments: [targetID, draws])?.toBool()
        } else {
            guard let id = sourceID(f.sw, f.sh, f.input) else { return false }
            rendered = warp.call(withArguments: [f.kind, id, targetID, f.values])?.toBool()
        }
        guard rendered == true else {
            print("\(f.name)：Metal 未回傳結果")
            return false
        }
        let actual = target.data.assumingMemoryBound(to: UInt8.self)
        let expected = [UInt8](f.expected)
        var diffs: [Double] = []
        for i in stride(from: 0, to: expected.count, by: 4) {
            // 透明像素分別疊在黑、白底上，避免漏掉 alpha 的差異。
            func color(_ bytes: (Int) -> UInt8, _ white: Bool) -> (Double, Double, Double) {
                let base = white ? 255 - Double(bytes(i + 3)) : 0
                return lab(Double(bytes(i)) + base, Double(bytes(i + 1)) + base, Double(bytes(i + 2)) + base)
            }
            let difference = [false, true].map { white in
                de2000(color({ actual[$0] }, white), color({ expected[$0] }, white))
            }.max() ?? 0
            diffs.append(difference)
        }
        diffs.sort()
        let mean = diffs.reduce(0, +) / Double(diffs.count)
        let p99 = diffs[Int(ceil(Double(diffs.count) * 0.99)) - 1]
        let ok = mean < 0.3 && p99 < 1
        print(String(format: "%@ %@ ΔE2000 平均 %.4f、p99 %.4f、最大 %.4f", ok ? "✅" : "❌", f.name, mean, p99, diffs.last ?? 0))
        passed = passed && ok
    }
    return passed
}

guard MTLCreateSystemDefaultDevice() != nil else { exit(2) }

do { exit(try run() ? 0 : 1) }
catch { print(error); exit(1) }
