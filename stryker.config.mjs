export default {
  packageManager: 'npm',
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.ts' },
  reporters: ['clear-text', 'html'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  mutate: ['src/modules/shared/validation.ts'],
  concurrency: 1,
  ignoreStatic: true,
  coverageAnalysis: 'perTest',
  ignorePatterns: ['.claude/**', '.agents/**', '.stryker-tmp/**', 'reports/**'],
  thresholds: { high: 80, low: 60, break: 0 },
};
