/**
 * Local storage keys for reader preferences.
 *
 * These names are part of the upgrade contract. App updates keep the same iOS
 * bundle ID and Android application ID, so the WebView keeps its localStorage.
 * Do not rename or remove a key without a migration from the old name.
 */
export const FAVORITE_SCHOOL_STORAGE_KEY = "mac-favorite-school-v1";
export const FOLLOWING_STORAGE_KEY = "mac-following-v1";
export const BOTTOM_TABS_STORAGE_KEY = "mac-bottom-tabs-v2";
export const GAME_ALERTS_STORAGE_KEY = "mac-game-alerts-v1";
export const NOTIFICATION_PREFERENCES_STORAGE_KEY = "mac-notification-preferences-v1";
export const LIVE_ACTIVITIES_STORAGE_KEY = "mac-live-activities-v1";
export const GAME_PUSH_TOKEN_STORAGE_KEY = "mac-game-push-token-v1";
export const BETA_DIAGNOSTICS_STORAGE_KEY = "mac-beta-diagnostics-v1";
export const BETA_INSTALL_ID_STORAGE_KEY = "mac-beta-install-id-v1";
export const BETA_OUTBOX_STORAGE_KEY = "mac-beta-outbox-v1";
export const SECURITY_SENT_STORAGE_KEY = "mac-security-sent-v1";
export const SECURITY_OUTBOX_STORAGE_KEY = "mac-security-outbox-v1";
