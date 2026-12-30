import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';

export interface Playbook {
  id: string;
  title: string;
  description: string;
  suggestedName: string;
  recommendedIntervalMinutes: number;
  suggestedSelector: string;
  verifyEnabled: 0 | 1;
  verifyDelaySeconds: number;
  suggestedRules: string[];
  checklist: string[];
}

export const PLAYBOOKS: readonly Playbook[] = [
  {
    id: 'pricing',
    title: 'Pricing Page',
    description:
      'Watch a client or competitor pricing page for price, plan, and packaging changes.',
    suggestedName: 'Client pricing page',
    recommendedIntervalMinutes: 60,
    suggestedSelector: '.pricing',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: ['Cookie consent', 'Newsletter signup', 'Follow us'],
    checklist: [
      'Plan names and included features',
      'Price amounts and currency',
      'Trial or money-back terms',
      'Promotional banners and discounts',
      'Pricing FAQ answers',
    ],
  },
  {
    id: 'terms',
    title: 'Terms/Policy',
    description:
      'Track legal and policy pages for changes to terms, privacy, refunds, or data processing.',
    suggestedName: 'Terms / Policy page',
    recommendedIntervalMinutes: 360,
    suggestedSelector: 'main',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: ['Print this page', 'Share this page', 'Back to top'],
    checklist: [
      'Effective or last-updated date',
      'Data collection and sharing language',
      'Cancellation, refund, or renewal terms',
      'Arbitration, liability, or governing-law changes',
      'New subprocessors or third parties',
    ],
  },
  {
    id: 'client-critical',
    title: 'Client Critical Pages',
    description: 'Monitor the handful of public pages that matter most to a client relationship.',
    suggestedName: 'Client critical page',
    recommendedIntervalMinutes: 60,
    suggestedSelector: 'main',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: ['Cookie banner', 'Newsletter signup', 'Social proof carousel'],
    checklist: [
      'Homepage headline, offer, and calls to action',
      'Service or product descriptions',
      'Contact details and office locations',
      'Announcement or status banners',
      'Unexpected content removal or layout collapse',
    ],
  },
  {
    id: 'docs',
    title: 'Docs/Changelog',
    description: 'Watch documentation and release notes for version, API, and breaking changes.',
    suggestedName: 'Docs / Changelog',
    recommendedIntervalMinutes: 360,
    suggestedSelector: 'main',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: ['Edit this page', 'Table of contents'],
    checklist: [
      'Release notes and version numbers',
      'API reference and SDK changes',
      'Deprecation and breaking-change notices',
      'Code sample updates',
      'Changelog dates and links',
    ],
  },
  {
    id: 'robots-txt',
    title: 'Robots.txt (RFC 9309)',
    description:
      'Watch a site robots.txt for crawler rules, blocked paths, and sitemap declarations.',
    suggestedName: 'Robots.txt',
    recommendedIntervalMinutes: 360,
    suggestedSelector: '',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: ['#'],
    checklist: [
      'User-agent directives',
      'Disallow and Allow paths',
      'Sitemap URLs',
      'Crawl-delay changes',
      'Bot-specific rules (GPTBot, etc.)',
    ],
  },
  {
    id: 'sitemap',
    title: 'Sitemap (sitemap.xml)',
    description: 'Track a sitemap for new, removed, or changed URLs without one monitor per page.',
    suggestedName: 'Sitemap',
    recommendedIntervalMinutes: 360,
    suggestedSelector: '',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: [],
    checklist: [
      'URL count changes',
      'New or removed URLs',
      'Lastmod updates',
      'Priority or changefreq changes',
    ],
  },
  {
    id: 'security-txt',
    title: 'Security.txt (RFC 9116)',
    description: 'Monitor a security.txt for contact, expiry, and policy changes.',
    suggestedName: 'Security.txt',
    recommendedIntervalMinutes: 1440,
    suggestedSelector: '',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: ['#'],
    checklist: [
      'Contact details',
      'Expires date',
      'Policy or canonical URL',
      'Vulnerability disclosure program links',
    ],
  },
  {
    id: 'json-ld',
    title: 'JSON-LD / schema.org',
    description: 'Watch structured data (JSON-LD) for price, availability, and rating changes.',
    suggestedName: 'JSON-LD structured data',
    recommendedIntervalMinutes: 360,
    suggestedSelector: 'script[type="application/ld+json"]',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: [],
    checklist: [
      'Schema type',
      'Price and currency',
      'Availability status',
      'Rating and review count',
    ],
  },
  {
    id: 'llms-txt',
    title: 'llms.txt (proposal, not a standard)',
    description: 'Track an llms.txt file (proposal, not a standard) for section and link changes.',
    suggestedName: 'llms.txt',
    recommendedIntervalMinutes: 360,
    suggestedSelector: '',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: [],
    checklist: ['Section headings', 'Linked resources', 'Optional block contents'],
  },
  {
    id: 'rss-atom-feed',
    title: 'RSS/Atom Feed',
    description: 'Track an RSS or Atom feed for new, removed, or changed entries.',
    suggestedName: 'RSS/Atom feed',
    recommendedIntervalMinutes: 60,
    suggestedSelector: '',
    verifyEnabled: 1,
    verifyDelaySeconds: 60,
    suggestedRules: [],
    checklist: [
      'New or removed entries',
      'Publication and update dates',
      'Feed title and link changes',
    ],
  },
];

export function findPlaybook(id: string | undefined): Playbook | null {
  if (!id) return null;
  return PLAYBOOKS.find((playbook) => playbook.id === id) ?? null;
}

export async function handlePlaybooksPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const cards = PLAYBOOKS.map(
    (playbook) => `<article class="report-window">
      <h2>${escapeHtml(playbook.title)}</h2>
      <p class="section-lead">${escapeHtml(playbook.description)}</p>
      <dl class="report-facts">
        <div><dt>Suggested name</dt><dd>${escapeHtml(playbook.suggestedName)}</dd></div>
        <div><dt>Recommended interval</dt><dd>${playbook.recommendedIntervalMinutes} minutes</dd></div>
        <div><dt>Suggested selector</dt><dd><code>${escapeHtml(playbook.suggestedSelector)}</code></dd></div>
        <div><dt>Verification</dt><dd>Enabled · ${playbook.verifyDelaySeconds}s re-check</dd></div>
      </dl>
      <h3>What to watch</h3>
      <ul>${playbook.checklist.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
      <p><a class="btn btn-primary btn-sm" href="/app/monitors/new?playbook=${encodeURIComponent(playbook.id)}">Use this playbook</a></p>
    </article>`,
  ).join('');
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>Playbooks — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="/app" aria-label="AlertLark dashboard">
          <span>AlertLark</span>
        </a>
        <nav class="site-nav" aria-label="Dashboard sections">
          <a href="/app">Dashboard</a>
          <a href="/app/reports">Reports</a>
          <a href="/app/billing">Billing</a>
          <a href="/app/settings">Settings</a>
        </nav>
      </div>
    </header>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Starter playbooks</h1>
      <p class="section-lead">Pick a starter template, then edit the name, URL, selector, interval, verification delay, and optional noise rules before saving. Playbooks never create hidden monitors or rules. Playbooks are editable templates; the Radar parser activates automatically for any XML URL.</p>
      ${cards}
      <p><a href="/app/monitors/new">New monitor</a> · <a href="/app">Dashboard</a></p>
    </main>
  </body>
</html>`);
}
