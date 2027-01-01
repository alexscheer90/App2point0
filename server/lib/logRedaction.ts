import { redactBetaText } from "@shared/beta";

/**
 * Remove secrets from operational text before it reaches a log or the stored
 * error table. This extends the beta redaction rules with push/credential
 * shapes (Bearer tokens, VAPID/APNs/FCM-looking values, long base64url keys,
 * installation secrets, push endpoints) so synthetic sensitive values can be
 * proven absent from logs by the privacy checks.
 */
export function redactLogText(value: unknown): string {
  let text = redactBetaText(value);
  // Full URLs often carry push endpoints or auth keys in the path or query.
  text = text.replace(/\bhttps?:\/\/[^\s"'<>]+/gi, (url) => {
    const withoutQuery = url.split(/[?#]/)[0];
    // Keep only scheme and host when a path looks like a token or endpoint.
    try {
      const parsed = new URL(withoutQuery);
      const path = parsed.pathname === "/" ? "/" : "/[path]";
      return `${parsed.protocol}//${parsed.host}${path}`;
    } catch {
      return "[url]";
    }
  });
  // Key-value pairs that hold credentials.
  text = text.replace(
    /\b(api[_-]?key|apns[_-]?key|fcm[_-]?token|push[_-]?token|endpoint|p256dh|auth|vapid[_-]?private[_-]?key|activity[_-]?secret|installation[_-]?secret|x-import-key|x-live-activity-secret|code|pin)(\s*[:=]\s*)(["']?)[^\s,;"'}]+/gi,
    "$1$2$3[redacted]",
  );
  // Long base64url or hex values (secrets, keys, tokens) that remain.
  text = text.replace(/\b[A-Za-z0-9_-]{20,}\b/g, (token) => {
    const hasLetter = /[A-Za-z]/.test(token);
    const hasDigit = /\d/.test(token);
    const isHex = /^[a-f0-9]+$/i.test(token) && token.length >= 32;
    return (hasLetter && hasDigit) || isHex ? "[redacted]" : token;
  });
  return text;
}

/** Safe, short log line for an error context. */
export function sanitizeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";
  return redactLogText(raw).slice(0, 300);
}
