import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

function throwingDb(): D1Database {
  return {
    prepare() {
      throw new Error('simulated D1 failure');
    },
  } as unknown as D1Database;
}

const app = createApp();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('F6 resilience and log redaction (AUD-42)', () => {
  it('AUD-42 onError redacts a Change Feed token from http.unhandled_error', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const token = 'feed_secret_token_audit42';
    const response = await app.request(
      `https://alertlark.test/feeds/${token}.atom`,
      undefined,
      makeEnv({ DB: throwingDb() }),
    );
    expect(response.status).toBe(500);
    const joined = spy.mock.calls.map((args) => String(args[0])).join('\n');
    expect(joined).toContain('http.unhandled_error');
    expect(joined).not.toContain(token);
  });

  it('AUD-42 onError redacts a WACZ export token from http.unhandled_error', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const token = 'export_secret_token_audit42';
    const response = await app.request(
      `https://alertlark.test/exports/${token}.wacz`,
      undefined,
      makeEnv({ DB: throwingDb() }),
    );
    expect(response.status).toBe(500);
    const joined = spy.mock.calls.map((args) => String(args[0])).join('\n');
    expect(joined).toContain('http.unhandled_error');
    expect(joined).not.toContain(token);
  });
});
