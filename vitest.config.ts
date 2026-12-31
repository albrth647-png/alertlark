import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const migrationsPath = new URL('./migrations', import.meta.url).pathname;

export default defineConfig(async () => {
  const migrations = await readD1Migrations(migrationsPath);

  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations },
        },
      }),
    ],
    test: {
      include: ['test/**/*.test.ts'],
      exclude: [
        'node_modules/**',
        '.claude/**',
        '.agents/**',
        'skills/**',
        'blueprint/**',
        'test/a11y/**',
        'test/route-contract.test.ts',
        'test/audit-local.test.ts',
        'test/backup-scripts.test.ts',
        'test/config-hygiene.test.ts',
      ],
      setupFiles: ['./test/apply-migrations.ts'],
      // Integration tests issue many sequential D1 requests; under parallel Workers load a
      // single test can exceed Vitest's 5 s default without being hung or slow in isolation.
      testTimeout: 30_000,
      hookTimeout: 30_000,
      coverage: {
        provider: 'istanbul' as const,
      },
    },
  };
});
