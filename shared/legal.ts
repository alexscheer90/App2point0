/**
 * Legal and support text for Mobile MACtion.
 *
 * The in-app Privacy & Support page and the public /privacy and /support pages
 * both read this file, so the store links and the app always say the same thing.
 */

export const LEGAL_LAST_UPDATED = "December 2026";

/** Support address used when SUPPORT_EMAIL and VITE_SUPPORT_EMAIL are not set. */
export const DEFAULT_SUPPORT_EMAIL = "Mobilemaction@gmail.com";

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const PRIVACY_INTRO =
  'This policy explains what Mobile MACtion ("the app", "we", "us") stores, what it sends, and the choices you have. It applies to the app on every platform where it is offered.';

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: "1. What the app stores on your device",
    paragraphs: [
      "The app saves your favorite school, the schools and sports you follow, your filter choice, the four shortcuts you pick for the bottom bar, and your notification preferences in the app's local storage on your device. Notification preferences include the alert types you turn on, the schools, sports, games and conference-wide coverage you choose, your frequency choice and quiet hours. If you turn on Share anonymous beta diagnostics in Settings, it also keeps a random beta ID in local storage so it can count this device as one beta user without using a phone or advertising ID (section 2). If a device security check fails, the app also creates and keeps a random device ID there, along with a short record of when it last reported a failed check and any flag waiting to be sent (section 4). These values stay on the device. They are not sent to us, not copied to a server, and not shared with anyone, except when you turn on notifications, beta diagnostics or beta feedback, when you follow a live game, or when the app sends a security flag, as described below. The app also keeps a saved copy of the last public data it loaded, such as scores, schedules, standings, news, current champions, the championship tracker and the Hall of Fame list, so it can show content when the server is slow or the device is offline. Those copies hold no personal information and stay on the device.",
      "Notifications are off unless you turn them on in Settings. When you turn them on, the app sends a push address for your device (a web push endpoint from your browser, or a device token from Apple or Google), the platform, a hashed subscription identifier, your notification preference object and timestamps to our data service. The preference object holds the alert types you chose, school and sport picks, followed or conference-wide choices, specific game IDs, frequency setting and quiet hours. It does not store your name, email address or account, because the app has none. You can turn notifications off in Settings at any time; that removes the push address and preference copy from the service. If you remove the app without turning notifications off, the push address stops working and is removed when the push service reports it as no longer valid. If you tap Follow Live on the iPhone or Android app, the app also stores a live-activity ID, the game ID, the platform, a separate live-activity push token and the current game state with the live score, and sends them to our data service so the Lock Screen or ongoing notification can update while the app is closed. Stopping Follow Live removes that registration. Apple or Google may briefly keep push delivery records under their own policies.",
      "The app does not ask for your name, email address, password, phone number, contacts, photos, precise location, health data or advertising identifier. The app has no account and no sign-in.",
      "You can delete this local data at any time. Clear the app's data in your system settings, clear the site data in the browser, or remove the app. Deleting the app removes the saved choices with it. If notifications are on, turn them off in Settings first to remove the stored alert details from the service. Stop any followed live game to remove its live-activity registration. Turning off beta diagnostics in Settings deletes the local beta ID.",
    ],
  },
  {
    title: "2. What the app collects and what it does not collect",
    paragraphs: [
      "The app includes no advertising, profiling or cross-app or cross-site tracking tools. It does not follow you across other apps or websites. We do not sell, rent or share personal information. By default the app sends no usage analytics and no crash reports. The other data the app can send about your device is the notification and live-activity details you choose to turn on (section 1), the beta diagnostics you choose to turn on below, beta feedback you send, and the security flag described in section 4.",
      "Beta diagnostics are off by default. If you turn on Share anonymous beta diagnostics in Settings, the app sends a random beta ID created on your device (stored on the server only as a one-way hash), the platform (iPhone, Android or web), the app version, a broad screen category and, for a script error in the app, the error message and stack trace. Before an error report is stored, email addresses, tokens, URL query values, IP addresses and similar sensitive text are removed from the message and stack trace. We use this only to count daily and monthly active beta users, retention, feature use and app errors. It holds no name, email address, account, phone ID, hardware ID or advertising ID. The server stores usage counts for up to 120 days and error reports for up to 90 days. Turn the setting off to stop new reports and delete the beta ID from your device; existing server rows expire under those limits. Native crashes outside the app's web view are not collected by this version.",
      "If you use the Send beta feedback form in Settings, the app sends what you write (up to 2,000 characters), the platform, app version and screen category to our data service, where the message is stored. The form does not ask for or send your email address or a device ID, so we cannot reply to it directly; use the email option in Settings if you want a reply. Do not include personal information in the form. Beta feedback is kept for up to 90 days.",
      "If you tap Send feedback in Settings, the app opens your own email app with a message draft that includes the app version, platform and screen size. Nothing is sent until you press send, and you can edit or remove any part of the message. We receive your email address and what you write, and we use it only to reply and fix problems.",
    ],
  },
  {
    title: "3. Requests to the data service",
    paragraphs: [
      "Scores, schedules, standings, news, article text and app content such as championship history, current champions, the championship tracker and Hall of Fame entries reach the app through a data service that reads public pages published by the Mid-American Conference and its member schools, and other public sources listed in section 5. Opt-in beta diagnostics, crash reports and beta feedback go to this same data service. To operate that service, we keep basic request logs: the requested path, the time, the response status and how long it took. Request logs for beta routes do not include message, crash or feedback contents. These logs do not include your name, email address or account, because the app has none.",
      "The hosting provider used to run the service may keep its own standard server logs, which can include an IP address, device type and request time. We do not use those logs to identify individual readers. The service sets no cookies and has no login.",
      "Some app content can change during the year. Current champions, the championship tracker and the Hall of Fame list are loaded from the data service, and the app keeps a saved copy on the device. To refresh the Hall of Fame list, the service reads the official MAC Hall of Fame page each day. If you open the data source status panel, the app reads feed status from the service. These requests send no personal information.",
    ],
  },
  {
    title: "4. Device security checks",
    paragraphs: [
      "When the iPhone or Android app starts, it checks for signs that the phone is jailbroken or rooted and for a debugger or tracing tool attached to the app. These checks run on your device and send nothing by themselves. The website does not run these checks.",
      "If a check finds a sign, the app sends a flag to our data service. The flag holds a random device ID that the app creates and keeps in its local storage, the platform (iPhone or Android), the name of the failed check (jailbreak, root or debugger), the app version, whether the app is a release build or a development build, and the time of the check. Our service also records the time it received the flag. The device ID is not a phone identifier, hardware identifier or advertising identifier. It is not linked to your name, because the app has no account.",
      "If the flag cannot be sent, the app keeps it in its local storage and tries again when the connection returns. The app does not send the same failed check again for 24 hours, and our service ignores a repeat of the same check from the same device inside 24 hours. Security flag details are not written to the service's request log, and the short security log line holds no device ID.",
      "We use these flags only to spot misuse of the app, such as tampering with it or copying its code. A flag does not block you from using the app and does not change what you see in it. We keep each flag for up to 180 days. We remove expired flags before each daily database copy, and database copies are kept for 7 days. The checks are a safeguard, not a guarantee: they can miss some kinds of tampering and can be wrong on a phone that was changed for another reason.",
    ],
  },
  {
    title: "5. Content from other sources",
    paragraphs: [
      "Scores, schedules, standings, statistics, team pages, images and stories come from public sources. These include ESPN, the NCAA scoreboard, and the Mid-American Conference and member-school websites. Some sports may also use other public sources, such as FloWrestling, TFRRS and Swimcloud.",
      "Hall of Fame entries, championship history, current champions and the championship tracker are compiled from public pages on the Mid-American Conference site and school athletics sites, including the official MAC Hall of Fame at getsomemaction.com/hof.aspx. Hall of Fame summaries are short notes written for the app; each entry links to the official bio. Championship lists can change after a correction, and the official MAC or school page controls.",
      "These sources and their marks belong to their owners. The pages are public, and the app links to the source for an item when a link is available. When you follow a link, the publisher's own privacy policy applies to what happens there.",
      "Highlight videos play through the YouTube embedded player. The player is supplied by Google, and Google may set cookies or collect data under its own privacy policy. The app does not pass your saved teams or favorite school to the player.",
    ],
  },
  {
    title: "6. Children",
    paragraphs: [
      "The app is general athletic news and is not directed to children under 13. We do not knowingly collect personal information from children. If you believe a child has provided personal information to us, contact us so we can act on it.",
    ],
  },
  {
    title: "7. Security",
    paragraphs: [
      "The favorite school and followed teams stay on your device, so they are only as protected as that device. Requests to the data service are encrypted in transit when the service is reached over HTTPS. No method of storage or transmission is completely secure, so we cannot promise absolute security.",
    ],
  },
  {
    title: "8. Retention and your choices",
    paragraphs: [
      "Your saved teams, notification preferences and favorite school stay on the device until you delete them. If you turn on notifications, the server stores the push address or device token, the subscription platform, any web push keys, a hashed subscription identifier, your preference object (alert types, school and sport picks, conference-wide choice, game IDs, frequency and quiet hours), and timestamps until you turn notifications off in Settings, or until the push service reports the address as no longer valid. Alert delivery and event records (event key, category, subscription ID, delivery status, attempt count and times) are kept for up to 14 days and then deleted. Live-activity registrations (activity ID, game ID, platform, separate live-activity push token, last state and push results) are kept while you follow a game; ended or stopped registrations are removed within 24 hours, and delivery records within 14 days. Live-activity tokens are stored apart from ordinary notification tokens. Security flags described in section 4 are kept for up to 180 days and then deleted. Opt-in beta usage rows (hashed beta ID, day, platform, app version, screen category and count) are kept for up to 120 days. Crash reports and beta feedback are kept for up to 90 days and hold no device ID. Turning beta diagnostics off deletes the beta ID from your device. Copies of the database are kept for 7 days, and expired flags are removed before each copy. Server request logs are kept only as long as needed to run and protect the service, and the hosting provider's retention period applies to its own logs.",
      "You can use the app without saving any team, without turning on notifications, without following a live game, without turning on beta diagnostics and without sending beta feedback. To turn filtering off, remove every followed team in Settings. To turn notifications off, use the master switch in Settings. To stop a followed live game, tap Stop Following on the game or Lock Screen. To turn diagnostics off, use the switch in Settings. To remove all local data, clear the app's data or uninstall the app.",
    ],
  },
  {
    title: "9. Changes to this policy",
    paragraphs: [
      "We may update this policy when the app changes. The date at the top of this page shows the current version. Continuing to use the app after a change means you accept the updated policy.",
    ],
  },
  {
    title: "10. Contact",
    paragraphs: [
      "Questions about this policy, or a request about content that belongs to you, can be sent to the support contact below.",
    ],
  },
];

