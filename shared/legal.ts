/**
 * Legal and support text for Mobile MACtion.
 *
 * The in-app Privacy & Support page and the public /privacy and /support pages
 * both read this file, so the store pages and the app always say the same
 * thing. Every statement here describes the behavior implemented in this
 * repository. Items that need legal review are listed in docs/privacy-*.md and
 * docs/ip-content-rights-register.md.
 */

export const LEGAL_LAST_UPDATED = "January 2, 2027";

/** Support address used when SUPPORT_EMAIL and VITE_SUPPORT_EMAIL are not set. */
export const DEFAULT_SUPPORT_EMAIL = "Mobilemaction@gmail.com";

/**
 * Full third-party intellectual property and trademark disclaimer.
 * Working draft pending independent attorney review.
 */
export const IP_DISCLAIMER_PARAGRAPHS: string[] = [
  "All third-party names, logos, trademarks, service marks and associated branding displayed within Mobile #MACtion are the property of their respective institutions, conferences, organizations and rights holders. Such materials are used for identification and informational purposes.",
  "Mobile #MACtion is an independently developed sports information platform and is not officially affiliated with, sponsored by, endorsed by or operated by the Mid-American Conference, the NCAA, any member institution or any third-party media organization, unless expressly stated otherwise.",
  "Mobile #MACtion does not claim ownership of third-party intellectual property displayed within the application. Rights holders with questions or concerns regarding the use of their intellectual property may contact us through the application's designated support channels.",
];

