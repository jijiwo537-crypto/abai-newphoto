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
import UIKit

@objc(VideoWriterPlugin)
public class VideoWriterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VideoWriterPlugin"
    public let jsName = "VideoWriter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "append", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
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
        init(writer: AVAssetWriter, input: AVAssetWriterInput, adaptor: AVAssetWriterInputPixelBufferAdaptor, url: URL, fps: Int32, width: Int, height: Int) {
            self.writer = writer; self.input = input; self.adaptor = adaptor; self.url = url; self.fps = fps; self.width = width; self.height = height
        }
    }

    private var jobs: [Int: Job] = [:]
    private var nextId = 1
    private let queue = DispatchQueue(label: "abai.videowriter", qos: .userInitiated)

    @objc func available(_ call: CAPPluginCall) {
        let hevc = AVAssetExportSession.allExportPresets().contains(AVAssetExportPresetHEVCHighestQuality)
        call.resolve(["available": true, "hevc": hevc])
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
                ])
                guard writer.canAdd(input) else { throw ABAIImageCore.CoreError.unsupported("影片編碼") }
                writer.add(input)
                guard writer.startWriting() else { throw writer.error ?? ABAIImageCore.CoreError.encode }
                writer.startSession(atSourceTime: .zero)
                let job = Job(writer: writer, input: input, adaptor: adaptor, url: url, fps: fps, width: w, height: h)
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
        guard url.path.hasPrefix(tmp), url.pathExtension.lowercased() == "jpg" else { return nil }
        if let size = attrs[.size] as? Int, size <= 0 || size > 64 * 1024 * 1024 { return nil }
        return url
    }

    private func appendFrame(_ call: CAPPluginCall, id: Int, index: Int, data: Data) {
            guard let job = self.jobs[id] else { call.reject("找不到這個輸出"); return }
            autoreleasepool {
                guard let src = CGImageSourceCreateWithData(data as CFData, nil),
                      let img = CGImageSourceCreateImageAtIndex(src, 0, nil),
                      let pool = job.adaptor.pixelBufferPool else { call.reject("畫面解不開"); return }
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
                let ok = job.adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(index), timescale: job.fps))
                if ok { job.lastIndex = index; call.resolve() } else { call.reject(job.writer.error?.localizedDescription ?? "寫入失敗") }
            }
    }

    @objc func finish(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        queue.async {
            guard let job = self.jobs.removeValue(forKey: id) else { call.reject("找不到這個輸出"); return }
            /* 編碼器已經出錯就不能 markAsFinished／finishWriting（一樣會丟例外） */
            guard job.writer.status == .writing else {
                DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
                try? FileManager.default.removeItem(at: job.url)
                call.reject(job.writer.error?.localizedDescription ?? "影片輸出失敗"); return
            }
            job.input.markAsFinished()
            job.writer.finishWriting {
                DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
                if job.writer.status == .completed { call.resolve(["path": job.url.path]) }
                else {
                    try? FileManager.default.removeItem(at: job.url)   // 沒完成的半截檔不留
                    call.reject(job.writer.error?.localizedDescription ?? "影片輸出失敗")
                }
            }
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        queue.async { self.abort(id); call.resolve() }
    }

    private func abort(_ id: Int) {
        guard let job = jobs.removeValue(forKey: id) else { return }
        if job.writer.status == .writing { job.writer.cancelWriting() }
        try? FileManager.default.removeItem(at: job.url)
        DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(job.task) }
    }
}
