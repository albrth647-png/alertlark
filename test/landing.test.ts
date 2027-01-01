import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';

interface WaitlistRow {
  id: string;
  email: string;
  role: string;
  client_count: number | null;
  current_tool: string | null;
  main_pain: string;
  willingness_to_pay: string;
  source: string | null;
  consent_at: number;
  created_at: number;
}

const baseFields: Record<string, string> = {
  email: 'Founder@Agency.com',
  role: 'agency',
  client_count: '12',
  current_tool: 'Visualping',
  main_pain: 'False alerts drown the real pricing change.',
  willingness_to_pay: '$19–$49/month',
  consent: 'on',
  source: 'outreach',
};

function formBody(fields: Record<string, string>): URLSearchParams {
  return new URLSearchParams({ ...baseFields, ...fields });
}

async function postForm(fields: Record<string, string>): Promise<Response> {
  return SELF.fetch('https://alertlark.test/waitlist', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: formBody(fields),
    redirect: 'manual',
  });
}

async function waitlistRows(): Promise<WaitlistRow[]> {
  const result = await env.DB.prepare(
    'SELECT * FROM waitlist ORDER BY created_at',
  ).all<WaitlistRow>();
  return result.results;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM waitlist').run();
  await env.DB.prepare('DELETE FROM rate_limits').run();
});

describe('landing page', () => {
  it('renders the Phase 0 positioning, pain cards, sample, pricing and qualified waitlist', async () => {
    const response = await SELF.fetch('https://alertlark.test/');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('cache-control')).toBe('no-store');

    const html = await response.text();
    expect(html).toContain('Know before your');
    expect(html).toContain('Know. Verify. Prove.');
    expect(html).toContain("The monitor that wasn't watching.");
    expect(html).toContain('42 alerts. 3 mattered.');
    expect(html).toContain('The client asks what the retainer paid for.');
    expect(html).toContain('Get a free sample Evidence Report');
    expect(html).toContain('Illustrative example');
    expect(html).toContain("What AlertLark is (and isn't) today.");
    expect(html).toContain('$19');
    expect(html).toContain('$49');
    expect(html).toContain('Checks every hour');
    expect(html).toContain('Checks every 30 minutes');
    expect(html).toContain('Checks every 15 minutes');
    expect(html).not.toContain('Checks every 6 hours');
    expect(html).toContain('Evidence Reports');
    expect(html).toContain('No credits');
    expect(html).toContain('Private beta');
    expect(html).not.toContain('Phase 0 validation');
    expect(html).toContain('href="/auth/github"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/refund-policy"');
    expect(html).toContain('mailto:sopothlark@gmail.com');
    expect(html).not.toMatch(/support@alertlark\.com/i);

    for (const name of [
      'email',
      'role',
      'client_count',
      'current_tool',
      'main_pain',
      'willingness_to_pay',
      'source',
      'consent',
    ]) {
      expect(html).toContain(`name="${name}"`);
    }

    expect(html).not.toMatch(/AI-powered/i);
    expect(html).not.toMatch(/\bunlimited\b/i);
  });

  it('reflects waitlist result states in the landing page', async () => {
    const joined = await (await SELF.fetch('https://alertlark.test/?waitlist=joined')).text();
    expect(joined).toContain("You're on the list.");
    expect(joined).toContain('data-state="joined"');

    const error = await (await SELF.fetch('https://alertlark.test/?waitlist=error')).text();
    expect(error).toContain('data-state="error"');
    expect(error).toContain("couldn't save that");
  });

  it('carries a sanitized source into the hidden field', async () => {
    const html = await (
      await SELF.fetch('https://alertlark.test/?source=linkedin%20post%3Cscript%3E')
    ).text();
    expect(html).toContain('value="linkedinpostscript"');
  });

  it('renders the full illustrative sample Evidence Report', async () => {
    const response = await SELF.fetch('https://alertlark.test/sample-report');
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Illustrative sample');
    expect(html).toContain('Coverage');
    expect(html).toContain('Verified changes');
    expect(html).toContain('Noise discarded');
    expect(html).toContain('Monitor health incidents');
    expect(html).toContain('Scope and limits');
    expect(html).toContain('Print / Save as PDF');
    expect(html).toContain('mailto:sopothlark@gmail.com');
    expect(html).not.toMatch(/support@alertlark\.com/i);
  });

  it('shows the configured support email on legal pages', async () => {
    for (const path of ['/terms', '/privacy', '/refund-policy']) {
      const response = await SELF.fetch(`https://alertlark.test${path}`);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain('mailto:sopothlark@gmail.com');
      expect(html).not.toMatch(/support@alertlark\.com/i);
    }
  });

  it('serves assets with the right content types', async () => {
    const css = await SELF.fetch('https://alertlark.test/assets/app.css');
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');
    const js = await SELF.fetch('https://alertlark.test/assets/app.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toContain('javascript');
    const icon = await SELF.fetch('https://alertlark.test/favicon.svg');
    expect(icon.status).toBe(200);
    expect(icon.headers.get('content-type')).toContain('image/svg+xml');
  });
});

