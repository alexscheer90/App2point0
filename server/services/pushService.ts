import crypto from "node:crypto";
import fs from "node:fs";
import http2 from "node:http2";
import { generateVAPIDKeys, sendNotification, setVapidDetails } from "web-push";
import { DEFAULT_SUPPORT_EMAIL } from "@shared/legal";
import type { NotificationCategory } from "@shared/notifications";
import { isAllowedWebPushEndpoint } from "../lib/pushEndpoint";
import {
  getStoredVapidKeys,
  setStoredVapidKeys,
  type PushPlatform,
  type PushSubscriptionRecord,
  type WebPushSubscription,
} from "./pushStore";

/**
 * Push delivery for game-start alerts.
 *
 * Browsers get standard Web Push with VAPID keys. The Android phone app gets
 * Firebase Cloud Messaging (HTTP v1) and the iPhone app gets APNs (token auth).
 * Web push works with no setup: the server makes a key pair on first start and
 * keeps it in the push store. FCM and APNs need their own keys (see
 * docs/push-alerts.md).
 */

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  gameId?: string;
  tag: string;
  category?: NotificationCategory | "test";
  eventKey?: string;
  schoolId?: string;
}

export type PushSendResult = "sent" | "gone" | "failed" | "skipped";

// ---------------------------------------------------------------------------
// Web Push
// ---------------------------------------------------------------------------

let vapidPublicKey: string | null = null;
let vapidReady = false;
let vapidPromise: Promise<string | null> | null = null;

async function ensureWebPush(): Promise<string | null> {
  if (vapidReady) return vapidPublicKey;
  if (vapidPromise) return vapidPromise;
  vapidPromise = (async () => {
    let publicKey = process.env.VAPID_PUBLIC_KEY?.trim() ?? "";
    let privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
    if (!publicKey || !privateKey) {
      const stored = await getStoredVapidKeys();
      if (stored) {
        publicKey = stored.publicKey;
        privateKey = stored.privateKey;
      } else {
        const generated = generateVAPIDKeys();
        publicKey = generated.publicKey;
        privateKey = generated.privateKey;
        await setStoredVapidKeys({ publicKey, privateKey });
        console.log("Created web push keys and saved them in the push store.");
      }
    }

    const subject =
      process.env.VAPID_SUBJECT?.trim() ||
      `mailto:${process.env.SUPPORT_EMAIL?.trim() || DEFAULT_SUPPORT_EMAIL}`;

    try {
      setVapidDetails(subject, publicKey, privateKey);
      vapidPublicKey = publicKey;
      vapidReady = true;
    } catch (error) {
      console.error(
        "Web push keys are not valid:",
        error instanceof Error ? error.message : error,
      );
      vapidPublicKey = null;
    }
    return vapidPublicKey;
  })().finally(() => {
    vapidPromise = null;
  });
  return vapidPromise;
}

/** The public key browsers need to make a subscription, or null if keys are bad. */
export async function getWebPushPublicKey(): Promise<string | null> {
  return await ensureWebPush();
}

async function sendWebPush(
  subscription: WebPushSubscription,
  message: PushMessage,
): Promise<PushSendResult> {
  // Re-check at send time in case an older stored record has an unsafe host.
  if (!isAllowedWebPushEndpoint(subscription.endpoint)) return "failed";
  if (!(await ensureWebPush())) return "skipped";
  try {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
      },
      JSON.stringify({
        title: message.title,
        body: message.body,
        url: message.url,
        gameId: message.gameId,
        tag: message.tag,
        category: message.category,
        eventKey: message.eventKey,
        schoolId: message.schoolId,
      }),
      { TTL: 600, urgency: "high", timeout: 8000 },
    );
    return "sent";
  } catch (error) {
    const statusCode = (error as { statusCode?: number })?.statusCode;
    if (statusCode === 404 || statusCode === 410) return "gone";
    console.warn(
      "Web push send failed:",
      statusCode ?? (error instanceof Error ? error.message : error),
    );
    return "failed";
  }
}

// ---------------------------------------------------------------------------
// Firebase Cloud Messaging (Android)
// ---------------------------------------------------------------------------

interface ServiceAccount {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

let cachedServiceAccount: ServiceAccount | null | undefined;
let fcmAccessToken: { value: string; expiresAt: number } | null = null;

function fcmServiceAccount(): ServiceAccount | null {
  if (cachedServiceAccount !== undefined) return cachedServiceAccount;
  cachedServiceAccount = null;
  try {
    let raw = process.env.FCM_SERVICE_ACCOUNT_JSON?.trim() ?? "";
    const file = process.env.FCM_SERVICE_ACCOUNT_FILE?.trim();
    if (!raw && file) raw = fs.readFileSync(file, "utf8");
    if (raw) {
      const parsed = JSON.parse(raw) as ServiceAccount;
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        cachedServiceAccount = parsed;
      }
    }
  } catch (error) {
    console.warn(
      "FCM service account could not be read:",
      error instanceof Error ? error.message : error,
    );
  }
  return cachedServiceAccount;
}

