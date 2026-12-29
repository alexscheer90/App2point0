import BackLink from "../components/BackLink";
import PageHero from "../components/PageHero";
import {
  DEFAULT_SUPPORT_EMAIL,
  LEGAL_LAST_UPDATED,
  PRIVACY_CLOSING,
  PRIVACY_INTRO,
  PRIVACY_SECTIONS,
  SUPPORT_PARAGRAPHS,
  TERMS_SECTIONS,
  type LegalSection,
} from "@shared/legal";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim() || DEFAULT_SUPPORT_EMAIL;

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
      <div className="px-4 pt-3">
        <BackLink fallback="/settings" label="Settings" />
      </div>
      <PageHero
        kicker="Mobile #MACtion"
        title="Legal & Support"
        subtitle="Privacy, terms of use, and how to reach the team."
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
            <p>
              Contact{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="gd-article-link">
                {SUPPORT_EMAIL}
              </a>{" "}
              for feedback, privacy questions, a wrong score, a missing schedule,
              or a content or copyright request.
            </p>
          </div>
        </article>
      </div>
    </div>
  );
};

export default LegalPage;