/** Condensed disclaimer for About, website footer and store listings. */
export const SHORT_IP_DISCLAIMER =
  "Mobile #MACtion is an independent sports information app. It is not affiliated with, sponsored by, endorsed by or operated by the Mid-American Conference, the NCAA, any member institution or any third-party media organization. All third-party names, logos, trademarks and branding belong to their respective owners and are used for identification and information.";

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const PRIVACY_INTRO =
  'This policy explains what Mobile MACtion ("the app", "we", "us") stores, what it sends, who receives it, how long it is kept and the choices you have. It applies to the app on its website, iPhone and Android versions. It does not cover the publisher sites, media players or app stores you may reach from the app.';

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: "1. Operator and contact",
    paragraphs: [
      "Mobile MACtion is an independent sports information platform operated by its developer. It is not officially affiliated with, sponsored by, endorsed by or operated by the Mid-American Conference, the NCAA, any member institution or any third-party media organization, unless expressly stated otherwise. We have not formed a separate company for the app. The operator can be contacted at the support address at the end of this policy. Legal questions about the operator's identity or postal address can be sent there.",
      ...IP_DISCLAIMER_PARAGRAPHS,
    ],
  },
  {
    title: "2. Scope of this policy",
    paragraphs: [
      "This policy applies to information the app accesses, stores, sends or receives when you use the website, iPhone app, Android app and the data service that runs them. It does not apply to third-party sites, embedded media players, push delivery providers or app stores. Those services have their own policies, listed in section 12.",
      "The app has no account and no sign-in. Most information stays on your device. A small number of optional features send information to our data service, and the app's server keeps basic request logs to operate and protect the service.",
    ],
  },
  {
    title: "3. Information the app stores and accesses",
    paragraphs: [
      "On your device, the app saves the choices you make: your favorite school, the schools and sports you follow, the team filter setting, the four bottom bar shortcuts, and your notification preferences (alert types, schools, sports, games, conference-wide choice, frequency and quiet hours). It also saves the last public content it loaded, such as scores, schedules, standings, news previews, current champions, the championship tracker and the Hall of Fame list. These local values stay on your device unless a feature described below sends them.",
      "Optional beta diagnostics are off by default. If you turn them on, the app creates a random beta ID in local storage and sends it with a platform, app version, broad screen category and, for a script error, a redacted error message and stack trace. When the server stores usage counts, it keeps only a one-way hash of that beta ID.",
      "Optional device security reports are off by default. The phone apps run integrity checks on the device at launch. If you turn on optional security reports and a check fails, the app sends a one-way identifier derived from the installation secret, the platform, the check name, the app version, whether the build is a debug build and the check time.",
      "If you turn on push notifications, the app stores and sends the push delivery token or browser push address, its platform, a one-way subscription identifier, any web push key material and the notification preferences you choose. If you follow a game live on a phone, the app stores a local activity record with a random activity ID, the game ID, the platform and a separate device-held credential, and the server stores the activity ID, game ID, platform, a separate Live Activity push token, the one-way installation key and the current score state.",
      "To support server data deletion without an account, the app creates a random installation secret and keeps it in local storage. An app store update keeps the same local storage, so existing beta testers keep their preferences and notification subscriptions. The secret is sent only in a deletion request you confirm.",
    ],
  },
  {
    title: "4. Information the app does not request",
    paragraphs: [
      "The app does not ask for or create an account, and it does not ask for your name, email address, password, phone number, contacts, photos, precise location, health data, advertising identifier or hardware serial number. It does not use advertising, profiling or cross-app or cross-site tracking tools, and it does not follow you across other apps or websites.",
      "The app does not request notification permission until you turn on notifications, and it does not request Live Activity permission until you start following a game live. Embedded third-party players such as YouTube are controlled by their providers and are described in section 12.",
    ],
  },
  {
    title: "5. Local and server-side storage",
    paragraphs: [
      "Local storage on your device holds the preferences and identifiers listed in section 3. You can see which categories are stored in Settings, under Privacy & Data. The app also keeps a saved copy of public content so it can show scores and news when the connection is slow or offline. From version 2.2.0, saved reader copies hold the headline, publication date, attribution, image and permitted article blocks. Complete story text is saved only for authorized-full sources whose feeds, rated APIs or pages already provide it; other sources save only their feed excerpt or summary. Saved reader copies use a separate cache from the news cards.",
      "On the server, our service stores: push subscriptions and their preference copy; alert and notification delivery records; Live Activity registrations and delivery records; optional beta usage counts, crash reports and feedback; optional security reports; basic operational error records; and database backups. The server does not store your followed teams unless notifications are on, and it does not store a copy of your favorite school.",
      "The server sets no cookies and has no login. The website's own pages do not embed advertising cookies. Embedded third-party media players may set their own cookies (see section 12).",
    ],
  },
  {
    title: "6. Technical and network information",
    paragraphs: [
      "When the app calls our data service, the service records a basic request log line: the HTTP method, a normalized route shape (dynamic activity, game and installation identifiers are replaced), the response status and how long the request took. Request and response bodies, query values, push tokens, credentials and feedback text are not written to this log, and application errors are redacted before storage.",
      "Our hosting provider, Render, may keep its own standard server logs, which can include an IP address, device or browser type and request time. We do not use those logs to identify individual readers. Public health and status endpoints return only service status and feed health; they do not return security report counts, tokens or user records.",
      "The app does not send usage analytics or crash reports unless you turn on optional beta diagnostics. Native crash reporting outside the app's web view is not collected by this version.",
    ],
  },
  {
    title: "7. Push notifications",
    paragraphs: [
      "Notifications are off until you turn them on in Settings. Before enabling them, the app explains that it sends the notification delivery token or browser push address for your device, its platform, a one-way subscription identifier and your selected alert preferences to our data service. The preference copy includes alert types, school and sport picks, followed or conference-wide choices, specific game IDs, frequency setting and quiet hours. It holds no name, email address or account.",
      "When you turn notifications off in Settings, the app stops future syncing and asks the server to remove the subscription and its delivery records. If the device is offline at that moment, the app keeps a pending removal and retries when the service is reachable; the browser or phone push registration is also removed so the old address stops working. If you remove the app without turning notifications off, the push address stops working and is removed when the push service reports it as no longer valid.",
    ],
  },
  {
    title: "8. Live Activities",
    paragraphs: [
      "On the iPhone and Android apps, Follow Live starts a Lock Screen or Dynamic Island Live Activity or an ongoing notification. Before the first activation, the app explains that it sends a random activity ID, the game ID, your platform, a separate Live Activity push token and a device-held credential to our server, and that the server then sends score updates while the app is closed. The server stores the current game state, score and push results for that activity.",
      "Stopping Follow Live, or letting the game end, removes the registration; ended registrations are removed within 24 hours and delivery records within 14 days. Live Activity tokens are stored separately from ordinary notification tokens. Apple or Google may briefly keep push delivery records under their own policies. The website does not start a native Live Activity; there Follow Live adds the game to your specific-game alert list instead.",
    ],
  },
  {
    title: "9. Optional beta diagnostics",
    paragraphs: [
      "Optional beta diagnostics are off by default. The switch in Settings is called Share optional beta diagnostics. It sends no reports before you turn it on. When it is on, the app sends a random beta ID created on your device, a one-way installation key used only to match a later deletion request to this installation, the platform (iPhone, Android or web), the app version, a broad screen category and, for a script error, a redacted error message and stack trace. Before storage, the app and the server remove email addresses, tokens, URL query values, IP addresses, UUIDs and similar sensitive text from the message and stack trace.",
      "We use these reports only to count active beta users, retention, feature use and app errors. They hold no name, email address, account, phone ID, hardware ID or advertising ID. Usage counts are kept for up to 120 days and crash reports for up to 90 days. The consent record stores the disclosure version you agreed to and the time of your choice.",
      "Turning the setting off stops future reports at once, deletes the beta ID from your device and removes any pending reports that were waiting to be sent. A stored opt-out stays off after an app update and is never changed to on automatically. If you ask us to delete server-held data, beta usage rows bound to your installation key are removed. Rows written by older builds before that binding existed expire under the 120-day limit. Crash reports and feedback hold no installation ID and cannot be matched to one installation, so they expire under their retention limits.",
    ],
  },
  {
    title: "10. Device integrity checks and optional security reports",
    paragraphs: [
      "When the iPhone or Android app starts, it checks on the device for signs that the phone is jailbroken or rooted and for a debugger or tracing tool attached to the app. These checks run on your device and do not block you from using the app. The website does not run them.",
      "Reporting a failed check to our server is off by default and requires an explicit opt-in in Settings. When reporting is off, the app sends nothing and keeps no pending reports. When you turn on optional security reports and a check fails, the app sends a one-way identifier derived from the installation secret (not a phone, hardware or advertising identifier), the platform, the check name (jailbreak, root or debugger), the app version, whether the build is a debug or release build, and the check time. The server stores the receipt time too.",
      "We use these reports only to spot misuse of the app, such as tampering or copying its code. A report never restricts or changes what you see in the app. The same failed check is sent at most once in 24 hours. If a report cannot be sent, the app keeps it locally and retries while reporting remains on; turning reporting off deletes queued reports. We keep each report for up to 30 days. Database copies are kept for 7 days and expired flags are removed before each copy.",
    ],
  },
  {
    title: "11. Feedback and support communications",
    paragraphs: [
      "If you use the Send beta feedback form, the app sends what you write (up to 2,000 characters), the platform, app version and screen category to our data service. The form does not ask for or send your email address or a device ID, so we cannot reply to it directly and cannot match it to your installation for deletion. Do not include personal information in the form. Beta feedback is kept for up to 90 days.",
      "If you use a contact or report option that opens your own email app, the app fills in a draft with only the details needed to understand the report, such as app version, platform, screen path and screen size. Nothing is sent until you press send, and you can review, edit or remove any line first. We receive your email address and what you write, and we use it only to reply and fix problems. Please do not send passwords, notification tokens, private keys or other sensitive information.",
    ],
  },
  {
    title: "12. Third-party services and recipients",
    paragraphs: [
      "Our data service runs on Render, which hosts the database and backups and may process standard server logs under its own terms. Push notifications are delivered through Apple Push Notification service and TestFlight on iPhone, Firebase Cloud Messaging on Android, and browser push services chosen by your browser. Those providers receive the device token or push endpoint and delivery content and handle it under their own policies.",
      "Scores, schedules, standings, statistics, team pages, images and stories come from public sources that our server reads: ESPN, the NCAA scoreboard, the Mid-American Conference and member-school websites. Some watch links point to providers such as FloWrestling, ESPN+, CBS Sports Network or YouTube. Reading those public pages from our server does not send them information about you. When you open a link, the publisher's own policy applies.",
      "Hall of Fame entries, championship history, current champions and the championship tracker are compiled from public pages on the Mid-American Conference site and school athletics sites, including the official MAC Hall of Fame at getsomemaction.com/hof.aspx. Hall of Fame summaries are short notes adapted from the opening text of the official MAC bio, and each entry links to the official bio. Championship lists can change after a correction, and the official MAC or school page controls.",
      "Stories open immediately in the app's native reader, which shows the headline, publication date, author and publisher attribution, a permitted lead image, sanitized article blocks, a Share button and an explicit original-source link. Each publisher has its own content setting. Authorized-full sources show the complete story when it is available from the publisher's feed, structured story API or page. Sources set to feed-excerpt or awaiting-permission show only the permitted feed excerpt, and summary-only sources show only the headline and summary; those readers say what is shown and keep the original-source link for the complete article. The publisher's own page does not load automatically. It opens in the shared in-app browser only when you tap the original-source link: Safari View Controller on iPhone and Chrome Custom Tabs on Android. That page connects your device directly to the publisher, which may receive your IP address, device and browser details, cookies or local storage, and may show ads, require a subscription or ask you to sign in. The in-app browser does not give the publisher access to the app's native features, saved preferences or push credentials. The publisher's own privacy policy and terms apply, including its paywalls and access restrictions. If the in-app browser cannot open, the app offers Retry and an optional Open in External Browser choice to use your phone's browser instead. Highlight videos play through the YouTube embedded player, supplied by Google. Google may set cookies or collect data under its own privacy policy when you use the player, and third-party advertising or data collection may be part of that player. The app does not pass your saved teams or favorite school to the player. Podcasts and radio streams are played from the providers that publish them, which may see your IP address and device type when your device connects.",
      "We do not sell, rent or share personal information. We disclose server-held records only to the service providers above as needed to run the app, or when the law requires it.",
    ],
  },
  {
    title: "13. Data retention and deletion",
    paragraphs: [
      "Locally, your saved teams, notification preferences and favorite school stay on the device until you delete them, reset personalization or clear the app's data or site data. Saved public content expires after 24 hours or when you clear cached content. Pending beta and security reports exist only while their consent is on.",
      "On the server: push subscriptions stay until you turn notifications off or the push service reports the address as no longer valid. Alert and notification delivery records are kept for up to 14 days. Live Activity registrations stay while you follow a game; ended or stopped registrations are removed within 24 hours and delivery records within 14 days. Optional beta usage counts are kept up to 120 days; crash reports and beta feedback up to 90 days. Optional security reports are kept up to 30 days. Operational error records are capped and rotated; server request logs are kept only as long as needed to run and protect the service, and the hosting provider's retention period applies to its own logs. Database copies are kept for 7 days.",
      "You can ask the server to delete data tied to your installation in Settings, under Privacy & Data. The app sends your device-held installation secret over HTTPS. The server derives the matching one-way keys and removes only records tied to this installation: push subscriptions and their delivery records, Live Activity registrations (verified by the installation key or the per-activity credential held on your device), optional beta usage rows bound to the installation key stored with those events, and optional security reports for the derived identifier. Before Live Activity rows are removed, matching Live Activities receive an end update. A successful deletion also turns notifications off on this device and removes the local installation secret and pending identifiers. A one-way deletion marker blocks stale automatic registrations that still carry the deleted installation key. The request repeats safely and returns what was removed. A public identifier on its own, such as a push endpoint, activity ID or beta ID, is never enough to delete another installation's records. If the server is unreachable or busy, it says the deletion is pending, local credentials are kept, and you can retry.",
      "Beta crash reports and feedback deliberately hold no installation identifier, so we cannot locate and delete an individual submission before its 90-day expiry. Rotating backups can briefly keep deleted rows until the copy is replaced (within 7 days). If an older backup is restored, it can contain records that were deleted after that copy was made; the device no longer holds the installation secret or notification consent, so it does not automatically re-register, and a push service that reports the old address as invalid causes the server to remove that subscription. A restored copy is subject to the same expiry jobs and deletion markers.",
    ],
  },
  {
    title: "14. Your privacy choices",
    paragraphs: [
      "You can use the app without saving any team, without turning on notifications, without following a live game, without turning on beta diagnostics, without turning on security reports and without sending feedback. In Settings, under Privacy & Data, you can open the Privacy Policy and Terms, manage notification preferences, turn optional beta diagnostics and optional security reports on or off, view and stop followed Live Activities, see which preference categories are stored locally, clear cached athletic content, reset personalization preferences, request deletion of eligible server-held data and contact privacy support.",
      "Resetting personalization does not delete server data, and clearing cached content does not reset your followed teams. Server deletion is separate and requires your confirmation. To turn filtering off, remove every followed team in Settings. To stop a followed live game, tap Stop Following on the game or Lock Screen. Each local action says what it affects before it runs.",
    ],
  },
  {
    title: "15. Children's privacy",
    paragraphs: [
      "The app is general athletic news and is not directed to children under 13. We do not knowingly collect personal information from children. If you believe a child has provided personal information to us, contact us so we can act on it.",
    ],
  },
  {
    title: "16. Privacy rights",
    paragraphs: [
      "Privacy laws differ by country, state and region. Depending on where you live, you may have rights to access, correct, delete, restrict or object to processing, to withdraw consent, to data portability, or to complain to a local privacy authority. Because the app has no accounts and keeps most information on your device, the local controls in section 14 and the installation-scoped deletion in section 13 are the fastest way to exercise many of these choices. You can also contact us at the privacy address for a request or question.",
      "We do not sell personal information or use it for targeted advertising. Some embedded third-party media players are controlled by their providers, as described in section 12. This policy does not claim that a particular law applies to us or that we have certified compliance with any law; the operator should obtain legal advice for the jurisdictions where the app is distributed.",
    ],
  },
  {
    title: "17. International processing",
    paragraphs: [
      "Our hosting and push providers may process and store information in the United States and other countries where they operate. If you use the app from outside that region, your information may be transferred to and processed there. We use the safeguards described in section 18 for those transfers.",
    ],
  },
  {
    title: "18. Information security",
    paragraphs: [
      "Requests to our data service use HTTPS when the service is reached over HTTPS. Installation secrets, Live Activity credentials and notification tokens are stored on the server only as hashes where the design allows, or in the push records needed to send alerts. Access to the database and to administrative routes requires a server-side key that is not stored in the app. Android cloud backup is disabled so local preferences and credentials are not copied into operating-system backups; iOS app data follows the device's own backup settings.",
      "No method of storage or transmission is completely secure, and we cannot promise absolute security. The app does not claim encryption at rest for the database or its backups beyond the protections provided by the hosting platform.",
    ],
  },
  {
    title: "19. Changes to this policy",
    paragraphs: [
      "We may update this policy when the app changes. The date at the top of this page shows the current version. If a change materially affects an optional feature, such as beta diagnostics or security reports, the app updates the consent version and asks for your fresh agreement before that feature continues. Continuing to use the app after a change means you accept the updated policy.",
    ],
  },
  {
    title: "20. Privacy inquiries",
    paragraphs: [
      "Questions about this policy, a privacy request, or a report about content that belongs to you can be sent to the contact at the end of this policy. We review privacy requests and rights-holder complaints under the process described in docs/privacy-requests-process.md.",
    ],
  },
];

