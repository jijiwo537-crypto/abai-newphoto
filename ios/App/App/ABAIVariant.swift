//
//  ABAIVariant.swift
//  ABAI — 現在跑的是哪一個 App
//
//  「ABAI 測試」（com.abai.photo.qa）是獨立的 App：資料、草稿、設定都在自己的空間，
//  不讀寫手機相簿、沒有登入回跳。使用者的 ABAI 完全不受影響。
//

import Foundation

enum ABAIVariant {
    static let qaID = "com.abai.photo.qa"
    static let isQA = Bundle.main.bundleIdentifier == qaID
    /// 會把狀態寫下來給測試核對的版本（使用者手機上的測試版、獨立測試 App）
    static let diagnostics = isQA || Bundle.main.bundleIdentifier == "com.abai.photo.quality"
    /// 能不能碰手機相簿。獨立測試 App 一律不行，也不會跳出詢問
    static let photos = !isQA
    static let noPhotos = "ABAI 測試不使用手機相簿"
    /// 編譯時寫進去的版本編號，測試前用來核對裝的是不是同一版
    static let commit = Bundle.main.object(forInfoDictionaryKey: "ABAIBuildCommit") as? String ?? ""

    /// 獨立測試 App 只接受固定格式的測試名稱，而且版本要對得上；其他一律當成平常打開
    static func allows(_ scenario: String, commit asked: String) -> Bool {
        guard isQA else { return true }
        return commit.count == 40 && asked == commit
            && scenario.range(of: "^pro-1-qa[0-9]{8,16}-nat:[A-Za-z0-9]+(,[A-Za-z0-9]+)*$", options: .regularExpression) != nil
    }
    /// 測試 App 的「存到相簿」：成品放進自己的資料夾，只留最近 3 份
    static func keep(_ url: URL) throws -> String {
        let fm = FileManager.default, dir = fm.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("qa-saved", isDirectory: true)
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        let name = "\(Int(Date().timeIntervalSince1970 * 1000)).\(url.pathExtension)"
        try fm.copyItem(at: url, to: dir.appendingPathComponent(name))
        for old in (try fm.contentsOfDirectory(atPath: dir.path)).sorted().dropLast(3) { try? fm.removeItem(at: dir.appendingPathComponent(old)) }
        return "qa-" + name
    }
}
