package com.mobilemaction.app;

import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Firebase Messaging entry point for the Android app.
 *
 * Live Activity updates are data-only messages with
 * mobileMactionType=live_activity. They are handled here so the ongoing score
 * notification can update while the app is in the background or not running.
 * Every other push message stays on the Capacitor Push Notifications path.
 */
public class LiveScoreMessagingService extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        Map<String, String> data = remoteMessage.getData();
        String type = data.get("mobileMactionType");
        if ("live_activity".equals(type)) {
            LiveActivityNotificationService.handleFcmData(
                getApplicationContext(),
                data
            );
            return;
        }
        super.onMessageReceived(remoteMessage);
    }

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
    }
}
