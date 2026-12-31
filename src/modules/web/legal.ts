import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';

export const DEFAULT_SUPPORT_EMAIL = 'sopothlark@gmail.com';
const LEGAL_UPDATED = 'December 29, 2026';

const BRAND_MARK =
  '<svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>';

export function supportEmail(c: Context<AppEnv>): string {
  const configured = c.env.SUPPORT_EMAIL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_SUPPORT_EMAIL;
}

export function renderSiteFooter(support?: string): string {
  const email = escapeHtml(support ?? DEFAULT_SUPPORT_EMAIL);
  return `<footer class="site-footer">
      <div class="container footer-inner">
        <div class="footer-brand">
          ${BRAND_MARK}
          <div>
            <strong>AlertLark</strong>
            <p>Know. Verify. Prove. — verified change monitoring and evidence for small agencies.</p>
          </div>
        </div>
        <nav class="footer-nav" aria-label="Footer">
          <a href="/">Home</a>
          <a href="/sample-report">Sample report</a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/refund-policy">Refund policy</a>
          <a href="mailto:${email}">Contact</a>
        </nav>
        <p class="footer-meta">© 2026 AlertLark · Questions? <a href="mailto:${email}">${email}</a></p>
      </div>
    </footer>`;
}

export function renderLegalPage(
  title: string,
  description: string,
  body: string,
  support: string,
): string {
  const email = escapeHtml(support);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>${escapeHtml(title)} — AlertLark</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="/" aria-label="AlertLark home">
          ${BRAND_MARK}
          <span>AlertLark</span>
        </a>
        <nav class="footer-nav" aria-label="Primary">
          <a href="/#pricing">Pricing</a>
          <a href="/sample-report">Sample report</a>
          <a href="/auth/github">Sign in with GitHub</a>
        </nav>
      </div>
    </header>
    <main id="main" class="container section legal-page">
      <p class="eyebrow">Legal</p>
      <h1>${escapeHtml(title)}</h1>
      <p class="report-meta">Last updated: ${LEGAL_UPDATED}</p>
      ${body}
      <p>Questions about this page? Email <a href="mailto:${email}">${email}</a>.</p>
    </main>
    ${renderSiteFooter(support)}
  </body>
</html>`;
}

export function renderTermsPage(support = DEFAULT_SUPPORT_EMAIL): string {
  return renderLegalPage(
    'Terms of Service',
    'Terms of Service for AlertLark.',
    termsBody(support),
    support,
  );
}

export function renderPrivacyPage(support = DEFAULT_SUPPORT_EMAIL): string {
  return renderLegalPage(
    'Privacy Policy',
    'Privacy Policy for AlertLark.',
    privacyBody(support),
    support,
  );
}

export function renderRefundPolicyPage(support = DEFAULT_SUPPORT_EMAIL): string {
  return renderLegalPage(
    'Refund Policy',
    'Refund Policy for AlertLark.',
    refundBody(support),
    support,
  );
}

function termsBody(support: string): string {
  const email = escapeHtml(support);
  return `
      <p class="section-lead">These terms govern your use of AlertLark, a web page change monitoring and evidence service for agencies, freelancers, and developers. By creating an account or using the service, you agree to these terms.</p>

      <section class="report-window" aria-labelledby="terms-service">
        <h2 id="terms-service">1. The service</h2>
        <p>AlertLark checks public web pages on a schedule, extracts their visible text, compares changes against a saved baseline, re-checks changes before alerting, reports monitor health, and can produce shareable Evidence Reports. The service does not use a browser, does not execute page JavaScript, and does not cover pages behind a login, CAPTCHA, or anti-bot protection.</p>
        <p>AlertLark is currently offered in a small private beta. Features, limits, and availability may change, and uptime is not guaranteed. The service is not a substitute for uptime, infrastructure, or compliance monitoring.</p>
      </section>

      <section class="report-window" aria-labelledby="terms-accounts">
        <h2 id="terms-accounts">2. Accounts and security</h2>
        <p>You sign in through GitHub OAuth. You must keep your GitHub account, sessions, API keys, and webhook secrets secure. AlertLark stores session tokens, API keys, and Evidence Report tokens only as SHA-256 hashes. You are responsible for activity under your account and for the URLs and webhook destinations you configure.</p>
      </section>

      <section class="report-window" aria-labelledby="terms-use">
        <h2 id="terms-use">3. Acceptable use</h2>
        <ul>
          <li>Monitor only pages you are authorized to access and monitor, and respect applicable law, contract terms, robots directives, and rate limits.</li>
          <li>Do not use AlertLark to monitor illegal content, to harass or surveil individuals, to bypass authentication or anti-bot controls, or to interfere with other services.</li>
          <li>Do not attempt to break, overload, or gain unauthorized access to AlertLark, other tenants' data, or our providers.</li>
          <li>Do not resell raw monitored content or offer AlertLark as a public data feed without written permission.</li>
        </ul>
        <p>We may pause or suspend monitors or accounts that violate these rules or create security, legal, or operational risk.</p>
      </section>

      <section class="report-window" aria-labelledby="terms-plans">
        <h2 id="terms-plans">4. Plans, prices, and payment</h2>
        <ul>
          <li><strong>Free</strong> ($0): 1 active monitor, checks every 360 minutes or slower, 7-day history, no Evidence Reports.</li>
          <li><strong>Starter</strong> ($19 per 30-day period): 15 active monitors, checks every 60 minutes or slower, 90-day history, 10 Evidence Reports per month.</li>
          <li><strong>Pro</strong> ($49 per 30-day period): 60 active monitors, checks every 15 minutes or slower, 365-day history, 50 Evidence Reports per month.</li>
        </ul>
        <p>Paid plans are sold in 30-day periods. Renewal is not charged automatically: when a period ends without a new confirmed payment, your account returns to the Free plan. If you pay for a new period before or after expiry, the paid time is added automatically and a lower-priced plan purchased while a higher plan is active extends the higher plan instead of downgrading it early. Extra active monitors are paused (not deleted) when a period ends, and active Evidence Report links are revoked.</p>
        <p>Card payments are processed by PayGate.to on its own hosted checkout page. AlertLark never receives or stores card numbers, CVV codes, or expiry dates. After you pay, AlertLark activates or extends your plan automatically as soon as PayGate's signed payment confirmation is verified; no manual review is required. If a callback is delayed, AlertLark also reconciles pending orders with the provider automatically.</p>
      </section>

      <section class="report-window" aria-labelledby="terms-content">
        <h2 id="terms-content">5. Your content and Evidence Reports</h2>
        <p>You keep ownership of the pages you monitor and the settings you provide. You grant AlertLark permission to fetch, store, and process that content only to operate the service. We do not sell monitored content or use it to train AI models.</p>
        <p>Evidence Report links are transferable credentials: anyone with an active link can read the frozen report without signing in. You are responsible for who you share a link with. Links expire after 30 days by default (maximum 90 days) and can be revoked at any time. Reports contain public page content and client labels you choose; do not include personal or confidential data that the recipient should not see.</p>
      </section>

      <section class="report-window" aria-labelledby="terms-privacy">
        <h2 id="terms-privacy">6. Privacy and data</h2>
        <p>Our <a href="/privacy">Privacy Policy</a> explains what data we collect, how long we keep it, and how to delete your account. By using AlertLark you acknowledge that processing described there, including the use of GitHub, Cloudflare, PayGate.to, connectors, Backblaze B2, and ntfy as service providers.</p>
      </section>

      <section class="report-window" aria-labelledby="terms-liability">
        <h2 id="terms-liability">7. Disclaimers and liability</h2>
        <p>The service is provided “as is” and “as available”. We do not guarantee that every change will be detected, that alerts will be delivered without delay, or that the service will be uninterrupted or error-free. To the maximum extent permitted by law, AlertLark's total liability for any claim relating to the service is limited to the amount you paid us in the 30 days before the claim, and we are not liable for indirect or consequential losses such as lost profits or lost client relationships. Nothing in these terms limits rights that cannot be limited by law.</p>
      </section>

      <section class="report-window" aria-labelledby="terms-end">
        <h2 id="terms-end">8. Suspension, termination, and changes</h2>
        <p>You may stop using the service and delete your account at any time from <a href="/app/settings">Settings</a>. We may suspend or terminate access for violations, legal requirements, or security risks, and may update these terms as the beta evolves. When we make material changes we will update the date on this page. Continued use after changes means you accept the updated terms.</p>
        <p>These terms are governed by the laws applicable at AlertLark's place of operation, without regard to conflict-of-law rules. If any provision is unenforceable, the rest remains in effect. Contact <a href="mailto:${email}">${email}</a> with any questions.</p>
      </section>`;
}

function privacyBody(support: string): string {
  const email = escapeHtml(support);
  return `
      <p class="section-lead">This policy explains what AlertLark collects, why, how long we keep it, and how to delete your account. We keep the product and the data model small on purpose.</p>

      <section class="report-window" aria-labelledby="privacy-collect">
        <h2 id="privacy-collect">1. What we collect</h2>
        <ul>
          <li><strong>Account identity from GitHub OAuth:</strong> your GitHub numeric ID, GitHub login, and primary verified email address, plus your current plan and expiry date. We do not receive your GitHub password.</li>
          <li><strong>Session cookie:</strong> a single <code>al_session</code> cookie containing a random token. We store only its SHA-256 hash, with a 14-day expiry; the cookie is <code>HttpOnly</code>, <code>Secure</code>, and <code>SameSite=Lax</code>. We also use a short-lived OAuth state cookie during sign-in.</li>
          <li><strong>Waitlist data:</strong> email, role, number of clients, current tool, main pain, willingness to pay, source, and consent timestamp when you join the waitlist.</li>
          <li><strong>Monitor data:</strong> monitor names, URLs, optional CSS selectors, client labels, intervals, webhook URLs and secrets, health state, baseline snapshots, pending change candidates, verified change diffs, events, feedback, and delivery logs. For webhooks we keep delivery metadata and response status, not request bodies or secrets in logs.</li>
          <li><strong>Evidence Reports:</strong> title, optional client label, period, selected monitor IDs, a frozen JSON payload, report token hash, expiry, view count, and last-viewed timestamp. The public report HTML does not include your email, GitHub login, or internal user IDs.</li>
          <li><strong>Orders:</strong> order ID, plan, amount in USD cents, payment provider, checkout address, order status, a provider reconciliation token used to verify delayed payments, and payment/transaction references once paid. We never receive or store card numbers, CVV codes, or expiry dates.</li>
          <li><strong>Audit and operational logs:</strong> actions such as login, API key changes, monitor and rule changes, webhook test/replay/rotation, report changes, order and payment events, admin actions, and account deletion, with timestamps and non-secret metadata. Logs never contain tokens, cookies, full emails, page content, or secrets.</li>
        </ul>
      </section>

      <section class="report-window" aria-labelledby="privacy-use">
        <h2 id="privacy-use">2. How we use data</h2>
        <p>We use data to sign you in, run scheduled checks and verification re-checks, deliver signed webhooks you configure, show your dashboard and reports, enforce plan limits and retention, process orders and automatic plan activation, prevent abuse and fraud, keep audit records, and respond to support requests.</p>
        <p>We <strong>do not sell</strong> your data, do not use monitored content to train AI models, and do not include third-party advertising or analytics trackers on the public site or dashboard.</p>
      </section>

      <section class="report-window" aria-labelledby="privacy-processors">
        <h2 id="privacy-processors">3. Service providers</h2>
        <ul>
          <li><strong>GitHub</strong> for OAuth sign-in and your verified email.</li>
          <li><strong>Cloudflare Workers and D1</strong> for application hosting, scheduled checks, and database storage.</li>
          <li><strong>PayGate.to</strong> for hosted card checkout and payment processing. PayGate.to receives the payment details you enter there; AlertLark only receives order status information and payment addresses/transaction references.</li>
          <li><strong>Connectors:</strong> when you connect third-party services (OAuth or API tokens), their tokens are stored encrypted and used only to fetch the data you configure.</li>
          <li><strong>Backblaze B2</strong> for encrypted agent vault backups and D1 backups.</li>
          <li><strong>ntfy</strong> for optional, opt-in approval notifications (generic, no PII or page content).</li>
        </ul>
        <p>These providers process data on our behalf or as independent controllers for their own services. We do not share monitored content with them except as needed to host and operate AlertLark.</p>
      </section>

      <section class="report-window" aria-labelledby="privacy-reports">
        <h2 id="privacy-reports">4. Evidence Report links</h2>
        <p>An Evidence Report link is a bearer credential. Anyone who has an active link can read the frozen report without logging in. Reports expire after 30 days by default (maximum 90 days), can be revoked from the dashboard, and are revoked automatically if your plan returns to Free. They may include page URLs, client labels, diffs, hashes, health incidents, and metrics from the selected monitors. They do not include your email, GitHub login, or internal user IDs. Only share reports for pages your client has authorized you to share.</p>
      </section>

      <section class="report-window" aria-labelledby="privacy-retention">
        <h2 id="privacy-retention">5. Retention and deletion</h2>
        <div class="table-wrap"><table class="report-table">
          <thead><tr><th>Data</th><th>Retention</th></tr></thead>
          <tbody>
            <tr><td>Monitor snapshots, events, feedback, deliveries, daily stats</td><td>7 days (Free), 90 days (Starter), 365 days (Pro). The active baseline snapshot is kept while the monitor exists.</td></tr>
            <tr><td>Resolved change candidates</td><td>7 days after resolution</td></tr>
            <tr><td>Evidence Reports and frozen payloads</td><td>90 days after expiry or revocation</td></tr>
            <tr><td>Sessions</td><td>7 days after expiry or revocation</td></tr>
            <tr><td>Revoked API keys</td><td>30 days after revocation</td></tr>
            <tr><td>Waitlist entries</td><td>90 days from signup or deletion request</td></tr>
            <tr><td>Audit logs</td><td>180 days</td></tr>
            <tr><td>Orders</td><td>At least 3 years (target 7 years) for accounting and legal obligations; no card data</td></tr>
          </tbody>
        </table></div>
        <p>You can delete your account from <a href="/app/settings">Settings</a> or by emailing <a href="mailto:${email}">${email}</a>. Deletion marks the account as deleted immediately, revokes all sessions, API keys, and active Evidence Report links, and removes personal data, monitors, snapshots, candidates, events, and reports within 30 days. We keep orders and minimal audit records where required by law. Deleting your account does not cancel a payment already made; see the <a href="/refund-policy">Refund Policy</a>.</p>
      </section>

      <section class="report-window" aria-labelledby="privacy-rights">
        <h2 id="privacy-rights">6. Your choices and rights</h2>
        <p>You can access and update your monitor settings, API keys, reports, and account deletion from the dashboard. From <a href="/app/settings">Settings</a> you can also download your data directly: a JSON export with your non-secret profile, monitors, rules, events within your plan's retention window, Evidence Reports, and token/connection metadata, plus CSV files of your monitors and events (also available through the authenticated API v1). Exports include only data for your account, exclude webhook secrets, API keys, session tokens, encrypted connection tokens, and password/token hashes, are rate-limited, and are recorded in your audit log.</p>
        <p>You may also contact <a href="mailto:${email}">${email}</a> to request access, correction, export, deletion, or restriction of your personal data. Depending on where you live, you may have additional rights under applicable privacy law; we will not discriminate against you for exercising them. If you believe we handled your data improperly, you may also contact your local data protection authority.</p>
      </section>

      <section class="report-window" aria-labelledby="privacy-changes">
        <h2 id="privacy-changes">7. Changes and contact</h2>
        <p>We may update this policy as AlertLark evolves and will revise the date above. For privacy questions, email <a href="mailto:${email}">${email}</a>.</p>
      </section>`;
}

function refundBody(support: string): string {
  const email = escapeHtml(support);
  return `
      <p class="section-lead">Paid AlertLark plans run for 30-day periods and activate automatically after payment is verified. Because there is no stored card or automatic renewal charge, you will never be charged again unless you create and pay for a new order.</p>

      <section class="report-window" aria-labelledby="refund-how">
        <h2 id="refund-how">1. How billing works</h2>
        <ul>
          <li>Starter costs <strong>$19</strong> and Pro costs <strong>$49</strong> per 30-day period.</li>
          <li>Payments are processed by PayGate.to. AlertLark never stores card details.</li>
          <li>An order starts as <strong>pending</strong>. After PayGate reports a confirmed payment through its signed callback (or the provider status endpoint as a fallback) and AlertLark verifies the order, amount and transaction hash, the plan activates automatically for 30 days.</li>
          <li>Plans do not charge or renew automatically because AlertLark does not store your card. A new confirmed payment before or after expiry extends the paid period automatically by 30 days. When a period ends, the account returns to Free; monitors over the Free limit are paused and active Evidence Report links are revoked.</li>
        </ul>
      </section>

      <section class="report-window" aria-labelledby="refund-eligibility">
        <h2 id="refund-eligibility">2. When we refund</h2>
        <p>Email <a href="mailto:${email}">${email}</a> within 14 days of payment with your order ID and a short description. We review requests manually. We will issue a full refund when:</p>
        <ul>
          <li>you were charged twice for the same order or paid the wrong plan by mistake and have not used the paid period;</li>
          <li>your payment was confirmed but the plan was not activated within 7 days and you no longer want it;</li>
          <li>a material fault on our side made the paid service unusable for a significant part of the period and we could not fix it.</li>
        </ul>
        <p>If you have already used part of a paid period, we may decline a full refund or offer a pro-rata refund at our discretion, except where the law requires otherwise. Refunds are issued through the original payment route when technically possible, or by mutual agreement (for example, USDC on Polygon). Processing can take several business days and depends on the payment provider and network.</p>
      </section>

      <section class="report-window" aria-labelledby="refund-nonref">
        <h2 id="refund-nonref">3. What is not refundable</h2>
        <p>We generally do not refund for forgotten monitors, target websites blocking checks, changes AlertLark did not detect because the page requires login or JavaScript, or decisions to stop using the service after a period has started, unless required by applicable law. You can try the Free plan before paying to confirm AlertLark works for your public pages.</p>
      </section>

      <section class="report-window" aria-labelledby="refund-disputes">
        <h2 id="refund-disputes">4. Disputes and chargebacks</h2>
        <p>Please contact us first so we can fix the issue. If you initiate a chargeback or payment dispute, we may pause the account while the dispute is reviewed. Nothing in this policy limits mandatory consumer rights available in your jurisdiction.</p>
      </section>

      <section class="report-window" aria-labelledby="refund-contact">
        <h2 id="refund-contact">5. Contact</h2>
        <p>Refund requests and billing questions: <a href="mailto:${email}">${email}</a>. We aim to reply within 3 business days.</p>
      </section>`;
}

export function handleTermsPage(c: Context<AppEnv>): Response {
  c.header('Cache-Control', 'public, max-age=300');
  return c.html(renderTermsPage(supportEmail(c)));
}

export function handlePrivacyPage(c: Context<AppEnv>): Response {
  c.header('Cache-Control', 'public, max-age=300');
  return c.html(renderPrivacyPage(supportEmail(c)));
}

export function handleRefundPolicyPage(c: Context<AppEnv>): Response {
  c.header('Cache-Control', 'public, max-age=300');
  return c.html(renderRefundPolicyPage(supportEmail(c)));
}