describe('waitlist', () => {
  it('stores a qualified waitlist entry from a form post', async () => {
    const response = await postForm({});
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/?waitlist=joined#waitlist');

    const rows = await waitlistRows();
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.id).toMatch(/^wl_/);
    expect(row.email).toBe('founder@agency.com');
    expect(row.role).toBe('agency');
    expect(row.client_count).toBe(12);
    expect(row.current_tool).toBe('Visualping');
    expect(row.main_pain).toBe('False alerts drown the real pricing change.');
    expect(row.willingness_to_pay).toBe('$19–$49/month');
    expect(row.source).toBe('outreach');
    expect(row.consent_at).toBeGreaterThan(0);
    expect(row.created_at).toBeGreaterThan(0);
  });

  it('rejects invalid email, missing consent and missing client count for agencies', async () => {
    const invalidCases: Record<string, string>[] = [
      { email: 'not-an-email' },
      { consent: '' },
      { client_count: '' },
      { client_count: '-1' },
      { main_pain: '' },
      { willingness_to_pay: '' },
      { role: 'wizard' },
    ];
    for (const fields of invalidCases) {
      const response = await postForm(fields);
      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('/?waitlist=error#waitlist');
    }
    expect(await waitlistRows()).toHaveLength(0);
  });

  it('allows developers without a client count', async () => {
    const response = await postForm({
      email: 'dev@example.com',
      role: 'developer',
      client_count: '',
      source: '',
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/?waitlist=joined#waitlist');
    const rows = await waitlistRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.role).toBe('developer');
    expect(rows[0]!.client_count).toBeNull();
    expect(rows[0]!.source).toBe('landing');
  });

  it('updates an existing email instead of creating a duplicate', async () => {
    await postForm({});
    const second = await postForm({
      email: 'founder@agency.com',
      role: 'freelancer',
      client_count: '4',
      main_pain: 'Silent failures.',
      willingness_to_pay: 'Up to $19/month',
      source: 'landing_sample',
    });
    expect(second.status).toBe(303);
    const rows = await waitlistRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.role).toBe('freelancer');
    expect(rows[0]!.client_count).toBe(4);
    expect(rows[0]!.main_pain).toBe('Silent failures.');
    expect(rows[0]!.source).toBe('landing_sample');
  });

  it('silently drops honeypot submissions', async () => {
    const response = await postForm({ website: 'https://spam.example' });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/?waitlist=joined#waitlist');
    expect(await waitlistRows()).toHaveLength(0);
  });

  it('accepts JSON and returns stable errors', async () => {
    const ok = await SELF.fetch('https://alertlark.test/waitlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'agency@example.com',
        role: 'agency',
        client_count: 9,
        main_pain: 'Noise',
        willingness_to_pay: '$19–$49/month',
        consent: true,
      }),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ data: { ok: true } });

    const bad = await SELF.fetch('https://alertlark.test/waitlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'nope' }),
    });
    expect(bad.status).toBe(400);
    const payload = (await bad.json()) as { error: { code: string; message: string } };
    expect(payload.error.code).toBe('invalid_waitlist');
    expect(typeof payload.error.message).toBe('string');

    const wrongType = await SELF.fetch('https://alertlark.test/waitlist', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'hello',
    });
    expect(wrongType.status).toBe(415);
  });
});

describe('health', () => {
  it('AUD-12 returns minimal 200 when the Worker, D1 and the Cron heartbeat are healthy', async () => {
    await env.DB.prepare('DELETE FROM cron_heartbeat').run();
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO cron_heartbeat (
         id, last_tick_at, last_success_at, consecutive_failures, last_error, updated_at
       ) VALUES (1, ?, ?, 0, NULL, ?)`,
    )
      .bind(now, now, now)
      .run();
    const response = await SELF.fetch('https://alertlark.test/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, app: 'AlertLark', db: 'ok' });
  });
});
