package com.mobilemaction.app;

import android.content.pm.ApplicationInfo;
import android.os.Debug;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;

/**
 * Basic device checks for the Android app.
 *
 * The plugin reports signs of root access and an attached debugger to the web
 * app at launch. The web app sends a flag to the server when a check fails.
 * The checks are hints, not proof: a determined person can bypass them.
 */
@CapacitorPlugin(name = "SecurityChecks")
public class SecurityChecksPlugin extends Plugin {

    private static final String[] ROOT_PATHS = {
        "/system/bin/su",
        "/system/xbin/su",
        "/sbin/su",
        "/su/bin/su",
        "/vendor/bin/su",
        "/system/sbin/su",
        "/system/sd/xbin/su",
        "/system/bin/failsafe/su",
        "/system/xbin/daemonsu",
        "/data/local/su",
        "/data/local/bin/su",
        "/data/local/xbin/su",
        "/system/app/Superuser.apk",
        "/system/app/SuperSU.apk",
        "/system/app/SuperSU",
        "/system/app/Kinguser.apk",
        "/system/etc/init.d/99SuperSUDaemon",
        "/data/adb/magisk",
        "/data/adb/magisk.db",
        "/sbin/.magisk"
    };

    @PluginMethod
    public void check(PluginCall call) {
        List<String> reasons = new ArrayList<>();
        boolean root = hasRootSigns(reasons);
        boolean debuggerAttached = Debug.isDebuggerConnected() || Debug.waitingForDebugger();
        if (debuggerAttached) {
            reasons.add("debugger-attached");
        }
        // Debug builds are reported apart from release builds on the server.
        boolean debugBuild =
            (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;

        JSObject result = new JSObject();
        result.put("jailbreak", false);
        result.put("root", root);
        result.put("debugger", debuggerAttached);
        result.put("debugBuild", debugBuild);
        result.put("reasons", new JSONArray(reasons));
        call.resolve(result);
    }

    private boolean hasRootSigns(List<String> reasons) {
        for (String path : ROOT_PATHS) {
            if (new File(path).exists()) {
                reasons.add("root-path:" + path);
                return true;
            }
        }

        // A "su" program in a PATH folder is a common sign of root access.
        String pathEnv = System.getenv("PATH");
        if (pathEnv != null) {
            for (String folder : pathEnv.split(":")) {
                if (folder.isEmpty()) continue;
                if (new File(folder, "su").exists()) {
                    reasons.add("root-su-in-path");
                    return true;
                }
            }
        }
        return false;
    }
}
