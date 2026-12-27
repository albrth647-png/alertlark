#!/usr/bin/env node
// Click-through navigation check using Lightpanda over CDP.
// Starts its own Lightpanda server, opens pages in a real DOM/JS engine and
// clicks through internal links (and the sign-out form) while asserting URLs,
// titles and headings.
//
// Usage:
//   node scripts/lightpanda-click-nav.mjs --scenario public
//   node scripts/lightpanda-click-nav.mjs --base http://127.0.0.1:8787 \
//     --scenario authenticated --cookie /tmp/cookies.txt
//   node scripts/lightpanda-click-nav.mjs --base https://alertlark.relvidra.workers.dev --allow-remote
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

function usage() {
  console.log(`Usage: node scripts/lightpanda-click-nav.mjs [options]

Options:
  --base <url>        Base URL (default http://127.0.0.1:8787)
  --allow-remote      Allow a non-loopback base URL (also ALERTLARK_ALLOW_NETWORK=1)
  --scenario <name>   public | authenticated | both (default public)
  --cookie <path>     Cookie file passed to Lightpanda (required for authenticated)
  --port <number>     Local CDP port for the temporary Lightpanda server (default 9333)
  --help              Show this help

The authenticated scenario expects a seeded starter account with at least one
monitor and the session cookie (plus an admin cookie for /admin) in the cookie file.
`);
}

let baseUrl = process.env.ALERTLARK_URL ?? 'http://127.0.0.1:8787';
let scenario = 'public';
let cookieFile = '';
let port = 9333;
let allowRemote = process.env.ALERTLARK_ALLOW_NETWORK === '1';

for (let index = 2; index < process.argv.length; index += 1) {
  const arg = process.argv[index];
  if (arg === '--base') baseUrl = process.argv[++index];
  else if (arg === '--allow-remote') allowRemote = true;
  else if (arg === '--scenario') scenario = process.argv[++index];
  else if (arg === '--cookie') cookieFile = process.argv[++index];
  else if (arg === '--port') port = Number(process.argv[++index]);
  else if (arg === '--help' || arg === '-h') {
    usage();
    process.exit(0);
  } else {
    console.error(`Unknown argument: ${arg}`);
    usage();
    process.exit(2);
  }
}
baseUrl = baseUrl.replace(/\/$/, '');
if (!allowRemote) {
  let host = '';
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    console.error(`Invalid base URL: ${baseUrl}`);
    process.exit(2);
  }
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
    console.error(
      `Refusing non-loopback base URL ${baseUrl}. Use http://127.0.0.1:8787 or pass --allow-remote.`,
    );
    process.exit(2);
  }
}
if (!['public', 'authenticated', 'both'].includes(scenario)) {
  console.error(`Invalid --scenario: ${scenario}`);
  process.exit(2);
}
if (
  (scenario === 'authenticated' || scenario === 'both') &&
  (!cookieFile || !existsSync(cookieFile))
) {
  console.error('--scenario authenticated requires an existing --cookie <path>.');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function startLightpanda() {
  const args = ['serve', '--host', '127.0.0.1', '--port', String(port)];
  if (cookieFile) args.push('--cookie', cookieFile);
  const child = spawn('lightpanda', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });
  return { child, getStderr: () => stderr };
}

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return await response.json();
    } catch {}
    await sleep(100);
  }
  throw new Error('Lightpanda CDP server did not start');
}

