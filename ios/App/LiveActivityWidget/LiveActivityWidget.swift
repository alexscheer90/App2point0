import ActivityKit
import SwiftUI
import UIKit
import WidgetKit

/**
 * Lock Screen and Dynamic Island presentation for Mobile #MACtion Live
 * Activities. Every value comes from the ActivityKit ContentState kept in step
 * by APNs pushes from the server. Missing scores show a dash, and stale data
 * is clearly marked instead of looking current.
 */

private extension Color {
    static let mactionNavy = Color(red: 11.0 / 255.0, green: 31.0 / 255.0, blue: 58.0 / 255.0)
    static let mactionGreen = Color(red: 14.0 / 255.0, green: 122.0 / 255.0, blue: 58.0 / 255.0)
    static let mactionGold = Color(red: 236.0 / 255.0, green: 181.0 / 255.0, blue: 52.0 / 255.0)
    static let mactionPaper = Color(red: 245.0 / 255.0, green: 247.0 / 255.0, blue: 250.0 / 255.0)
    static let mactionWarning = Color(red: 253.0 / 255.0, green: 230.0 / 255.0, blue: 138.0 / 255.0)
}

/// Game-specific deep link opened when the reader taps the Lock Screen scoreboard
/// or any Dynamic Island presentation. LiveActivityPlugin routes this URL to
/// the matching Game Details screen.
private func gameDeepLinkURL(for state: LiveActivityAttributes.ContentState) -> URL? {
    let gameId = state.gameId.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !gameId.isEmpty, gameId.count <= 128 else { return nil }
    var allowed = CharacterSet.urlPathAllowed
    allowed.remove(charactersIn: "/?#")
    guard let encoded = gameId.addingPercentEncoding(withAllowedCharacters: allowed), !encoded.isEmpty else {
        return nil
    }
    return URL(string: "mobilemaction://games/\(encoded)")
}

@main
struct LiveActivityWidgetBundle: WidgetBundle {
    var body: some Widget {
        LiveActivityWidget()
    }
}

struct LiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LiveActivityAttributes.self) { context in
            LiveActivityLockScreenView(state: context.state)
                .widgetURL(gameDeepLinkURL(for: context.state))
                .activityBackgroundTint(Color.mactionNavy)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    DynamicTeamView(
                        team: context.state.awayTeam,
                        logoKey: context.state.awayLogoKey,
                        score: context.state.awayScoreText,
                        isTrailing: false
                    )
                }
                DynamicIslandExpandedRegion(.trailing) {
                    DynamicTeamView(
                        team: context.state.homeTeam,
                        logoKey: context.state.homeLogoKey,
                        score: context.state.homeScoreText,
                        isTrailing: true
                    )
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 1) {
                        Text(context.state.awayScoreText)
                            .font(.title3.weight(.black))
                            .monospacedDigit()
                        Text("–")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(.secondary)
                        Text(context.state.homeScoreText)
                            .font(.title3.weight(.black))
                            .monospacedDigit()
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 2) {
                        HStack(spacing: 6) {
                            if context.state.isLive {
                                Circle()
                                    .fill(Color.mactionGreen)
                                    .frame(width: 6, height: 6)
                            }
                            Text(context.state.statusLabel.uppercased())
                                .font(.caption2.weight(.heavy))
                            if context.state.overtime {
                                Text("OT")
                                    .font(.caption2.weight(.black))
                                    .padding(.horizontal, 4)
                                    .padding(.vertical, 1)
                                    .background(Color.mactionGold.opacity(0.25))
                                    .clipShape(Capsule())
                            }
                        }
                        Text(statusLine(context.state))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        if context.state.isStaleNow {
                            Text("Score feed interrupted · last verified score")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(Color.mactionGold)
                        }
                    }
                }
            } compactLeading: {
                HStack(spacing: 3) {
                    MiniTeamMark(team: context.state.awayTeam, logoKey: context.state.awayLogoKey)
                    Text(context.state.awayScoreText)
                        .font(.caption.weight(.black))
                        .monospacedDigit()
                }
            } compactTrailing: {
                HStack(spacing: 3) {
                    Text(context.state.homeScoreText)
                        .font(.caption.weight(.black))
                        .monospacedDigit()
                    MiniTeamMark(team: context.state.homeTeam, logoKey: context.state.homeLogoKey)
                }
            } minimal: {
                Text("\(context.state.awayScoreText)-\(context.state.homeScoreText)")
                    .font(.caption2.weight(.black))
                    .monospacedDigit()
            }
            .keylineTint(Color.mactionGreen)
            .widgetURL(gameDeepLinkURL(for: context.state))
        }
    }

    private func statusLine(_ state: LiveActivityAttributes.ContentState) -> String {
        var parts: [String] = []
        if !state.sportLabel.isEmpty { parts.append(state.sportLabel) }
        if !state.periodLabel.isEmpty && state.isLive { parts.append(state.periodLabel) }
        if let clock = state.clock, !clock.isEmpty { parts.append(clock) }
        return parts.joined(separator: " · ")
    }
}

struct LiveActivityLockScreenView: View {
    let state: LiveActivityAttributes.ContentState