function base64Url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

function signRs256(input: string, privateKey: string): string {
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(input);
  signer.end();
  return signer.sign(privateKey).toString("base64url");
}

function signEs256(input: string, privateKey: string): string {
  const signer = crypto.createSign("SHA256");
  signer.update(input);
  signer.end();
  return signer.sign({ key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
}

async function getFcmAccessToken(account: ServiceAccount, force = false): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (!force && fcmAccessToken && fcmAccessToken.expiresAt > now + 60) {
    return fcmAccessToken.value;
  }

  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const assertion = `${header}.${claims}.${signRs256(`${header}.${claims}`, account.private_key ?? "")}`;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(8000),
  });
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!response.ok || !data.access_token) {
    throw new Error(`Google sign-in failed (${response.status})`);
  }
  fcmAccessToken = {
    value: data.access_token,
    expiresAt: now + Number(data.expires_in || 3600),
  };
  return fcmAccessToken.value;
}

async function sendFcmMessage(
  token: string,
  messageBody: Record<string, unknown>,
): Promise<PushSendResult> {
  const account = fcmServiceAccount();
  if (!account) return "skipped";

  const send = (accessToken: string) =>
    fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id ?? "")}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: { token, ...messageBody } }),
        signal: AbortSignal.timeout(8000),
      },
    );

  try {
    let response = await send(await getFcmAccessToken(account));
    if (response.status === 401) {
      response = await send(await getFcmAccessToken(account, true));
    }
    if (response.ok) return "sent";

    const bodyText = await response.text().catch(() => "");
    let errorCode = "";
    try {
      const parsed = JSON.parse(bodyText) as {
        error?: { status?: string; details?: Array<{ errorCode?: string }> };
      };
      errorCode = parsed.error?.details?.[0]?.errorCode ?? parsed.error?.status ?? "";
    } catch {
      // A body that is not JSON carries no code.
    }
    if (response.status === 404 || errorCode === "UNREGISTERED" || errorCode === "NOT_FOUND") {
      return "gone";
    }
    console.warn(`FCM send failed (${response.status} ${errorCode || "unknown"})`);
    return "failed";
  } catch (error) {
    console.warn("FCM send failed:", error instanceof Error ? error.message : error);
    return "failed";
  }
}

async function sendFcm(token: string, message: PushMessage): Promise<PushSendResult> {
  return sendFcmMessage(token, {
    notification: { title: message.title, body: message.body },
    data: {
      url: message.url,
      gameId: message.gameId ?? "",
      tag: message.tag,
      category: message.category ?? "",
      eventKey: message.eventKey ?? "",
      schoolId: message.schoolId ?? "",
    },
    android: {
      priority: "high",
      ttl: "600s",
      notification: { sound: "default", tag: message.tag },
    },
  });
}

/** Data-only FCM message for an Android ongoing Live Activity notification. */
export async function sendLiveActivityFcmData(
  token: string,
  data: Record<string, string>,
): Promise<PushSendResult> {
  return sendFcmMessage(token, {
    data,
    android: { priority: "high", ttl: "3600s" },
  });
}

// ---------------------------------------------------------------------------
// Apple Push Notification service (iPhone)
// ---------------------------------------------------------------------------

interface ApnsConfig {
  key: string;
  keyId: string;
  teamId: string;
  bundleId: string;
  host: string;
}

let cachedApnsConfig: ApnsConfig | null | undefined;
let apnsConfigError: string | null = null;
let apnsJwt: { value: string; issuedAt: number; cacheKey: string } | null = null;

function apnsEnvironment(): "production" | "sandbox" {
  return (process.env.APNS_PRODUCTION ?? "true").trim().toLowerCase() === "false"
    ? "sandbox"
    : "production";
}

