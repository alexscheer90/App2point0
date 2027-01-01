import { dbGet, dbRun } from "../lib/sqliteDb";
import { hashSecretSha256, installationKeyFromSecret, securityDeviceIdFromSecret } from "../lib/privacyIds";
import { isValidLiveActivityId, isValidLiveActivitySecret } from "@shared/liveActivities";
import { deleteSubscriptionsByInstallKey } from "./pushStore";
import {
  deleteLiveActivitiesForInstallation,
  getLiveActivity,
} from "./liveActivityStore";
import { terminateLiveActivitiesForInstallation } from "./liveActivityService";
import { deleteBetaActivityForInstallKey } from "./betaMonitorStore";
import { deleteSecurityFlagsForDevice } from "./securityFlagStore";
import { markInstallationDeleted } from "../lib/installationTombstone";

/**
 * Installation-scoped server deletion.
 *
 * A request proves control of an installation by sending the device-held
 * secret. The server derives the one-way keys it already stores (or stored at
 * registration time) and removes only rows tied to those keys. Public IDs such
 * as an activity id, a push endpoint or a beta id are never enough on their
 * own: a Live Activity id is accepted only with its matching per-activity
 * credential, and beta usage rows are matched by the installation key stored
 * when the event arrived, not by the beta id in the request.
 *
 * Before rows are removed, matching Live Activities receive an end update.
 * A one-way deletion marker then blocks any stale automatic registration that
 * still carries the deleted installation key.
 */
export async function deleteInstallationData(input: {
  installationSecret: string;
  betaInstallId?: string;
  activities?: Array<{ activityId: string; activitySecret: string }>;
}): Promise<{
  pushSubscriptions: number;
  liveActivities: number;
  betaUsageRows: number;
  securityFlags: number;
}> {
  const installKey = installationKeyFromSecret(input.installationSecret);
  const securityDeviceId = securityDeviceIdFromSecret(input.installationSecret);

  // Verify each supplied activity credential before its row can be removed.
  const verifiedActivityIds: string[] = [];
  for (const item of input.activities ?? []) {
    if (!isValidLiveActivityId(item.activityId) || !isValidLiveActivitySecret(item.activitySecret)) {
      continue;
    }
    const record = await getLiveActivity(item.activityId);
    if (!record || !record.activitySecretHash) continue;
    const supplied = hashSecretSha256(item.activitySecret);
    if (supplied === record.activitySecretHash) verifiedActivityIds.push(item.activityId);
  }

  // End live cards first so a device that is closed to the app receives the
  // final update before the server rows disappear.
  await terminateLiveActivitiesForInstallation(installKey, verifiedActivityIds);

  const pushDeleted = await deleteSubscriptionsByInstallKey(installKey);
  const liveActivities = await deleteLiveActivitiesForInstallation(installKey, verifiedActivityIds);
  // Beta deletion is bound to the installation key. The optional betaInstallId
  // field from older clients is accepted for compatibility but never trusted.
  const betaUsageRows = await deleteBetaActivityForInstallKey(installKey);
  const securityFlags = await deleteSecurityFlagsForDevice(securityDeviceId);

  await markInstallationDeleted(installKey);

  return {
    pushSubscriptions: pushDeleted.subscriptions,
    liveActivities,
    betaUsageRows,
    securityFlags,
  };
}

/** Test helper: count push rows for one installation key without returning tokens. */
export async function countInstallationPushRows(installKey: string): Promise<number> {
  const row = await dbGet<{ count: number }>(
    "SELECT COUNT(*) AS count FROM push_subscriptions WHERE install_key = ?",
    [installKey],
  );
  return Number(row?.count ?? 0);
}

export async function deletePushRowsForTests(installKey: string): Promise<void> {
  await dbRun("DELETE FROM push_subscriptions WHERE install_key = ?", [installKey]);
}
