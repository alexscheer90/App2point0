import PageHero from "../components/PageHero";
import {
  DEFAULT_SUPPORT_EMAIL,
  LEGAL_LAST_UPDATED,
  PRIVACY_CLOSING,
  PRIVACY_INTRO,
  PRIVACY_SECTIONS,
  SUPPORT_BEFORE_SEND_NOTE,
  SUPPORT_CATEGORIES,
  SUPPORT_PARAGRAPHS,
  TERMS_SECTIONS,
  type LegalSection,
} from "@shared/legal";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim() || DEFAULT_SUPPORT_EMAIL;

function supportMailto(subject: string): string {
  const body = [
    "Please describe your issue or request:",
    "",
    "",
    "---",
    "Diagnostics (edit or remove anything you do not want to share):",
    `App version: ${APP_VERSION}`,
    `Platform: ${typeof navigator !== "undefined" ? navigator.platform : "unknown"}`,
    "Screen: /legal",
    "",
    "Please do not include passwords, authentication credentials, private keys, notification tokens or unnecessary sensitive personal information.",
  ].join("\n");
  return `mailto:${encodeURIComponent(SUPPORT_EMAIL)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** A titled block of legal text. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="gd-article-section space-y-1.5">
      <h3>{title}</h3>
      <div className="space-y-1.5">{children}</div>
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
    <div className="pb-6 page-enter">
      <PageHero
        kicker="Mobile #MACtion"
        title="Legal & Support"
        watermark="LEGAL"
      />

      <div className="space-y-4 p-4">
        <article className="gd-plain-card">
          <header className="gd-article-head">
            <p className="gd-article-kicker">Mobile #MACtion</p>
            <h2 className="gd-article-title">Privacy Policy</h2>
            <p className="gd-article-meta">Last updated: {LEGAL_LAST_UPDATED}</p>
          </header>
          <div className="gd-article-body">
            <p>{PRIVACY_INTRO}</p>
            <LegalSections sections={PRIVACY_SECTIONS} />
            <p>{PRIVACY_CLOSING}</p>
          </div>
        </article>

        <article className="gd-plain-card">
          <header className="gd-article-head">
            <p className="gd-article-kicker">Mobile #MACtion</p>
            <h2 className="gd-article-title">Terms of Use</h2>
            <p className="gd-article-meta">Last updated: {LEGAL_LAST_UPDATED}</p>
          </header>
          <div className="gd-article-body">
            <LegalSections sections={TERMS_SECTIONS} />
          </div>
        </article>

        <article className="gd-plain-card">
          <header className="gd-article-head">
            <p className="gd-article-kicker">Mobile #MACtion</p>
            <h2 className="gd-article-title">Support</h2>
            <p className="gd-article-meta">Version {APP_VERSION}</p>
          </header>
          <div className="gd-article-body">
            {SUPPORT_PARAGRAPHS.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            <p className="text-sm text-muted-foreground">{SUPPORT_BEFORE_SEND_NOTE}</p>
            <div className="space-y-3">
              {SUPPORT_CATEGORIES.map((category) => (
                <div key={category.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-macnavy">{category.title}</p>
                      <p className="text-xs text-muted-foreground">{category.description}</p>
                    </div>
                    <a
                      href={supportMailto(category.subject)}
                      className="inline-flex min-h-[44px] items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-macnavy hover:bg-gray-50"
                    >
                      Email support
                    </a>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                    {category.tips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p>
              Questions concerning the Application, technical support, privacy
              practices, data corrections, accessibility, institutional
              relationships, intellectual property or other legal matters may be
              directed to{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="gd-article-link">
                {SUPPORT_EMAIL}
              </a>
              . The Application's support channels are not official correspondence
              channels for the Mid-American Conference, the NCAA or their
              respective member institutions.
            </p>
          </div>
        </article>
      </div>
    </div>
  );
};

export default LegalPage;
