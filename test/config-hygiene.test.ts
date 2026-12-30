import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('AUD-11 connector beta allowlist configuration', () => {
  it('AUD-11 wrangler.toml does not publish the connector beta allowlist', () => {
    const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    expect(toml).not.toMatch(/^\s*CONNECTORS_BETA_(USER_IDS|ALLOWLIST)\s*=/m);
    expect(toml).not.toContain('usr_0669e96f-2e81-4bab-a8cf-b94a601fd089');
  });

  it('AUD-11 connector beta allowlist reads the secret env name', () => {
    const registry = readFileSync(
      new URL('../src/modules/connectors/registry.ts', import.meta.url),
      'utf8',
    );
    expect(registry).toContain('env.CONNECTORS_BETA_ALLOWLIST');
  });
});