function apnsConfig(): ApnsConfig | null {
  if (cachedApnsConfig !== undefined) return cachedApnsConfig;
  cachedApnsConfig = null;
  apnsConfigError = null;
  try {
    const keyId = process.env.APNS_KEY_ID?.trim() ?? "";
    const teamId = process.env.APNS_TEAM_ID?.trim() ?? "";
    let key = process.env.APNS_KEY?.replace(/\\n/g, "\n").trim() ?? "";
    const keyFile = process.env.APNS_KEY_FILE?.trim();
    if (!key && keyFile) key = fs.readFileSync(keyFile, "utf8").trim();
    if (!key || !keyId || !teamId) return cachedApnsConfig;

    // Parse the key now so a bad paste or wrong key type is reported as a
    // configuration error at startup instead of every send failing silently.
    try {
      crypto.createPrivateKey(key);
    } catch {
      apnsConfigError = "APNs private key is not valid.";
      console.warn("APNs key is not a valid private key.");
      return cachedApnsConfig;
    }

    const sandbox = apnsEnvironment() === "sandbox";
    cachedApnsConfig = {
      key,
      keyId,
      teamId,
      // APNs topic must match the iPhone app's bundle identifier.
      bundleId: process.env.APNS_BUNDLE_ID?.trim() || "CSC-POD.MAC-APP-Like-ESPN",
      host: process.env.APNS_HOST?.trim() || (sandbox ? "api.sandbox.push.apple.com" : "api.push.apple.com"),
    };
  } catch {
    apnsConfigError = "APNs key file could not be read.";
    console.warn("APNs key could not be read.");
  }
  return cachedApnsConfig;
}

function apnsConfigCacheKey(config: ApnsConfig): string {
  return crypto
    .createHash("sha256")
    .update(`${config.keyId}|${config.teamId}|${config.key}`)
    .digest("hex");
}

function getApnsJwt(config: ApnsConfig): string {
  const now = Math.floor(Date.now() / 1000);
  const cacheKey = apnsConfigCacheKey(config);
  // Apple rejects tokens older than one hour and wants a fresh one now and then.
  // A changed key, key ID or team ID never reuses an old JWT.
  if (apnsJwt && apnsJwt.cacheKey === cacheKey && now - apnsJwt.issuedAt < 45 * 60) {
    return apnsJwt.value;
  }

  const header = base64Url(JSON.stringify({ alg: "ES256", kid: config.keyId }));
  const claims = base64Url(JSON.stringify({ iss: config.teamId, iat: now }));
  const value = `${header}.${claims}.${signEs256(`${header}.${claims}`, config.key)}`;
  apnsJwt = { value, issuedAt: now, cacheKey };
  return value;
}

export interface ApnsConfigurationStatus {
  configured: boolean;
  keyValid: boolean;
  keySource: "env" | "file" | "none";
  keyIdSet: boolean;
  teamIdSet: boolean;
  bundleId: string | null;
  environment: "production" | "sandbox";
  error: string | null;
}

/** Sanitized APNs setup status for startup logs and admin diagnostics. */
export function getApnsConfigurationStatus(): ApnsConfigurationStatus {
  const config = apnsConfig();
  return {
    configured: Boolean(config),
    keyValid: Boolean(config),
    keySource: process.env.APNS_KEY?.trim()
      ? "env"
      : process.env.APNS_KEY_FILE?.trim()
        ? "file"
        : "none",
    keyIdSet: Boolean(process.env.APNS_KEY_ID?.trim()),
    teamIdSet: Boolean(process.env.APNS_TEAM_ID?.trim()),
    bundleId: config?.bundleId ?? null,
    environment: apnsEnvironment(),
    error: apnsConfigError,
  };
}

interface ApnsRequestOptions {
  topic: string;
  pushType: "alert" | "liveactivity";
  priority: "5" | "10";
  expirationSeconds: number;
  payload: Record<string, unknown>;
}

type ApnsAttemptResult = PushSendResult | "auth_refresh";