export const PRIVACY_CLOSING =
  "Mobile MACtion is an independent sports information app. It is not officially affiliated with, sponsored by, endorsed by or operated by the Mid-American Conference, the NCAA, any member institution or any third-party media organization. Team names, logos and other marks belong to their owners and are used for identification and information. This policy is provided for transparency and is not legal advice; the operator should have it reviewed by qualified counsel before public distribution.";

export const TERMS_SECTIONS: LegalSection[] = [
  {
    title: "1. Acceptance and independent status",
    paragraphs: [
      "By installing or using Mobile MACtion, you agree to these terms and to the Privacy Policy above. If you do not agree, do not use the app. Mobile MACtion is an independently developed sports information platform operated by its developer. It is not officially affiliated with, sponsored by, endorsed by or operated by the Mid-American Conference, the NCAA, any member institution or any third-party media organization, unless expressly stated otherwise.",
      ...IP_DISCLAIMER_PARAGRAPHS,
    ],
  },
  {
    title: "2. Your licence to use the app",
    paragraphs: [
      "We give you a personal, non-exclusive, non-transferable and revocable licence to use the app on devices you control, for your own non-commercial use. The app's original code, design, arrangement and original news summaries are our proprietary functionality and are protected by applicable law. You may not copy, modify, distribute, sell or lease any part of the app, its data or its design, or reverse engineer the app except where the law says you may.",
      "Some components are open-source software under their own licences; those licences apply to those components and nothing in these terms overrides them. The package licence declaration and dependency information are described in docs/content-ownership.md and docs/ip-content-rights-register.md.",
    ],
  },
  {
    title: "3. Permitted and prohibited use",
    paragraphs: [
      "You may use the app to read public athletic information and to share links to its pages. You may not use automated tools to collect the app's data, attempt to overload or bypass the data service, probe administrative routes, interfere with other users, or use the app in a way that breaks the law or the rights of others.",
    ],
  },
  {
    title: "4. Information, not an official record",
    paragraphs: [
      "Scores, schedules, standings, rosters, stories, championship history, current champions, the championship tracker, Hall of Fame entries and other content are provided for information only. They are gathered from public sources and can be delayed, incomplete or wrong. A source page always controls. The app is not an official record of any conference, school, game or athlete. Updates may be delayed while a provider feed is slow, changed or unavailable.",
    ],
  },
  {
    title: "5. #MSCnarios projections and unresolved tiebreakers",
    paragraphs: [
      "#MSCnarios shows possible conference tournament scenarios based on the official tiebreaker rules loaded for a sport. Projections are calculations, not guarantees. A sport may have an unresolved tiebreaker, an incomplete rule set, a game in progress or a later correction that changes the outcome. Always check the conference's official standings and tiebreaker announcements before relying on a scenario.",
    ],
  },
  {
    title: "6. Live scoring and notifications",
    paragraphs: [
      "Live scores, Live Activities, ongoing notifications and push alerts depend on outside score feeds, the device, the operating system and push delivery providers. Updates can be delayed, missed, duplicated or wrong, and notifications can be blocked or suppressed by device settings. Live tracking is provided as a convenience and is not a real-time official score service.",
    ],
  },
  {
    title: "7. No reliance for wagering or financial decisions",
    paragraphs: [
      "Do not rely on the app for betting, gambling, wagering, travel, ticketing, safety or any decision where a wrong score, time, statistic, scenario or location would cause loss. Check the school, conference or official source before you act. Any use of the information for wagering or financial decisions is at your own risk and may be restricted by law where you live.",
    ],
  },
  {
    title: "8. External content and media availability",
    paragraphs: [
      "Stories open immediately in the native reader: authorized-full sources show the complete story when available, while other sources show the permitted feed excerpt or summary with a link to the original. The original publisher page opens in the in-app or external browser only when you choose the original-source link. Highlight videos play through the provider's embedded player, such as YouTube, and podcasts and radio streams come from third-party providers. Those services may be unavailable, may change their terms, may show advertising or collect data under their own policies, and may stop allowing playback at any time. We do not control their availability or content.",
    ],
  },
  {
    title: "9. Third-party intellectual property and rights-holder complaints",
    paragraphs: [
      "Stories, images, videos, audio, podcasts, trademarks, logos and other third-party material belong to their owners. They are shown only to identify teams, events and public information, and the app links to the original source where available. Public accessibility does not by itself grant permission for republication; see docs/ip-content-rights-register.md and docs/content-rights-register.md for the current rights review. If you own content shown in the app and believe its use is wrong, or want it removed or corrected, contact us through the support address below with the item, where it appears, and the action you request. We review each request and may remove or restrict the item while we review it. We do not claim statutory notice-and-takedown compliance beyond the process we can actually administer.",
    ],
  },
  {
    title: "10. Experimental beta features",
    paragraphs: [
      "Beta features, including diagnostics, new notification types, Live Activities and early layouts, may be incomplete, may change or may be removed without notice. They are offered for testing and are provided without any promise of availability, accuracy or continued support.",
    ],
  },
  {
    title: "11. Service availability and changes",
    paragraphs: [
      "The app and its data service are provided as available. Features may change, be suspended or be withdrawn, and a source may stop publishing in a form the app can read. We do not promise that any screen, sport or school will always have data, or that the service will be uninterrupted or error-free.",
    ],
  },
  {
    title: "12. No warranty",
    paragraphs: [
      'To the fullest extent the law allows, the app is provided "as is" and "as available", without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose and non-infringement. Nothing in these terms excludes a warranty or right that cannot be excluded by law.',
    ],
  },
  {
    title: "13. Limitation of liability",
    paragraphs: [
      "To the fullest extent the law allows, we are not liable for indirect, incidental, special, consequential or punitive damages, or for lost data, lost profits or lost opportunities, arising from your use of or inability to use the app. Nothing in these terms limits a right or remedy that cannot be limited by law.",
    ],
  },
  {
    title: "14. Platform terms and open-source licences",
    paragraphs: [
      "Your use of the iPhone app is also subject to Apple's applicable App Store and Media Services terms, and your use of the Android app is also subject to Google Play's applicable terms. Apple and Google are not parties to these terms and have no maintenance or support duty for the app. Open-source components remain under their own licences.",
    ],
  },
  {
    title: "15. Changes to these terms",
    paragraphs: [
      "We may update these terms. The date at the top of this page shows the current version. Continuing to use the app after a change means you accept the updated terms. If a change requires your consent under law, the app or the website will ask for it.",
    ],
  },
  {
    title: "16. Support and contact",
    paragraphs: [
      "Questions about these terms, privacy, support or content that belongs to you can be sent to the support contact below. We do not promise a fixed response time.",
    ],
  },
];

