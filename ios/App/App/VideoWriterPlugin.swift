//
//  VideoWriterPlugin.swift
//  ABAI — 原生影片輸出（AVAssetWriter＋硬體 HEVC）
//
//  網頁逐格畫好畫面，一格一格交過來；這裡用硬體編碼器編成 HEVC（不支援就 H.264），
//  時間戳是算出來的（第 i 格＝i ÷ fps），所以不管合成多慢，每一格都在，播放起來是順的。
//  整段在背景工作裡進行，切到別的 App 也能把剩下的編完。
//
//  網頁那邊的對應：utils/nativeVideo.ts
//    begin({ width, height, fps, bitrate, codec })  → { id }
//    append({ id, path, index })   path 是一格的 JPEG 暫存檔（二進位通道寫好的）；通道不能用時改送 data（base64）
//    finish({ id })  → { path }      cancel({ id })
//

import Foundation
import Capacitor
import AVFoundation
import CoreImage
import ImageIO
import Metal
import UIKit

@objc(VideoWriterPlugin)
public class VideoWriterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VideoWriterPlugin"
    public let jsName = "VideoWriter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "append", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "repeatFrame", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "canComposeSDR", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepareComposition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appendComposition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appendCycle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "frameOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "frameAt", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "frameClose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "firstFrame", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "loopFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "soundOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "soundSync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "soundClose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "soundState", returnType: CAPPluginReturnPromise),
    ]

    private final class Job {
        let writer: AVAssetWriter
        let input: AVAssetWriterInput
        let adaptor: AVAssetWriterInputPixelBufferAdaptor
        let url: URL
        let fps: Int32
        let width: Int, height: Int
        var task: UIBackgroundTaskIdentifier = .invalid
        var lastIndex = -1
        var repeatPrevious = false
        var previousBuffer: CVPixelBuffer?
        #if DEBUG
        var rawAudit: String?
        #endif
        var composition: Composition?
        init(writer: AVAssetWriter, input: AVAssetWriterInput, adaptor: AVAssetWriterInputPixelBufferAdaptor, url: URL, fps: Int32, width: Int, height: Int) {
            self.writer = writer; self.input = input; self.adaptor = adaptor; self.url = url; self.fps = fps; self.width = width; self.height = height
        }
    }

    private var jobs: [Int: Job] = [:]
    private var nextId = 1
    private let queue = DispatchQueue(label: "abai.videowriter", qos: .userInitiated)

    @objc func available(_ call: CAPPluginCall) {
        let hevc = AVAssetExportSession.allExportPresets().contains(AVAssetExportPresetHEVCHighestQuality)
        call.resolve(["available": true, "hevc": hevc, "composition": MTLCreateSystemDefaultDevice() != nil, "repeatFrames": true, "compositionCycle": true, "compositionCycleStream": true])
    }

    @objc func begin(_ call: CAPPluginCall) {
        let w = (call.getInt("width") ?? 1080) & ~1, h = (call.getInt("height") ?? 1920) & ~1
        let fps = Int32(max(1, min(120, call.getInt("fps") ?? 30)))
        let bitrate = call.getInt("bitrate") ?? 10_000_000
        let wantHEVC = (call.getString("codec") ?? "hevc") == "hevc"
        queue.async {
            let url = ABAIImageCore.newFileURL(ext: "mp4")
            do {
                let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
                let codec: AVVideoCodecType = wantHEVC ? .hevc : .h264
                let settings: [String: Any] = [
                    AVVideoCodecKey: codec,
                    AVVideoWidthKey: w,
                    AVVideoHeightKey: h,
                    AVVideoCompressionPropertiesKey: [
                        AVVideoAverageBitRateKey: bitrate,
                        AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2,
                        AVVideoExpectedSourceFrameRateKey: Int(fps),
                    ],
                    AVVideoColorPropertiesKey: [
                        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
                    ],
                ]
                let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
                input.expectsMediaDataInRealTime = false
                let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
                    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                    kCVPixelBufferWidthKey as String: w,
                    kCVPixelBufferHeightKey as String: h,
                    kCVPixelBufferCGImageCompatibilityKey as String: true,
                    kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
                    kCVPixelBufferMetalCompatibilityKey as String: true,
                    kCVPixelBufferIOSurfacePropertiesKey as String: [:],
                ])
                guard writer.canAdd(input) else { throw ABAIImageCore.CoreError.unsupported("影片編碼") }
                writer.add(input)
                guard writer.startWriting() else { throw writer.error ?? ABAIImageCore.CoreError.encode }
                writer.startSession(atSourceTime: .zero)
                let job = Job(writer: writer, input: input, adaptor: adaptor, url: url, fps: fps, width: w, height: h)
                #if DEBUG
                if let audit = call.getString("rawAudit"), ["baseline", "jpeg", "repeat"].contains(audit), w * h <= 2_100_000 {
                    job.rawAudit = audit
                }
                #endif
                job.repeatPrevious = call.getBool("repeatPrevious") ?? false
                let id = self.nextId; self.nextId += 1
                self.jobs[id] = job
                DispatchQueue.main.async {
                    job.task = UIApplication.shared.beginBackgroundTask(withName: "abai-video") { [weak self] in
                        self?.queue.async { self?.abort(id) }
                    }
                }
                call.resolve(["id": id])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func append(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0, index = call.getInt("index") ?? 0
        /* 畫面資料兩種送法：path＝網頁經二進位通道（abai-io）寫好的暫存 JPEG（沒有 base64 的轉換與 1.33 倍的體積），
           data＝base64（通道不能用時的備用）。
           path 只接受 App 暫存資料夾（ABAIImageCore.tempDir）裡、副檔名 jpg、一般檔案（不是捷徑／資料夾）、不超過 64MB 的；
           而且先確認這個輸出任務存在，才讀檔、讀完才刪 —— 傳錯路徑時絕不會碰到使用者的作品或草稿 */
        let framePath = call.getString("path")
        let b64 = call.getString("data")
        queue.async {
            guard self.jobs[id] != nil else { call.reject("找不到這個輸出"); return }
            var frameData: Data?
            if let path = framePath {
                guard let url = Self.safeFrameURL(path) else { call.reject("畫面檔不在暫存資料夾"); return }
                frameData = try? Data(contentsOf: url)
                try? FileManager.default.removeItem(at: url)
            } else if let b64 = b64 {
                frameData = Data(base64Encoded: b64)
            }
            guard let data = frameData, !data.isEmpty else { call.reject("沒有畫面資料"); return }
            self.appendFrame(call, id: id, index: index, data: data)
        }
    }

    /// 畫面暫存檔的安全檢查（見 append 的說明）
    private static func safeFrameURL(_ path: String) -> URL? {
        guard let raw = ABAIImageCore.fileURL(from: path) else { return nil }
        let fm = FileManager.default
        let tmp = ABAIImageCore.tempDir.resolvingSymlinksInPath().path + "/"
        guard let attrs = try? fm.attributesOfItem(atPath: raw.path),
              (attrs[.type] as? FileAttributeType) == .typeRegular else { return nil }   // 捷徑本身是 .typeSymbolicLink，不接受
        let url = raw.resolvingSymlinksInPath()
        guard url.path.hasPrefix(tmp), ["jpg", "abpx"].contains(url.pathExtension.lowercased()) else { return nil }
        // JPEG 不超過 64MB；原始像素（.abpx）最大到 8K×8K×4
        let limit = url.pathExtension.lowercased() == "abpx" ? 8192 * 8192 * 4 + 16 : 64 * 1024 * 1024
        if let size = attrs[.size] as? Int, size <= 0 || size > limit { return nil }
        return url
    }

    private func appendFrame(_ call: CAPPluginCall, id: Int, index: Int, data: Data) {
            guard let job = self.jobs[id] else { call.reject("找不到這個輸出"); return }
            autoreleasepool {
                guard let img = Self.frameImage(data), let pool = job.adaptor.pixelBufferPool else { call.reject("畫面解不開"); return }
                var pb: CVPixelBuffer?
                CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb)
                guard let buffer = pb else { call.reject("配置畫面失敗"); return }
                CVPixelBufferLockBaseAddress(buffer, [])
                if let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: job.width, height: job.height, bitsPerComponent: 8,
                                       bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: ABAIImageCore.sRGB,
                                       bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) {
                    ctx.interpolationQuality = .high
                    ctx.draw(img, in: CGRect(x: 0, y: 0, width: job.width, height: job.height))
                }
                CVPixelBufferUnlockBaseAddress(buffer, [])
                self.writeBuffer(buffer, job: job, index: index, call: call)
            }
    }

    @objc func repeatFrame(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0, index = call.getInt("index") ?? -1
        queue.async {
            guard let job = self.jobs[id], job.repeatPrevious, index == job.lastIndex + 1,
                  let buffer = job.previousBuffer else { call.reject("沒有可重用的影片影格"); return }
            self.writeBuffer(buffer, job: job, index: index, call: call)
        }
    }

    private func writeBuffer(_ buffer: CVPixelBuffer, job: Job, index: Int, call: CAPPluginCall) {
        /* 編碼器忙的時候等一下，不丟格。
           等不到、或編碼器已經出錯，就回報失敗（網頁那邊會改用別的編碼方式）——
           絕對不能硬塞：AVAssetWriter 在「還沒準備好」或「已經失敗」時被 append 會直接丟例外，整個 App 閃退。 */
        var waited = 0
        while !job.input.isReadyForMoreMediaData && job.writer.status == .writing && waited < 10_000 { usleep(1000); waited += 1 }
        guard job.writer.status == .writing else {
            call.reject(job.writer.error?.localizedDescription ?? "影片編碼器停止了"); return
        }
        guard job.input.isReadyForMoreMediaData else { call.reject("影片編碼器忙不過來"); return }
        /* 同一格送兩次（網頁重試）就當作成功，時間戳不能倒退也不能重複 */
        guard index > job.lastIndex else { call.resolve(); return }
        #if DEBUG
        if let label = job.rawAudit, [15, 65, 91].contains(index) {
            Self.saveRawAudit(buffer, job: job, label: label, index: index)
        }
        #endif
        let ok = job.adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(index), timescale: job.fps))
        if ok {
            job.lastIndex = index
            if job.repeatPrevious { job.previousBuffer = buffer }
            call.resolve()
        } else { call.reject(job.writer.error?.localizedDescription ?? "寫入失敗") }
    }

    #if DEBUG
    private static func saveRawAudit(_ buffer: CVPixelBuffer, job: Job, label: String, index: Int) {
        guard CVPixelBufferLockBaseAddress(buffer, .readOnly) == kCVReturnSuccess else { return }
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let pixels = CVPixelBufferGetBaseAddress(buffer)?.assumingMemoryBound(to: UInt8.self) else { return }
        let widthBytes = job.width * 4, stride = CVPixelBufferGetBytesPerRow(buffer)
        guard stride >= widthBytes else { return }
        var data = Data(capacity: job.height * widthBytes)
        for row in 0..<job.height { data.append(pixels.advanced(by: row * stride), count: widthBytes) }
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-parity", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try data.write(to: dir.appendingPathComponent("source-\(label)-\(index).bgra"), options: .atomic)
        } catch { /* Debug audit can verify each artifact exists. */ }
    }
    #endif

    private final class Composition {
        let renderer: ABAIVideoCompositor
        let reader: FrameReader
        let cache: CVMetalTextureCache
        let resized: CVPixelBuffer
        let legacyJPEG: Bool
        let width: Int, height: Int
        /// 動畫作品：一個動畫循環裡每一格的（全黑、全白）兩張。12/7 第二版：不放記憶體，LZFSE 壓縮後寫暫存檔；
        /// 全白那張存成「跟全黑那張的差（XOR）」—— 影片以外的地方兩張一樣，差全是 0，壓到幾乎沒有。
        /// （第一版放記憶體上限 160MB，1080×1080、9.7 秒的呼吸動畫就超過，整次退回網頁）
        var cycle: [(URL, URL)] = []
        var cycleBytes = 0
        /// 動畫總格數（12/7：邊交動畫格邊合成，先知道總數才能算第幾格影片用第幾格動畫；0＝舊做法，等全部交完）
        var cycleTotal = 0
        static let cycleLimit = 1536 * 1024 * 1024
        lazy var cycleDir: URL = {
            let d = FileManager.default.temporaryDirectory.appendingPathComponent("abai-cycle-\(UUID().uuidString)", isDirectory: true)
            try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true); return d
        }()
        deinit { if !cycle.isEmpty { try? FileManager.default.removeItem(at: cycleDir) } }
        static func xor(_ a: inout Data, _ b: Data) {
            a.withUnsafeMutableBytes { (x: UnsafeMutableRawBufferPointer) in b.withUnsafeBytes { (y: UnsafeRawBufferPointer) in
                let n = min(x.count, y.count), w = n / 8
                let xp = x.baseAddress!, yp = y.baseAddress!
                for i in 0..<w { xp.storeBytes(of: xp.loadUnaligned(fromByteOffset: i * 8, as: UInt64.self) ^ yp.loadUnaligned(fromByteOffset: i * 8, as: UInt64.self), toByteOffset: i * 8, as: UInt64.self) }
                for i in (w * 8)..<n { xp.storeBytes(of: xp.load(fromByteOffset: i, as: UInt8.self) ^ yp.load(fromByteOffset: i, as: UInt8.self), toByteOffset: i, as: UInt8.self) }
            } }
        }

        init?(renderer: ABAIVideoCompositor, reader: FrameReader, width: Int, height: Int, legacyJPEG: Bool) {
            var cache: CVMetalTextureCache?
            var resized: CVPixelBuffer?
            guard CVMetalTextureCacheCreate(nil, nil, renderer.device, nil, &cache) == kCVReturnSuccess,
                  let cache,
                  CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, [
                    kCVPixelBufferMetalCompatibilityKey as String: true,
                    kCVPixelBufferIOSurfacePropertiesKey as String: [:],
                  ] as CFDictionary, &resized) == kCVReturnSuccess,
                  let resized else { return nil }
            self.cache = cache; self.resized = resized
            self.renderer = renderer; self.reader = reader; self.legacyJPEG = legacyJPEG
            self.width = width; self.height = height
        }

        private func texture(_ buffer: CVPixelBuffer, usage: MTLTextureUsage) -> CVMetalTexture? {
            var texture: CVMetalTexture?
            guard CVMetalTextureCacheCreateTextureFromImage(nil, cache, buffer, [kCVMetalTextureUsage as String: usage.rawValue] as CFDictionary, .bgra8Unorm,
                CVPixelBufferGetWidth(buffer), CVPixelBufferGetHeight(buffer), 0, &texture) == kCVReturnSuccess else { return nil }
            return texture
        }

        /// 最近一次合成失敗的原因（回給網頁寫進紀錄）
        var fail = ""
        func render(at seconds: Double, index: Int = 0, into output: CVPixelBuffer) -> Bool {
            if !cycle.isEmpty {
                let total = cycleTotal > 0 ? cycleTotal : cycle.count, ci = index % total
                guard ci < cycle.count else { fail = "第 \(index) 格的動畫畫面還沒到"; return false }
                let pair = cycle[ci]
                let ok: Bool = autoreleasepool {
                    guard let lz = try? Data(contentsOf: pair.0), let dz = try? Data(contentsOf: pair.1),
                          let low = try? (lz as NSData).decompressed(using: .lzfse) as Data,
                          var high = try? (dz as NSData).decompressed(using: .lzfse) as Data, high.count == low.count else { return false }
                    Self.xor(&high, low)
                    return renderer.setEndpoints(low: low, high: high)
                }
                if !ok { fail = "動畫畫面讀取"; return false }
            }
            let duration = reader.duration.seconds
            let time = duration > 0.01 ? seconds.truncatingRemainder(dividingBy: duration) : seconds
            guard let frame = reader.frame(at: CMTime(seconds: time, preferredTimescale: legacyJPEG ? 600 : 60_000)) else { fail = "讀不到影片第 \(index) 格"; return false }
            let image = CIImage(cvPixelBuffer: frame).transformed(by: reader.track.preferredTransform)
            let extent = image.extent
            guard extent.width > 0, extent.height > 0 else { fail = "影片畫面大小 0"; return false }
            let bounds = CGRect(x: 0, y: 0, width: width, height: height)
            var oriented = image.transformed(by: CGAffineTransform(translationX: -extent.minX, y: -extent.minY))
            if legacyJPEG {
                // Match the old frame bridge without writing a JPEG to disk.
                guard let jpeg = ABAIImageCore.context.jpegRepresentation(of: oriented, colorSpace: ABAIImageCore.sRGB,
                        options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.95]),
                      let decoded = CIImage(data: jpeg) else { fail = "JPEG 轉換"; return false }
                oriented = decoded
            }
            let scaled = oriented.applyingFilter("CILanczosScaleTransform", parameters: [
                kCIInputScaleKey: CGFloat(height) / extent.height,
                kCIInputAspectRatioKey: (CGFloat(width) / extent.width) / (CGFloat(height) / extent.height),
            ]).cropped(to: bounds)
            ABAIImageCore.context.render(scaled, to: resized, bounds: bounds, colorSpace: ABAIImageCore.sRGB)
            guard let a = texture(resized, usage: .shaderRead), let b = texture(output, usage: .shaderWrite),
                  let from = CVMetalTextureGetTexture(a), let to = CVMetalTextureGetTexture(b) else { fail = "貼圖"; return false }
            guard withExtendedLifetime((a, b), { renderer.render(source: from, into: to) }) else { fail = "GPU 合成"; return false }
            /* 動畫作品：某一格露出了第 0 秒沒露出的影片（不知道那裡該取影片哪一點）：整段不算，網頁逐格重做 */
            if renderer.misses > 0 { fail = "第 \(index) 格露出參考圖沒有的影片 \(renderer.misses) 點（一次式：\(renderer.affineNote)）" }
            return renderer.misses == 0
        }
    }

    @objc func canComposeSDR(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("source") ?? ""),
              FileManager.default.fileExists(atPath: url.path) else {
            call.resolve(["eligible": false]); return
        }
        queue.async {
            let asset = AVURLAsset(url: url)
            let tracks = asset.tracks(withMediaType: .video)
            guard tracks.count == 1, let track = tracks.first, track.preferredTransform.isIdentity,
                  let formats = track.formatDescriptions as? [CMFormatDescription], !formats.isEmpty else {
                call.resolve(["eligible": false]); return
            }
            let eligible = formats.allSatisfy { format in
                guard let extensions = CMFormatDescriptionGetExtensions(format) else { return false }
                let color = extensions as NSDictionary
                return color[kCMFormatDescriptionExtension_ColorPrimaries] as? String == kCMFormatDescriptionColorPrimaries_ITU_R_709_2 as String
                    && color[kCMFormatDescriptionExtension_TransferFunction] as? String == kCMFormatDescriptionTransferFunction_ITU_R_709_2 as String
                    && color[kCMFormatDescriptionExtension_YCbCrMatrix] as? String == kCMFormatDescriptionYCbCrMatrix_ITU_R_709_2 as String
            }
            call.resolve(["eligible": eligible])
        }
    }

    @objc func prepareComposition(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        let w = call.getInt("sourceWidth") ?? 0, h = call.getInt("sourceHeight") ?? 0
        let paths = (call.getArray("references") as? [String]) ?? []
        let legacyJPEG = call.getBool("legacyJPEG") ?? false
        guard w > 0, h > 0, w <= 4096, h <= 4096, w * h <= ABAIVideoCompositor.maxPixels,
              paths.count == 5 || paths.count == 10, Set(paths).count == paths.count,
              let url = ABAIImageCore.fileURL(from: call.getString("source") ?? ""),
              FileManager.default.fileExists(atPath: url.path) else { call.reject("合成輸入無效"); return }
        queue.async {
            guard let job = self.jobs[id], job.lastIndex < 0, job.composition == nil else { call.reject("無法準備影片合成"); return }
            let files = paths.compactMap(Self.safeFrameURL)
            guard files.count == paths.count, files.allSatisfy({ $0.pathExtension == "abpx" }) else { call.reject("參考畫面無效"); return }
            let asset = AVURLAsset(url: url)
            guard let track = asset.tracks(withMediaType: .video).first else { call.reject("沒有畫面軌"); return }
            let reader = FrameReader(asset: asset, track: track, maxSide: 4096)
            let renderer = ABAIVideoCompositor(width: job.width, height: job.height, variants: files.count / 5) { index in
                let data = try Data(contentsOf: files[index], options: .mappedIfSafe)
                let w = job.width, h = job.height, bytes = w * h * 4
                let expected = [UInt8(0x41), 0x42, 0x50, 0x58, UInt8(truncatingIfNeeded: w), UInt8(w >> 8), 0, 0,
                                UInt8(truncatingIfNeeded: h), UInt8(h >> 8), 0, 0, 0, 0, 0, 0]
                guard data.count == bytes + 16, Array(data.suffix(16)) == expected else {
                    throw ABAIImageCore.CoreError.unsupported("參考畫面尺寸")
                }
                return data.prefix(bytes)
            }
            guard let renderer, reader.restart(at: .zero),
                  let composition = Composition(renderer: renderer, reader: reader, width: w, height: h, legacyJPEG: legacyJPEG) else {
                call.reject("無法啟用原生影片合成"); return
            }
            job.composition = composition
            call.resolve()
        }
    }

    /// 動畫作品（12/7）：依序加入一個動畫循環的每一格（low＝影片全黑、high＝影片全白，.abpx 不透明）。
    /// 收到就壓縮進記憶體、刪掉檔案；第 i 格影片用第 i % 格數 組。要在 prepareComposition 之後、第一格合成之前
    @objc func appendCycle(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        guard let lowURL = Self.safeFrameURL(call.getString("low") ?? ""), let highURL = Self.safeFrameURL(call.getString("high") ?? ""),
              lowURL.pathExtension == "abpx", highURL.pathExtension == "abpx" else { call.reject("動畫畫面無效"); return }
        queue.async {
            defer { try? FileManager.default.removeItem(at: lowURL); try? FileManager.default.removeItem(at: highURL) }
            guard let job = self.jobs[id], let composition = job.composition, job.lastIndex < composition.cycle.count else { call.reject("動畫畫面順序無效"); return }
            /* 邊交邊合成（12/7）：第一次帶上總格數；已經開始合成的話一定要有總格數（不然取格會錯） */
            if composition.cycle.isEmpty, let total = call.getInt("total"), total > 0 { composition.cycleTotal = total }
            guard job.lastIndex < 0 || composition.cycleTotal > 0 else { call.reject("動畫畫面順序無效"); return }
            let w = job.width, h = job.height, bytes = w * h * 4   // 輸出尺寸（composition.width 是影片來源尺寸，12/7 CI「動畫畫面尺寸」）
            let expected = [UInt8(0x41), 0x42, 0x50, 0x58, UInt8(truncatingIfNeeded: w), UInt8(w >> 8), 0, 0,
                            UInt8(truncatingIfNeeded: h), UInt8(h >> 8), 0, 0, 0, 0, 0, 0]
            var packed: [Data] = []
            let ok: Bool = autoreleasepool {
                guard let lo = try? Data(contentsOf: lowURL, options: .mappedIfSafe), var hi = try? Data(contentsOf: highURL),
                      lo.count == bytes + 16, hi.count == bytes + 16,
                      /* 只比前 12 位元組（標記＋寬＋高）：第 13 位元組是「有沒有透明」，網頁畫的格子可能標成有（12/7 CI「動畫畫面尺寸」） */
                      Array(lo.suffix(16).prefix(12)) == Array(expected.prefix(12)), Array(hi.suffix(16).prefix(12)) == Array(expected.prefix(12)) else { return false }
                let low = Data(lo.prefix(bytes)); hi = Data(hi.prefix(bytes)); Composition.xor(&hi, low)
                guard let a = try? (low as NSData).compressed(using: .lzfse) as Data, let b = try? (hi as NSData).compressed(using: .lzfse) as Data else { return false }
                packed = [a, b]; return true
            }
            if !ok { call.reject("動畫畫面尺寸"); return }
            composition.cycleBytes += packed[0].count + packed[1].count
            guard composition.cycleBytes <= Composition.cycleLimit else { call.reject("動畫畫面太大（\(composition.cycleBytes >> 20)MB）"); return }
            let n = composition.cycle.count, dir = composition.cycleDir
            let lu = dir.appendingPathComponent("\(n)-l.lz"), hu = dir.appendingPathComponent("\(n)-d.lz")
            do { try packed[0].write(to: lu); try packed[1].write(to: hu) } catch { call.reject("動畫畫面寫入失敗：\(error.localizedDescription)"); return }
            composition.cycle.append((lu, hu))
            call.resolve(["count": composition.cycle.count, "bytes": composition.cycleBytes])
        }
    }

    @objc func appendComposition(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        let index = call.getInt("index") ?? -1
        queue.async {
            guard let job = self.jobs[id], let composition = job.composition,
                  index >= 0, index == job.lastIndex + 1, let pool = job.adaptor.pixelBufferPool else {
                call.reject("影片合成順序無效"); return
            }
            autoreleasepool {
                var buffer: CVPixelBuffer?
                guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess,
                      let buffer, composition.render(at: (Double(index) + 0.5) / Double(job.fps), index: index, into: buffer) else {
                    call.reject("原生影片合成失敗：\(composition.fail)"); return
                }
                self.writeBuffer(buffer, job: job, index: index, call: call)
            }
        }
    }

    /// 一格畫面 → CGImage。兩種：JPEG（舊的送法），或原始像素 .abpx（RGBA8、不透明、由上往下，最後 16 位元組是檔尾
    /// "ABPX"＋寬＋高；沒有有損壓縮，畫質比 JPEG 好）。之後的畫法完全一樣
    static func frameImage(_ data: Data) -> CGImage? {
        if data.count > 16 {
            let tail = [UInt8](data.suffix(16))
            if tail[0] == 0x41, tail[1] == 0x42, tail[2] == 0x50, tail[3] == 0x58 {
                func u32(_ o: Int) -> Int { Int(tail[o]) | Int(tail[o + 1]) << 8 | Int(tail[o + 2]) << 16 | Int(tail[o + 3]) << 24 }
                let w = u32(4), h = u32(8)
                guard w > 0, h > 0, data.count == w * h * 4 + 16,
                      let provider = CGDataProvider(data: data.prefix(w * h * 4) as CFData) else { return nil }
                let space = tail[12] == 1 ? (CGColorSpace(name: CGColorSpace.displayP3) ?? ABAIImageCore.sRGB) : ABAIImageCore.sRGB
                return CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: space,
                               bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider,
                               decode: nil, shouldInterpolate: false, intent: .defaultIntent)
            }
        }
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(src, 0, nil)
    }

    @objc func finish(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        /* audio：原始影片的檔案路徑（每段都從 0 秒開始、比成品短就循環，跟預覽一樣）。
           畫面編好後把這些影片的聲音混成一軌 AAC 加進去；畫面原封不動搬過去，不重新壓縮。
           混聲音任何一步不行，就交出原本無聲的那支（影片本身一定存得出來） */
        let audioPaths = (call.getArray("audio") as? [String]) ?? []
        queue.async {
            guard let job = self.jobs.removeValue(forKey: id) else { call.reject("找不到這個輸出"); return }
            /* 編碼器已經出錯就不能 markAsFinished／finishWriting（一樣會丟例外） */
            guard job.writer.status == .writing else {
                DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
                try? FileManager.default.removeItem(at: job.url)
                call.reject(job.writer.error?.localizedDescription ?? "影片輸出失敗"); return
            }
            job.composition = nil
            job.previousBuffer = nil
            job.input.markAsFinished()
            job.writer.finishWriting {
                if job.writer.status == .completed {
                    let sources = audioPaths.compactMap { ABAIImageCore.fileURL(from: $0) }.filter { FileManager.default.fileExists(atPath: $0.path) }
                    let total = CMTime(value: CMTimeValue(max(1, job.lastIndex + 1)), timescale: job.fps)
                    guard !sources.isEmpty else {
                        DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
                        call.resolve(["path": job.url.path, "audio": false]); return
                    }
                    Self.addAudio(video: job.url, sources: sources, duration: total) { out, why in
                        DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
                        if let out = out {
                            try? FileManager.default.removeItem(at: job.url)
                            call.resolve(["path": out.path, "audio": true])
                        } else {
                            StabilityPlugin.write("影片加聲音沒成功，存成無聲：\(why)")
                            call.resolve(["path": job.url.path, "audio": false])
                        }
                    }
                    return
                }
                DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
                try? FileManager.default.removeItem(at: job.url)   // 沒完成的半截檔不留
                call.reject(job.writer.error?.localizedDescription ?? "影片輸出失敗")
            }
        }
    }

    // MARK: 逐格讀影片（存影片時用：取代網頁 <video> 一格一格跳時間點）
    /* AVAssetReader 照順序解碼，每一格都是精準的那一格（網頁的 seek 慢、也不保證停在同一格）。
       輸出直接要 8 位元 BT.709：HDR（HLG／杜比視界）在解碼時由系統正規地轉成一般亮度（使用者規定不出 HDR）。
       照影片的旋轉方向轉正，長邊不超過 maxSide，存成 JPEG 暫存檔給網頁畫 */
    /* 有些影片（下載的、剪過的）聲音先開始、畫面晚零點幾秒，時間軸上留了一段空檔。系統在空檔裡交出來的是「一張全黑的畫面」，
       不是沒有畫面：第一格、循環檔、存檔的開頭都會變黑（12/26 實測）。相簿的做法是停在旁邊那一格真正的畫面，這裡照做：
       開頭的空檔用第一格，中間、結尾的空檔停在前一格 */
    private struct Gaps {
        let empty: [CMTimeRange], first: CMTime
        init(_ track: AVAssetTrack) {
            empty = track.segments.filter { $0.isEmpty && $0.timeMapping.target.duration.seconds > 0 }.map { $0.timeMapping.target }
            first = track.segments.first { !$0.isEmpty }?.timeMapping.target.start ?? .zero
        }
        func inside(_ t: CMTime) -> Bool { empty.contains { $0.containsTime(t) } }
        /// 時間 t 該顯示哪一刻的畫面
        func held(_ t: CMTime) -> CMTime {
            if t < first { return first }
            guard let g = empty.first(where: { $0.containsTime(t) }) else { return t }
            return CMTimeMaximum(first, CMTimeSubtract(g.start, CMTime(value: 1, timescale: 1000)))
        }
    }
    private final class FrameReader {
        let asset: AVURLAsset, track: AVAssetTrack
        var reader: AVAssetReader?, output: AVAssetReaderTrackOutput?
        var last: CMSampleBuffer?, next: CMSampleBuffer?
        var delivered: CMSampleBuffer?
        let duration: CMTime, maxSide: Int, gaps: Gaps
        init(asset: AVURLAsset, track: AVAssetTrack, maxSide: Int) { self.gaps = Gaps(track); self.asset = asset; self.track = track; self.duration = asset.duration; self.maxSide = maxSide }
        func restart(at t: CMTime) -> Bool {
            reader?.cancelReading(); reader = nil; output = nil; last = nil; next = nil; delivered = nil
            guard let r = try? AVAssetReader(asset: asset) else { return false }
            let out = AVAssetReaderTrackOutput(track: track, outputSettings: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                AVVideoColorPropertiesKey: [
                    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
                ],
            ])
            out.alwaysCopiesSampleData = false
            guard r.canAdd(out) else { return false }
            r.add(out)
            r.timeRange = CMTimeRange(start: t, duration: .positiveInfinity)
            guard r.startReading() else { return false }
            reader = r; output = out
            next = out.copyNextSampleBuffer()
            return true
        }
        /// 時間 t 正在顯示的那一格（顯示時間 ≤ t 的最後一格）
        func frame(at wanted: CMTime) -> CVPixelBuffer? {
            let t = gaps.held(wanted)
            let curStart = last.map { CMSampleBufferGetPresentationTimeStamp($0) }
            if reader == nil || (curStart != nil && t < curStart!) || (curStart == nil && next == nil) {
                guard restart(at: t) else { return nil }
            }
            var guardCount = 0
            while let n = next, CMSampleBufferGetPresentationTimeStamp(n) <= t, guardCount < 100_000 {
                last = n; next = output?.copyNextSampleBuffer(); guardCount += 1
            }
            if last == nil, let n = next { last = n; next = output?.copyNextSampleBuffer() }   // t 在第一格之前：用第一格
            return last.flatMap { CMSampleBufferGetImageBuffer($0) }
        }
    }
    private var frameReaders: [Int: FrameReader] = [:]
    private var nextReaderId = 1
    private let frameQueue = DispatchQueue(label: "abai.video.frames", qos: .userInitiated)

    @objc func frameOpen(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? ""), FileManager.default.fileExists(atPath: url.path) else { call.reject("找不到影片檔"); return }
        let maxSide = max(64, min(8192, call.getInt("maxSide") ?? 4096))
        frameQueue.async {
            let asset = AVURLAsset(url: url)
            guard let track = asset.tracks(withMediaType: .video).first else { call.reject("沒有畫面軌"); return }
            let fr = FrameReader(asset: asset, track: track, maxSide: maxSide)
            guard fr.restart(at: .zero) else { call.reject("讀不開影片"); return }
            let id = self.nextReaderId; self.nextReaderId += 1   // 只在 frameQueue 上改（跟編碼的 nextId 分開，不會兩條佇列搶）
            self.frameReaders[id] = fr
            let size = track.naturalSize.applying(track.preferredTransform)
            call.resolve(["id": id, "duration": fr.duration.seconds, "width": abs(size.width), "height": abs(size.height)])
        }
    }

    @objc func frameAt(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0, time = call.getDouble("time") ?? 0
        let allowRepeat = call.getBool("allowRepeat") ?? false
        frameQueue.async {
            guard let fr = self.frameReaders[id] else { call.reject("找不到讀取器"); return }
            autoreleasepool {
                var t = CMTime(seconds: max(0, time), preferredTimescale: 600)
                if fr.duration.seconds > 0.01 { t = CMTime(seconds: time.truncatingRemainder(dividingBy: fr.duration.seconds), preferredTimescale: 600) }   // 比成品短：循環（跟網頁一樣）
                guard let pb = fr.frame(at: t) else { call.reject("讀不到這一格"); return }
                if allowRepeat, let delivered = fr.delivered, delivered === fr.last {
                    call.resolve(["repeat": true]); return
                }
                fr.delivered = nil
                let img = Self.upright(pb, fr)
                guard let data = ABAIImageCore.context.jpegRepresentation(of: img, colorSpace: ABAIImageCore.sRGB,
                        options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.95]) else { call.reject("轉不出畫面"); return }
                let out = ABAIImageCore.newFileURL(ext: "jpg")
                do {
                    try data.write(to: out)
                    if allowRepeat { fr.delivered = fr.last }
                    call.resolve(["path": out.path, "width": Int(img.extent.width), "height": Int(img.extent.height)])
                }
                catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// 轉正（手機直拍的影片畫面本身是橫的，靠 preferredTransform 轉）、長邊不超過 maxSide
    private static func upright(_ pb: CVPixelBuffer, _ fr: FrameReader) -> CIImage {
        let tf = fr.track.preferredTransform
        let orient: CGImagePropertyOrientation
        if tf.a == 0 && tf.b == 1 && tf.c == -1 && tf.d == 0 { orient = .right }        // 直拿拍（主鏡頭）
        else if tf.a == 0 && tf.b == -1 && tf.c == 1 && tf.d == 0 { orient = .left }
        else if tf.a == -1 && tf.b == 0 && tf.c == 0 && tf.d == -1 { orient = .down }
        else { orient = .up }
        var img = CIImage(cvPixelBuffer: pb).oriented(orient)
        img = img.transformed(by: CGAffineTransform(translationX: -img.extent.minX, y: -img.extent.minY))
        let long = max(img.extent.width, img.extent.height)
        if long > CGFloat(fr.maxSide) { let k = CGFloat(fr.maxSide) / long; img = img.transformed(by: CGAffineTransform(scaleX: k, y: k)) }
        return img
    }

    /// 導入影片時馬上要顯示的第一格（也是濾鏡、特效縮圖的來源）。只解一格，不必等播放器建好；一次最多同時解兩支
    private let firstQueue: OperationQueue = { let q = OperationQueue(); q.maxConcurrentOperationCount = 2; q.qualityOfService = .userInitiated; return q }()
    @objc func firstFrame(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? ""), FileManager.default.fileExists(atPath: url.path) else { call.reject("找不到影片檔"); return }
        let maxSide = max(64, min(4096, call.getInt("maxSide") ?? 1440))
        firstQueue.addOperation {
            autoreleasepool {
                let asset = AVURLAsset(url: url)
                guard let track = asset.tracks(withMediaType: .video).first else { call.reject("沒有畫面軌"); return }
                let fr = FrameReader(asset: asset, track: track, maxSide: maxSide)
                defer { fr.reader?.cancelReading() }
                /* 有些影片（剪過、開頭有空白）第一筆是沒有畫面的記號：往後找到真的有畫面的那一格（12/26）。
                   還是沒有就請系統的縮圖產生器給一張 —— 沒有第一格的話，網頁只能等播放器，開頭就會是黑的 */
                var pb: CVPixelBuffer?
                if fr.restart(at: fr.gaps.first) {   // 開頭有空檔就從第一格真正的畫面讀，不然拿到的是一張全黑的
                    var tries = 0
                    while pb == nil, let s = fr.next, tries < 240 { pb = CMSampleBufferGetImageBuffer(s); if pb == nil { fr.next = fr.output?.copyNextSampleBuffer() }; tries += 1 }
                }
                var picture = pb.map { Self.upright($0, fr) }
                if picture == nil {
                    let g = AVAssetImageGenerator(asset: asset); g.appliesPreferredTrackTransform = true
                    g.requestedTimeToleranceBefore = .positiveInfinity; g.requestedTimeToleranceAfter = .positiveInfinity
                    g.maximumSize = CGSize(width: maxSide, height: maxSide)
                    picture = (try? g.copyCGImage(at: .zero, actualTime: nil)).map { CIImage(cgImage: $0) }
                }
                guard let picture = picture else { call.reject("讀不到第一格"); return }
                guard let data = ABAIImageCore.context.jpegRepresentation(of: picture, colorSpace: ABAIImageCore.sRGB,
                        options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.92]) else { call.reject("轉不出畫面"); return }
                let out = ABAIImageCore.newFileURL(ext: "jpg"), size = track.naturalSize.applying(track.preferredTransform)
                do { try data.write(to: out); call.resolve(["path": out.path, "videoWidth": Int(abs(size.width).rounded()), "videoHeight": Int(abs(size.height).rounded()), "hdr": Self.needsPreviewCopy(track)]) }
                catch { call.reject(error.localizedDescription) }
            }
        }
    }

    /// 這支影片要不要先轉一份一般亮度的預覽檔：iPhone 預設錄的是 HDR（杜比視界／HLG）。
    /// 網頁核心自己把 HDR 換成一般亮度的方法跟存檔時系統用的不是同一套（實測平均差 7 階），預覽跟成品就不一樣；
    /// 而且這種影片每一格都要整張重新換算，好幾支一起播會卡
    private static func needsPreviewCopy(_ t: AVAssetTrack) -> Bool { t.hasMediaCharacteristic(.containsHDRVideo) }

    /// 轉一份預覽檔：讀法跟存檔、第一格同一套（系統把 HDR 換成 BT.709），長邊最多 1920，時間點照原片一格不動。只給畫面看，存檔照樣讀原檔
    private static func previewCopy(of asset: AVAsset, track t: AVAssetTrack, to out: URL) throws {
        let fail = { (why: String) in NSError(domain: "ABAI", code: 1, userInfo: [NSLocalizedDescriptionKey: why]) }
        let c709: [String: Any] = [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2]
        let s = t.naturalSize, k = min(1, 1920 / max(s.width, s.height, 1)), w = Int((s.width * k / 2).rounded()) * 2, h = Int((s.height * k / 2).rounded()) * 2
        let reader = try AVAssetReader(asset: asset)
        /* 像素格式、尺寸都要跟 FrameReader 一字不差：手機上換一種格式，系統換算 HDR 走的是另一條路，顏色會差 9 階（12/25 實機）。縮小交給寫入器 */
        let read = AVAssetReaderTrackOutput(track: t, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, AVVideoColorPropertiesKey: c709])
        read.alwaysCopiesSampleData = false
        guard reader.canAdd(read) else { throw fail("讀不了這支影片") }
        reader.add(read)
        let writer = try AVAssetWriter(outputURL: out, fileType: .mov)
        let quality: [String: Any] = [AVVideoAverageBitRateKey: 24_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoAllowFrameReorderingKey: false, AVVideoMaxKeyFrameIntervalKey: 30]
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h, AVVideoColorPropertiesKey: c709, AVVideoCompressionPropertiesKey: quality])
        input.expectsMediaDataInRealTime = false; input.transform = t.preferredTransform
        guard writer.canAdd(input) else { throw fail("寫不了預覽檔") }
        writer.add(input)
        guard reader.startReading(), writer.startWriting() else { throw reader.error ?? writer.error ?? fail("開不了頭") }
        writer.startSession(atSourceTime: .zero)
        let gaps = Gaps(t); var begun = false
        while writer.status == .writing {
            let more: Bool = autoreleasepool {
                guard let b = read.copyNextSampleBuffer() else { return false }
                let pts = CMSampleBufferGetPresentationTimeStamp(b)
                if gaps.inside(pts) { return true }                                          // 空檔裡的黑畫面不寫：檔案會停在前一格
                if !begun { begun = true
                    if pts > .zero, !gaps.empty.isEmpty {                                    // 開頭的空檔：先放一份第一格頂著
                        var at = CMSampleTimingInfo(duration: pts, presentationTimeStamp: .zero, decodeTimeStamp: .invalid), copy: CMSampleBuffer?
                        CMSampleBufferCreateCopyWithNewTiming(allocator: nil, sampleBuffer: b, sampleTimingEntryCount: 1, sampleTimingArray: &at, sampleBufferOut: &copy)
                        while !input.isReadyForMoreMediaData && writer.status == .writing { usleep(500) }
                        if let copy = copy { guard input.append(copy) else { return false } }
                    }
                }
                while !input.isReadyForMoreMediaData && writer.status == .writing { usleep(500) }
                return input.append(b)
            }
            if !more { break }
        }
        input.markAsFinished()
        guard reader.status == .completed else { reader.cancelReading(); writer.cancelWriting(); throw reader.error ?? writer.error ?? fail("轉到一半停了") }
        writer.endSession(atSourceTime: t.timeRange.duration)
        let done = DispatchSemaphore(value: 0); writer.finishWriting { done.signal() }; done.wait()
        guard writer.status == .completed else { throw writer.error ?? fail("預覽檔沒寫完") }
    }

    /// 連續循環：把原檔複製一份（系統只記「同一份資料」，瞬間完成、不多佔空間），只改檔頭寫成「同一段畫面接很多次」。
    /// 畫面資料不重新壓縮。只放畫面軌，聲音另外播（見下面）。太短、太長、格式不支援就回報失敗，網頁改播原檔
    private let loopQueue: OperationQueue = { let q = OperationQueue(); q.maxConcurrentOperationCount = 2; q.qualityOfService = .userInitiated; return q }()
    @objc func loopFile(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? ""), FileManager.default.fileExists(atPath: url.path) else { call.reject("找不到影片檔"); return }
        loopQueue.addOperation {
            autoreleasepool {
                let out = ABAIImageCore.newFileURL(ext: "mov"), precise = [AVURLAssetPreferPreciseDurationAndTimingKey: true]
                func give(_ why: String) { try? FileManager.default.removeItem(at: out); call.reject(why) }
                do {
                    let original = AVURLAsset(url: url, options: precise), length = original.duration.seconds
                    if let t = original.tracks(withMediaType: .video).first, Self.needsPreviewCopy(t) { try Self.previewCopy(of: original, track: t, to: out) }
                    else { try FileManager.default.copyItem(at: url, to: out) }
                    let asset = AVURLAsset(url: out, options: precise)
                    guard let v = asset.tracks(withMediaType: .video).first else { give("沒有畫面軌"); return }
                    let one = v.timeRange.duration, sec = one.seconds
                    /* 大約 4 分鐘才需要真的轉回開頭一次。每多接一次約 1 毫秒，導入時要等它，所以不接更多
                       （用「整段再接自己」的倍增法可以只要 3 毫秒，但實測接出來的畫面是錯的，不能用） */
                    guard one.isNumeric, sec >= 0.3, abs(v.timeRange.start.seconds) < 0.001 else { give("這段影片不適合接成連續"); return }
                    let times = min(80, Int((240 / sec).rounded(.up)), Int(60_000 / (sec * Double(max(1, v.nominalFrameRate)))))
                    guard times >= 2 else { give("影片夠長，不用接"); return }
                    let movie = AVMutableMovie()
                    movie.defaultMediaDataStorage = AVMediaDataStorage(url: out)
                    guard let t = movie.addMutableTrack(withMediaType: .video, copySettingsFrom: v) else { give("建不了畫面軌"); return }
                    t.preferredTransform = v.preferredTransform
                    if Gaps(v).empty.isEmpty { for i in 0..<times { try t.insertTimeRange(v.timeRange, of: v, at: CMTimeMultiply(one, multiplier: Int32(i)), copySampleData: false) } }
                    else { for i in 0..<times { try Self.insertFilled(v, into: t, at: CMTimeMultiply(one, multiplier: Int32(i))) } }
                    try movie.writeHeader(to: out, fileType: .mov, options: .addMovieHeaderToDestination)
                    /* 重新打開檢查一次：長度、大小、方向都要對，才交給網頁 */
                    guard let c = AVURLAsset(url: out, options: precise).tracks(withMediaType: .video).first,
                          abs(c.timeRange.duration.seconds - sec * Double(times)) < 0.05,
                          c.naturalSize == v.naturalSize, c.preferredTransform == v.preferredTransform else { give("接好的檔案不對"); return }
                    call.resolve(["path": out.path, "period": sec, "times": times, "length": length > 0 ? length : sec])
                } catch { give(error.localizedDescription) }
            }
        }
    }

    /// 把一輪畫面接進去，空檔改成停在旁邊那一格（取那一格的一小段拉長）
    private static func insertFilled(_ v: AVAssetTrack, into t: AVMutableMovieTrack, at base: CMTime) throws {
        let gaps = Gaps(v), sliver = CMTime(value: 1, timescale: 240)
        for s in v.segments {
            let to = s.timeMapping.target; guard to.duration.seconds > 0 else { continue }
            let at = CMTimeAdd(base, to.start)
            if !s.isEmpty { try t.insertTimeRange(to, of: v, at: at, copySampleData: false); continue }
            let from = to.start < gaps.first ? gaps.first : CMTimeSubtract(to.start, sliver)
            try t.insertTimeRange(CMTimeRange(start: from, duration: sliver), of: v, at: at, copySampleData: false)
            t.scaleTimeRange(CMTimeRange(start: at, duration: sliver), toDuration: to.duration)
        }
    }

    // MARK: 編輯時影片的聲音
    /* 畫面上的 <video> 一律靜音，聲音由這裡播同一個檔案的聲音軌，跟著網頁回報的時間走（12/25）。
       ① iPhone 規定有聲音的 <video> 同時只能播一支，其他會被系統按暫停；
       ② 改用網頁的 <audio> 也不行：它跟畫面在同一個程序裡，開始播、跳回開頭時會把畫面卡住 0.2～0.4 秒（實測）。
       播放器只碰聲音軌（不解畫面），全部在主執行緒上操作；讀檔、開聲音通道在背景做 */
    private final class PreviewSound {
        let player: AVPlayer, length: Double
        var want = false, time = 0.0, at = 0.0      // 網頁最後回報：要不要播、影片在第幾秒、那時的系統時間
        var watch: NSKeyValueObservation?
        init(item: AVPlayerItem, length: Double) {
            player = AVPlayer(playerItem: item); self.length = length
            player.automaticallyWaitsToMinimizeStalling = false   // 指定「幾點幾分播到第幾秒」時一定要關掉，不然系統會丟例外
            player.actionAtItemEnd = .pause
            player.preventsDisplaySleepDuringVideoPlayback = false
        }
        /// 影片現在在第幾秒（從最後一次回報往後推；播到底就停在底）
        func videoNow() -> Double { min(length, time + (want ? ProcessInfo.processInfo.systemUptime - at : 0)) }
        func lead() -> Double { player.currentTime().seconds - videoNow() }
        func follow() {
            guard want else { if player.rate != 0 { player.pause() }; return }
            guard let item = player.currentItem, item.status == .readyToPlay else { return }   // 還沒準備好：watch 會再叫一次
            let now = videoNow()
            if now + 0.12 >= min(length, item.duration.seconds) { player.pause(); return }        // 快到底了（或聲音比畫面短）：等影片轉回開頭再一起開始
            if player.rate != 0 && abs(lead()) < 0.07 { return }                               // 已經對齊
            /* 約好「0.12 秒之後，正好播到那時影片會在的地方」：不受開始播放的延遲影響 */
            let host = CMTimeAdd(CMClockGetTime(CMClockGetHostTimeClock()), CMTime(seconds: 0.12, preferredTimescale: 90_000))
            player.setRate(1, time: CMTime(seconds: now + 0.12, preferredTimescale: 90_000), atHostTime: host)
        }
        func close() { watch?.invalidate(); watch = nil; player.pause(); player.replaceCurrentItem(with: nil) }
    }
    private var sounds: [Int: PreviewSound] = [:]      // 只在主執行緒碰
    private var nextSoundId = 1
    private var soundWatch: Timer?, soundHeard = 0.0, soundBackground: NSObjectProtocol?
    private let soundQueue = DispatchQueue(label: "abai.video.sound", qos: .userInitiated)

    @objc func soundOpen(_ call: CAPPluginCall) {
        guard let url = ABAIImageCore.fileURL(from: call.getString("path") ?? ""), FileManager.default.fileExists(atPath: url.path) else { call.reject("找不到影片檔"); return }
        soundQueue.async {
            let asset = AVURLAsset(url: url), comp = AVMutableComposition()
            guard let track = asset.tracks(withMediaType: .audio).first, track.timeRange.duration.seconds > 0.05,
                  let only = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { call.resolve(["id": 0]); return }   // 沒有聲音
            /* 畫面播的是接了很多次的那一份：聲音也照同一條時間軸接同樣多次，轉回開頭時一樣不會斷 */
            let period = CMTime(seconds: call.getDouble("period") ?? 0, preferredTimescale: 90_000), times = max(1, min(200, call.getInt("times") ?? 1)), joined = times > 1 && period.seconds > 0.05
            let range = joined ? CMTimeRangeGetIntersection(track.timeRange, otherRange: CMTimeRange(start: .zero, duration: period)) : track.timeRange
            do { for i in 0..<(joined ? times : 1) { try only.insertTimeRange(range, of: track, at: CMTimeAdd(range.start, CMTimeMultiply(period, multiplier: Int32(i)))) } }
            catch { call.resolve(["id": 0]); return }
            /* 跟使用者正在聽的音樂一起出聲，不打斷它；也不會因此讓系統去中斷網頁裡的影片 */
            let session = AVAudioSession.sharedInstance()
            if session.category != .playback || !session.categoryOptions.contains(.mixWithOthers) { try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers]) }
            try? session.setActive(true)
            let length = joined ? period.seconds * Double(times) : asset.duration.seconds
            DispatchQueue.main.async {
                let s = PreviewSound(item: AVPlayerItem(asset: comp), length: length), id = self.nextSoundId; self.nextSoundId += 1
                s.watch = s.player.currentItem?.observe(\.status, options: [.new]) { [weak s] _, _ in DispatchQueue.main.async { s?.follow() } }
                self.sounds[id] = s; self.soundGuard()
                call.resolve(["id": id])
            }
        }
    }

    /// 網頁每次播、停、跳、轉回開頭，以及播放中每一秒回報一次。ago＝那個時間是幾毫秒前量的
    @objc func soundSync(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0, time = call.getDouble("time") ?? 0, playing = call.getBool("playing") ?? false
        let sent = call.getDouble("sent") ?? 0, ago = sent > 0 ? max(0, min(0.5, Date().timeIntervalSince1970 - sent / 1000)) : 0
        DispatchQueue.main.async {
            let now = ProcessInfo.processInfo.systemUptime; self.soundHeard = now
            guard let s = self.sounds[id] else { call.resolve(); return }
            s.want = playing && UIApplication.shared.applicationState != .background; s.time = max(0, time); s.at = now - ago; s.follow()
            call.resolve()
        }
    }

    @objc func soundClose(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        DispatchQueue.main.async { self.sounds.removeValue(forKey: id)?.close(); self.soundGuard(); call.resolve() }
    }

    @objc func soundState(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(["items": self.sounds.sorted { $0.key < $1.key }.map { ["id": $0.key, "playing": $0.value.player.rate != 0, "drift": $0.value.lead()] }]) }
    }

    /// 網頁超過 2.5 秒沒有回報（重新載入、被系統收掉）、或 App 進了背景：聲音一律停，不會自己一直播
    private func soundGuard() {
        if sounds.isEmpty {
            soundWatch?.invalidate(); soundWatch = nil
            if let o = soundBackground { NotificationCenter.default.removeObserver(o); soundBackground = nil }
            return
        }
        guard soundWatch == nil else { return }
        soundHeard = ProcessInfo.processInfo.systemUptime
        let hush: () -> Void = { [weak self] in self?.sounds.values.forEach { $0.want = false; $0.follow() } }
        soundWatch = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            if let self, ProcessInfo.processInfo.systemUptime - self.soundHeard > 2.5 { hush() }
        }
        soundBackground = NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in hush() }
    }

    @objc func frameClose(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        frameQueue.async { self.frameReaders.removeValue(forKey: id)?.reader?.cancelReading(); call.resolve() }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        queue.async { self.abort(id); call.resolve() }
    }

    /// 把 sources 的聲音（各自從 0 秒開始、循環到 duration）混成一軌 AAC，跟 video 的畫面（直接搬、不重新壓縮）合成新檔。
    /// 失敗回 nil＋原因。所有 append 都先確認 isReadyForMoreMediaData、寫入器還在寫（不然 AVAssetWriter 會丟例外閃退）
    private static func addAudio(video: URL, sources: [URL], duration: CMTime, done: @escaping (URL?, String) -> Void) {
        let comp = AVMutableComposition()
        for src in sources {
            let asset = AVURLAsset(url: src)
            guard let track = asset.tracks(withMediaType: .audio).first else { continue }
            let len = track.timeRange.duration
            guard len.isValid, len.seconds > 0.05, let ct = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { continue }
            var at = CMTime.zero
            var guardCount = 0
            while at < duration && guardCount < 2000 {
                let piece = CMTimeMinimum(len, duration - at)
                do { try ct.insertTimeRange(CMTimeRange(start: track.timeRange.start, duration: piece), of: track, at: at) } catch { break }
                at = at + piece; guardCount += 1
            }
        }
        let audioTracks = comp.tracks(withMediaType: .audio)
        guard !audioTracks.isEmpty else { done(nil, "原始影片都沒有聲音"); return }
        let vAsset = AVURLAsset(url: video)
        guard let vTrack = vAsset.tracks(withMediaType: .video).first,
              let hint = vTrack.formatDescriptions.first else { done(nil, "讀不到畫面"); return }
        let out = ABAIImageCore.newFileURL(ext: "mp4")
        do {
            let vReader = try AVAssetReader(asset: vAsset)
            let vOut = AVAssetReaderTrackOutput(track: vTrack, outputSettings: nil)   // 不解碼：畫面原封不動
            guard vReader.canAdd(vOut) else { done(nil, "畫面讀取器"); return }
            vReader.add(vOut)
            let aReader = try AVAssetReader(asset: comp)
            aReader.timeRange = CMTimeRange(start: .zero, duration: duration)
            let aOut = AVAssetReaderAudioMixOutput(audioTracks: audioTracks, audioSettings: [
                AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2,
                AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
            ])
            guard aReader.canAdd(aOut) else { done(nil, "聲音讀取器"); return }
            aReader.add(aOut)
            let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
            let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: (hint as! CMFormatDescription))
            vIn.expectsMediaDataInRealTime = false
            let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000,
            ])
            aIn.expectsMediaDataInRealTime = false
            guard writer.canAdd(vIn), writer.canAdd(aIn) else { done(nil, "寫入器不接受"); return }
            writer.add(vIn); writer.add(aIn)
            guard vReader.startReading(), aReader.startReading() else { done(nil, "讀取開始失敗"); return }
            guard writer.startWriting() else { done(nil, writer.error?.localizedDescription ?? "寫入開始失敗"); return }
            writer.startSession(atSourceTime: .zero)
            let group = DispatchGroup()
            var failed: String?
            let lock = NSLock()   // 兩條佇列可能同時記錯誤
            let fail = { (why: String) in lock.lock(); if failed == nil { failed = why }; lock.unlock() }
            let pump = { (input: AVAssetWriterInput, output: AVAssetReaderOutput, reader: AVAssetReader, q: DispatchQueue) in
                group.enter()
                var finished = false
                input.requestMediaDataWhenReady(on: q) {
                    if finished { return }
                    while input.isReadyForMoreMediaData {
                        guard writer.status == .writing else { fail(writer.error?.localizedDescription ?? "寫入停止"); finished = true; input.markAsFinished(); group.leave(); return }
                        if let sb = output.copyNextSampleBuffer() {
                            if !input.append(sb) { fail(writer.error?.localizedDescription ?? "寫入失敗"); finished = true; input.markAsFinished(); group.leave(); return }
                        } else {
                            if reader.status == .failed { fail(reader.error?.localizedDescription ?? "讀取失敗") }
                            finished = true; input.markAsFinished(); group.leave(); return
                        }
                    }
                }
            }
            pump(vIn, vOut, vReader, DispatchQueue(label: "abai.mux.video"))
            pump(aIn, aOut, aReader, DispatchQueue(label: "abai.mux.audio"))
            group.notify(queue: DispatchQueue(label: "abai.mux.done")) {
                lock.lock(); let f0 = failed; lock.unlock()
                if let f = f0 {
                    if writer.status == .writing { writer.cancelWriting() }
                    vReader.cancelReading(); aReader.cancelReading()
                    try? FileManager.default.removeItem(at: out)
                    done(nil, f); return
                }
                guard writer.status == .writing else { try? FileManager.default.removeItem(at: out); done(nil, writer.error?.localizedDescription ?? "寫入停止"); return }
                writer.finishWriting {
                    if writer.status == .completed { done(out, "") }
                    else { try? FileManager.default.removeItem(at: out); done(nil, writer.error?.localizedDescription ?? "完成失敗") }
                }
            }
        } catch {
            try? FileManager.default.removeItem(at: out)
            done(nil, error.localizedDescription)
        }
    }

    private func abort(_ id: Int) {
        guard let job = jobs.removeValue(forKey: id) else { return }
        if job.writer.status == .writing { job.writer.cancelWriting() }
        try? FileManager.default.removeItem(at: job.url)
        DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
    }
}
