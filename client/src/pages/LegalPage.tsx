import BackLink from "../components/BackLink";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL;

const LAST_UPDATED = "December 2026";

/** A titled block of legal text. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold text-foreground">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

const LegalPage = () => {
  return (
    <div className="p-4">
      <BackLink />

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Privacy Policy</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>Last updated: {LAST_UPDATED}.</p>
          <p>
            This policy explains what Mobile MACtion ("the app", "we", "us")
            stores, what it sends, and the choices you have. It applies to the
            app on every platform where it is offered.
          </p>

          <Section title="1. What the app stores on your device">
            <p>
              The app saves your favorite school, the schools and sports you
              follow, your filter choice, the game you pin, and the four
              shortcuts you pick for the bottom bar in the app's local storage
              on your device. These values stay on the device. They are not sent
              to us, not copied to a server, and not shared with anyone.
            </p>
            <p>
              The app does not ask for your name, email address, password, phone
              number, contacts, photos, precise location, health data or
              advertising identifier. The app has no account and no sign-in.
            </p>
            <p>
              You can delete this local data at any time. Clear the app's data in
              your system settings, clear the site data in the browser, or remove
              the app. Deleting the app removes the saved choices with it.
            </p>
          </Section>

          <Section title="2. What the app does not collect">
            <p>
              The app includes no analytics, crash reporting, advertising,
              profiling or tracking tools. It does not follow you across other
              apps or websites. We do not sell, rent or share personal
              information, because the app does not collect it.
            </p>
          </Section>

          <Section title="3. Requests to the data service">
            <p>
              Scores, schedules, standings, news and article text reach the app
              through a data service that reads public pages published by the
              Mid-American Conference and its member schools. To operate that
              service, we keep basic request logs: the requested path, the time,
              the response status and how long it took. These logs do not include
              your name, email address or account, because the app has none.
            </p>
            <p>
              The hosting provider used to run the service may keep its own
              standard server logs, which can include an IP address, device type
              and request time. We do not use those logs to identify individual
              readers. The service sets no cookies and has no login.
            </p>
          </Section>

          <Section title="4. Content from other sources">
            <p>
              Scores, schedules, standings, statistics, team pages, images and
              stories come from public sources. These include ESPN, the NCAA
              scoreboard, and the Mid-American Conference and member-school
              websites. Some sports may also use other public sources, such as
              FloWrestling, TFRRS and Swimcloud.
            </p>
            <p>
              These sources and their marks belong to their owners. The pages
              are public, and the app links to the source for an item when a link
              is available. When you follow a link, the publisher's own privacy
              policy applies to what happens there.
            </p>
            <p>
              Highlight videos play through the YouTube embedded player. The
              player is supplied by Google, and Google may set cookies or collect
              data under its own privacy policy. The app does not pass your saved
              teams or favorite school to the player.
            </p>
          </Section>

          <Section title="5. Children">
            <p>
              The app is general athletic news and is not directed to children
              under 13. We do not knowingly collect personal information from
              children. If you believe a child has provided personal information
              to us, contact us so we can act on it.
            </p>
          </Section>

          <Section title="6. Security">
            <p>
              The favorite school and followed teams stay on your device, so they
              are only as protected as that device. Requests to the data service
              are encrypted in transit when the service is reached over HTTPS. No
              method of storage or transmission is completely secure, so we
              cannot promise absolute security.
            </p>
          </Section>

          <Section title="7. Retention and your choices">
            <p>
              Your saved teams and favorite school stay on the device until you
              delete them. Server request logs are kept only as long as needed to
              run and protect the service, and the hosting provider's retention
              period applies to its own logs.
            </p>
            <p>
              You can use the app without saving any team. To turn filtering off,
              remove every followed team in Settings. To remove all local data,
              clear the app's data or uninstall the app.
            </p>
          </Section>

          <Section title="8. Changes to this policy">
            <p>
              We may update this policy when the app changes. The date at the top
              of this page shows the current version. Continuing to use the app
              after a change means you accept the updated policy.
            </p>
          </Section>

          <Section title="9. Contact">
            <p>
              Questions about this policy, or a request about content that
              belongs to you, can be sent to the support contact below.
            </p>
          </Section>

          <p>
            Mobile MACtion is an independent fan app. It is not affiliated with,
            endorsed by, or sponsored by the Mid-American Conference or any of its
            schools. Team names, logos and other marks belong to their owners and
            are used only to identify the teams whose public information is
            shown.
          </p>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Terms of Use</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>Last updated: {LAST_UPDATED}.</p>

          <Section title="1. Acceptance">
            <p>
              By installing or using Mobile MACtion, you agree to these terms and
              to the Privacy Policy above. If you do not agree, do not use the
              app.
            </p>
          </Section>

          <Section title="2. Your licence to use the app">
            <p>
              We give you a personal, non-exclusive, non-transferable and
              revocable licence to use the app on devices you control, for your
              own non-commercial use. You may not copy, modify, distribute, sell
              or lease any part of the app, its data or its design. You may not
              reverse engineer the app, except where the law says you may.
            </p>
            <p>
              You may not use automated tools to collect the app's data, attempt
              to overload or bypass the data service, or use the app in a way that
              breaks the law.
            </p>
          </Section>

          <Section title="3. Information, not an official record">
            <p>
              Scores, schedules, standings, rosters, stories and other content are
              provided for information only. They are gathered from public
              sources and can be delayed, incomplete or wrong. A source page
              always controls. The app is not an official record of any
              conference, school, game or athlete.
            </p>
            <p>
              Do not rely on the app for betting, travel, ticketing, safety or any
              decision where a wrong score, time or location would cause loss.
              Check the school or conference site before you act.
            </p>
          </Section>

          <Section title="4. No affiliation">
            <p>
              The app is independent. It is not affiliated with, endorsed by, or
              sponsored by the Mid-American Conference, any member school or any
              athletic department. Names, logos and marks are the property of
              their owners and are used only to identify teams and events.
            </p>
          </Section>

          <Section title="5. Content from other sources">
            <p>
              Stories, images and videos belong to the publishers that made them.
              The app shows a summary and links to the source, and it plays
              highlights through the provider's embedded player. If you own
              content shown in the app and want it removed, contact us with the
              address below.
            </p>
          </Section>

          <Section title="6. Availability and changes">
            <p>
              The app and its data service are provided as available. Features may
              change, be suspended or be withdrawn, and a source may stop
              publishing in a form the app can read. We do not promise that any
              screen, sport or school will always have data.
            </p>
          </Section>

          <Section title="7. No warranty">
            <p>
              To the fullest extent the law allows, the app is provided "as is"
              and "as available", without warranties of any kind, express or
              implied, including merchantability, fitness for a particular purpose
              and non-infringement.
            </p>
          </Section>

          <Section title="8. Limitation of liability">
            <p>
              To the fullest extent the law allows, we are not liable for indirect,
              incidental, special, consequential or punitive damages, or for lost
              data, lost profits or lost opportunities, arising from your use of
              or inability to use the app. Nothing in these terms limits a right
              that cannot be limited by law.
            </p>
          </Section>

          <Section title="9. Changes to these terms">
            <p>
              We may update these terms. The date at the top of this page shows the
              current version. Continuing to use the app after a change means you
              accept the updated terms.
            </p>
          </Section>

          <Section title="10. Contact">
            <p>
              Questions about these terms, privacy, or content that belongs to
              you can be sent to the support contact below.
            </p>
          </Section>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Support</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            The app shows data published by the conference and the schools. If a
            score, schedule or story looks wrong, the source page has the newest
            version, and each item links to it.
          </p>
          <p>
            Some sources publish schedules and articles in a form the app cannot
            read yet. A missing schedule for one school is usually that case.
          </p>
          <p>Version {APP_VERSION}</p>
          {SUPPORT_EMAIL ? (
            <p>
              Contact{" "}
              <a
                className="font-medium text-macgreenDark"
                href={`mailto:${SUPPORT_EMAIL}`}
              >
                {SUPPORT_EMAIL}
              </a>{" "}
              for feedback, privacy questions, a wrong score, a missing schedule,
              or a content or copyright request.
            </p>
          ) : (
            <p>Support contact is not set up yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default LegalPage;
