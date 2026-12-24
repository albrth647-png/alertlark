import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { getRequestUser } from '../auth/session';

import { escapeHtml } from '../shared/html';

const PLAYBOOKS = [
  {
    title: 'Client Critical Pages',
    description: 'Monitor pricing, status, changelog and legal pages for one client.',
    monitor:
      'Name: Client pricing\nURL: https://example.com/pricing\nSelector: .pricing\nInterval: 60 minutes',
  },
  {
    title: 'Competitor Watch',
    description: 'Track competitor pricing and feature pages with noise rules.',
    monitor:
      'Name: Competitor pricing\nURL: https://competitor.example/pricing\nSelector: .price\nInterval: 360 minutes',
  },
  {
    title: 'Docs and Changelog',
    description: 'Watch documentation and release notes for changes.',
    monitor:
      'Name: Product changelog\nURL: https://example.com/changelog\nSelector: main\nInterval: 1440 minutes',
  },
];

export async function handlePlaybooksPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  const cards = PLAYBOOKS.map(
    (playbook) => `<article class="report-window">
      <h2>${escapeHtml(playbook.title)}</h2>
      <p class="section-lead">${escapeHtml(playbook.description)}</p>
      <pre class="diff-snippet">${escapeHtml(playbook.monitor)}</pre>
    </article>`,
  ).join('');
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Playbooks — AlertLark</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body>
    <main class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Starter playbooks</h1>
      <p class="section-lead">Copy these monitor templates into the new monitor form.</p>
      ${cards}
      <p><a href="/app/monitors/new">New monitor</a> · <a href="/app">Dashboard</a></p>
    </main>
  </body>
</html>`);
}
