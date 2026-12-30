import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();
const origin = (env.APP_URL ?? 'https://alertlark.relvidra.workers.dev').replace(/\/+$/, '');

async function fetchText(path: string): Promise<Response> {
  return app.request(`https://alertlark.test${path}`, {}, env);
}

describe('AUD-09..12 web hygiene routes', () => {
  it('AUD-09 serves RFC 9116 security.txt with Contact, Expires and Canonical', async () => {
    const response = await fetchText('/.well-known/security.txt');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');
    const text = await response.text();
    const lines = text.trim().split('\n');
    const fields = Object.fromEntries(
      lines.map((line) => {
        const index = line.indexOf(':');
        return [line.slice(0, index), line.slice(index + 1).trim()];
      }),
    );
    expect(fields.Contact).toBe('mailto:sopothlark@gmail.com');
    expect(fields.Canonical).toBe(`${origin}/.well-known/security.txt`);
    const expires = Date.parse(fields.Expires ?? '');
    expect(Number.isFinite(expires)).toBe(true);
    expect(expires).toBeGreaterThan(Date.now());
  });

  it('AUD-10 serves robots.txt with Disallow rules and Sitemap', async () => {
    const response = await fetchText('/robots.txt');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');
    const text = await response.text();
    expect(text).toContain('User-agent: *');
    expect(text).toContain('Disallow: /app');
    expect(text).toContain('Disallow: /admin');
    expect(text).toContain('Disallow: /api');
    expect(text).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });

  it('AUD-10 serves sitemap.xml with public pages only', async () => {
    const response = await fetchText('/sitemap.xml');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/xml');
    const text = await response.text();
    expect(text).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    for (const path of ['/', '/sample-report', '/terms', '/privacy', '/refund-policy']) {
      expect(text).toContain(`<loc>${origin}${path}</loc>`);
    }
    expect(text).not.toContain('/app/');
    expect(text).not.toContain('/admin');
    expect(text).not.toContain('/api/');
  });
});
