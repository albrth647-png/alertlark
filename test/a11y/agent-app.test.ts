import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it } from 'vitest';

type AuditResult = {
  violations: Array<{
    id: string;
    impact: string | null;
    help: string;
    nodes: Array<{ target: string[]; failureSummary?: string }>;
  }>;
};

async function audit(html: string): Promise<AuditResult> {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://alertlark.test/',
    virtualConsole,
  });
  dom.window.eval(axe.source);
  const axeInWindow = (
    dom.window as unknown as {
      axe: { run: (root: Document, options: Record<string, unknown>) => Promise<AuditResult> };
    }
  ).axe;
  const results = await axeInWindow.run(dom.window.document, {
    rules: {
      // jsdom has no layout engine; visual contrast is checked manually on the desktop app.
      'color-contrast': { enabled: false },
    },
  });
  dom.window.close();
  return results;
}

function blockingViolations(result: AuditResult): AuditResult['violations'] {
  return result.violations.filter(
    (violation) => violation.impact === 'critical' || violation.impact === 'serious',
  );
}

const desktopHtml = readFileSync(new URL('../../agent-app/ui/index.html', import.meta.url), 'utf8');
const mobileHtml = readFileSync(
  new URL('../../agent-app/mobile/index.html', import.meta.url),
  'utf8',
);
const serviceWorker = readFileSync(new URL('../../agent-app/ui/sw.js', import.meta.url), 'utf8');
const desktopScript = readFileSync(new URL('../../agent-app/ui/app.js', import.meta.url), 'utf8');
const mobileScript = readFileSync(
  new URL('../../agent-app/mobile/mobile.js', import.meta.url),
  'utf8',
);
const tauriConfig = JSON.parse(
  readFileSync(new URL('../../agent-app/src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
) as {
  app: { security: { csp: string } };
  plugins: { updater: { pubkey: string } };
};

describe('E10/E11 agent app shells', () => {
  it('E10-05 approval forms require a code and offer no single-click approve button', () => {
    for (const [name, html] of [
      ['desktop', desktopHtml],
      ['mobile', mobileHtml],
    ] as const) {
      const dom = new JSDOM(html);
      const document = dom.window.document;
      const codeInput = document.querySelector('input#approval-code');
      expect(codeInput, name).not.toBeNull();
      expect(codeInput?.getAttribute('inputmode')).toBe('numeric');
      expect(codeInput?.getAttribute('pattern')).toBe('[0-9]{6,8}');
      const labels = [...document.querySelectorAll('label')].map((label) =>
        label.textContent?.trim(),
      );
      expect(labels, name).toContain('Verification code (6 digits)');
      const buttons = [...document.querySelectorAll('button')].map((button) =>
        button.textContent?.trim().toLowerCase(),
      );
      expect(buttons, name).toContain('verify and approve');
      expect(
        buttons.some((text) => text === 'approve' || text === 'approve all'),
        name,
      ).toBe(false);
      expect(html, name).toContain('no single-click approve');
      expect(html, name).toContain('role="alert"');
      dom.window.close();
    }
    expect(serviceWorker).toContain("self.addEventListener('push'");
    for (const script of [desktopScript, mobileScript]) {
      expect(script).toContain('serviceWorker');
      expect(script).toContain('resolveApprovalId');
      expect(script).toContain('messageForStatus');
      expect(script).toContain('alertlark-api-base');
    }
    expect(serviceWorker).not.toMatch(/password|cookie|token|secret|approval code/i);
  });

  it('E8-05 Tauri config sets an explicit restrictive CSP and keeps the updater key outside the repo', () => {
    const csp = tauriConfig.app.security.csp;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(tauriConfig.plugins.updater.pubkey).toContain('REPLACE_WITH_OUT_OF_REPO');
    const tauriDir = new URL('../../agent-app/src-tauri/', import.meta.url);
    const cargo = readFileSync(new URL('Cargo.toml', tauriDir), 'utf8');
    expect(cargo).toContain('tauri = { version = "2"');
  });

  it('E11-01 Android is labelled experimental and documents FGS, developer verification and checksum', () => {
    const dom = new JSDOM(mobileHtml);
    const text = dom.window.document.body.textContent ?? '';
    expect(text).toContain('Experimental — Android');
    expect(text).toContain('6 hours');
    expect(text).toContain('24-hour');
    expect(text).toContain('SHA-256');
    expect(text).not.toMatch(/continuous monitoring 24\/7 without limits/i);
    dom.window.close();

    const androidReadme = readFileSync(
      new URL('../../agent-app/android/README.md', import.meta.url),
      'utf8',
    );
    expect(androidReadme).toContain('Android 15');
    expect(androidReadme).toContain('FGS');
    expect(androidReadme).toContain('SHA-256');
    expect(androidReadme).toContain('No promete vigilancia continua');

    const scriptPath = new URL('../../scripts/agent-android-checksum.sh', import.meta.url).pathname;
    const mode = statSync(scriptPath).mode;
    expect(mode & 0o111).not.toBe(0);
    const script = readFileSync(scriptPath, 'utf8');
    expect(script).toContain('sha256sum');
    const dir = mkdtempSync(join(tmpdir(), 'alertlark-apk-'));
    try {
      const apk = join(dir, 'agent.apk');
      writeFileSync(apk, 'experimental apk fixture');
      const output = execFileSync('bash', [scriptPath, apk], { encoding: 'utf8' });
      expect(output).toMatch(/^[0-9a-f]{64}\s+/);
      expect(output).toContain('agent.apk');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('E16 agent UI accessibility', () => {
  for (const [name, html] of [
    ['desktop agent UI', desktopHtml],
    ['mobile Android agent UI', mobileHtml],
  ] as const) {
    it(`E16-01 has no critical or serious axe violations on the ${name}`, async () => {
      const result = await audit(html);
      const blocking = blockingViolations(result);
      expect(
        blocking
          .map(
            (violation) =>
              `${violation.id} (${violation.impact}): ${violation.help}\n  ${violation.nodes
                .map((node) => `${node.target.join(' ')} ${node.failureSummary ?? ''}`)
                .join('\n  ')}`,
          )
          .join('\n'),
      ).toBe('');
      const dom = new JSDOM(html);
      const document = dom.window.document;
      expect(document.documentElement.getAttribute('lang')).toBe('en');
      const skip = document.querySelector('a.skip-link');
      const main = document.querySelector('main#main');
      expect(skip?.getAttribute('href')).toBe('#main');
      expect(main).not.toBeNull();
      const headings = [...document.querySelectorAll('h1, h2, h3')].map(
        (heading) => heading.tagName,
      );
      expect(headings[0]).toBe('H1');
      dom.window.close();
    });
  }

  it('E16-02 flags a known violation so the harness cannot pass silently', async () => {
    const result = await audit(
      '<!doctype html><html lang="en"><body><main><img src="/missing.png"></main></body></html>',
    );
    expect(result.violations.map((violation) => violation.id)).toContain('image-alt');
  });
});
