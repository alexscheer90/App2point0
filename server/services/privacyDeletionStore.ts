import { dbGet, dbRun } from "../lib/sqliteDb";
import { hashSecretSha256, installationKeyFromSecret, securityDeviceIdFromSecret } from "../lib/privacyIds";
import { isValidLiveActivityId, isValidLiveActivitySecret } from "@shared/liveActivities";
import {
  deleteSubscriptionsByInstallKey,
} from "./pushStore";
import {
  deleteLiveActivitiesForInstallation,
  getLiveActivity,
} from "./liveActivityStore";
import { deleteBetaActivityForInstall } from "./betaMonitorStore";
import { deleteSecurityFlagsForDevice } from "./securityFlagStore";

/**
 * Installation-scoped server deletion.
 *
 * A request proves control of an installation by sending the device-held
 * secret. The server derives the one-way keys it already stores (or stored at
 * registration time) and removes only rows tied to those keys. Public IDs such
 * as an activity id or a push endpoint are never enough on their own: a Live
 * Activity id is accepted only with its matching per-activity credential.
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

  const pushDeleted = await deleteSubscriptionsByInstallKey(installKey);
  const liveActivities = await deleteLiveActivitiesForInstallation(installKey, verifiedActivityIds);
  const betaUsageRows = input.betaInstallId
    ? await deleteBetaActivityForInstall(input.betaInstallId)
    : 0;
  const securityFlags = await deleteSecurityFlagsForDevice(securityDeviceId);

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
