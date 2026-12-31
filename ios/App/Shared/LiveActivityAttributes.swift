import Foundation
import ActivityKit

/**
 * Shared ActivityKit attributes for the iPhone app and its Live Activity widget.
 *
 * The field names in ContentState match shared/liveActivities.ts. The server
 * sends the same object inside `aps.content-state` for every APNs liveactivity
 * push, so a changed field here must also change there.
 */
@available(iOS 16.2, *)
public struct LiveActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var gameId: String
        public var sportId: String
        public var sportLabel: String
        public var awayTeam: String
        public var homeTeam: String
        public var awayLogo: String?
        public var homeLogo: String?
        /// Bundled widget logo asset key for MAC schools (for example "toledo").
        public var awayLogoKey: String?
        public var homeLogoKey: String?
        public var awayScore: Int?
        public var homeScore: Int?
        public var status: String
        public var statusLabel: String
        public var periodLabel: String
        public var clock: String?
        public var overtime: Bool
        public var situation: String?
        public var stale: Bool
        /** Epoch milliseconds of the last verified source update. */
        public var updatedAt: Double
        /** The activity shows a delayed warning after this many ms without a newer push. */
        public var staleAfterMs: Int
        public var source: String?
    }

    /** Client-generated id used to match the activity with the server row. */
    public var activityId: String
    public var gameId: String

    public init(activityId: String, gameId: String) {
        self.activityId = activityId
        self.gameId = gameId
    }
}

@available(iOS 16.2, *)
public extension LiveActivityAttributes.ContentState {
    /**
     * True when the server marked the score stale, or when no verified update
     * has arrived within the freshness window. The widget never presents an
     * old score as current.
     */
    var isStaleNow: Bool {
        if stale { return true }
        guard updatedAt > 0 else { return true }
        let updatedSeconds = updatedAt > 100_000_000_000 ? updatedAt / 1000.0 : updatedAt
        let age = Date().timeIntervalSince1970 - updatedSeconds
        return age > Double(max(30, staleAfterMs)) / 1000.0
    }

    var awayScoreText: String {
        awayScore.map(String.init) ?? "–"
    }

    var homeScoreText: String {
        homeScore.map(String.init) ?? "–"
    }

    var isLive: Bool {
        status == "live"
    }
}
