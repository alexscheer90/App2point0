package com.mobilemaction.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Pure-Java checks for notification deep links and stable notification ids. */
public class LiveActivityNotificationServiceTest {

    @Test
    public void acceptsAppDeepLinksOnly() {
        assertTrue(LiveActivityNotificationService.isAllowedLink("/games/mac-137413"));
        assertTrue(LiveActivityNotificationService.isAllowedLink("/schools/toledo?sport=football"));
        assertTrue(LiveActivityNotificationService.isAllowedLink("/standings?sport=wbball"));
        assertFalse(LiveActivityNotificationService.isAllowedLink(null));
        assertFalse(LiveActivityNotificationService.isAllowedLink(""));
        assertFalse(LiveActivityNotificationService.isAllowedLink("https://example.com/games/1"));
        assertFalse(LiveActivityNotificationService.isAllowedLink("//evil.example/games/1"));
        assertTrue(LiveActivityNotificationService.isAllowedLink("/blogs/hustlebelt/some-post"));
        assertTrue(LiveActivityNotificationService.isAllowedLink("/news/article?url=https%3A%2F%2Fexample.com"));
        assertFalse(LiveActivityNotificationService.isAllowedLink("/admin"));
        assertFalse(LiveActivityNotificationService.isAllowedLink("/games/../settings"));
        assertFalse(LiveActivityNotificationService.isAllowedLink("/games/a/b"));
        assertFalse(LiveActivityNotificationService.isAllowedLink("/games/a#fragment"));
        assertFalse(LiveActivityNotificationService.isAllowedLink("/games/" + "x".repeat(2049)));
    }

    @Test
    public void notificationIdIsStableAndPositive() {
        int first = LiveActivityNotificationService.notificationId("activity-1234");
        int second = LiveActivityNotificationService.notificationId("activity-1234");
        int other = LiveActivityNotificationService.notificationId("activity-5678");
        assertEquals(first, second);
        assertTrue(first >= 100000 && first < 900000);
        assertTrue(other >= 100000 && other < 900000);
    }
}
