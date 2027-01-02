package com.mobilemaction.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private OnBackPressedCallback backCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Local plugins: device checks and live-score tracking.
        registerPlugin(SecurityChecksPlugin.class);
        registerPlugin(LiveActivityPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        setupBackNavigation();
        captureLiveLink(getIntent());
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (backCallback != null) backCallback.setEnabled(true);
    }

    /**
     * Hardware Back and the Android predictive back gesture move through the
     * WebView history first. A cold link with no history returns to Today
     * before Back leaves the app. OnBackPressedDispatcher keeps both gestures
     * and the Back button on one path.
     */
    private void setupBackNavigation() {
        backCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                if (webView != null && !isAppHome(webView.getUrl())) {
                    String appUrl = getBridge() != null ? getBridge().getAppUrl() : null;
                    if (appUrl != null && !appUrl.isEmpty()) {
                        webView.loadUrl(appUrl);
                        return;
                    }
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    private boolean isAppHome(String url) {
        if (url == null || url.isEmpty()) return true;
        String path = Uri.parse(url).getPath();
        return path == null || path.isEmpty() || "/".equals(path);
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