export interface SupportCategory {
  id: string;
  title: string;
  description: string;
  subject: string;
  /** Guidance shown when the category is opened. */
  tips: string[];
}

export const SUPPORT_CATEGORIES: SupportCategory[] = [
  {
    id: "technical",
    title: "Help Center",
    description: "Common questions and troubleshooting",
    subject: "Mobile MACtion technical support",
    tips: [
      "If scores or schedules look old, pull the page closed and open it again, or check your connection. The app keeps the last public data for up to 24 hours so it can show content offline.",
      "If a school schedule is missing, the source site may publish it in a form the app cannot read yet. Each school page links to the official athletics site.",
      "To check whether a data source is working, open Settings, go to About, and tap the version number five times.",
      "If the app shows a saved copy of a story, the publisher's site may be slow. Open the original story on the publisher's site for the complete text.",
    ],
  },
  {
    id: "notifications",
    title: "Notifications & Live Activities",
    description: "Manage alerts and troubleshoot live scores",
    subject: "Mobile MACtion notifications and Live Activities",
    tips: [
      "Notifications are off until you turn them on in Settings. Check that the phone or browser allows notifications for the app, and that at least one alert type and one school, sport or game is chosen.",
      "If a Live Activity does not update, make sure Follow Live is still on and that the phone has a connection. Stop and start it again from the game page if it stays stale.",
      "Turn notifications off in Settings to remove the subscription from the server. Removing the app also stops delivery, and the server removes the subscription when the push service reports it as no longer valid.",
      "Live Activities are available in the iPhone and Android apps. The website adds a game to your specific-game alerts instead.",
    ],
  },
  {
    id: "data-error",
    title: "Report a Data Error",
    description: "Incorrect scores, schedules, statistics or history",
    subject: "Mobile MACtion data correction",
    tips: [
      "Send the school, sport, date or game and what looks wrong. Attach or link the official source page if you have it.",
      "The official conference or school page controls. We correct the app's data or link to the source once the correction is confirmed.",
    ],
  },
  {
    id: "contact",
    title: "Contact Support",
    description: "Technical assistance and general inquiries",
    subject: "Mobile MACtion support",
    tips: [
      "Tell us what you were doing, what you expected and what happened. You can include which screen or game you were viewing.",
      "Do not send passwords, notification tokens, private keys or other sensitive information. The draft includes only basic app details that you can edit or remove.",
    ],
  },
  {
    id: "beta",
    title: "Beta Feedback",
    description: "Help improve Mobile #MACtion",
    subject: "Mobile MACtion beta feedback",
    tips: [
      "Use the Send beta feedback form in Settings to send a message without an email address. The form sends no device ID, so we cannot reply directly.",
      "For a reply, use the Contact Support option instead. You can review and edit everything in the email draft before sending.",
    ],
  },
  {
    id: "accessibility",
    title: "Accessibility",
    description: "Help using the app with assistive technology",
    subject: "Mobile MACtion accessibility support",
    tips: [
      "Tell us which device, screen reader or display setting you use, and which button or screen is hard to use. We review every report.",
    ],
  },
  {
    id: "privacy",
    title: "Privacy & Data Requests",
    description: "Privacy questions and deletion requests",
    subject: "Mobile MACtion privacy request",
    tips: [
      "Most privacy controls are in Settings under Privacy & Data: clear cached content, reset personalization, manage Live Activities, and request deletion of server-held data for this installation.",
      "For a question or request you cannot complete in the app, email us from the address below. Do not include passwords or tokens.",
    ],
  },
  {
    id: "rights",
    title: "Copyright & Content Rights",
    description: "Attribution, corrections and rights-holder requests",
    subject: "Mobile MACtion content rights request",
    tips: [
      "Email the support address with the subject 'Mobile MACtion content rights request'. Tell us the item, where it appears in the app or website, who owns it, your contact address and what action you request.",
      "We review each request and may remove or restrict the disputed item while we review it. We do not promise a fixed response time or a statutory notice process that has not been established.",
      "Stories are shown as publisher-attributed previews with a link to the official source, or open on the original publisher page in the in-app browser when the full story is not available in the native reader. Hall of Fame notes are short summaries adapted from the official MAC bio and link to that bio.",
    ],
  },
  {
    id: "feedback",
    title: "General Feedback",
    description: "Ideas and suggestions for the app",
    subject: "Mobile MACtion feedback",
    tips: [
      "Tell us what would make the app more useful. You can review and edit the email draft before sending.",
    ],
  },
];

export const SUPPORT_PARAGRAPHS: string[] = [
  "The app shows data published by the conference and the schools. If a score, schedule or story looks wrong, the source page has the newest version, and each item links to it.",
  "Some sources publish schedules and articles in a form the app cannot read yet. A missing schedule for one school is usually that case.",
  "Championship history, current champions, the championship tracker and the Hall of Fame list are loaded from our server, so they can update without a new app release. The Hall of Fame list is checked against the official MAC page each day, and new inductees are added from that page.",
  "For privacy and data controls, open Settings and go to Privacy & Data. For support, pick a category below and review the email draft before you send it.",
];

export const SUPPORT_BEFORE_SEND_NOTE =
  "Every email option opens a draft in your own email app. Review and edit any included details before you send. Please do not include passwords, notification tokens, private keys or other sensitive information.";
