import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/modules/shared/env';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: env.DB,
    APP_URL: 'https://alertlark.test',
    BETA_MODE: 'false',
    ...overrides,
  };
}

const app = createApp();
const updaterUrl = 'https://alertlark.test/agent-updater/windows/x86_64/0.1.0';

describe('AUD-40 agent updater manifest endpoint', () => {
  it('answers 204 (no update) when no manifest is configured', async () => {
    const response = await app.request(updaterUrl, {}, makeEnv());
    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('');
  });

  it('serves the configured manifest JSON', async () => {
    const manifest = JSON.stringify({
      version: '0.2.0',
      notes: 'Agent update',
      pub_date: '2027-01-01T00:00:00Z',
      platforms: {
        'windows-x86_64': { signature: 'sig', url: 'https://alertlark.test/releases/agent.exe' },
      },
    });
    const response = await app.request(
      updaterUrl,
      {},
      makeEnv({ AGENT_UPDATER_MANIFEST: manifest }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toMatchObject({ version: '0.2.0' });
  });

  it('ignores an invalid or non-object manifest safely', async () => {
    for (const value of ['not-json', '[]', '"text"']) {
      const response = await app.request(
        updaterUrl,
        {},
        makeEnv({ AGENT_UPDATER_MANIFEST: value }),
      );
      expect(response.status).toBe(204);
    }
  });

  it('rejects unknown targets, architectures and invalid versions with 404', async () => {
    for (const url of [
      'https://alertlark.test/agent-updater/plan9/x86_64/0.1.0',
      'https://alertlark.test/agent-updater/windows/sparc/0.1.0',
      'https://alertlark.test/agent-updater/windows/x86_64/bad_version!',
    ]) {
      const response = await app.request(url, {}, makeEnv());
      expect(response.status).toBe(404);
    }
  });
});
