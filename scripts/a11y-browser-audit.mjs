#!/usr/bin/env node
// WCAG 2.2 AA browser audit using Chromium headless + CDP.
// Runs axe-core with a real layout engine (color-contrast enabled), walks the
// keyboard tab order, checks visible focus indicators and the skip link.
//
// Usage:
//   node scripts/a11y-browser-audit.mjs
//   node scripts/a11y-browser-audit.mjs --base http://127.0.0.1:8787 --authenticated --cookie "al_session=..."
//   node scripts/a11y-browser-audit.mjs --base https://alertlark.relvidra.workers.dev --allow-remote
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PUBLIC_ROUTES = ['/', '/sample-report', '/terms', '/privacy', '/refund-policy', '/admin'];

const AUTHENTICATED_ROUTES = [
  '/app',
  '/app/monitors/new',
  '/app/reports',
  '/app/billing',
  '/app/playbooks',
  '/app/settings',
  '/app/feeds',
  '/app/recipes',
  '/app/certificates',
  '/app/clients',
  '/app/exports',
  '/app/review',
  '/admin',
];

const MAX_TAB_STOPS = 40;

function usage() {
  console.log(`Usage: node scripts/a11y-browser-audit.mjs [options]

Options:
  --base <url>        Base URL (default http://127.0.0.1:8787)
  --allow-remote      Allow a non-loopback base URL (also ALERTLARK_ALLOW_NETWORK=1)
  --authenticated     Also audit authenticated dashboard pages
  --cookie <string>   Cookie header value for authenticated routes (e.g. "al_session=...")
  --cookie-file <p>   Read the cookie header value from a file
  --headful           Run Chromium with a visible window (debug)
  --help              Show this help

Requires Chromium/Chrome and node_modules/axe-core. Exit code is non-zero if
axe finds critical/serious violations or the keyboard/focus checks fail.`);
}

let baseUrl = process.env.ALERTLARK_URL ?? 'http://127.0.0.1:8787';
let allowRemote = process.env.ALERTLARK_ALLOW_NETWORK === '1';
let authenticated = false;
let cookieHeader = '';
let headful = false;
let port = 9333;

for (let index = 2; index < process.argv.length; index += 1) {
  const arg = process.argv[index];
  if (arg === '--base') baseUrl = process.argv[++index];
  else if (arg === '--allow-remote') allowRemote = true;
  else if (arg === '--authenticated') authenticated = true;
  else if (arg === '--cookie') cookieHeader = process.argv[++index] ?? '';
  else if (arg === '--cookie-file') {
    const file = process.argv[++index];
    if (!file || !existsSync(file)) {
      console.error(`Cookie file not found: ${file ?? ''}`);
      process.exit(2);
    }
    cookieHeader = readFileSync(file, 'utf8').trim();
  } else if (arg === '--headful') headful = true;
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
if (authenticated && !cookieHeader) {
  console.error('--authenticated requires --cookie <value> or --cookie-file <path>.');
  process.exit(2);
}

const axePath = join(process.cwd(), 'node_modules', 'axe-core', 'axe.min.js');
if (!existsSync(axePath)) {
  console.error('axe-core not found in node_modules. Run npm ci first.');
  process.exit(2);
}
const axeSource = readFileSync(axePath, 'utf8');

function findChromium() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROMIUM_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return null;
}

const chromiumPath = findChromium();
if (!chromiumPath) {
  console.error('Chromium/Chrome not found. Set CHROME_PATH to the browser binary.');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function startChromium() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'alertlark-a11y-'));
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--window-size=1280,900',
    'about:blank',
  ];
  if (!headful) args.unshift('--headless=new');
  const child = spawn(chromiumPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });
  return { child, userDataDir, getStderr: () => stderr };
}

async function waitForCdp() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((target) => target.type === 'page');
        if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(100);
  }
  throw new Error('Chromium CDP did not start');
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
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
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { ws, send };
}

