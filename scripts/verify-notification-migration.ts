/**
 * Client-side notification preference migration checks.
 *
 * Exercises the real localStorage reader in
 * client/src/lib/notificationPreferences.ts:
 * - an existing 2.0.x beta install keeps game-start alerts on, keeps its
 *   followed/favorite schools, leaves all 11 new categories off and gets a
 *   persisted 2.1.0 preference record without deleting the legacy key;
 * - a fresh install starts with notifications off and only game_start on;
 * - existing 2.1.0 preferences are kept instead of being replaced by legacy
 *   defaults, and save/update writes the new key.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import {
  FAVORITE_SCHOOL_STORAGE_KEY,
  FOLLOWING_STORAGE_KEY,
  GAME_ALERTS_STORAGE_KEY,
  NOTIFICATION_PREFERENCES_STORAGE_KEY,
} from "../client/src/lib/storageKeys";
import {
  NOTIFICATION_CATEGORY_IDS,
  createDefaultNotificationPreferences,
} from "../shared/notifications";

class MemoryStorage {
  private values = new Map<string, string>();

  constructor(entries: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(entries)) this.values.set(key, value);
  }

  getItem(key: string): string | null {
    return this.values.has(key) ? this.values.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  has(key: string): boolean {
    return this.values.has(key);
  }
}

function installWindow(storage: MemoryStorage): void {
  (globalThis as unknown as Record<string, unknown>).window = {
    localStorage: storage,
    addEventListener() {},
    removeEventListener() {},
  };
}

// 1. Existing 2.0.x beta install with legacy alerts and followed schools.
const legacyStorage = new MemoryStorage({
  [GAME_ALERTS_STORAGE_KEY]: JSON.stringify({ enabled: true, platform: "ios" }),
  [FOLLOWING_STORAGE_KEY]: JSON.stringify({
    schools: ["toledo", "ohio"],
    sports: ["football"],
    filterOn: true,
  }),
  [FAVORITE_SCHOOL_STORAGE_KEY]: "buffalo",
});
installWindow(legacyStorage);
const legacyClient = await import("../client/src/lib/notificationPreferences?legacy-install");
const migrated = legacyClient.getNotificationPreferences();
assert.equal(migrated.enabled, true, "legacy enabled alert state is kept through upgrade");
assert.equal(migrated.categories.game_start, true, "legacy game-start behavior is kept");
for (const id of NOTIFICATION_CATEGORY_IDS) {
  if (id === "game_start") continue;
  assert.equal(migrated.categories[id], false, `new category ${id} stays off after migration`);
}
assert.deepEqual(
  migrated.scope.schools.slice().sort(),
  ["buffalo", "ohio", "toledo"],
  "migration keeps followed and favorite schools",
);
assert.equal(migrated.scope.includeFollowed, true);
const persistedMigrated = legacyStorage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY);
assert.ok(persistedMigrated, "migrated preferences are written under the 2.1.0 key");
assert.deepEqual(JSON.parse(persistedMigrated!), migrated);
assert.ok(legacyStorage.has(GAME_ALERTS_STORAGE_KEY), "legacy storage key is left untouched");

legacyClient.updateNotificationPreferences({
  categories: { ...migrated.categories, live_scores: true },
  quietHours: { ...migrated.quietHours, enabled: true },
});
const savedAfterUpdate = JSON.parse(
  legacyStorage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY)!,
);
assert.equal(savedAfterUpdate.categories.live_scores, true);
assert.equal(savedAfterUpdate.categories.game_start, true);
assert.equal(savedAfterUpdate.quietHours.enabled, true);
console.log("ok - 2.0.x legacy alerts migrate to 2.1.0 preferences without losing choices");

// 2. Fresh install with no stored values.
const freshStorage = new MemoryStorage();
installWindow(freshStorage);
const freshClient = await import("../client/src/lib/notificationPreferences?fresh-install");
const fresh = freshClient.getNotificationPreferences();
assert.equal(fresh.enabled, false, "fresh install starts with notifications off");
assert.equal(fresh.categories.game_start, true);
for (const id of NOTIFICATION_CATEGORY_IDS) {
  if (id === "game_start") continue;
  assert.equal(fresh.categories[id], false, `fresh install leaves ${id} off`);
}
assert.ok(
  freshStorage.has(NOTIFICATION_PREFERENCES_STORAGE_KEY),
  "fresh defaults are stored under the 2.1.0 key",
);
assert.ok(!freshStorage.has(GAME_ALERTS_STORAGE_KEY), "fresh install writes no legacy key");
console.log("ok - fresh install starts opt-in with only game_start enabled");

// 3. Existing 2.1.0 preferences win over any legacy residue.
const existing = createDefaultNotificationPreferences();
existing.enabled = true;
existing.categories.team_news = true;
existing.scope.schools = ["toledo"];
const existingStorage = new MemoryStorage({
  [GAME_ALERTS_STORAGE_KEY]: JSON.stringify({ enabled: false, platform: "ios" }),
  [NOTIFICATION_PREFERENCES_STORAGE_KEY]: JSON.stringify(existing),
});
installWindow(existingStorage);
const existingClient = await import("../client/src/lib/notificationPreferences?existing-210");
const kept = existingClient.getNotificationPreferences();
assert.equal(kept.enabled, true);
assert.equal(kept.categories.team_news, true);
assert.deepEqual(kept.scope.schools, ["toledo"]);
assert.equal(kept.categories.game_start, true);
assert.equal(kept.categories.live_scores, false);
console.log("ok - existing 2.1.0 preferences are preserved on later launches");
