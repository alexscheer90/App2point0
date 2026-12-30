package com.mobilemaction.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Native bridge for Android live-score tracking.
 *
 * On Android 16+ the ongoing score notification can be promoted to a Live
 * Update. On older versions it is a silent ongoing notification. The web app
 * starts, updates and stops activities through this plugin; the server sends
 * score changes through FCM data messages, including while the app is closed.
 */
@CapacitorPlugin(
    name = "LiveActivity",
    permissions = @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = LiveActivityPlugin.NOTIFICATIONS)
)
public class LiveActivityPlugin extends Plugin {

    static final String NOTIFICATIONS = "notifications";
    private static final String PREFS = "maction_live_activities";
    private static final String PENDING_LINK_KEY = "pending_link";

    @Override
    public void load() {
        Context context = getContext();
        if (context != null) LiveActivityNotificationService.ensureChannel(context);
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject result = new JSObject();
        result.put("supported", true);
        result.put("liveUpdates", Build.VERSION.SDK_INT >= 36);
        result.put("permission", permissionName());
        call.resolve(result);
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject result = new JSObject();
        result.put("receive", permissionName());
        call.resolve(result);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        requestLivePermission(call);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        requestLivePermission(call);
    }

    private void requestLivePermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || notificationsAllowed()) {
            JSObject result = new JSObject();
            result.put("receive", "granted");
            call.resolve(result);
            return;
        }
        requestPermissionForAlias(NOTIFICATIONS, call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        checkPermissions(call);
    }

    private String permissionName() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return "granted";
        PermissionState state = getPermissionState(NOTIFICATIONS);
        if (state == PermissionState.GRANTED) return "granted";
        if (state == PermissionState.DENIED) return "denied";
        return "prompt";
    }

    private boolean notificationsAllowed() {
        Context context = getContext();
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            int granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS);
            if (granted != PackageManager.PERMISSION_GRANTED) return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    @PluginMethod
    public void start(PluginCall call) {
        String activityId = call.getString("activityId");
        if (activityId == null || activityId.length() < 8 || activityId.length() > 128) {
            call.reject("Invalid live activity id.");
            return;
        }
        String gameId = call.getString("gameId");
        JSONObject state = readState(call);
        if (state == null) {
            call.reject("Live activity state is missing.");
            return;
        }
        if (gameId == null || gameId.isEmpty()) gameId = state.optString("gameId", "");
        if (gameId.isEmpty()) {
            call.reject("Live activity game id is missing.");
            return;
        }
        if (!notificationsAllowed()) {
            call.reject("Notifications are blocked. Turn them on in your phone settings, then try again.");
            return;
        }
        Context context = getContext();
        LiveActivityNotificationService.putActive(context, activityId, gameId, state);
        LiveActivityNotificationService.showOrUpdate(context, activityId, state);
        JSObject result = new JSObject();
        result.put("activityId", activityId);
        result.put("supported", true);
        result.put("liveUpdates", Build.VERSION.SDK_INT >= 36);
        call.resolve(result);
    }

    @PluginMethod
    public void update(PluginCall call) {
        String activityId = call.getString("activityId");
        JSONObject state = readState(call);
        if (activityId == null || state == null) {
            call.reject("Live activity update is missing.");
            return;
        }
        Context context = getContext();
        if (!LiveActivityNotificationService.hasActive(context, activityId)) {
            call.reject("That live activity is not active on this device.");
            return;
        }
        LiveActivityNotificationService.updateActiveState(context, activityId, state);
        LiveActivityNotificationService.showOrUpdate(context, activityId, state);
        JSObject result = new JSObject();
        result.put("activityId", activityId);
        call.resolve(result);
    }

    @PluginMethod
    public void end(PluginCall call) {
        String activityId = call.getString("activityId");
        if (activityId == null || activityId.isEmpty()) {
            call.reject("Invalid live activity id.");
            return;
        }
        LiveActivityNotificationService.endLocal(getContext(), activityId);
        JSObject result = new JSObject();
        result.put("activityId", activityId);
        result.put("ended", true);
        call.resolve(result);
    }

    @PluginMethod
    public void endAll(PluginCall call) {
        Context context = getContext();
        String[] ids = LiveActivityNotificationService.activeIds(context);
        for (String activityId : ids) {
            LiveActivityNotificationService.cancel(context, activityId);
        }
        LiveActivityNotificationService.clearActive(context);
        JSObject result = new JSObject();
        result.put("ended", ids.length);
        call.resolve(result);
    }

    @PluginMethod
    public void getActive(PluginCall call) {
        Context context = getContext();
        JSArray activities = new JSArray();
        for (JSONObject item : LiveActivityNotificationService.listActive(context)) {
            try {
                activities.put(new JSObject(item.toString()));
            } catch (JSONException ignored) {
                // The record was built from JSON values.
            }
        }
        JSObject result = new JSObject();
        result.put("activities", activities);
        call.resolve(result);
    }

    @PluginMethod
    public void consumePendingLink(PluginCall call) {
        Context context = getContext();
        String link = LiveActivityNotificationService.consumePendingLink(context);
        JSObject result = new JSObject();
        result.put("path", link);
        result.put("url", link);
        call.resolve(result);
    }

    @PluginMethod
    public void getPendingLink(PluginCall call) {
        consumePendingLink(call);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null) return;
        String link = intent.getStringExtra("mobileMactionDeepLink");
        if (link == null || !LiveActivityNotificationService.isAllowedLink(link)) return;
        LiveActivityNotificationService.storePendingLink(getContext(), link);
        JSObject data = new JSObject();
        data.put("path", link);
        data.put("url", link);
        notifyListeners("liveActivityLink", data);
    }

    private JSONObject readState(PluginCall call) {
        JSObject object = call.getObject("state");
        if (object != null) return object;
        String raw = call.getString("state");
        if (raw == null || raw.isEmpty()) return null;
        try {
            return new JSONObject(raw);
        } catch (JSONException error) {
            return null;
        }
    }
}
