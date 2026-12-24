/**
 * Feedback and bug report email.
 *
 * The app opens the reader's own email app with a draft. It includes the app
 * version, platform, current screen path and screen size so a report can be
 * checked against the right build. It holds no device ID, account, location or
 * stored preferences. The reader can edit or remove any line before sending.
 */

export interface FeedbackDiagnostics {
  email: string;
  version: string;
  platform: string;
  /** Current screen path without query values (shared links can carry data). */
  pathname?: string;
  /** Screen size such as "390x844", when known. */
  viewport?: string;
}

export function buildFeedbackMailto(input: FeedbackDiagnostics): string {
  const version = input.version.trim() || "unknown";
  const platform = input.platform.trim() || "unknown";
  const screen = input.pathname && input.pathname !== "/" ? input.pathname : "/";
  const subject = `Mobile MACtion feedback (v${version}, ${platform})`;
  const lines = [
    "What happened:",
    "",
    "",
    "What did you expect?",
    "",
    "",
    "Steps to reproduce:",
    "1. ",
    "",
    "---",
    "Diagnostics (edit or remove anything you do not want to share):",
    `App version: ${version}`,
    `Platform: ${platform}`,
    `Screen: ${screen}`,
  ];
  if (input.viewport) lines.push(`Screen size: ${input.viewport}`);
  lines.push("", "Please do not include personal information, passwords or payment details.");
  const body = lines.join("\n");
  return `mailto:${encodeURIComponent(input.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
