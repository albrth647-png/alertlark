import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { renderAuthPage } from '../../src/modules/auth/routes';
import type { SessionUser } from '../../src/modules/auth/session';
import { PLANS } from '../../src/modules/shared/plans';
import type { MonitorRow } from '../../src/modules/monitors/service';
import { renderDashboardPage } from '../../src/modules/web/dashboard';
import { renderLanding } from '../../src/modules/web/landing';
import {
  renderPrivacyPage,
  renderRefundPolicyPage,
  renderTermsPage,
} from '../../src/modules/web/legal';
import { renderPublicReport } from '../../src/modules/web/reports';
import { renderSampleReport } from '../../src/modules/web/sample-report';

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
      // jsdom has no layout engine, so axe cannot compute rendered color contrast.
      // Contrast is verified separately in the browser walk (P12).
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

function formatViolations(result: AuditResult): string {
  return blockingViolations(result)
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n  ${violation.nodes
          .map((node) => `${node.target.join(' ')} ${node.failureSummary ?? ''}`)
          .join('\n  ')}`,
    )
    .join('\n');
}

const user: SessionUser = {
  id: 'usr_test',
  github_id: 'gh_1',
  github_login: 'agency',
  email: 'owner@example.com',
  plan: 'starter',
};

const monitor: MonitorRow = {
  id: 'mon_1',
  user_id: user.id,
  name: 'Pricing page',
  url: 'https://example.com/pricing',
  selector: '.plans',
  source_type: 'web_html',
  monitor_kind: 'page',
  radar_mode: null,
  connection_id: null,
  source_config: null,
  source_config_hash: null,
  source_label: null,
  client_label: 'Acme',
  interval_minutes: 60,
  verify_enabled: 1,
  verify_delay_seconds: 60,
  webhook_max_attempts: 3,
  webhook_retry_base_seconds: 60,
  review_required: 0,
  webhook_url: 'https://hooks.example/alertlark',
  active: 1,
  health_status: 'healthy',
  health_reason: null,
  degraded_at: null,
  last_checked_at: 1_700_000_000_000,
  last_success_at: 1_700_000_000_000,
  last_hash: 'hash',
  last_raw_hash: 'raw',
  baseline_snapshot_id: 'snap_1',
  consecutive_failures: 0,
  last_error: null,
  next_check_at: 1_700_000_060_000,
  created_at: 1_699_000_000_000,
  updated_at: 1_699_000_000_000,
};

const reportPayload: Record<string, unknown> = {
  title: 'Q4 pricing changes',
  client_label: 'Acme',
  period_start: 1_700_000_000_000,
  period_end: 1_702_000_000_000,
  generated_at: 1_702_100_000_000,
  value_message: '3 verified changes, 41 noise candidates discarded.',
  coverage: { checks_total: 120, checks_success: 118, checks_failed: 2, success_rate: 98 },
  monitors: [{ name: 'Pricing page', client_label: 'Acme' }],
  verified_changes: [
    { created_at: 1_701_000_000_000, monitor_name: 'Pricing page', diff: '- $19\n+ $24' },
  ],
  health_incidents: [
    { created_at: 1_700_500_000_000, monitor_name: 'Pricing page', type: 'monitor.degraded' },
  ],
  noise: {
    transient_candidates: 41,
    checks_noise_filtered: 7,
    feedback_useful: 5,
    feedback_noise: 12,
    active_rules: 2,
  },
  webhooks: { delivered: 8, failed: 1, median_duration_ms: 120, max_duration_ms: 480 },
};

const pages: Array<[string, string]> = [
  ['landing', renderLanding({ supportEmail: 'sopothlark@gmail.com' })],
  ['sample report', renderSampleReport('sopothlark@gmail.com')],
  ['dashboard', renderDashboardPage(user, [monitor], PLANS.starter)],
  ['public report', renderPublicReport(reportPayload)],
  ['terms', renderTermsPage()],
  ['privacy', renderPrivacyPage()],
  ['refund policy', renderRefundPolicyPage()],
  [
    'auth page',
    renderAuthPage({
      title: 'Sign in required',
      message: 'Sign in with GitHub to continue.',
      action: { href: '/', label: 'Back to AlertLark' },
    }),
  ],
];

describe('C16 skip link and main landmark contract', () => {
  for (const [name, html] of pages) {
    it(`C16 ${name} exposes a skip link targeting #main`, () => {
      const dom = new JSDOM(html);
      const lang = dom.window.document.documentElement.getAttribute('lang');
      const skip = dom.window.document.querySelector('a.skip-link');
      const main = dom.window.document.querySelector('main#main');
      expect(lang).toBe('en');
      expect(skip?.getAttribute('href')).toBe('#main');
      expect(main).not.toBeNull();
      dom.window.close();
    });
  }
});

describe('NFR-4 accessibility: axe audit', () => {
  for (const [name, html] of pages) {
    it(`NFR-4 has no critical or serious axe violations on the ${name} page`, async () => {
      const result = await audit(html);
      expect(formatViolations(result), formatViolations(result)).toBe('');
    });
  }

  it('NFR-4 flags a known violation so the harness cannot pass silently', async () => {
    const result = await audit(
      '<!doctype html><html lang="en"><body><main><img src="/missing.png"></main></body></html>',
    );
    expect(result.violations.map((violation) => violation.id)).toContain('image-alt');
  });
});
