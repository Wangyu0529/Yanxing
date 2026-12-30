import SwiftUI
import UIKit
import WebKit
import UserNotifications
import BackgroundTasks

// The system chooses the actual launch time. No timers or network transfers run in the background.
@MainActor
enum DailyHealth {
    static let identifier = "com.example.yanxing.daily.previous-day"
    static let scheduler = BGTaskScheduler.shared
    static func register() {
        scheduler.register(forTaskWithIdentifier: identifier, using: .main) { task in
            Task { @MainActor in
                let job = Task { @MainActor () -> Bool in
                    do {
                        guard UIApplication.shared.isProtectedDataAvailable else {
                            _ = schedule(retry: true)
                            return false
                        }
                        let storage = DiaryStorage()
                        guard try storage.autoEnabled() else { cancel(); return true }
                        let scheduled = schedule()
                        let packet = try await HealthReader().recent(interactive: false)
                        try Task.checkCancellation()
                        guard try storage.autoEnabled() else { cancel(); return true }
                        let saved = try storage.mergePrevious(packet)
                        _ = try storage.storeActivity(packet, schedule: saved ? scheduled : schedule(retry: true))
                        return saved
                    } catch {
                        if !Task.isCancelled { _ = schedule(retry: true) }
                        return false
                    }
                }
                task.expirationHandler = { job.cancel() }
                let ok = await job.value
                task.setTaskCompleted(success: ok)
            }
        }
    }

    static func cancel() { scheduler.cancel(taskRequestWithIdentifier: identifier) }

    @discardableResult static func schedule(retry: Bool = false) -> String {
        guard UIApplication.shared.backgroundRefreshStatus == .available else { return "disabled" }
        let req = BGAppRefreshTaskRequest(identifier: identifier)
        req.earliestBeginDate = DayMath.nextRefresh(after: Date(), retry: retry)
        do {
            try scheduler.submit(req)
            return "scheduled"
        } catch { return "unavailable" }
    }
}

@main
struct YanxingApp: App {
    @UIApplicationDelegateAdaptor(Notifications.self) private var notifications
    var body: some Scene {
        WindowGroup {
            DiaryView().ignoresSafeArea(.container, edges: .all).preferredColorScheme(.light)
        }
    }
}

final class Notifications: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        DailyHealth.register()
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}

struct DiaryView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> DiaryController { DiaryController() }
    func updateUIViewController(_ uiViewController: DiaryController, context: Context) {}
    static func dismantleUIViewController(_ controller: DiaryController, coordinator: ()) {
        controller.browser.configuration.userContentController.removeScriptMessageHandler(forName: "yanxing", contentWorld: .page)
    }
}

@MainActor
final class DiaryController: UIViewController, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    private(set) var browser: WKWebView!
    private let storage = DiaryStorage()
    private let pair = PairSession()
    private let health = HealthReader()
    private let exchange = MealExchange()
    private let folderPicker = FolderPicker()
    private var index: URL?

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "yanxing")
        browser = WKWebView(frame: .zero, configuration: config)
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.uiDelegate = self
        browser.navigationDelegate = self
        view = browser
        index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web")
        if let index {
            browser.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
        } else {
            let label = UILabel()
            label.text = "未找到 web 资源，请检查工程的 Copy Bundle Resources。"
            label.numberOfLines = 0
            view = label
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        let u = navigationAction.request.url
        let allowed = u?.isFileURL == true && u?.standardizedFileURL.path == index?.standardizedFileURL.path
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        let panel = UIAlertController(title: "燕行", message: message, preferredStyle: .alert)
        panel.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        panel.addAction(UIAlertAction(title: "继续", style: .default) { _ in completionHandler(true) })
        present(panel, animated: true)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.webView === browser,
              browser.url?.standardizedFileURL.path == index?.standardizedFileURL.path, index != nil,
              let input = message.body as? [String: Any], let op = input["op"] as? String else {
            replyHandler(nil, "无效来源")
            return
        }
        Task { @MainActor in
            do {
                let output: Any
                switch op {
                case "load": output = try storage.load()
                case "save":
                    guard let changes = input["changes"] as? [String: Any] else { throw DiaryIssue.message("记录无效") }
                    try storage.save(changes)
                    if let prefs = changes["settings"] as? [String: Any], let on = prefs["autoHealth"] as? Bool {
                        if on { DailyHealth.schedule() } else { DailyHealth.cancel() }
                    }
                    output = true
                case "pairState": output = pair.base
                case "mealFolder": output = try await exchange.enabled()
                case "selectMealFolder":
                    if let url = try await folderPicker.select(from: self) {
                        try await exchange.choose(url)
                        output = true
                    } else { output = false }
                case "forgetMealFolder":
                    try await exchange.forget()
                    output = true
                case "exchangeMeals":
                    guard let packet = input["packet"] as? [String: Any] else {
                        throw DiaryIssue.message("没有可用餐食")
                    }
                    let data = try JSONSerialization.data(withJSONObject: packet)
                    output = try await exchange.exchange(JSONDecoder().decode(MealEnvelope.self, from: data))
                case "pair": output = try await pair.pair(input["url"] as? String ?? "")
                case "disconnect": pair.clear(); output = true
                case "network":
                    output = try await pair.post(input["path"] as? String ?? "", input["data"] as? [String: Any] ?? [:])
                case "health": output = try await health.read(input["date"] as? String ?? "")
                case "recentHealth":
                    let activity = try await health.recent(interactive: input["interactive"] as? Bool == true)
                    let mode = try storage.autoEnabled() ? DailyHealth.schedule() : "off"
                    output = try storage.storeActivity(activity, schedule: mode)
                case "clearActivity":
                    DailyHealth.cancel()
                    try storage.clearActivity()
                    output = true
                case "alerts":
                    try await Reminders.apply(input["times"] as? [String] ?? [])
                    output = true
                case "export":
                    guard let str = input["data"] as? String else { throw DiaryIssue.message("备份无效") }
                    try share(Data(str.utf8), meal: (input["name"] as? String)?.hasPrefix("燕行餐食-") == true)
                    output = true
                default: throw DiaryIssue.message("暂不支持此操作")
                }
                replyHandler(output,nil)
            } catch { replyHandler(nil,error.localizedDescription) }
        }
    }

    private func share(_ data: Data, meal: Bool) throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent((meal ? "燕行餐食-" : "燕行备份-") + String(UUID().uuidString.prefix(8)) + ".json")
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        let panel = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        panel.popoverPresentationController?.sourceView = view
        panel.popoverPresentationController?.sourceRect = view.bounds
        panel.completionWithItemsHandler = { _,_,_,_ in try? FileManager.default.removeItem(at: file) }
        present(panel, animated: true)
    }
}
