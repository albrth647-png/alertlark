import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    AGENT_READER_ENABLED: 'false',
    AGENT_CORS_ORIGINS: 'http://tauri.localhost,tauri://localhost',
    ...overrides,
  };
}

const app = createApp();
const allowedOrigin = 'http://tauri.localhost';
const blockedOrigin = 'https://evil.example';

describe('WIR-02 agent CORS', () => {
  it('preflight returns 204 with CORS headers for an allowed origin', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      {
        method: 'OPTIONS',
        headers: {
          origin: allowedOrigin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,content-type',
        },
      },
      makeEnv(),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(allowedOrigin);
    expect(response.headers.get('access-control-allow-headers')).toContain('authorization');
    expect(response.headers.get('access-control-allow-headers')).toContain('content-type');
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
    expect(response.headers.get('vary')).toBe('Origin');
  });

  it('preflight returns 403 without CORS headers for a disallowed origin', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      {
        method: 'OPTIONS',
        headers: {
          origin: blockedOrigin,
          'access-control-request-method': 'POST',
        },
      },
      makeEnv(),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('preflight succeeds even when the agent reader is disabled', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      {
        method: 'OPTIONS',
        headers: {
          origin: allowedOrigin,
          'access-control-request-method': 'GET',
        },
      },
      makeEnv({ AGENT_READER_ENABLED: 'false' }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(allowedOrigin);
  });

  it('echoes the allowed origin on a real request', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      { method: 'GET', headers: { origin: allowedOrigin } },
      makeEnv({ AGENT_READER_ENABLED: 'true', AGENT_READER_BETA_USER_IDS: '*' }),
    );
    expect(response.headers.get('access-control-allow-origin')).toBe(allowedOrigin);
    expect(response.headers.get('vary')).toBe('Origin');
  });

  it('does not add CORS headers for a disallowed origin on a real request', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      { method: 'GET', headers: { origin: blockedOrigin } },
      makeEnv({ AGENT_READER_ENABLED: 'true', AGENT_READER_BETA_USER_IDS: '*' }),
    );
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('does not add CORS headers when no Origin is sent', async () => {
    const response = await app.request(
      'https://alertlark.test/api/v1/agent/jobs',
      { method: 'GET' },
      makeEnv({ AGENT_READER_ENABLED: 'true', AGENT_READER_BETA_USER_IDS: '*' }),
    );
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });
});
