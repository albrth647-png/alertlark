'use strict';

module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-orphans', severity: 'warn', from: { orphan: true }, to: {} },
  ],
  options: {
    includeOnly: '^src',
    doNotFollow: { path: 'node_modules' },
  },
};
