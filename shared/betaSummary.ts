/**
 * Format the admin beta summary (`GET /api/beta/summary`) as plain Markdown
 * text for the beta owner. The summary covers engagement, errors, feedback,
 * feed reliability and API timings in one place.
 */

type AnyRecord = Record<string, any>;

function numberText(value: unknown, fallback = "not reported"): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : fallback;
}

function percentText(rate: unknown): string {
  return typeof rate === "number" && Number.isFinite(rate) ? `${rate}%` : "not enough data yet";
}

function shortTime(value: unknown): string {
  if (typeof value !== "string" || !value) return "never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "never";
  return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function oneLine(value: unknown, limit = 160): string {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "(no message)";
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

export function formatBetaSummary(summary: AnyRecord): string {
  const engagement = summary?.engagement ?? {};
  const retention = engagement.retention ?? {};
  const d1 = retention.d1 ?? {};
  const d7 = retention.d7 ?? {};
  const errors = summary?.errors ?? {};
  const feedback = summary?.feedback ?? {};
  const feeds: AnyRecord[] = Array.isArray(summary?.feeds) ? summary.feeds : [];
  const feedSummary = summary?.feedSummary ?? {};
  const platforms: AnyRecord[] = Array.isArray(engagement.platforms) ? engagement.platforms : [];
  const features: AnyRecord[] = Array.isArray(engagement.featureUsage) ? engagement.featureUsage : [];
  const daily: AnyRecord[] = Array.isArray(engagement.dailyActive) ? engagement.dailyActive : [];
  const crashes: AnyRecord[] = Array.isArray(errors.recentCrashes) ? errors.recentCrashes : [];
  const feedbackRows: AnyRecord[] = Array.isArray(feedback.recentFeedback) ? feedback.recentFeedback : [];
  const api = summary?.api ?? {};

  const lines: string[] = [];
  lines.push("# Mobile #MACtion beta monitoring summary");
  lines.push(`Generated: ${shortTime(summary?.generatedAt)}`);
  lines.push("");

  lines.push("## Engagement");
  lines.push(`- Active today (${summary?.today ?? "UTC day"}): ${numberText(engagement.activeToday)}`);
  lines.push(`- Monthly active (last 30 UTC days): ${numberText(engagement.monthlyActive)}`);
  lines.push(
    `- D1 retention: ${percentText(d1.rate)} (${numberText(d1.retainedUsers, "0")} of ${numberText(d1.eligibleUsers, "0")} eligible installs)`,
  );
  lines.push(
    `- D7 retention: ${percentText(d7.rate)} (${numberText(d7.retainedUsers, "0")} of ${numberText(d7.eligibleUsers, "0")} eligible installs)`,
  );
  if (daily.length > 0) {
    const recent = daily.slice(-7);
    lines.push(`- Last ${recent.length} days: ${recent.map((row) => `${row.day}=${numberText(row.users, "0")}`).join(", ")}`);
  }
  lines.push(
    platforms.length > 0
      ? `- Platforms (30 days): ${platforms.map((row) => `${row.platform}=${numberText(row.users, "0")}`).join(", ")}`
      : "- Platforms (30 days): none reported yet",
  );
  lines.push(
    features.length > 0
      ? `- Top screens: ${features
          .slice(0, 8)
          .map((row) => `${row.feature} (${numberText(row.users, "0")} users, ${numberText(row.events, "0")} events)`)
          .join(", ")}`
      : "- Top screens: none reported yet",
  );
  lines.push("");

  lines.push("## Errors");
  lines.push(`- Crash reports stored: ${numberText(errors.crashCount, "0")}`);
  if (crashes.length === 0) {
    lines.push("- Recent crashes: none");
  } else {
    lines.push("- Recent crashes:");
    for (const crash of crashes.slice(0, 5)) {
      lines.push(
        `  - ${shortTime(crash.occurredAt)} · ${crash.platform ?? "unknown"} · ${crash.appVersion ?? "?"} · ${crash.screen ?? "other"} · ${oneLine(crash.message)}`,
      );
    }
  }
  lines.push("");

  lines.push("## Feedback");
  lines.push(`- Feedback messages stored: ${numberText(feedback.feedbackCount, "0")}`);
  if (feedbackRows.length === 0) {
    lines.push("- Recent feedback: none");
  } else {
    lines.push("- Recent feedback:");
    for (const row of feedbackRows.slice(0, 5)) {
      lines.push(
        `  - ${shortTime(row.createdAt)} · ${row.platform ?? "unknown"} · ${row.appVersion ?? "?"} · ${row.screen ?? "other"} · ${oneLine(row.message, 200)}`,
      );
    }
  }
  lines.push("");

  lines.push("## Feed reliability");
  lines.push(
    `- OK: ${numberText(feedSummary.ok, "0")} · Degraded: ${numberText(feedSummary.degraded, "0")} · Down: ${numberText(feedSummary.down, "0")} · Unknown: ${numberText(feedSummary.unknown, "0")}`,
  );
  if (feeds.length > 0) {
    lines.push("| Feed | Status | Last success | Consecutive failures |");
    lines.push("| --- | --- | --- | --- |");
    for (const feed of feeds) {
      lines.push(
        `| ${feed.label ?? feed.id ?? "feed"} | ${feed.status ?? "unknown"} | ${shortTime(feed.lastSuccessAt)} | ${numberText(feed.consecutiveFailures, "0")} |`,
      );
    }
  }
  lines.push("");

  lines.push("## API requests since server start");
  lines.push(
    `- Requests: ${numberText(api.totalRequests, "0")} · Server errors (5xx): ${numberText(api.totalServerErrors, "0")} · Client errors (4xx): ${numberText(api.totalClientErrors, "0")}`,
  );
  lines.push("");
  lines.push(
    `Privacy: ${summary?.privacy ?? "Usage counts use a one-way hash of the app's random beta ID. Crash reports and feedback hold no device ID."}`,
  );
  lines.push("");
  return lines.join("\n");
}
