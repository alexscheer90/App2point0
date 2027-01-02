package com.mobilemaction.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Ongoing live-score notification for Android.
 *
 * Android 16 (API 36) can promote an ongoing notification to a Live Update with
 * a short critical text. Older versions show the same content as a silent,
 * ongoing notification. The layout uses the Mobile #MACtion navy and shows only
 * values present in the verified server state.
 */
public final class LiveActivityNotificationService {

    static final String CHANNEL_ID = "maction_live_scores";
    private static final String CHANNEL_NAME = "Live game scores";
    private static final String PREFS = "maction_live_activities";
    private static final String ACTIVE_KEY = "active";
    private static final String PENDING_LINK_KEY = "pending_link";
    private static final long LIVE_TIMEOUT_MS = 6L * 60L * 60L * 1000L;
    private static final long FINAL_TIMEOUT_MS = 4L * 60L * 60L * 1000L;
    private static final int BRAND_NAVY = 0xFF0B1F3A;

    private LiveActivityNotificationService() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static synchronized JSONObject readActive(Context context) {
        String raw = prefs(context).getString(ACTIVE_KEY, "");
        if (raw == null || raw.isEmpty()) return new JSONObject();
        try {
            return new JSONObject(raw);
        } catch (JSONException error) {
            return new JSONObject();
        }
    }

    private static synchronized void writeActive(Context context, JSONObject active) {
        prefs(context).edit().putString(ACTIVE_KEY, active.toString()).apply();
    }

    static synchronized boolean hasActive(Context context, String activityId) {
        return readActive(context).has(activityId);
    }

    static synchronized void putActive(Context context, String activityId, String gameId, JSONObject state) {
        JSONObject active = readActive(context);
        JSONObject record = new JSONObject();
        try {
            record.put("gameId", gameId);
            record.put("state", state);
            record.put("startedAt", System.currentTimeMillis());
            active.put(activityId, record);
        } catch (JSONException ignored) {
            // The state object came from JSON and can always hold strings.
        }
        writeActive(context, active);
    }

    static synchronized void removeActive(Context context, String activityId) {
        JSONObject active = readActive(context);
        if (active.remove(activityId) != null) {
            writeActive(context, active);
        }
    }

    static synchronized void updateActiveState(Context context, String activityId, JSONObject state) {
        JSONObject active = readActive(context);
        JSONObject record = active.optJSONObject(activityId);
        if (record == null) return;
        try {
            record.put("state", state);
            active.put(activityId, record);
            writeActive(context, active);
        } catch (JSONException ignored) {
            // Existing JSON object; put cannot fail for a JSONObject value.
        }
    }

    static synchronized List<JSONObject> listActive(Context context) {
        List<JSONObject> items = new ArrayList<>();
        JSONObject active = readActive(context);
        Iterator<String> keys = active.keys();
        while (keys.hasNext()) {
            String activityId = keys.next();
            JSONObject record = active.optJSONObject(activityId);
            if (record == null) continue;
            JSONObject item = new JSONObject();
            try {
                item.put("activityId", activityId);
                item.put("gameId", record.optString("gameId", ""));
                item.put("state", record.optJSONObject("state"));
                item.put("startedAt", record.optLong("startedAt", 0));
            } catch (JSONException ignored) {
                // All fields are simple values.
            }
            items.add(item);
        }
        return items;
    }

    static synchronized void clearActive(Context context) {
        prefs(context).edit().remove(ACTIVE_KEY).apply();
    }

    static synchronized String[] activeIds(Context context) {
        JSONObject active = readActive(context);
        List<String> ids = new ArrayList<>();
        Iterator<String> keys = active.keys();
        while (keys.hasNext()) ids.add(keys.next());
        return ids.toArray(new String[0]);
    }

    static void storePendingLink(Context context, String link) {
        if (link == null || !isAllowedLink(link)) return;
        prefs(context).edit().putString(PENDING_LINK_KEY, link).apply();
    }

    static synchronized String consumePendingLink(Context context) {
        SharedPreferences shared = prefs(context);
        String link = shared.getString(PENDING_LINK_KEY, null);
        if (link != null) shared.edit().remove(PENDING_LINK_KEY).apply();
        return isAllowedLink(link) ? link : null;
    }

