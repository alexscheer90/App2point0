import type { Express } from "express";
import {
  DEFAULT_SUPPORT_EMAIL,
  LEGAL_LAST_UPDATED,
  PRIVACY_CLOSING,
  PRIVACY_INTRO,
  PRIVACY_SECTIONS,
  SHORT_IP_DISCLAIMER,
  SUPPORT_BEFORE_SEND_NOTE,
  SUPPORT_CATEGORIES,
  SUPPORT_PARAGRAPHS,
  TERMS_SECTIONS,
  type LegalSection,
} from "@shared/legal";

/**
 * Public Privacy Policy and Support pages.
 *
 * The app store listings link to /privacy and /support. These pages are plain
 * server-rendered HTML, so they load without the app bundle, and they read the
 * same text as the in-app Privacy & Support page.
 */

const APP_NAME = "Mobile #MACtion";

const STYLES = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1f2933; background: #f2f4f7; }
a { color: #01753C; }
.wrap { max-width: 760px; margin: 0 auto; padding-left: 18px; padding-right: 18px; }
.site-header { background: #0B213E; color: #fff; }
.site-header .wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding-top: 14px; padding-bottom: 14px; }
.brand { color: #fff; font-weight: 700; font-size: 1.15rem; text-decoration: none; }
.site-header nav { display: flex; gap: 16px; }
.site-header nav a { color: #fff; text-decoration: none; font-size: 0.95rem; }
.site-header nav a:hover, .site-header nav a:focus-visible { text-decoration: underline; }
main.wrap { padding-top: 24px; padding-bottom: 28px; }
.card { background: #fff; border: 1px solid #dde2e8; border-radius: 14px; padding: 24px 22px; margin-bottom: 18px; box-shadow: 0 1px 2px rgba(11, 33, 62, 0.06); }
h1 { margin: 0 0 6px; font-size: 1.6rem; line-height: 1.25; color: #0B213E; }
h2 { margin: 0 0 6px; font-size: 1.35rem; line-height: 1.3; color: #0B213E; }
h3 { margin: 22px 0 6px; font-size: 1.02rem; line-height: 1.4; color: #0B213E; }
p { margin: 0 0 10px; }
.meta, .muted { color: #5b6773; font-size: 0.9rem; }
.meta { margin-bottom: 16px; }
.site-footer { padding: 0 0 32px; color: #5b6773; font-size: 0.88rem; }
.site-footer p { margin: 0 0 6px; }
@media (max-width: 480px) { .card { padding: 20px 16px; } }
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The address shown on the Support page. An env value overrides the default. */
function supportEmail(): string {
  const fromEnv =
    (process.env.SUPPORT_EMAIL ?? "").trim() || (process.env.VITE_SUPPORT_EMAIL ?? "").trim();
  return fromEnv || DEFAULT_SUPPORT_EMAIL;
}

function renderSections(sections: LegalSection[]): string {
  return sections
    .map(
      (section) => `<section>
        <h3>${escapeHtml(section.title)}</h3>
        ${section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n        ")}
      </section>`,
    )
    .join("\n      ");
}

function layout(title: string, description: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0B213E" />
    <meta name="description" content="${escapeHtml(description)}" />
    <title>${escapeHtml(title)} | ${APP_NAME}</title>
    <style>${STYLES}</style>
  </head>
  <body>
    <header class="site-header">
      <div class="wrap">
        <a class="brand" href="/">${APP_NAME}</a>
        <nav aria-label="Pages">
          <a href="/privacy">Privacy</a>
          <a href="/support">Support</a>
          <a href="/">Open app</a>
        </nav>
      </div>
    </header>
    <main class="wrap">
${body}
    </main>
    <footer class="site-footer">
      <div class="wrap">
        <p>${escapeHtml(SHORT_IP_DISCLAIMER)}</p>
        <p><a href="/privacy">Privacy Policy</a> &middot; <a href="/support">Support</a></p>
      </div>
    </footer>
  </body>
</html>`;
}

function privacyBody(): string {
  return `      <article class="card">
        <h1>Privacy Policy</h1>
        <p class="meta">Last updated: ${escapeHtml(LEGAL_LAST_UPDATED)}.</p>
        <p>${escapeHtml(PRIVACY_INTRO)}</p>
        ${renderSections(PRIVACY_SECTIONS)}
        <p>${escapeHtml(PRIVACY_CLOSING)}</p>
      </article>

      <article class="card" id="terms">
        <h2>Terms of Use</h2>
        <p class="meta">Last updated: ${escapeHtml(LEGAL_LAST_UPDATED)}.</p>
        ${renderSections(TERMS_SECTIONS)}
      </article>`;
}

function supportBody(): string {
  const email = supportEmail();
  const contact = `<p>Questions concerning the Application, technical support, privacy practices, data corrections, accessibility, institutional relationships, intellectual property or other legal matters may be directed to <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>.</p>
        <p>The Application's support channels are not official correspondence channels for the Mid-American Conference, the NCAA or their respective member institutions.</p>`;
  const categories = SUPPORT_CATEGORIES.map(
    (category) => `<section>
        <h3>${escapeHtml(category.title)}</h3>
        <p>${escapeHtml(category.description)}</p>
        <p><a href="mailto:${escapeHtml(email)}?subject=${encodeURIComponent(category.subject)}">Email support</a></p>
        <ul>${category.tips.map((tip) => `<li>${escapeHtml(tip)}</li>`).join("")}</ul>
      </section>`,
  ).join("\n      ");

  return `      <article class="card">
        <h1>Support</h1>
        ${SUPPORT_PARAGRAPHS.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n        ")}
        <p class="muted">${escapeHtml(SUPPORT_BEFORE_SEND_NOTE)}</p>
        ${categories}
        <h2>Contact</h2>
        ${contact}
        <p class="muted">Read the <a href="/privacy">Privacy Policy</a> and <a href="/privacy#terms">Terms of Use</a>.</p>
      </article>`;
}

export function registerPublicPages(app: Express): void {
  app.get("/privacy", (_req, res) => {
    res
      .status(200)
      .set("Cache-Control", "public, max-age=300")
      .type("html")
      .send(
        layout(
          "Privacy Policy & Terms of Use",
          "The Mobile #MACtion privacy policy and terms of use.",
          privacyBody(),
        ),
      );
  });

  app.get("/support", (_req, res) => {
    res
      .status(200)
      .set("Cache-Control", "public, max-age=300")
      .type("html")
      .send(
        layout(
          "Support",
          "Get help with Mobile #MACtion.",
          supportBody(),
        ),
      );
  });
}