async function connect() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/`);
  const pending = new Map();
  let nextId = 0;
  ws.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
      else entry.resolve(message.result);
    }
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('CDP WebSocket connection failed'));
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  return { ws, send };
}

async function runScenario(name, { send, sessionId }) {
  let failures = 0;
  const evaluate = async (expression) => {
    const result = await send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result?.value;
  };
  const waitFor = async (predicate, label, timeout = 10000) => {
    const started = Date.now();
    let last;
    while (Date.now() - started < timeout) {
      try {
        last = await evaluate(predicate);
        if (last) return last;
      } catch (error) {
        last = `eval error: ${error.message}`;
      }
      await sleep(150);
    }
    throw new Error(`Timeout waiting for ${label} (last=${JSON.stringify(last)})`);
  };
  const check = async (label, path, headingIncludes, titleIncludes = '') => {
    try {
      await waitFor(
        `location.pathname === ${JSON.stringify(path)} && document.readyState !== 'loading'`,
        `${label} path`,
      );
      const info = JSON.parse(
        await evaluate(
          `JSON.stringify({ path: location.pathname, title: document.title, h1: document.querySelector('h1')?.textContent?.trim() ?? '' })`,
        ),
      );
      const headingOk = !headingIncludes || info.h1.includes(headingIncludes);
      const titleOk = !titleIncludes || info.title.includes(titleIncludes);
      if (headingOk && titleOk) {
        console.log(`PASS ${label}: ${info.path} "${info.title}" h1="${info.h1}"`);
      } else {
        failures += 1;
        console.log(
          `FAIL ${label}: path=${info.path} title="${info.title}" h1="${info.h1}" expected h1~${JSON.stringify(headingIncludes)} title~${JSON.stringify(titleIncludes)}`,
        );
      }
    } catch (error) {
      failures += 1;
      console.log(`FAIL ${label}: ${error.message}`);
    }
  };
  const click = async (selectorExpression, label) => {
    try {
      const result = await evaluate(`(() => {
        const el = ${selectorExpression};
        if (!el) return 'missing';
        el.click();
        return 'clicked';
      })()`);
      if (result !== 'clicked') {
        failures += 1;
        console.log(`FAIL ${label}: element not found (${selectorExpression})`);
        return false;
      }
      return true;
    } catch (error) {
      failures += 1;
      console.log(`FAIL ${label}: ${error.message}`);
      return false;
    }
  };
  const navigate = async (path) => {
    await send('Page.navigate', { url: `${baseUrl}${path}` }, sessionId).catch(async () => {
      await evaluate(`location.assign(${JSON.stringify(`${baseUrl}${path}`)})`);
    });
  };

  if (name === 'public') {
    console.log('Public click-through navigation');
    await navigate('/');
    await check('landing', '/', 'Know before your client asks.', 'AlertLark');
    const oauthHref = await evaluate(
      `document.querySelector('a[href="/auth/github"]')?.getAttribute('href') ?? ''`,
    );
    if (oauthHref === '/auth/github') console.log('PASS oauth entry link present: /auth/github');
    else {
      failures += 1;
      console.log(`FAIL oauth entry link missing (got ${JSON.stringify(oauthHref)})`);
    }

    if (await click(`document.querySelector('a[href="/sample-report"]')`, 'click sample report')) {
      await check(
        'sample report',
        '/sample-report',
        'Monthly monitoring report',
        'Sample Evidence Report',
      );
    }
    if (await click(`document.querySelector('a.brand[href="/"]')`, 'click home from sample')) {
      await check('home from sample', '/', 'Know before your client asks.');
    }
    if (await click(`document.querySelector('a[href="/terms"]')`, 'click terms')) {
      await check('terms', '/terms', '', 'Terms of Service');
    }
    if (await click(`document.querySelector('a[href="/privacy"]')`, 'click privacy')) {
      await check('privacy', '/privacy', '', 'Privacy Policy');
    }
    if (await click(`document.querySelector('a[href="/refund-policy"]')`, 'click refund policy')) {
      await check('refund policy', '/refund-policy', '', 'Refund Policy');
    }
    await navigate('/admin');
    await check('admin login page', '/admin', 'Admin sign in', 'Admin sign in');
  }

  if (name === 'authenticated') {
    console.log('Authenticated click-through navigation');
    await navigate('/app');
    await check('dashboard', '/app', 'Welcome back.', 'Dashboard');

    if (await click(`document.querySelector('a[href="/app/monitors/new"]')`, 'click new monitor')) {
      await check('new monitor', '/app/monitors/new', 'New monitor');
    }
    if (await click(`document.querySelector('a[href="/app"]')`, 'click back to dashboard')) {
      await check('dashboard after new monitor', '/app', 'Welcome back.');
    }

    const monitorSelector = `document.querySelector('a[href^="/app/monitors/mon_"]')`;
    if (await click(monitorSelector, 'click monitor row')) {
      await waitFor(`location.pathname.startsWith('/app/monitors/mon_')`, 'monitor detail path');
      const info = JSON.parse(
        await evaluate(
          `JSON.stringify({ path: location.pathname, h1: document.querySelector('h1')?.textContent?.trim() ?? '' })`,
        ),
      );
      if (info.h1) console.log(`PASS monitor detail: ${info.path} h1="${info.h1}"`);
      else {
        failures += 1;
        console.log(`FAIL monitor detail: missing h1 on ${info.path}`);
      }
    }
    if (await click(`document.querySelector('a[href="/app"]')`, 'dashboard from detail')) {
      await check('dashboard before reports', '/app', 'Welcome back.');
    }

    if (
      await click(
        `document.querySelector('.site-nav a[href="/app/reports"], a[href="/app/reports"]')`,
        'click reports',
      )
    ) {
      await check('reports', '/app/reports', 'Evidence Reports', 'Reports');
    }
    if (await click(`document.querySelector('a[href="/app"]')`, 'dashboard from reports')) {
      await check('dashboard before billing', '/app', 'Welcome back.');
    }
    if (await click(`document.querySelector('a[href="/app/billing"]')`, 'click billing')) {
      await check('billing', '/app/billing', 'Billing');
    }
    if (await click(`document.querySelector('a[href="/app/playbooks"]')`, 'click playbooks')) {
      await check('playbooks', '/app/playbooks', 'Starter playbooks', 'Playbooks');
    }
    if (await click(`document.querySelector('a[href="/app/settings"]')`, 'click settings')) {
      await check('settings', '/app/settings', 'Account & API keys', 'Settings');
    }
    await navigate('/admin');
    await check('admin dashboard', '/admin', 'Orders and diagnostics', 'Orders');
    await navigate('/app/settings');
    await check('settings before sign out', '/app/settings', 'Account & API keys', 'Settings');
    if (
      await click(`document.querySelector('form[action="/auth/logout"] button')`, 'click sign out')
    ) {
      await check('landing after sign out', '/', 'Know before your client asks.');
    }
  }

  console.log(`RESULT: ${failures === 0 ? 'OK' : 'FAIL'} (${failures} failure(s))`);
  return failures;
}

async function main() {
  const { child, getStderr } = startLightpanda();
  try {
    await waitForServer();
    const { ws, send } = await connect();
    const target = await send('Target.createTarget', { url: 'about:blank' });
    const attached = await send('Target.attachToTarget', {
      targetId: target.targetId,
      flatten: true,
    });
    let failures = 0;
    if (scenario === 'public' || scenario === 'both') {
      failures += await runScenario('public', { send, sessionId: attached.sessionId });
    }
    if (scenario === 'authenticated' || scenario === 'both') {
      failures += await runScenario('authenticated', { send, sessionId: attached.sessionId });
    }
    ws.close();
    if (failures > 0) {
      const stderr = getStderr();
      if (stderr.trim()) console.error(stderr.trim().split('\n').slice(-5).join('\n'));
      process.exitCode = 1;
    }
  } finally {
    child.kill('SIGTERM');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