    static boolean isAllowedLink(String link) {
        if (link == null || link.length() > 2048 || !link.startsWith("/")) return false;
        if (link.startsWith("//") || link.contains("#") || link.contains("\\")) return false;
        String pathOnly = link;
        int query = link.indexOf('?');
        if (query >= 0) pathOnly = link.substring(0, query);
        if (pathOnly.contains("..")) return false;
        return pathOnly.matches("^/(games|schools|highlights)/[^/]+$")
            || pathOnly.matches("^/(podcast|podcasts)(/[^/]+)?$")
            || pathOnly.matches("^/blogs/[^/]+/[^/]+$")
            || pathOnly.matches("^/(scenarios|championships|news|scores|standings|settings|today)$")
            || pathOnly.equals("/news/article");
    }

    /** Stable positive notification id for one live activity. */
    static int notificationId(String activityId) {
        int hash = activityId == null ? 0 : activityId.hashCode();
        return 100000 + Math.floorMod(hash, 800000);
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Silent live score updates for games you follow.");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    static void showOrUpdate(Context context, String activityId, JSONObject state) {
        post(context, activityId, state, false);
    }

    private static void post(Context context, String activityId, JSONObject state, boolean endingFinal) {
        if (context == null || activityId == null || activityId.isEmpty() || state == null) return;
        ensureChannel(context);
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        String gameId = state.optString("gameId", "");
        String away = fallback(state.optString("awayTeam", ""), "Away");
        String home = fallback(state.optString("homeTeam", ""), "Home");
        boolean hasAwayScore = state.has("awayScore") && !state.isNull("awayScore");
        boolean hasHomeScore = state.has("homeScore") && !state.isNull("homeScore");
        Integer awayScore = hasAwayScore ? state.optInt("awayScore", -1) : null;
        Integer homeScore = hasHomeScore ? state.optInt("homeScore", -1) : null;
        if (awayScore != null && awayScore < 0) awayScore = null;
        if (homeScore != null && homeScore < 0) homeScore = null;

        String status = state.optString("status", "");
        String statusLabel = fallback(state.optString("statusLabel", ""), status.isEmpty() ? "Live" : status);
        String periodLabel = state.optString("periodLabel", "");
        String clock = state.optString("clock", "");
        boolean overtime = state.optBoolean("overtime", false);
        String situation = state.optString("situation", "");
        boolean staleFlag = state.optBoolean("stale", false);
        long updatedAt = state.optLong("updatedAt", 0L);
        long staleAfterMs = state.optLong("staleAfterMs", 0L);
        boolean locallyStale = updatedAt > 0 && staleAfterMs > 0 && System.currentTimeMillis() - updatedAt > staleAfterMs;
        boolean stale = staleFlag || locallyStale;

        String title;
        if (awayScore != null && homeScore != null) {
            title = away + " " + awayScore + " – " + home + " " + homeScore;
        } else {
            title = away + " at " + home;
        }

        List<String> detail = new ArrayList<>();
        if (!statusLabel.isEmpty()) detail.add(statusLabel);
        if (!periodLabel.isEmpty() && !periodLabel.equalsIgnoreCase(statusLabel)) detail.add(periodLabel);
        if (!clock.isEmpty() && !clock.equals("0:00")) detail.add(clock);
        if (overtime && !periodLabel.toUpperCase().contains("OT") && !periodLabel.toLowerCase().contains("extra")) {
            detail.add("OT");
        }
        String detailLine = join(detail, " · ");
        String summary = detailLine.isEmpty() ? "Live tracking" : detailLine;
        if (stale) summary = "Score updates delayed · " + summary;

        StringBuilder big = new StringBuilder();
        big.append(away).append("  ").append(awayScore != null ? String.valueOf(awayScore) : "–").append("\n");
        big.append(home).append("  ").append(homeScore != null ? String.valueOf(homeScore) : "–");
        if (!detailLine.isEmpty()) big.append("\n").append(detailLine);
        if (!situation.isEmpty()) big.append("\n").append(situation);
        big.append("\nMobile #MACtion");
        if (stale) big.append(" · Last verified data may be out of date");

        Intent open = new Intent(context, MainActivity.class);
        open.setAction(Intent.ACTION_MAIN);
        open.addCategory(Intent.CATEGORY_LAUNCHER);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("mobileMactionDeepLink", "/games/" + Uri.encode(gameId));
        open.putExtra("mobileMactionActivityId", activityId);

        int notificationId = notificationId(activityId);
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            notificationId,
            open,
            pendingFlags
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(context, CHANNEL_ID)
            : new Notification.Builder(context);
        builder
            .setSmallIcon(R.drawable.ic_stat_maction)
            .setContentTitle(title)
            .setContentText(summary)
            .setStyle(new Notification.BigTextStyle().bigText(big.toString()))
            .setContentIntent(contentIntent)
            .setCategory(Notification.CATEGORY_EVENT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColor(BRAND_NAVY)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(!endingFinal)
            .setAutoCancel(endingFinal);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // The channel is low importance with no sound, so updates stay quiet.
            builder.setSubText(endingFinal ? statusLabel : "Live tracking");
        }
        builder.setTimeoutAfter(endingFinal ? FINAL_TIMEOUT_MS : LIVE_TIMEOUT_MS);

        // Android 16 promoted ongoing Live Updates. Reflection keeps the app
        // buildable on older SDKs while using the new flags when present.
        if (Build.VERSION.SDK_INT >= 36 && !endingFinal) {
            applyPromotedOngoing(builder, shortCriticalText(awayScore, homeScore, away, home, statusLabel, periodLabel, clock, stale));
        }

        try {
            manager.notify(activityId, notificationId, builder.build());
        } catch (SecurityException ignored) {
            // Notification permission was revoked; the app will ask again on start.
        }
    }

