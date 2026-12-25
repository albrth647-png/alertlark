import { escapeHtml } from '../shared/html';
import { DEFAULT_SUPPORT_EMAIL } from './legal';

const BRAND_MARK =
  '<svg class="brand-mark" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>';

export function renderSampleReport(support?: string): string {
  const email = escapeHtml(support?.trim() || DEFAULT_SUPPORT_EMAIL);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>Sample Evidence Report — AlertLark</title>
    <meta
      name="description"
      content="Illustrative sample of an AlertLark Evidence Report: coverage, verified changes, discarded noise, monitor health and limits."
    />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
    <script src="/assets/app.js" defer></script>
  </head>
  <body class="report-page">
    <a class="skip-link" href="#report">Skip to report</a>

    <header class="site-header no-print">
      <div class="container header-inner">
        <a class="brand" href="/" aria-label="AlertLark home">
          ${BRAND_MARK}
          <span>AlertLark</span>
        </a>
        <nav class="site-nav" aria-label="Primary">
          <a href="/">Home</a>
          <a href="/#evidence">Evidence Report</a>
          <a href="/#pricing">Pricing</a>
          <a href="/#waitlist">Waitlist</a>
        </nav>
        <button class="btn btn-secondary btn-sm" type="button" data-print>Print / Save as PDF</button>
      </div>
    </header>

    <main id="report" class="container report-container">
      <div class="sample-banner no-print">
        <strong>Illustrative sample.</strong> Fictional data prepared to show the Evidence Report
        format during the AlertLark private beta — not live monitoring output.
      </div>

      <article class="report-doc">
        <header class="report-title-block">
          <div>
            <p class="eyebrow">Evidence Report · Sample</p>
            <h1>Monthly monitoring report — Sample Client</h1>
            <p class="report-meta">
              Prepared for <strong>Sample Client</strong> · Period: Nov 1–30, 2026 (UTC) · Generated
              Dec 1, 2026 · Prepared by Sample Agency
            </p>
          </div>
          <span class="report-badge">Frozen sample</span>
        </header>

        <section aria-labelledby="coverage-title">
          <h2 id="coverage-title">Coverage</h2>
          <div class="report-grid">
            <div class="metric">
              <span class="metric-value">96/96</span>
              <span class="metric-label">scheduled checks completed · 100% coverage</span>
            </div>
            <div class="metric">
              <span class="metric-value">0</span>
              <span class="metric-label">failed scheduled checks</span>
            </div>
            <div class="metric">
              <span class="metric-value">2</span>
              <span class="metric-label">monitors watched</span>
            </div>
            <div class="metric">
              <span class="metric-value">60s</span>
              <span class="metric-label">verification delay configured</span>
            </div>
          </div>
          <div class="table-wrap">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">Monitor</th>
                  <th scope="col">URL</th>
                  <th scope="col">Interval</th>
                  <th scope="col">Health at period end</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Pricing page</td>
                  <td><code>https://sample-client.example/pricing</code></td>
                  <td>Daily</td>
                  <td><span class="badge badge-ok">Healthy</span></td>
                </tr>
                <tr>
                  <td>Terms / policy</td>
                  <td><code>https://sample-client.example/terms</code></td>
                  <td>Daily</td>
                  <td><span class="badge badge-ok">Healthy</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="verified-title">
          <h2 id="verified-title">Verified changes (1)</h2>
          <div class="change-card">
            <div class="change-head">
              <div>
                <strong>Pricing page — selector <code>.pricing</code></strong>
                <p class="report-meta">
                  First seen Nov 12, 09:12 UTC · Re-check matched Nov 12, 09:13 UTC · 60s delay
                </p>
              </div>
              <span class="badge badge-ok">Verified</span>
            </div>
            <div class="diff-snippet">
              <div><span class="diff-line diff-line--remove"><span class="diff-sign">-</span>Starter $19/month</span></div>
              <div><span class="diff-line diff-line--add"><span class="diff-sign">+</span>Starter $24/month</span></div>
            </div>
            <dl class="hash-list">
              <div><dt>Previous hash</dt><dd><code>9f2c4a1b…7d20</code></dd></div>
              <div><dt>Current hash</dt><dd><code>71b8e0c9…a41f</code></dd></div>
              <div><dt>Event</dt><dd><code>evt_sample_01</code> · delivered 200 in 180 ms</dd></div>
            </dl>
          </div>
        </section>

        <section aria-labelledby="noise-title">
          <h2 id="noise-title">Noise discarded</h2>
          <div class="report-columns">
            <div class="metric">
              <span class="metric-value">4</span>
              <span class="metric-label">transient candidates (returned to baseline on re-check)</span>
            </div>
            <div class="metric">
              <span class="metric-value">17</span>
              <span class="metric-label">lines filtered by Noise Guard rules (cookie banner, timestamp)</span>
            </div>
            <div class="metric">
              <span class="metric-value">1 / 1</span>
              <span class="metric-label">event feedback: useful / noise</span>
            </div>
          </div>
          <p class="report-meta">
            Transient and superseded candidates never send a webhook and never move the baseline.
            Active rules: <code>contains: “Cookie preferences”</code>,
            <code>regex: “^Updated \\d{4}-\\d{2}-\\d{2}”</code>.
          </p>
        </section>

        <section aria-labelledby="health-title">
          <h2 id="health-title">Monitor health incidents</h2>
          <div class="table-wrap">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">When (UTC)</th>
                  <th scope="col">Monitor</th>
                  <th scope="col">Incident</th>
                  <th scope="col">Effect</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Nov 21, 14:02</td>
                  <td>Terms / policy</td>
                  <td>Selector <code>.legal</code> no longer matched</td>
                  <td>Degraded — baseline kept, no false alert</td>
                  <td><span class="badge badge-warn">Degraded</span></td>
                </tr>
                <tr>
                  <td>Nov 22, 08:41</td>
                  <td>Terms / policy</td>
                  <td>Selector fixed by agency</td>
                  <td><code>monitor.recovered</code> event delivered</td>
                  <td><span class="badge badge-ok">Recovered</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="webhooks-title">
          <h2 id="webhooks-title">Webhook delivery</h2>
          <div class="report-columns">
            <div class="metric">
              <span class="metric-value">3/3</span>
              <span class="metric-label">events delivered (1 change, 1 degraded, 1 recovered)</span>
            </div>
            <div class="metric">
              <span class="metric-value">180 ms</span>
              <span class="metric-label">median delivery latency</span>
            </div>
            <div class="metric">
              <span class="metric-value">0</span>
              <span class="metric-label">failed deliveries after retries</span>
            </div>
          </div>
        </section>

        <section aria-labelledby="limits-title">
          <h2 id="limits-title">Scope and limits</h2>
          <ul class="limits-list">
            <li>Sample prepared manually during the private beta, not generated by a live dashboard.</li>
            <li>
              Real Evidence Reports are frozen, read-only links without login, expiring after 30
              days by default (max 90) and revocable by the agency.
            </li>
            <li>
              Covers public, server-rendered HTML pages; no JavaScript-rendered content, logins,
              screenshots or PDFs in the MVP.
            </li>
            <li>
              This report contains no owner email, GitHub login or internal account IDs. The share
              link is a transferable credential: share it only with people who should see it.
            </li>
          </ul>
        </section>
      </article>

      <p class="sample-footer no-print">
        Want a sample for one of your own public pages?
        <a href="/?source=landing_sample#waitlist">Request a free sample Evidence Report</a> — prepared
        manually within 48 business hours.
      </p>
    </main>

    <footer class="site-footer no-print">
      <div class="container footer-inner">
        <div class="footer-brand">
          ${BRAND_MARK}
          <div>
            <strong>AlertLark</strong>
            <p>Know. Verify. Prove.</p>
          </div>
        </div>
        <nav class="footer-nav no-print" aria-label="Footer">
          <a href="/">Home</a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/refund-policy">Refund policy</a>
          <a href="mailto:${email}">Contact</a>
        </nav>
        <p class="footer-meta">© 2026 AlertLark · Illustrative sample with fictional data.</p>
      </div>
    </footer>
  </body>
</html>
`;
}