async function main() {
  const { child, userDataDir, getStderr } = startChromium();
  let ws;
  try {
    const wsUrl = await waitForCdp();
    const connection = await connect(wsUrl);
    ws = connection.ws;
    const { send } = connection;

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    if (cookieHeader) {
      const cookies = cookieHeader
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean);
      for (const pair of cookies) {
        const index = pair.indexOf('=');
        if (index <= 0) continue;
        await send('Network.setCookie', {
          name: pair.slice(0, index),
          value: pair.slice(index + 1),
          url: baseUrl,
          path: '/',
          secure: baseUrl.startsWith('https:'),
        });
      }
    }

    const evaluate = async (expression) => {
      const result = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result?.value;
    };

    const navigate = async (route) => {
      await send('Page.navigate', { url: `${baseUrl}${route}` });
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const ready = await evaluate(
          `location.pathname === ${JSON.stringify(new URL(route, baseUrl).pathname)} && document.readyState === 'complete'`,
        ).catch(() => false);
        if (ready) return;
        await sleep(100);
      }
      throw new Error(`Timeout loading ${route}`);
    };

    const injectAxe = async () => {
      await evaluate(`${axeSource}\nwindow.__alertlarkAxeLoaded = true;`);
    };

    const auditRoute = async (route) => {
      const result = { route, axe: [], keyboard: [] };
      await navigate(route);
      await injectAxe();

      const axeResult = await evaluate(`(async () => {
        const results = await axe.run(document, {
          resultTypes: ['violations'],
          rules: { 'color-contrast': { enabled: true } },
        });
        return results.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          nodes: violation.nodes.map((node) => ({
            target: node.target,
            failureSummary: node.failureSummary,
          })),
        }));
      })()`);
      result.axe = axeResult ?? [];

      const skip = await evaluate(`(() => {
        const link = document.querySelector('.skip-link');
        if (!link) return { ok: false, reason: 'missing .skip-link' };
        const rect = link.getBoundingClientRect();
        const style = getComputedStyle(link);
        return {
          ok: style.position === 'absolute' && rect.width > 0,
          text: link.textContent?.trim() ?? '',
        };
      })()`);

      const tabResult = await evaluate(`(() => {
        document.body.focus();
        return { start: document.activeElement?.tagName ?? 'BODY' };
      })()`);

      let sawSkipLink = false;
      let stops = 0;
      let missingFocus = 0;
      const visited = [];
      for (let index = 0; index < MAX_TAB_STOPS; index += 1) {
        await send('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key: 'Tab',
          code: 'Tab',
          windowsVirtualKeyCode: 9,
          nativeVirtualKeyCode: 9,
        });
        await send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'Tab',
          code: 'Tab',
          windowsVirtualKeyCode: 9,
          nativeVirtualKeyCode: 9,
        });
        const info = await evaluate(`(() => {
          const el = document.activeElement;
          if (!el || el === document.body || el === document.documentElement) {
            return { stop: 'body' };
          }
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          const focusVisible =
            (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth || '0') > 0) ||
            (style.boxShadow && style.boxShadow !== 'none');
          const key = [el.tagName, el.id, el.className?.toString?.() ?? '', el.getAttribute('href') ?? '', el.textContent?.trim().slice(0, 40) ?? ''].join('|');
          return {
            stop: 'element',
            key,
            tag: el.tagName.toLowerCase(),
            text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 60),
            isSkipLink: el.classList?.contains('skip-link') ?? false,
            focusVisible,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        })()`);
        if (info.stop === 'body') break;
        if (visited.includes(info.key)) break;
        visited.push(info.key);
        stops += 1;
        if (info.isSkipLink) {
          sawSkipLink = true;
        }
        if (!info.focusVisible) {
          missingFocus += 1;
          result.keyboard.push({
            issue: 'no-visible-focus',
            element: info.key,
            text: info.text,
            width: info.width,
            height: info.height,
          });
        }
      }
      result.keyboard.unshift({
        issue: 'summary',
        stops,
        sawSkipLink,
        missingFocus,
        skipLinkVisible: skip?.ok ?? false,
        start: tabResult?.start ?? 'BODY',
      });
      return result;
    };

    const routes = authenticated ? [...PUBLIC_ROUTES, ...AUTHENTICATED_ROUTES] : PUBLIC_ROUTES;
    console.log(`Chromium accessibility audit: ${chromiumPath}`);
    console.log(`Base: ${baseUrl}`);
    console.log(`Routes: ${routes.length}`);

    let failures = 0;
    for (const route of routes) {
      let result;
      try {
        result = await auditRoute(route);
      } catch (error) {
        failures += 1;
        console.log(`FAIL ${route}: ${error.message}`);
        continue;
      }
      const blocking = result.axe.filter(
        (violation) => violation.impact === 'critical' || violation.impact === 'serious',
      );
      const summary = result.keyboard.find((entry) => entry.issue === 'summary');
      const focusIssues = result.keyboard.filter((entry) => entry.issue !== 'summary');
      const focusOk =
        summary &&
        summary.sawSkipLink &&
        summary.skipLinkVisible &&
        summary.missingFocus === 0 &&
        summary.stops > 0;
      const routeOk = blocking.length === 0 && focusOk;
      if (!routeOk) failures += 1;
      console.log(
        `${routeOk ? 'PASS' : 'FAIL'} ${route} (axe=${result.axe.length}, blocking=${blocking.length}, tab_stops=${summary?.stops ?? 0}, skip_link=${summary?.sawSkipLink ?? false}, missing_focus=${summary?.missingFocus ?? 0})`,
      );
      for (const violation of result.axe) {
        console.log(`  axe ${violation.impact}: ${violation.id} — ${violation.help}`);
        for (const node of violation.nodes.slice(0, 3)) {
          console.log(`    ${node.target.join(' ')} ${node.failureSummary ?? ''}`);
        }
      }
      for (const issue of focusIssues.slice(0, 5)) {
        console.log(`  focus: ${issue.element} — ${issue.text}`);
      }
      if (!summary?.sawSkipLink) console.log('  focus: skip link was not the first tab stop');
      if (summary && !summary.skipLinkVisible)
        console.log('  focus: .skip-link is missing or hidden');
    }

    console.log(
      `RESULT: ${failures === 0 ? 'OK' : 'FAIL'} (${failures} route(s) with blocking issues)`,
    );
    if (failures > 0) process.exitCode = 1;
  } finally {
    if (ws) ws.close();
    child.kill('SIGTERM');
    await sleep(200);
    rmSync(userDataDir, { recursive: true, force: true });
    const stderr = getStderr();
    if (failuresOrError(stderr)) console.error(stderr.trim().split('\n').slice(-3).join('\n'));
  }
}

function failuresOrError(stderr) {
  return /error/i.test(stderr) && !/dbus|DevTools listening/i.test(stderr);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
