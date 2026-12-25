import { escapeHtml } from '../shared/html';
import type { PlanLimits } from '../shared/plans';
import { PLAN_LIST, formatInterval } from '../shared/plans';
import { DEFAULT_SUPPORT_EMAIL } from './legal';

const CHECK_ICON =
  '<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';

const BRAND_MARK =
  '<svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>';

function renderPlanCard(plan: PlanLimits): string {
  const featured = plan.id === 'starter';
  const price = `$${plan.priceUsd}`;
  const reports =
    plan.evidenceReportsPerMonth === 0
      ? 'Shareable Evidence Reports: not included'
      : `${plan.evidenceReportsPerMonth} Evidence Reports / month`;

  const features = [
    `${plan.maxMonitors} monitor${plan.maxMonitors === 1 ? '' : 's'}`,
    `Checks ${formatInterval(plan.minIntervalMinutes)}`,
    `${plan.retentionDays}-day snapshot & event history`,
    reports,
    'Verified Change + Monitor Health',
    'Signed webhooks (HMAC-SHA256) + REST API',
  ];

  const description =
    plan.id === 'free'
      ? 'For trying AlertLark on a couple of public pages.'
      : plan.id === 'starter'
        ? 'For freelancers and small agencies watching client sites.'
        : 'For teams monitoring many pages on tighter schedules.';

  return `
            <article class="plan${featured ? ' plan--featured' : ''}">
              ${featured ? '<span class="plan-badge">Most popular</span>' : ''}
              <h3 class="plan-name">${plan.name}</h3>
              <p class="plan-price">${price}<span>/month</span></p>
              <p class="plan-desc">${description}</p>
              <ul class="plan-features">
                ${features.map((feature) => `<li>${CHECK_ICON}<span>${feature}</span></li>`).join('\n                ')}
              </ul>
              <a class="btn ${featured ? 'btn-primary' : 'btn-secondary'}" href="/auth/github" aria-label="Start with GitHub on the ${plan.name} plan">Start with GitHub</a>
            </article>`;
}

export interface LandingOptions {
  waitlistState?: string;
  source?: string;
  supportEmail?: string;
}

