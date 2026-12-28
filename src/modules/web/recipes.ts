import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { escapeHtml } from '../shared/html';
import { getRequestUser } from '../auth/session';

interface Recipe {
  id: string;
  title: string;
  destination: string;
  description: string;
  steps: string[];
}

const RECIPES: Recipe[] = [
  {
    id: 'slack',
    title: 'Slack incoming webhook',
    destination: 'Slack',
    description:
      'Post each verified change to a Slack channel through a Slack incoming webhook URL.',
    steps: [
      'In Slack, create an Incoming Webhook for the target channel and copy its URL.',
      'Open a monitor in AlertLark and paste the Slack URL into Webhook URL.',
      'Send a test webhook from the monitor page and confirm the message in Slack.',
      'Use the Slack payload example below in a Slack Workflow or a small proxy if you need a custom message shape.',
    ],
  },
  {
    id: 'discord',
    title: 'Discord webhook',
    destination: 'Discord',
    description: 'Post each verified change to a Discord channel through a Discord webhook URL.',
    steps: [
      'In Discord, open channel settings, create a webhook, and copy its URL.',
      'Paste the Discord URL into the monitor Webhook URL in AlertLark.',
      'Send a test webhook and confirm the post appears in the channel.',
      'Discord accepts the AlertLark JSON envelope directly; transform it only if you need embeds.',
    ],
  },
  {
    id: 'google-sheets',
    title: 'Google Sheets via Apps Script',
    destination: 'Google Sheets',
    description:
      'Append one row per verified change to a Google Sheet using a small Apps Script web app.',
    steps: [
      'Create a Google Sheet and an Apps Script web app that reads the posted JSON and appends a row.',
      'Deploy the web app so it accepts POST requests and copy its URL.',
      'Paste that URL into the monitor Webhook URL in AlertLark.',
      'Verify the HMAC signature in Apps Script before appending the row.',
    ],
  },
  {
    id: 'n8n',
    title: 'n8n webhook node',
    destination: 'n8n',
    description:
      'Start an n8n workflow from an AlertLark webhook and route the change to any connected service.',
    steps: [
      'Add a Webhook node to an n8n workflow and set the method to POST.',
      'Copy the production webhook URL and paste it into the monitor Webhook URL in AlertLark.',
      'Add a Code or Function node that verifies X-AlertLark-Signature before processing.',
      'Connect the workflow to Slack, email tools, databases or other nodes as needed.',
    ],
  },
  {
    id: 'zapier',
    title: 'Zapier Catch Hook',
    destination: 'Zapier',
    description:
      'Trigger a Zap from an AlertLark webhook and send the change to Zapier-connected apps.',
    steps: [
      'Create a Zap with the Webhooks by Zapier trigger and choose Catch Hook.',
      'Copy the hook URL and paste it into the monitor Webhook URL in AlertLark.',
      'Send a test webhook so Zapier can sample the payload.',
      'Add Zapier actions such as Slack, Google Sheets, Notion or email tools after the trigger.',
    ],
  },
  {
    id: 'make',
    title: 'Make custom webhook',
    destination: 'Make',
    description: 'Trigger a Make scenario from an AlertLark webhook.',
    steps: [
      'Add a Custom Webhook module to a Make scenario and copy its URL.',
      'Paste the URL into the monitor Webhook URL in AlertLark.',
      'Send a test webhook to let Make determine the data structure.',
      'Add Make modules for Slack, Google Sheets, Notion or other services after the webhook.',
    ],
  },
  {
    id: 'notion',
    title: 'Notion via an automation bridge',
    destination: 'Notion',
    description:
      'Create or update Notion pages from an AlertLark webhook through n8n, Zapier or Make.',
    steps: [
      'Create a webhook receiver in n8n, Zapier or Make using one of the recipes above.',
      'Add a Notion action that creates a page or database row from the verified change.',
      'Paste the receiver URL into the monitor Webhook URL in AlertLark.',
      'Test the full path with a test webhook before relying on it.',
    ],
  },
];

const WEBHOOK_HEADERS = [
  'X-AlertLark-Signature: sha256=<hex>',
  'X-AlertLark-Timestamp: <unix milliseconds>',
  'X-AlertLark-Event-Id: <event id>',
  'X-AlertLark-Delivery-Kind: event | replay | test',
];

const PAYLOAD_EXAMPLE = `{
  "id": "evt_...",
  "type": "change.detected",
  "created_at": 1735382400000,
  "monitor": {
    "id": "mon_...",
    "name": "Pricing page",
    "url": "https://example.com/pricing",
    "client_label": "Acme"
  },
  "data": {
    "previous_hash": "sha256:...",
    "current_hash": "sha256:...",
    "diff": "Price changed from $19 to $29",
    "detected_at": 1735382340000,
    "verified_at": 1735382400000,
    "snapshot_id": "snap_...",
    "expected": false
  },
  "dashboard_url": "https://alertlark.relvidra.workers.dev/app/monitors/mon_..."
}`;

function renderRecipe(recipe: Recipe): string {
  return `<article class="report-window" aria-labelledby="${escapeHtml(recipe.id)}-title">
    <h2 id="${escapeHtml(recipe.id)}-title">${escapeHtml(recipe.title)}</h2>
    <p class="section-lead">${escapeHtml(recipe.description)}</p>
    <p class="report-meta">Destination: ${escapeHtml(recipe.destination)}. AlertLark sends the same signed JSON webhook to every destination; the destination only needs to receive and verify it.</p>
    <h3>Setup steps</h3>
    <ol>${recipe.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ol>
  </article>`;
}

export async function handleRecipesPage(c: Context<AppEnv>): Promise<Response> {
  const user = await getRequestUser(c);
  if (!user) return c.redirect('/', 302);
  c.header('Cache-Control', 'no-store');
  return c.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#020617" />
    <title>Webhook recipes — AlertLark</title>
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
          <a href="/app/feeds">Feeds</a>
          <a href="/app/playbooks">Playbooks</a>
          <a href="/app/settings">Settings</a>
        </nav>
      </div>
    </header>
    <main id="main" class="container section">
      <p class="eyebrow">Dashboard</p>
      <h1>Webhook recipes</h1>
      <p class="section-lead">Route a signed AlertLark webhook into Slack, Discord, Google Sheets, n8n, Zapier, Make or Notion. AlertLark has no native chat or email integrations; these recipes use your own webhook URL and the standard signed JSON envelope.</p>
      ${RECIPES.map(renderRecipe).join('')}
      <section class="report-window" aria-labelledby="headers-title">
        <h2 id="headers-title">Webhook headers</h2>
        <p class="report-meta">Verify these headers before you trust or store a webhook.</p>
        <ul>${WEBHOOK_HEADERS.map((header) => `<li><code>${escapeHtml(header)}</code></li>`).join('')}</ul>
        <p class="report-meta">HMAC-SHA256 is calculated over <code>timestamp.raw_body</code>. Reject requests with a timestamp older than five minutes and deduplicate by <code>X-AlertLark-Event-Id</code>.</p>
      </section>
      <section class="report-window" aria-labelledby="payload-title">
        <h2 id="payload-title">Signed payload envelope</h2>
        <p class="report-meta">This is the JSON body for a <code>change.detected</code> event.</p>
        <pre class="diff-snippet diff">${escapeHtml(PAYLOAD_EXAMPLE)}</pre>
      </section>
      <p><a href="/app">Back to dashboard</a> · <a href="/app/monitors">Monitors</a> · <a href="/app/feeds">Feeds</a> · <a href="/app/playbooks">Playbooks</a></p>
    </main>
  </body>
</html>`);
}