    private static String shortCriticalText(
        Integer awayScore,
        Integer homeScore,
        String away,
        String home,
        String statusLabel,
        String periodLabel,
        String clock,
        boolean stale
    ) {
        if (stale) return "Delayed";
        if (awayScore != null && homeScore != null) {
            return awayScore + "–" + homeScore;
        }
        if (!periodLabel.isEmpty()) return periodLabel;
        if (!statusLabel.isEmpty()) return statusLabel;
        return away + " vs " + home;
    }

    private static void applyPromotedOngoing(Notification.Builder builder, String shortText) {
        // The documented extras key requests promotion on Android 16.0 and
        // newer. The setter was added in Android 16 QPR1, so also call it by
        // reflection when it exists.
        Bundle extras = new Bundle();
        extras.putBoolean("android.requestPromotedOngoing", true);
        builder.addExtras(extras);
        try {
            Method requestPromoted = Notification.Builder.class.getMethod(
                "setRequestPromotedOngoing",
                boolean.class
            );
            requestPromoted.invoke(builder, true);
        } catch (Throwable ignored) {
            // Not present on this SDK or OEM build; the extras key still asks.
        }
        if (shortText != null && !shortText.isEmpty()) {
            try {
                Method critical = Notification.Builder.class.getMethod(
                    "setShortCriticalText",
                    CharSequence.class
                );
                critical.invoke(builder, shortText);
            } catch (Throwable ignored) {
                // Not present on this SDK or OEM build.
            }
        }
    }

    static void cancel(Context context, String activityId) {
        if (context == null || activityId == null) return;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.cancel(activityId, notificationId(activityId));
        }
    }

    static void endLocal(Context context, String activityId) {
        removeActive(context, activityId);
        cancel(context, activityId);
    }

    /** Handle a data-only FCM message from the server. */
    static void handleFcmData(Context context, Map<String, String> data) {
        if (context == null || data == null) return;
        String activityId = data.get("activityId");
        if (activityId == null || activityId.isEmpty()) return;
        String event = data.get("event");
        String rawState = data.get("state");
        JSONObject state = null;
        if (rawState != null && !rawState.isEmpty()) {
            try {
                state = new JSONObject(rawState);
            } catch (JSONException ignored) {
                state = null;
            }
        }
        if ("end".equals(event)) {
            boolean wasActive = hasActive(context, activityId);
            removeActive(context, activityId);
            if (wasActive && state != null && "final".equals(state.optString("status", ""))) {
                post(context, activityId, state, true);
            } else {
                cancel(context, activityId);
            }
            return;
        }
        // Ignore an in-flight push for an activity the reader already stopped.
        if (!hasActive(context, activityId)) return;
        if (state == null) return;
        updateActiveState(context, activityId, state);
        showOrUpdate(context, activityId, state);
    }

    private static String fallback(String value, String fallback) {
        return value == null || value.trim().isEmpty() ? fallback : value.trim();
    }

    private static String join(List<String> parts, String separator) {
        StringBuilder builder = new StringBuilder();
        for (String part : parts) {
            if (part == null || part.isEmpty()) continue;
            if (builder.length() > 0) builder.append(separator);
            builder.append(part);
        }
        return builder.toString();
    }

    static String newActivityId() {
        return UUID.randomUUID().toString();
    }
}
