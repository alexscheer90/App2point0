import BackLink from "../components/BackLink";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  LEGAL_LAST_UPDATED,
  PRIVACY_CLOSING,
  PRIVACY_INTRO,
  PRIVACY_SECTIONS,
  SUPPORT_PARAGRAPHS,
  TERMS_SECTIONS,
  type LegalSection,
} from "@shared/legal";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL;

/** A titled block of legal text. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold text-foreground">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/** Render the shared legal sections with the same layout as the rest of the page. */
function LegalSections({ sections }: { sections: LegalSection[] }) {
  return (
    <>
      {sections.map((section) => (
        <Section key={section.title} title={section.title}>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </Section>
      ))}
    </>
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
          <p>Last updated: {LEGAL_LAST_UPDATED}.</p>
          <p>{PRIVACY_INTRO}</p>
          <LegalSections sections={PRIVACY_SECTIONS} />
          <p>{PRIVACY_CLOSING}</p>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Terms of Use</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>Last updated: {LEGAL_LAST_UPDATED}.</p>
          <LegalSections sections={TERMS_SECTIONS} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Support</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          {SUPPORT_PARAGRAPHS.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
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