async function sendApnsRequestOnce(
  token: string,
  options: ApnsRequestOptions,
): Promise<ApnsAttemptResult> {
  const config = apnsConfig();
  if (!config) return "skipped";

  let jwt: string;
  try {
    jwt = getApnsJwt(config);
  } catch {
    console.warn("APNs key could not sign a provider token.");
    return "failed";
  }
  const payload = JSON.stringify(options.payload);

  return await new Promise<ApnsAttemptResult>((resolve) => {
    let settled = false;
    let timer: NodeJS.Timeout | null = null;
    const session = http2.connect(`https://${config.host}`);

    const finish = (result: ApnsAttemptResult) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        session.destroy();
      } catch {
        // The session is already closed.
      }
      resolve(result);
    };

    timer = setTimeout(() => finish("failed"), 9000);
    session.on("error", (error) => {
      console.warn("APNs connection failed:", error.message);
      finish("failed");
    });

    const req = session.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      authorization: `bearer ${jwt}`,
      "apns-topic": options.topic,
      "apns-push-type": options.pushType,
      "apns-priority": options.priority,
      "apns-expiration": String(Math.floor(Date.now() / 1000) + options.expirationSeconds),
      "content-type": "application/json",
    });
    let status = 0;
    let body = "";
    req.on("response", (headers) => {
      status = Number(headers[":status"]) || 0;
    });
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("error", (error) => {
      console.warn("APNs send failed:", error.message);
      finish("failed");
    });
    req.on("end", () => {
      if (status === 200) {
        finish("sent");
        return;
      }
      let reason = "";
      try {
        reason = (JSON.parse(body) as { reason?: string }).reason ?? "";
      } catch {
        // No reason in the reply.
      }
      // A rotated key or a stale provider JWT gets one fresh-token retry. The
      // config is re-read so a key file changed on disk is picked up.
      if (
        (status === 403 &&
          (reason === "ExpiredProviderToken" || reason === "InvalidProviderToken" || reason === "MissingProviderToken")) ||
        (status === 429 && reason === "TooManyProviderTokenUpdates")
      ) {
        finish("auth_refresh");
        return;
      }
      if (
        status === 410 ||
        [
          "Unregistered",
          "BadDeviceToken",
          "DeviceTokenNotForTopic",
          "ExpiredToken",
          "BadTopic",
        ].includes(reason)
      ) {
        finish("gone");
        return;
      }
      console.warn(`APNs send failed (${status} ${reason || "unknown"})`);
      finish("failed");
    });
    req.end(payload);
  });
}

async function sendApnsRequest(
  token: string,
  options: ApnsRequestOptions,
): Promise<PushSendResult> {
  const first = await sendApnsRequestOnce(token, options);
  if (first !== "auth_refresh") return first;
  apnsJwt = null;
  cachedApnsConfig = undefined;
  const retried = await sendApnsRequestOnce(token, options);
  if (retried === "auth_refresh") return "failed";
  return retried;
}

async function sendApns(token: string, message: PushMessage): Promise<PushSendResult> {
  const config = apnsConfig();
  if (!config) return "skipped";
  return sendApnsRequest(token, {
    topic: config.bundleId,
    pushType: "alert",
    priority: "10",
    expirationSeconds: 600,
    payload: {
      aps: {
        alert: { title: message.title, body: message.body },
        sound: "default",
        "thread-id": message.tag,
      },
      url: message.url,
      gameId: message.gameId,
      tag: message.tag,
      category: message.category,
      eventKey: message.eventKey,
      schoolId: message.schoolId,
    },
  });
}

/**
 * Send a Live Activity update or end payload to the activity's own APNs token.
 * The topic adds `.push-type.liveactivity` to the app bundle identifier.
 */
export async function sendLiveActivityApns(
  token: string,
  payload: Record<string, unknown>,
): Promise<PushSendResult> {
  const config = apnsConfig();
  if (!config) return "skipped";
  return sendApnsRequest(token, {
    topic: `${config.bundleId}.push-type.liveactivity`,
    pushType: "liveactivity",
    priority: "10",
    expirationSeconds: 600,
    payload,
  });
}

// ---------------------------------------------------------------------------
// Shared entry points
// ---------------------------------------------------------------------------

/** Reset cached platform credentials after environment changes in checks. */
export function resetPushServiceForTests(): void {
  cachedServiceAccount = undefined;
  fcmAccessToken = null;
  cachedApnsConfig = undefined;
  apnsConfigError = null;
  apnsJwt = null;
}

/** One sanitized line at startup so missing or invalid push credentials are visible in logs. */
export async function logPushConfigurationSummary(): Promise<void> {
  try {
    const [platforms, apns] = await Promise.all([
      getPushPlatformStatus(),
      Promise.resolve(getApnsConfigurationStatus()),
    ]);
    const detail = apns.error ? ` apnsError="${apns.error}"` : "";
    console.log(
      `Push configuration: web=${platforms.web} ios=${platforms.ios} android=${platforms.android} apnsEnvironment=${apns.environment} apnsKeyValid=${apns.keyValid}${detail}`,
    );
  } catch {
    // A configuration summary must never stop startup.
  }
}

/** Which platforms this server can send to right now. */
export async function getPushPlatformStatus(): Promise<Record<PushPlatform, boolean>> {
  return {
    web: Boolean(await ensureWebPush()),
    android: Boolean(fcmServiceAccount()),
    ios: Boolean(apnsConfig()),
  };
}

export async function sendPushToSubscription(
  record: PushSubscriptionRecord,
  message: PushMessage,
): Promise<PushSendResult> {
  if (record.platform === "web") {
    if (!record.web) return "skipped";
    return sendWebPush(record.web, message);
  }
  if (!record.token) return "skipped";
  if (record.platform === "android") return sendFcm(record.token, message);
  return sendApns(record.token, message);
}
