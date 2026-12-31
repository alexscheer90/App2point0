import Foundation
import Capacitor
import ActivityKit

/**
 * Native Live Activities bridge for the iPhone and iPad app.
 *
 * The web app starts, updates and ends an activity through this plugin. APNs
 * liveactivity pushes from the server update the Lock Screen and Dynamic
 * Island while the app is closed; ActivityKit keeps the ContentState in step
 * with the payload. Live Activity push tokens are delivered to JavaScript via
 * the "token" event and are stored by the server apart from normal alert
 * tokens.
 */
@objc(LiveActivityPlugin)
public class LiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveActivityPlugin"
    public let jsName = "LiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endAll", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getActive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumePendingLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getPendingLink", returnType: CAPPluginReturnPromise),
    ]

    private static weak var activeInstance: LiveActivityPlugin?
    private static var pendingLink: String?
    private static let linkScheme = "mobilemaction"
    private static let allowedLinkRoots: Set<String> = [
        "games", "schools", "podcasts", "podcast", "highlights", "blogs",
        "scenarios", "championships", "news", "scores", "standings", "settings", "today",
    ]

    private var tokenTasks: [String: Task<Void, Never>] = [:]
    private var stateTasks: [String: Task<Void, Never>] = [:]

    @objc override public func load() {
        LiveActivityPlugin.activeInstance = self
    }

    private enum LiveActivityPluginError: LocalizedError {
        case unsupported
        case activitiesDisabled
        case missingArgument(String)
        case invalidState
        case activityNotFound

        var errorDescription: String? {
            switch self {
            case .unsupported:
                return "Live Activities need iOS 16.2 or newer."
            case .activitiesDisabled:
                return "Live Activities are turned off. Turn on Live Activities for Mobile #MACtion in iPhone Settings, then try again."
            case .missingArgument(let name):
                return "Missing \(name)."
            case .invalidState:
                return "The live score data is not valid."
            case .activityNotFound:
                return "This live activity is no longer active."
            }
        }
    }

    @objc func isSupported(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            let enabled = ActivityAuthorizationInfo().areActivitiesEnabled
            call.resolve([
                "supported": enabled,
                "reason": enabled ? "" : "Live Activities are turned off. Turn on Live Activities for Mobile #MACtion in iPhone Settings, then try again.",
                "pushTokens": true,
            ])
        } else {
            call.resolve([
                "supported": false,
                "reason": "Live Activities need iOS 16.2 or newer.",
                "pushTokens": false,
            ])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.reject(LiveActivityPluginError.unsupported.localizedDescription, "unsupported")
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            call.reject(
                LiveActivityPluginError.activitiesDisabled.localizedDescription,
                "activities_disabled"
            )
            return
        }
        guard let activityId = call.getString("activityId"), !activityId.isEmpty else {
            call.reject(LiveActivityPluginError.missingArgument("activityId").localizedDescription, "invalid_argument")
            return
        }
        guard let gameId = call.getString("gameId"), !gameId.isEmpty else {
            call.reject(LiveActivityPluginError.missingArgument("gameId").localizedDescription, "invalid_argument")
            return
        }
        guard let stateDictionary = call.options["state"] as? [String: Any] else {
            call.reject(LiveActivityPluginError.missingArgument("state").localizedDescription, "invalid_argument")
            return
        }

        let state: LiveActivityAttributes.ContentState
        do {
            state = try decodeState(stateDictionary)
        } catch {
            call.reject(LiveActivityPluginError.invalidState.localizedDescription, "invalid_state")
            return
        }

        Task { @MainActor [weak self] in
            guard let self else { return }
            do {
                let attributes = LiveActivityAttributes(activityId: activityId, gameId: gameId)
                let content = ActivityContent(state: state, staleDate: self.staleDate(for: state))
                if let existing = self.findActivity(activityId) {
                    await existing.update(content)
                    self.observe(existing)
                    call.resolve([
                        "activityId": activityId,
                        "started": false,
                        "pushTokens": true,
                    ])
                    return
                }
                let activity = try Activity<LiveActivityAttributes>.request(
                    attributes: attributes,
                    content: content,
                    pushType: .token
                )
                self.observe(activity)
                call.resolve([
                    "activityId": activityId,
                    "started": true,
                    "pushTokens": true,
                ])
            } catch {
                call.reject(
                    "Could not start Live Activity: \(error.localizedDescription)",
                    "start_failed"
                )
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.reject(LiveActivityPluginError.unsupported.localizedDescription, "unsupported")
            return
        }
        guard let activityId = call.getString("activityId"), !activityId.isEmpty else {
            call.reject(LiveActivityPluginError.missingArgument("activityId").localizedDescription, "invalid_argument")
            return
        }
        guard let stateDictionary = call.options["state"] as? [String: Any] else {
            call.reject(LiveActivityPluginError.missingArgument("state").localizedDescription, "invalid_argument")
            return
        }
        let state: LiveActivityAttributes.ContentState
        do {
            state = try decodeState(stateDictionary)
        } catch {
            call.reject(LiveActivityPluginError.invalidState.localizedDescription, "invalid_state")
            return
        }

        Task { @MainActor [weak self] in
            guard let self else { return }
            guard let activity = self.findActivity(activityId) else {
                call.reject(LiveActivityPluginError.activityNotFound.localizedDescription, "activity_not_found")
                return
            }
            let content = ActivityContent(state: state, staleDate: self.staleDate(for: state))
            await activity.update(content)
            self.observe(activity)
            call.resolve(["activityId": activityId, "updated": true])
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["activityId": call.getString("activityId") ?? "", "ended": false])
            return
        }
        guard let activityId = call.getString("activityId"), !activityId.isEmpty else {
            call.reject(LiveActivityPluginError.missingArgument("activityId").localizedDescription, "invalid_argument")
            return
        }
        let suppliedState: LiveActivityAttributes.ContentState?
        if let stateDictionary = call.options["state"] as? [String: Any] {
            do {
                suppliedState = try decodeState(stateDictionary)
            } catch {
                call.reject(LiveActivityPluginError.invalidState.localizedDescription, "invalid_state")
                return
            }
        } else {
            suppliedState = nil
        }
        let immediate = call.getBool("immediate") ?? false

        Task { @MainActor [weak self] in
            guard let self else { return }
            guard let activity = self.findActivity(activityId) else {
                self.cancelTasks(activityId)
                call.resolve(["activityId": activityId, "ended": true])
                return
            }
            let finalState = suppliedState ?? activity.content.state
            let content = ActivityContent(state: finalState, staleDate: self.staleDate(for: finalState))
            let policy: ActivityUIDismissalPolicy = immediate
                ? .immediate
                : .after(Date().addingTimeInterval(4 * 60 * 60))
            await activity.end(content, dismissalPolicy: policy)
            self.cancelTasks(activityId)
            call.resolve(["activityId": activityId, "ended": true])
        }
    }

    @objc func endAll(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["ended": 0])
            return
        }
        Task { @MainActor [weak self] in
            guard let self else { return }
            let activities = Activity<LiveActivityAttributes>.activities
            for activity in activities {
                let state = activity.content.state
                let content = ActivityContent(state: state, staleDate: self.staleDate(for: state))
                await activity.end(content, dismissalPolicy: .immediate)
                self.cancelTasks(activity.attributes.activityId)
            }
            call.resolve(["ended": activities.count])
        }
    }

    @objc func getActive(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["activities": [], "supported": false])
            return
        }
        let active = Activity<LiveActivityAttributes>.activities.filter { activity in
            activity.activityState == .active || activity.activityState == .stale
        }
        var result: [[String: Any]] = []
        for activity in active {
            // Reattach token and state observers after a process launch so a
            // rotated Live Activity push token still reaches the server.
            self.observe(activity)
            var item: [String: Any] = [
                "activityId": activity.attributes.activityId,
                "gameId": activity.attributes.gameId,
            ]
            if let state = try? encodeState(activity.content.state) {
                item["state"] = state
            }
            if let tokenData = activity.pushToken {
                let token = tokenData.map { String(format: "%02x", $0) }.joined()
                if !token.isEmpty {
                    item["pushToken"] = token
                }
            }
            result.append(item)
        }
        call.resolve(["activities": result, "supported": ActivityAuthorizationInfo().areActivitiesEnabled])
    }

    // MARK: - Live Activity deep links

    /// Route a widget tap URL (for example mobilemaction://games/401234567) to
    /// the matching in-app path. Returns true when the URL was accepted.
    @discardableResult
    public static func handleOpenURL(_ url: URL) -> Bool {
        guard let path = appPath(from: url) else { return false }
        pendingLink = path
        activeInstance?.deliverPendingLinkIfListening()
        return true
    }

    private static func appPath(from url: URL) -> String? {
        guard let scheme = url.scheme?.lowercased() else { return nil }
        var path = ""
        if scheme == linkScheme {
            let host = (url.host ?? "").lowercased()
            if host.isEmpty || host == "app" {
                path = url.path
            } else if allowedLinkRoots.contains(host) {
                path = "/" + host + url.path
            } else {
                return nil
            }
        } else if scheme == "https" || scheme == "http" {
            path = url.path
        } else {
            return nil
        }
        if let query = url.query, !query.isEmpty {
            path += "?" + query
        }
        return isAllowedAppPath(path) ? path : nil
    }

    private static func isAllowedAppPath(_ value: String) -> Bool {
        guard value.hasPrefix("/"), !value.hasPrefix("//"), value.count <= 2048, !value.contains("#") else {
            return false
        }
        let pathOnly = value
            .split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
            .first
            .map { String($0) } ?? value
        let parts = pathOnly.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        guard parts.count >= 2, parts[0].isEmpty else { return false }
        let root = parts[1]
        guard allowedLinkRoots.contains(root) else { return false }
        switch root {
        case "games", "schools", "highlights":
            return parts.count == 3 && !parts[2].isEmpty
        case "podcasts":
            return parts.count == 2 || (parts.count == 3 && !parts[2].isEmpty)
        case "podcast":
            return parts.count == 2
        case "blogs":
            return parts.count == 4 && !parts[2].isEmpty && !parts[3].isEmpty
        case "news":
            return parts.count == 2 || (parts.count == 3 && parts[2] == "article")
        default:
            return parts.count == 2
        }
    }

    private func deliverPendingLinkIfListening() {
        guard let path = LiveActivityPlugin.pendingLink, hasListeners("liveActivityLink") else { return }
        LiveActivityPlugin.pendingLink = nil
        notifyListeners("liveActivityLink", data: ["path": path, "url": path])
    }

    @objc func consumePendingLink(_ call: CAPPluginCall) {
        let link = LiveActivityPlugin.pendingLink
        LiveActivityPlugin.pendingLink = nil
        call.resolve([
            "path": link ?? "",
            "url": link ?? "",
        ])
    }

    @objc func getPendingLink(_ call: CAPPluginCall) {
        consumePendingLink(call)
    }

    // MARK: - Helpers

    @available(iOS 16.2, *)
    private func findActivity(_ activityId: String) -> Activity<LiveActivityAttributes>? {
        Activity<LiveActivityAttributes>.activities.first {
            $0.attributes.activityId == activityId
        }
    }

    @available(iOS 16.2, *)
    private func staleDate(for state: LiveActivityAttributes.ContentState) -> Date {
        if state.stale { return Date() }
        let updatedSeconds = state.updatedAt > 100_000_000_000
            ? state.updatedAt / 1000.0
            : state.updatedAt
        let staleAt = Date(
            timeIntervalSince1970: updatedSeconds + Double(max(30, state.staleAfterMs)) / 1000.0
        )
        // Never give the system a stale date in the past unless the data is stale.
        return max(staleAt, Date().addingTimeInterval(30))
    }

    @available(iOS 16.2, *)
    private func decodeState(_ dictionary: [String: Any]) throws -> LiveActivityAttributes.ContentState {
        let data = try JSONSerialization.data(withJSONObject: dictionary, options: [])
        return try JSONDecoder().decode(LiveActivityAttributes.ContentState.self, from: data)
    }

    @available(iOS 16.2, *)
    private func encodeState(_ state: LiveActivityAttributes.ContentState) throws -> [String: Any] {
        let data = try JSONEncoder().encode(state)
        let object = try JSONSerialization.jsonObject(with: data, options: [])
        guard let dictionary = object as? [String: Any] else {
            throw LiveActivityPluginError.invalidState
        }
        return dictionary
    }

    @available(iOS 16.2, *)
    private func observe(_ activity: Activity<LiveActivityAttributes>) {
        let activityId = activity.attributes.activityId

        tokenTasks[activityId]?.cancel()
        tokenTasks[activityId] = Task { [weak self] in
            var lastToken = ""
            // Send the token that already exists after a launch or reattach,
            // then send every rotation from ActivityKit.
            if let current = activity.pushToken {
                let token = current.map { String(format: "%02x", $0) }.joined()
                if !token.isEmpty {
                    lastToken = token
                    await MainActor.run {
                        self?.notifyListeners("token", data: [
                            "activityId": activityId,
                            "token": token,
                        ])
                    }
                }
            }
            for await tokenData in activity.pushTokenUpdates {
                let token = tokenData.map { String(format: "%02x", $0) }.joined()
                if token.isEmpty || token == lastToken { continue }
                lastToken = token
                await MainActor.run {
                    self?.notifyListeners("token", data: [
                        "activityId": activityId,
                        "token": token,
                    ])
                }
            }
        }

        stateTasks[activityId]?.cancel()
        stateTasks[activityId] = Task { [weak self] in
            for await activityState in activity.activityStateUpdates {
                let name: String
                switch activityState {
                case .active:
                    name = "active"
                case .ended:
                    name = "ended"
                case .dismissed:
                    name = "dismissed"
                @unknown default:
                    name = "unknown"
                }
                await MainActor.run {
                    self?.notifyListeners("activityState", data: [
                        "activityId": activityId,
                        "state": name,
                    ])
                    if name == "ended" || name == "dismissed" {
                        self?.cancelTasks(activityId)
                    }
                }
            }
        }
    }

    private func cancelTasks(_ activityId: String) {
        tokenTasks[activityId]?.cancel()
        tokenTasks.removeValue(forKey: activityId)
        stateTasks[activityId]?.cancel()
        stateTasks.removeValue(forKey: activityId)
    }
}