export const PRIVACY_CLOSING =
  "Mobile MACtion is an independent fan app. It is not affiliated with, endorsed by, or sponsored by the Mid-American Conference or any of its schools. Team names, logos and other marks belong to their owners and are used only to identify the teams whose public information is shown.";

export const TERMS_SECTIONS: LegalSection[] = [
  {
    title: "1. Acceptance",
    paragraphs: [
      "By installing or using Mobile MACtion, you agree to these terms and to the Privacy Policy above. If you do not agree, do not use the app.",
    ],
  },
  {
    title: "2. Your licence to use the app",
    paragraphs: [
      "We give you a personal, non-exclusive, non-transferable and revocable licence to use the app on devices you control, for your own non-commercial use. You may not copy, modify, distribute, sell or lease any part of the app, its data or its design. You may not reverse engineer the app, except where the law says you may.",
      "You may not use automated tools to collect the app's data, attempt to overload or bypass the data service, or use the app in a way that breaks the law.",
    ],
  },
  {
    title: "3. Information, not an official record",
    paragraphs: [
      "Scores, schedules, standings, rosters, stories, championship history, current champions, the championship tracker, Hall of Fame entries and other content are provided for information only. They are gathered from public sources and can be delayed, incomplete or wrong. A source page always controls. The app is not an official record of any conference, school, game or athlete.",
      "Do not rely on the app for betting, travel, ticketing, safety or any decision where a wrong score, time or location would cause loss. Check the school or conference site before you act.",
    ],
  },
  {
    title: "4. No affiliation",
    paragraphs: [
      "The app is independent. It is not affiliated with, endorsed by, or sponsored by the Mid-American Conference, any member school or any athletic department. Names, logos and marks are the property of their owners and are used only to identify teams and events.",
    ],
  },
  {
    title: "5. Content from other sources",
    paragraphs: [
      "Stories, images and videos belong to the publishers that made them. The app shows a summary and links to the source, and it plays highlights through the provider's embedded player. Hall of Fame bios and other linked pages open on the publisher's site. If you own content shown in the app and want it removed, contact us with the address below.",
    ],
  },
  {
    title: "6. Availability and changes",
    paragraphs: [
      "The app and its data service are provided as available. Features may change, be suspended or be withdrawn, and a source may stop publishing in a form the app can read. We do not promise that any screen, sport or school will always have data.",
    ],
  },
  {
    title: "7. No warranty",
    paragraphs: [
      'To the fullest extent the law allows, the app is provided "as is" and "as available", without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose and non-infringement.',
    ],
  },
  {
    title: "8. Limitation of liability",
    paragraphs: [
      "To the fullest extent the law allows, we are not liable for indirect, incidental, special, consequential or punitive damages, or for lost data, lost profits or lost opportunities, arising from your use of or inability to use the app. Nothing in these terms limits a right that cannot be limited by law.",
    ],
  },
  {
    title: "9. Changes to these terms",
    paragraphs: [
      "We may update these terms. The date at the top of this page shows the current version. Continuing to use the app after a change means you accept the updated terms.",
    ],
  },
  {
    title: "10. Contact",
    paragraphs: [
      "Questions about these terms, privacy, or content that belongs to you can be sent to the support contact below.",
    ],
  },
];

export const SUPPORT_PARAGRAPHS: string[] = [
  "The app shows data published by the conference and the schools. If a score, schedule or story looks wrong, the source page has the newest version, and each item links to it.",
  "Some sources publish schedules and articles in a form the app cannot read yet. A missing schedule for one school is usually that case.",
  "Championship history, current champions, the championship tracker and the Hall of Fame list are loaded from our server, so they can update without a new app release. The Hall of Fame list is checked against the official MAC page each day.",
  "To see if a data source is working, open Settings, go to About, and tap the version number five times.",
];
