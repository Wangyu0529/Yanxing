import Foundation
import UserNotifications

final class DiaryStorage {
    private let manager = FileManager.default
    private func file() throws -> URL {
        var folder = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                     appropriateFor: nil, create: true).appendingPathComponent("Yanxing", isDirectory: true)
        try manager.createDirectory(at: folder, withIntermediateDirectories: true)
        var props = URLResourceValues()
        props.isExcludedFromBackup = true
        try folder.setResourceValues(props)
        return folder.appendingPathComponent("diary.json")
    }

    private func activityURL() throws -> URL {
        try file().deletingLastPathComponent().appendingPathComponent("Activity.json")
    }

    func clearActivity() throws {
        let url = try activityURL()
        if manager.fileExists(atPath: url.path) { try manager.removeItem(at: url) }
    }

    func autoEnabled() throws -> Bool {
        let records = try load()
        if let on = (records["settings"] as? [String: Any])?["autoHealth"] as? Bool { return on }
        return records.values.contains { row in
            guard let d = row as? [String: Any], let h = d["health"] as? [String: Any] else { return false }
            return !h.isEmpty
        }
    }

    // Synchronous main-actor read/modify/write preserves meals, manual overrides and other edits.
    func mergePrevious(_ packet: HealthReader.Activity) throws -> Bool {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .current
        let today = try DayMath.anchor(packet.today, calendar: cal)
        let records = try load()
        var updates: [String: Any] = [:]
        var refreshed = false
        for (key, row) in packet.days where key < packet.today {
            guard !row.metrics.isEmpty || !row.sessions.isEmpty else { continue }
            var d = records[key] as? [String: Any] ?? [:]
            if d["archive"] as? Bool == true { continue }
            var metrics = d["health"] as? [String: Any] ?? [:]
            if metrics["distance"] == nil && metrics["strength"] == nil && metrics["minutes"] == nil &&
               (row.metrics["distance"] != nil || row.metrics["strength"] != nil || row.metrics["minutes"] != nil) {
                d.removeValue(forKey: "rest")
            }
            for (field, value) in row.metrics { metrics[field] = value }
            d["health"] = metrics
            if row.metrics["steps"] != nil { d["activityComplete"] = true }
            if !row.sessions.isEmpty {
                d["workouts"] = try JSONSerialization.jsonObject(with: JSONEncoder().encode(row.sessions))
            }
            updates[key] = d
            if try DayMath.anchor(key, calendar: cal) == cal.date(byAdding: .day, value: -1, to: today) {
                refreshed = true
            }
        }
        if !updates.isEmpty { try save(updates) }
        return refreshed
    }

    // This separate, device-local file is the only file the paired Mac needs.
    // Only approved numeric measurements and workout types are included, never notes or images.
    func storeActivity(_ activity: HealthReader.Activity, schedule: String) throws -> [String: Any] {
        let data = try JSONEncoder().encode(activity)
        guard var packet = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { throw DiaryIssue.message("健康摘要生成失败") }
        let records = try load()
        var manual: [String: [String: Double]] = [:]
        for key in Array(activity.days.keys) + activity.failed {
            guard let day = records[key] as? [String: Any] else { continue }
            var values: [String: Double] = [:]
            for field in ["weight","waist","narrow","sleep","steps","active","restHR","minutes",
                          "distance","runHR","strength","pullKg","effort"] {
                if let n = day[field] as? Double, n.isFinite { values[field] = n }
            }
            if let lift = day["lift"] as? [String: Any], let split = lift["type"] as? Int,
               (1...3).contains(split) { values["split"] = Double(split) }
            if day["rest"] as? Bool == true { values["rest"] = 1 }
            if !values.isEmpty { manual[key] = values }
        }
        packet["manual"] = manual
        packet["background"] = schedule
        let out = try JSONSerialization.data(withJSONObject: packet, options: [.sortedKeys])
        try out.write(to: activityURL(), options: [.atomic, .completeFileProtection])
        return packet
    }

    func load() throws -> [String: Any] {
        let url = try file()
        if !manager.fileExists(atPath: url.path) { return [:] }
        guard let map = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
        else { throw DiaryIssue.message("本机记录损坏，未写入。") }
        return map
    }

    func save(_ changes: [String: Any]) throws {
        var existing = try load()
        existing.merge(changes) { _, new in new }
        let data = try JSONSerialization.data(withJSONObject: existing)
        try data.write(to: file(), options: [.atomic, .completeFileProtection])
    }
}

final class PairSession: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    private(set) var base = ""
    private var token = ""
    private lazy var session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)

    func clear() { base = ""; token = "" }

    // Accept exactly a private IPv4 address and a transient key from the Mac. Never follow redirects.
    func pair(_ input: String) async throws -> String {
        let address = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let c = URLComponents(string: address), c.scheme == "http", let host = c.host,
              let port = c.port, (1024...65535).contains(port), c.user == nil, c.password == nil,
              c.path == "/", c.query == nil, let fragment = c.fragment,
              fragment.range(of: "^key=[0-9a-f]{40}$", options: .regularExpression) != nil
        else { throw DiaryIssue.message("请粘贴完整的 Mac 配对地址。") }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false).compactMap { UInt8($0) }
        guard parts.count == 4, parts.map({ String($0) }).joined(separator: ".") == host,
              parts[0] == 10 || (parts[0] == 192 && parts[1] == 168) ||
                  (parts[0] == 172 && (16...31).contains(parts[1]))
        else { throw DiaryIssue.message("只接受私人局域网地址。") }
        base = "http://" + host + ":" + String(port)
        token = String(fragment.dropFirst(4))
        do { _ = try await post("results", ["ids": [String]()]) }
        catch { clear(); throw error }
        return base
    }

    func post(_ path: String, _ data: [String: Any]) async throws -> Any {
        guard !token.isEmpty, ["meal","results"].contains(path), let url = URL(string: base + "/" + path)
        else { throw DiaryIssue.message("请先连接 Mac。") }
        var request = URLRequest(url: url, timeoutInterval: 18)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(token, forHTTPHeaderField: "X-Yanxing")
        request.httpBody = try JSONSerialization.data(withJSONObject: data)
        let (bytes, response) = try await session.data(for: request)
        guard let result = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw DiaryIssue.message("Mac 未接收，请检查网络或重新配对。")
        }
        return result
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum Reminders {
    static let labels = ["晨重与睡眠", "记录午餐", "记录晚餐", "训练与护肤复盘"]
    static func apply(_ times: [String]) async throws {
        let center = UNUserNotificationCenter.current()
        let ids = labels.indices.map { "yanxing.daily." + String($0) }
        if times.isEmpty {
            center.removePendingNotificationRequests(withIdentifiers: ids)
            return
        }
        guard times.count == 4, try await center.requestAuthorization(options: [.alert, .sound]) else {
            throw DiaryIssue.message("请在系统设置中允许燕行通知。")
        }
        var requests = [UNNotificationRequest]()
        for (i,t) in times.enumerated() {
            let components = t.split(separator: ":").compactMap { Int($0) }
            guard components.count == 2, (0...23).contains(components[0]), (0...59).contains(components[1])
            else { throw DiaryIssue.message("提醒时间无效。") }
            let info = UNMutableNotificationContent()
            info.title = "燕行"
            info.body = labels[i]
            info.sound = .default
            let trigger = UNCalendarNotificationTrigger(dateMatching: DateComponents(hour: components[0],
                                                                                     minute: components[1]), repeats: true)
            requests.append(UNNotificationRequest(identifier: ids[i], content: info, trigger: trigger))
        }
        for r in requests { try await center.add(r) }
    }
}
