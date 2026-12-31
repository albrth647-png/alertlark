import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Env } from '../src/modules/shared/env';
import {
  connectorsBetaAllowed,
  connectorsEnabled,
  providerEnabled,
  listEnabledProviders,
  findProvider,
  PROVIDERS,
} from '../src/modules/connectors/registry';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return { DB: env.DB, ...overrides } as Env;
}

describe('connectors registry (CONN-REG)', () => {
  it('CONN-REG-01 connectors are disabled by default', () => {
    expect(connectorsEnabled(makeEnv())).toBe(false);
    expect(listEnabledProviders(makeEnv())).toEqual([]);
  });

  it('CONN-REG-02 enables when CONNECTORS_ENABLED=true', () => {
    const e = makeEnv({ CONNECTORS_ENABLED: 'true', CONNECTORS_PROVIDERS: 'notion' });
    expect(connectorsEnabled(e)).toBe(true);
    expect(listEnabledProviders(e).length).toBeGreaterThan(0);
  });

  it('CONN-REG-03 disables a single provider via env', () => {
    const e = makeEnv({ CONNECTORS_ENABLED: 'true' } as Partial<Env>);
    (e as unknown as Record<string, string | undefined>).CONNECTORS_NOTION_ENABLED = 'false';
    expect(providerEnabled(e, 'notion')).toBe(false);
    expect(listEnabledProviders(e).some((p) => p.id === 'notion')).toBe(false);
  });

  it('CONN-REG-04 findProvider returns metadata', () => {
    const p = findProvider('google_workspace');
    expect(p?.displayName).toBe('Google Workspace');
    expect(PROVIDERS.length).toBeGreaterThan(5);
  });

  it('CONN-REG-05 rejects unknown providers', () => {
    expect(findProvider('nope')).toBeUndefined();
  });

  it('AUD-11 CONN-REG-06 reads the beta allowlist from the CONNECTORS_BETA_ALLOWLIST secret', () => {
    const e = makeEnv({
      CONNECTORS_ENABLED: 'true',
      CONNECTORS_BETA_ALLOWLIST: 'usr_secret_1, usr_secret_2',
    });
    expect(connectorsBetaAllowed(e, 'usr_secret_1')).toBe(true);
    expect(connectorsBetaAllowed(e, 'usr_other')).toBe(false);
    const legacy = makeEnv({
      CONNECTORS_ENABLED: 'true',
      CONNECTORS_BETA_USER_IDS: 'usr_legacy',
    });
    expect(connectorsBetaAllowed(legacy, 'usr_legacy')).toBe(true);
  });
});
