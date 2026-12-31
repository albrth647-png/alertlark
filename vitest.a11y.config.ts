import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Node-side checks: axe accessibility audits and the route/documentation contract.
    include: [
      'test/a11y/**/*.test.ts',
      'test/route-contract.test.ts',
      'test/audit-local.test.ts',
      'test/backup-scripts.test.ts',
      'test/config-hygiene.test.ts',
    ],
  },
});