    var body: some View {
        VStack(spacing: 8) {
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(state.sportLabel.uppercased())
                        .font(.caption2.weight(.heavy))
                        .foregroundStyle(Color.mactionGold)
                    Text("MOBILE #MACTION")
                        .font(.system(size: 8, weight: .semibold))
                        .foregroundStyle(.white.opacity(0.6))
                }
                Spacer()
                HStack(spacing: 5) {
                    if state.isLive {
                        Circle()
                            .fill(Color.mactionGreen)
                            .frame(width: 7, height: 7)
                        Text("LIVE")
                            .font(.caption2.weight(.black))
                            .foregroundStyle(.white)
                    } else {
                        Text(state.statusLabel.uppercased())
                            .font(.caption2.weight(.black))
                            .foregroundStyle(.white)
                    }
                    if state.overtime {
                        Text("OT")
                            .font(.caption2.weight(.black))
                            .foregroundStyle(Color.mactionNavy)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 2)
                            .background(Color.mactionGold)
                            .clipShape(Capsule())
                    }
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(Color.white.opacity(0.12))
                .clipShape(Capsule())
            }

            HStack(alignment: .center, spacing: 6) {
                TeamColumn(
                    team: state.awayTeam,
                    logoKey: state.awayLogoKey,
                    score: state.awayScoreText
                )
                Spacer(minLength: 4)
                VStack(spacing: 2) {
                    Text(state.isLive ? state.periodLabel : state.statusLabel)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(.white.opacity(0.95))
                        .multilineTextAlignment(.center)
                    if state.isLive, let clock = state.clock, !clock.isEmpty {
                        Text(clock)
                            .font(.subheadline.weight(.black))
                            .monospacedDigit()
                            .foregroundStyle(Color.mactionGold)
                    }
                }
                .frame(minWidth: 64)
                Spacer(minLength: 4)
                TeamColumn(
                    team: state.homeTeam,
                    logoKey: state.homeLogoKey,
                    score: state.homeScoreText
                )
            }

            if let situation = state.situation, !situation.isEmpty {
                Text(situation)
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.white.opacity(0.82))
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .center)
            }

            if state.isStaleNow {
                HStack(spacing: 5) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.caption2)
                    Text("Score feed interrupted · showing last verified score")
                        .font(.caption2.weight(.semibold))
                        .lineLimit(2)
                }
                .foregroundStyle(Color.mactionWarning)
                .frame(maxWidth: .infinity, alignment: .center)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(Color.mactionWarning.opacity(0.14))
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }

            HStack(spacing: 4) {
                Image(systemName: "dot.radiowaves.left.and.right")
                    .font(.system(size: 9, weight: .bold))
                Text("Follow Live")
                    .font(.system(size: 9, weight: .bold))
                Spacer()
                if state.updatedAt > 0 {
                    Text(updatedText)
                        .font(.system(size: 9, weight: .medium))
                }
            }
            .foregroundStyle(.white.opacity(0.6))
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
    }

    private var updatedText: String {
        let seconds = state.updatedAt > 100_000_000_000 ? state.updatedAt / 1000.0 : state.updatedAt
        let formatter = DateFormatter()
        formatter.timeStyle = .short
        formatter.dateStyle = .none
        return "Updated \(formatter.string(from: Date(timeIntervalSince1970: seconds)))"
    }
}

struct TeamColumn: View {
    let team: String
    let logoKey: String?
    let score: String

    var body: some View {
        VStack(spacing: 3) {
            TeamLogoView(logoKey: logoKey, team: team, style: .lockScreen, size: 32)
            Text(team)
                .font(.caption.weight(.bold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(score)
                .font(.system(size: 30, weight: .black, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(.white)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }
}

struct DynamicTeamView: View {
    let team: String
    let logoKey: String?
    let score: String
    let isTrailing: Bool

    var body: some View {
        VStack(alignment: isTrailing ? .trailing : .leading, spacing: 3) {
            HStack(spacing: 4) {
                if isTrailing { scoreText }
                TeamLogoView(logoKey: logoKey, team: team, style: .dynamicIsland, size: 22)
                if !isTrailing { scoreText }
            }
            Text(team)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(.white.opacity(0.85))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
    }

    private var scoreText: some View {
        Text(score)
            .font(.headline.weight(.black))
            .monospacedDigit()
            .foregroundStyle(.white)
    }
}

enum TeamLogoStyle {
    case lockScreen
    case dynamicIsland

    var assetPrefix: String {
        switch self {
        case .lockScreen: return "teamlogolock"
        case .dynamicIsland: return "teamlogoisland"
        }
    }
}

/// Live Activities cannot load remote images. Team logos are bundled in the
/// widget extension's asset catalog and picked by the server-provided key.
/// A team with no bundled logo shows a clean monogram instead.
struct TeamLogoView: View {
    let logoKey: String?
    let team: String
    let style: TeamLogoStyle
    let size: CGFloat

    private var assetName: String? {
        guard let logoKey, !logoKey.isEmpty,
              logoKey.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }) else {
            return nil
        }
        return "\(style.assetPrefix)_\(logoKey)"
    }

    var body: some View {
        Group {
            if let assetName, UIImage(named: assetName) != nil {
                Image(assetName)
                    .resizable()
                    .scaledToFit()
                    .padding(1)
                    .accessibilityLabel("\(team) logo")
            } else {
                monogram
                    .accessibilityLabel(team)
            }
        }
        .frame(width: size, height: size)
        .background(Color.white.opacity(0.14))
        .clipShape(Circle())
    }

    private var monogram: some View {
        Text(String(team.prefix(1)).uppercased())
            .font(.system(size: max(10, size * 0.42), weight: .black, design: .rounded))
            .foregroundStyle(.white)
    }
}

struct MiniTeamMark: View {
    let team: String
    let logoKey: String?

    var body: some View {
        TeamLogoView(logoKey: logoKey, team: team, style: .dynamicIsland, size: 18)
    }
}