export function renderLanding(options: LandingOptions = {}): string {
  const waitlistState =
    options.waitlistState === 'joined' || options.waitlistState === 'error'
      ? options.waitlistState
      : '';
  const source =
    typeof options.source === 'string' && options.source.length > 0 && options.source.length <= 100
      ? options.source.replace(/[^a-zA-Z0-9_-]/g, '')
      : 'landing';
  const support = escapeHtml(options.supportEmail?.trim() || DEFAULT_SUPPORT_EMAIL);
  const statusMessage =
    waitlistState === 'joined'
      ? "You're on the list. If you asked for a sample Evidence Report, we'll reply by email to confirm one or two public pages. No card required."
      : waitlistState === 'error'
        ? "We couldn't save that. Check the required fields and try again — your email must be valid."
        : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>AlertLark — Know. Verify. Prove.</title>
    <meta
      name="description"
      content="AlertLark watches the pages that matter, verifies the change before alerting, flags monitors that stop working, and produces a shareable Evidence Report for your client."
    />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="AlertLark — Know before your client asks." />
    <meta
      property="og:description"
      content="Verified change alerts, monitor health and shareable Evidence Reports for small agencies. No credits. No AI hype."
    />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
    <script src="/assets/app.js" defer></script>
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>

    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="/" aria-label="AlertLark home">
          ${BRAND_MARK}
          <span>AlertLark</span>
        </a>
        <nav class="site-nav" aria-label="Primary">
          <a href="#how-it-works">How it works</a>
          <a href="#evidence">Evidence Report</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <a class="btn btn-primary btn-sm" href="/auth/github">Sign in with GitHub</a>
      </div>
    </header>

    <main id="main">
      <section class="hero" aria-labelledby="hero-title">
        <div class="container hero-grid">
          <div class="hero-copy">
            <p class="eyebrow"><span class="eyebrow-dot" aria-hidden="true"></span>Know. Verify. Prove. · Private beta</p>
            <h1 id="hero-title">Know before your <span class="text-accent">client asks.</span></h1>
            <p class="hero-lead">
              AlertLark watches the pages that matter, filters the noise, verifies the change, and
              gives you a shareable record you can send to your client. If a monitor stops working,
              you'll know that too.
            </p>
            <div class="hero-actions">
              <a class="btn btn-primary" href="/auth/github">Start with GitHub — free plan</a>
              <a class="btn btn-secondary" href="#waitlist" data-sample-cta>Get a free sample Evidence Report</a>
            </div>
            <p class="hero-beta-note">
              Private beta opens in small batches.
              <a href="#waitlist">Join the waitlist</a> if your GitHub account is not on the invite list yet.
            </p>
            <ul class="proof-list" aria-label="Product principles">
              <li>${CHECK_ICON}<span>Verified change by re-check</span></li>
              <li>${CHECK_ICON}<span>Monitor health events</span></li>
              <li>${CHECK_ICON}<span>No credits. No per-check surprises.</span></li>
            </ul>
          </div>

          <figure class="hero-figure">
            <figcaption class="sr-only">
              Example AlertLark evidence summary showing one verified price change after a
              re-check, four discarded noise events, and a recovered monitor.
            </figcaption>
            <div class="terminal">
              <div class="terminal-bar">
                <span class="terminal-dots" aria-hidden="true"><span></span><span></span><span></span></span>
                <span class="terminal-title">monitor: pricing-page · selector: .pricing</span>
                <span class="terminal-status"><span class="status-dot" aria-hidden="true"></span>verified change</span>
              </div>
              <div class="terminal-body">
                <pre class="diff" aria-label="Example page diff"><span class="diff-line diff-line--context">  GET https://competitor.example/pricing</span><span class="diff-line diff-line--context">  first seen 09:12 · re-checked 09:13 · confirmed</span><span class="diff-line diff-line--remove"><span class="diff-sign">-</span>Starter $19/month</span><span class="diff-line diff-line--add"><span class="diff-sign">+</span>Starter $24/month</span><span class="diff-line diff-line--context">  content_hash changed · 9f2c4a → 71b8e0</span></pre>
              </div>
              <div class="terminal-footer">
                <div><span class="method-badge">POST</span><span class="terminal-endpoint">https://hooks.youragency.dev/alertlark</span></div>
                <div class="signature-tag">X-AlertLark-Signature: sha256=9f2c…e0</div>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section class="section" aria-labelledby="pain-title">
        <div class="container">
          <div class="section-header">
            <span class="eyebrow">The real problem</span>
            <h2 id="pain-title">Monitoring is invisible until it fails.</h2>
            <p class="section-lead">
              Your selector broke 11 days ago. Your dashboard still says healthy. The page changes,
              or it doesn't, and you can't tell the difference. Meanwhile the client asks what the
              retainer paid for this month — and “nothing changed” isn't proof.
            </p>
          </div>
          <div class="pain-grid">
            <article class="pain-card">
              <span class="pain-kicker">Silent failure</span>
              <h3>The monitor that wasn't watching.</h3>
              <p>Your selector broke 11 days ago. Your dashboard still says healthy. Ours doesn't.</p>
            </article>
            <article class="pain-card">
              <span class="pain-kicker">Alert noise</span>
              <h3>42 alerts. 3 mattered.</h3>
              <p>
                Cookie banners, timestamps and rotating testimonials drown the price change that
                mattered. AlertLark verifies before it pings.
              </p>
            </article>
            <article class="pain-card">
              <span class="pain-kicker">Proof for clients</span>
              <h3>The client asks what the retainer paid for.</h3>
              <p>
                Silence is normal. Show coverage, verified changes and proof — even in a quiet month.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section class="section" id="how-it-works" aria-labelledby="how-title">
        <div class="container">
          <div class="section-header">
            <span class="eyebrow">How it works</span>
            <h2 id="how-title">Baseline → candidate → verify → proof.</h2>
            <p class="section-lead">
              No opaque AI filter. A change is a candidate until a second check confirms it still
              exists. Only then does AlertLark alert you and advance the baseline.
            </p>
          </div>
          <div class="steps-grid">
            <article class="step">
              <span class="step-number">01</span>
              <h3>Baseline</h3>
              <p>
                Point at a public page, optionally with a CSS selector. The first successful check
                saves a normalized baseline. No alert yet.
              </p>
            </article>
            <article class="step">
              <span class="step-number">02</span>
              <h3>Candidate</h3>
              <p>
                When the text differs, AlertLark records a pending candidate and schedules a
                re-check. No webhook, no baseline change.
              </p>
            </article>
            <article class="step">
              <span class="step-number">03</span>
              <h3>Verify</h3>
              <p>
                If the change persists, it is confirmed and becomes an event. If it vanished, the
                candidate is discarded as transient silence.
              </p>
            </article>
            <article class="step">
              <span class="step-number">04</span>
              <h3>Prove</h3>
              <p>
                Create a frozen Evidence Report with coverage, verified diffs, discarded noise and
                monitor health — even when there were zero changes.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section class="section" id="evidence" aria-labelledby="evidence-title">
        <div class="container">
          <div class="section-header">
            <span class="eyebrow">Evidence Report</span>
            <h2 id="evidence-title">A quiet month still looks like work.</h2>
            <p class="section-lead">
              Share a frozen, read-only link your client can open without a login. It expires, can
              be revoked, and never exposes your account details.
            </p>
          </div>

          <div class="report-preview">
            <div class="report-window">
              <div class="report-head">
                <div>
                  <span class="report-badge">Illustrative example</span>
                  <h3>Monthly monitoring report — Sample Client</h3>
                </div>
                <p class="report-meta">Nov 1–30, 2026 · Prepared by Sample Agency</p>
              </div>
              <div class="report-grid">
                <div class="metric">
                  <span class="metric-value">96/96</span>
                  <span class="metric-label">checks completed · 100% coverage</span>
                </div>
                <div class="metric">
                  <span class="metric-value">1</span>
                  <span class="metric-label">verified change</span>
                </div>
                <div class="metric">
                  <span class="metric-value">4</span>
                  <span class="metric-label">noise / transient changes discarded</span>
                </div>
                <div class="metric">
                  <span class="metric-value">1</span>
                  <span class="metric-label">health incident, recovered</span>
                </div>
              </div>
              <div class="report-block">
                <h4>Verified changes</h4>
                <div class="diff-snippet">
                  <div><span class="diff-line diff-line--context">Pricing page · verified Nov 12, 09:13 UTC · re-check matched</span></div>
                  <div><span class="diff-line diff-line--remove"><span class="diff-sign">-</span>Starter $19/month</span></div>
                  <div><span class="diff-line diff-line--add"><span class="diff-sign">+</span>Starter $24/month</span></div>
                  <div><span class="diff-line diff-line--meta">hash 9f2c4a… → 71b8e0… · webhook delivered 200 in 180 ms</span></div>
                </div>
              </div>
              <div class="report-block report-block--muted">
                <h4>Noise and health</h4>
                <p>
                  <strong>Discarded:</strong> 4 transient changes (banner, timestamp and two price
                  flickers that returned to baseline). <strong>Health:</strong> selector returned
                  empty on Nov 21 (degraded, baseline kept); recovered after selector fix on Nov 22.
                </p>
              </div>
              <p class="report-footnote">
                This is an illustrative sample, not live data. We also prepare free samples
                manually for one public page while the beta is small.
                <a href="/sample-report">Open the full sample report →</a>
              </p>
            </div>
          </div>

          <div class="sample-callout">
            <div>
              <h3>Get a free sample Evidence Report</h3>
              <p>
                Tell us one public page you monitor for a client (or pick an example). We prepare a
                read-only sample report manually within 48 business hours. Public HTML/SSR pages
                only; no logins, personal data or confidential material. We delete the material when
                the sample is done, or after 30 days without a relationship.
              </p>
            </div>
            <a class="btn btn-primary" href="#waitlist" data-sample-cta>Request a sample</a>
          </div>
        </div>
      </section>

      <section class="section section--tight" aria-labelledby="honesty-title">
        <div class="container">
          <div class="honesty" role="note">
            <h2 id="honesty-title">What AlertLark is (and isn't) today.</h2>
            <p>
              AlertLark is in a small private beta: invited users can sign in with GitHub and use
              the dashboard, verified checks, Noise Guard, signed webhooks and Evidence Reports
              today. Free sample Evidence Reports are still prepared manually for prospects. The
              product is text-first monitoring for public, server-rendered pages. No screenshots of
              logged-in portals, no JavaScript-only rendering, no AI credits. Just verified changes,
              monitor health, signed webhooks and evidence you can share.
            </p>
          </div>
        </div>
      </section>

      <section class="section" id="pricing" aria-labelledby="pricing-title">
        <div class="container">
          <div class="section-header">
            <span class="eyebrow">Beta pricing</span>
            <h2 id="pricing-title">Simple plans. No credits. No surprise overage.</h2>
            <p class="section-lead">
              Prices are in USD. Free accounts can start now; paid plans activate automatically
              as soon as the payment provider confirms your payment. No card required to start.
            </p>
          </div>
          <div class="pricing-grid">
            ${PLAN_LIST.map(renderPlanCard).join('\n')}
          </div>
          <p class="pricing-note">
            No per-check credits: verification re-checks are part of the product. Paid plans are
            30-day passes; a new confirmed payment adds another 30 days automatically. Card payments
            use a hosted checkout — AlertLark never sees or stores card details or charges you
            again without a new payment.
          </p>
        </div>
      </section>

      <section class="section" id="faq" aria-labelledby="faq-title">
        <div class="container">
          <div class="section-header">
            <span class="eyebrow">FAQ</span>
            <h2 id="faq-title">Honest answers before the beta.</h2>
          </div>
          <div class="faq">
            <details>
              <summary>What pages can AlertLark monitor?</summary>
              <p>
                Public, server-rendered HTML pages over HTTP(S) in the MVP; JSON extraction is planned
                for later. You can target a CSS selector or watch the page body. Pages that only
                appear after client-side JavaScript runs, PDFs, logins, CAPTCHAs and private portals
                are out of scope — we won't pretend otherwise.
              </p>
            </details>
            <details>
              <summary>Does AlertLark use AI or credits?</summary>
              <p>
                No. AlertLark has no LLM, no AI summaries and no credit counter. Verification is
                deterministic: a candidate change is re-checked before alerting. Plan limits are
                monitors and check intervals.
              </p>
            </details>
            <details>
              <summary>Why wait before alerting?</summary>
              <p>
                A change is re-checked after a short delay (60 seconds by default, configurable per
                monitor from 30 to 3600 seconds, or disabled) to confirm it persists. Banners, A/B
                tests and rotating testimonials usually disappear on the second check.
              </p>
            </details>
            <details>
              <summary>What happens when a monitor stops working?</summary>
              <p>
                If a selector stops matching, the extracted text is empty or shrinks sharply, or
                repeated network/HTTP failures occur, the monitor becomes degraded, its baseline is
                kept, and a <code>monitor.degraded</code> event is sent to your webhook. When checks
                succeed again, you get <code>monitor.recovered</code>.
              </p>
            </details>
            <details>
              <summary>How does Noise Guard work?</summary>
              <p>
                Each monitor supports up to 20 ignore rules (literal line contains or safe regex),
                with a preview before saving and an “Ignore this change” action that adjusts the
                baseline without firing a change alert. Every event also accepts useful/noise
                feedback.
              </p>
            </details>
            <details>
              <summary>How is the Evidence Report shared?</summary>
              <p>
                Evidence Reports are frozen, read-only links at <code>/r/&lt;token&gt;</code> with
                no login. Links expire after 30 days by default (max 90), can be revoked, and
                contain no account PII. Free samples are still prepared manually on request.
              </p>
            </details>
            <details>
              <summary>How are webhooks signed?</summary>
              <p>
                Each monitor has its own secret. AlertLark signs <code>${'${timestamp}.${rawBody}'}</code>
                with HMAC-SHA256 and sends <code>X-AlertLark-Signature: sha256=&lt;hex&gt;</code>,
                plus timestamp, event ID and delivery kind headers. Receivers should reject stale
                timestamps and deduplicate by event ID.
              </p>
            </details>
            <details>
              <summary>Is the dashboard available today?</summary>
              <p>
                Yes, for invited beta accounts. Sign in with GitHub to create monitors, set Noise
                Guard rules, receive verified webhooks and create Evidence Reports on Starter or Pro.
                If your GitHub email is not on the beta list yet, join the waitlist and we will open
                seats in small batches.
              </p>
            </details>
            <details>
              <summary>Do you support email or Slack alerts?</summary>
              <p>
                The MVP is webhook-first; Slack and Discord work through a signed incoming webhook
                with a template. Native email alerts and magic-link login are planned for a later
                phase and are not promised for the MVP.
              </p>
            </details>
          </div>
        </div>
      </section>

      <section class="section" id="waitlist" aria-labelledby="waitlist-title">
        <div class="container">
          <div class="waitlist-panel">
            <div class="waitlist-intro">
              <span class="eyebrow">Beta waitlist</span>
              <h2 id="waitlist-title">Join the beta or request a free sample.</h2>
              <p class="section-lead">
                Qualified waitlist: these answers help us pick beta seats and learn what to build
                first. We store them only to contact you about AlertLark and delete them on request.
                No phone, address or card required.
              </p>
              <ul class="proof-list proof-list--stack">
                <li>${CHECK_ICON}<span>One email when beta access opens or to confirm your sample</span></li>
                <li>${CHECK_ICON}<span>Free sample: public pages only, manual delivery within 48 business hours</span></li>
                <li>${CHECK_ICON}<span>No spam, no third-party lists, no card required</span></li>
              </ul>
            </div>

            <form id="waitlist-form" class="waitlist-form" action="/waitlist" method="post">
              <div class="form-field">
                <label for="waitlist-email">Work email <span aria-hidden="true">*</span></label>
                <input
                  id="waitlist-email"
                  name="email"
                  type="email"
                  inputmode="email"
                  autocomplete="email"
                  placeholder="you@agency.com"
                  maxlength="254"
                  required
                />
              </div>

              <div class="form-grid">
                <div class="form-field">
                  <label for="waitlist-role">Your role <span aria-hidden="true">*</span></label>
                  <select id="waitlist-role" name="role" required>
                    <option value="" selected disabled>Select one</option>
                    <option value="agency">Agency owner / team</option>
                    <option value="freelancer">Freelancer</option>
                    <option value="developer">Developer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div class="form-field">
                  <label for="waitlist-clients">Number of clients</label>
                  <input
                    id="waitlist-clients"
                    name="client_count"
                    type="number"
                    inputmode="numeric"
                    min="0"
                    max="100000"
                    step="1"
                    placeholder="e.g. 12"
                    aria-describedby="waitlist-clients-hint"
                  />
                  <p id="waitlist-clients-hint" class="form-hint">
                    Required for agencies and freelancers.
                  </p>
                </div>
              </div>

              <div class="form-field">
                <label for="waitlist-tool">Tool you use today</label>
                <input
                  id="waitlist-tool"
                  name="current_tool"
                  type="text"
                  maxlength="500"
                  placeholder="Visualping, DiffHook, Distill, scripts, manual…"
                />
              </div>

              <div class="form-field">
                <label for="waitlist-pain">Main pain <span aria-hidden="true">*</span></label>
                <textarea
                  id="waitlist-pain"
                  name="main_pain"
                  rows="3"
                  maxlength="500"
                  required
                  placeholder="Noise, silent failures, proving work to clients, price… (or the public page you'd like sampled)"
                ></textarea>
              </div>

              <div class="form-field">
                <label for="waitlist-pay">What would you pay per month? <span aria-hidden="true">*</span></label>
                <select id="waitlist-pay" name="willingness_to_pay" required>
                  <option value="" selected disabled>Select a range</option>
                  <option value="Free only">Free only — I wouldn't pay yet</option>
                  <option value="Up to $19/month">Up to $19/month</option>
                  <option value="$19–$49/month">$19–$49/month</option>
                  <option value="$49+/month">$49+/month</option>
                  <option value="Not sure yet">Not sure yet</option>
                </select>
              </div>

              <div class="form-field">
                <label class="checkbox-field" for="waitlist-consent">
                  <input id="waitlist-consent" name="consent" type="checkbox" value="on" required />
                  <span>
                    I agree to be contacted about AlertLark and understand my answers are stored
                    for that purpose and deleted on request. <span aria-hidden="true">*</span>
                  </span>
                </label>
              </div>

              <input id="waitlist-source" name="source" type="hidden" value="${source}" />
              <div class="hp" aria-hidden="true">
                <label for="waitlist-website">Website</label>
                <input
                  id="waitlist-website"
                  name="website"
                  type="text"
                  tabindex="-1"
                  autocomplete="off"
                />
              </div>

              <button class="btn btn-primary btn-block" type="submit">Join the waitlist</button>
              <p
                id="waitlist-status"
                class="form-status"
                role="status"
                aria-live="polite"
                data-state="${waitlistState}"
              >
                ${statusMessage}
              </p>
            </form>
          </div>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="container footer-inner">
        <div class="footer-brand">
          ${BRAND_MARK}
          <div>
            <strong>AlertLark</strong>
            <p>Know. Verify. Prove. — verified change monitoring and evidence for small agencies.</p>
          </div>
        </div>
        <nav class="footer-nav" aria-label="Footer">
          <a href="#how-it-works">How it works</a>
          <a href="/sample-report">Sample report</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/refund-policy">Refund policy</a>
          <a href="mailto:${support}">Contact</a>
        </nav>
        <p class="footer-meta">
          © 2026 AlertLark · Questions? <a href="mailto:${support}">${support}</a>
          · No cookies or third-party trackers on this page.
        </p>
      </div>
    </footer>
  </body>
</html>
`;
}
