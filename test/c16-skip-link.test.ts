import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ...overrides,
  };
}

const app = createApp();

function expectAccessibleDocument(html: string): void {
  expect(html).toContain('<html lang="en"');
  expect(html).toContain('<a class="skip-link" href="#main">Skip to content</a>');
  expect(html).toContain('<main id="main"');
}

describe('C16 skip link and main landmark contract on routes', () => {
  it('C16-01 public pages expose a skip link and #main landmark', async () => {
    for (const route of ['/', '/terms', '/privacy', '/refund-policy', '/sample-report']) {
      const response = await app.request(`https://alertlark.test${route}`, {}, makeEnv());
      expect(response.status, route).toBe(200);
      expectAccessibleDocument(await response.text());
    }
  });

  it('C16-02 report 404 pages include full HTML, CSS, skip link and #main', async () => {
    const response = await app.request('https://alertlark.test/r/not-a-real-token', {}, makeEnv());
    expect(response.status).toBe(404);
    const html = await response.text();
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('href="/assets/app.css"');
    expectAccessibleDocument(html);
  });

  it('C16-03 generic 404 page exposes a skip link and #main landmark', async () => {
    const response = await app.request('https://alertlark.test/does-not-exist', {}, makeEnv());
    expect(response.status).toBe(404);
    expectAccessibleDocument(await response.text());
  });
});
