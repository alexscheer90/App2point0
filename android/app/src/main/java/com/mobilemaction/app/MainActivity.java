package com.mobilemaction.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Local plugins: device checks and live-score tracking.
        registerPlugin(SecurityChecksPlugin.class);
        registerPlugin(LiveActivityPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        captureLiveLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureLiveLink(intent);
    }

    /**
     * A tap on an ongoing live-score notification opens this screen with the
     * game path in the intent. Save it for the web layer to open when ready.
     */
    private void captureLiveLink(Intent intent) {
        if (intent == null) return;
        String link = intent.getStringExtra("mobileMactionDeepLink");
        if (link != null && LiveActivityNotificationService.isAllowedLink(link)) {
            LiveActivityNotificationService.storePendingLink(this, link);
        }
    }
}
