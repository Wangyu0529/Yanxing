import Foundation
import UIKit
import UniformTypeIdentifiers

// Only meal fields cross this boundary. The diary and HealthKit data stay in DiaryStorage.
struct MealEnvelope: Codable, Sendable {
    struct Entry: Codable, Sendable {
        let id: String
        let date: String
        let slot: String
        let desc: String
        let image: String
    }
    let type: String
    let meals: [Entry]
    let coffee: [String: String]
    let active: [String]

    func encoded() throws -> Data {
        guard type == "phone-meals-1",
              coffee.allSatisfy({ $0.key.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil &&
                  ["default", "skip", "included"].contains($0.value) }),
              active.allSatisfy({ $0.range(of: "^[0-9a-f]{32}$", options: .regularExpression) != nil })
        else { throw DiaryIssue.message("餐食清单格式错误") }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return try encoder.encode(self)
    }
}

actor MealExchange {
    static let folderName = "燕行餐食"
    private let fm = FileManager.default

    private func localFolder() throws -> URL {
        var url = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask,
                             appropriateFor: nil, create: true).appendingPathComponent("Yanxing", isDirectory: true)
        try fm.createDirectory(at: url, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
        return url
    }
    private func bookmarkURL() throws -> URL { try localFolder().appendingPathComponent("MealFolder.bookmark") }
    func enabled() throws -> Bool { try fm.fileExists(atPath: bookmarkURL().path) }

    func choose(_ url: URL) throws {
        guard url.lastPathComponent == Self.folderName, url.startAccessingSecurityScopedResource() else {
            throw DiaryIssue.message("请在 iCloud 云盘中选择名为「燕行餐食」的文件夹。")
        }
        defer { url.stopAccessingSecurityScopedResource() }
        try remember(url)
    }
    private func remember(_ url: URL) throws {
        let data = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
        try data.write(to: bookmarkURL(), options: [.atomic, .completeFileProtection])
    }
    func forget() throws {
        if try enabled() { try fm.removeItem(at: bookmarkURL()) }
    }

    private func coordinated(_ url: URL, write: Bool, body: (URL) throws -> Void) throws {
        let coordinator = NSFileCoordinator(filePresenter: nil)
        var issue: NSError?
        var thrown: Error?
        if write {
            coordinator.coordinate(writingItemAt: url, options: .forReplacing, error: &issue) { target in
                do { try body(target) } catch { thrown = error }
            }
        } else {
            coordinator.coordinate(readingItemAt: url, options: [], error: &issue) { source in
                do { try body(source) } catch { thrown = error }
            }
        }
        if let e = issue { throw e }
        if let e = thrown { throw e }
    }

    private func saveIfChanged(_ data: Data, to url: URL) throws {
        if (try? Data(contentsOf: url)) != data {
            try data.write(to: url, options: [.atomic, .completeFileProtection])
        }
    }
    private func resultString(_ url: URL) throws -> String {
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size < 16_000_000 else { throw DiaryIssue.message("餐食结果文件过大") }
        return try String(contentsOf: url, encoding: .utf8)
    }

    // A local copy allows a wired handoff even when iCloud is full or temporarily unavailable.
    func exchange(_ envelope: MealEnvelope) throws -> [String: String] {
        let data = try envelope.encoded()
        let local = try localFolder()
        try saveIfChanged(data, to: local.appendingPathComponent("Meals.json"))
        var response = ["state": "local"]
        let wired = local.appendingPathComponent("Results.json")
        if fm.fileExists(atPath: wired.path) { response["wired"] = try? resultString(wired) }
        guard try enabled() else { return response }
        response["state"] = "retry"
        do {
            var stale = false
            let url = try URL(resolvingBookmarkData: Data(contentsOf: bookmarkURL()), options: [.withoutUI],
                              relativeTo: nil, bookmarkDataIsStale: &stale)
            guard url.lastPathComponent == Self.folderName, url.startAccessingSecurityScopedResource() else {
                response["state"] = "reselect"
                return response
            }
            defer { url.stopAccessingSecurityScopedResource() }
            if stale { try remember(url) }
            let results = url.appendingPathComponent("燕行结果.json")
            if fm.fileExists(atPath: results.path) {
                try? fm.startDownloadingUbiquitousItem(at: results)
                try coordinated(results, write: false) { response["cloud"] = try resultString($0) }
            }
            let inbox = url.appendingPathComponent("手机餐食.json")
            try coordinated(inbox, write: true) { try saveIfChanged(data, to: $0) }
            response["state"] = "saved"
            if let meta = try? inbox.resourceValues(forKeys: [.ubiquitousItemUploadingErrorKey, .ubiquitousItemIsUploadedKey]) {
                if meta.ubiquitousItemUploadingError != nil { response["state"] = "retry" }
                else if meta.ubiquitousItemIsUploaded == true { response["state"] = "uploaded" }
            }
        } catch {
            response["state"] = "retry"
        }
        return response
    }
}

@MainActor
final class FolderPicker: NSObject, UIDocumentPickerDelegate {
    private var continuation: CheckedContinuation<URL?, Never>?

    func select(from controller: UIViewController) async throws -> URL? {
        guard continuation == nil, controller.presentedViewController == nil else {
            throw DiaryIssue.message("请先关闭当前弹窗")
        }
        return await withCheckedContinuation { continuation in
            self.continuation = continuation
            let panel = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
            panel.delegate = self
            panel.allowsMultipleSelection = false
            panel.modalPresentationStyle = .fullScreen
            controller.present(panel, animated: true)
        }
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(nil)
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(urls.first)
    }
    private func finish(_ url: URL?) {
        continuation?.resume(returning: url)
        continuation = nil
    }
}
