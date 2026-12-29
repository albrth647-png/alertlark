import { readFileSync } from 'node:fs';
import prettier from 'prettier';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

function registeredRoutes(): string[] {
  const routes = new Set<string>();
  for (const route of createApp().routes) {
    if (!route.method || route.method === 'ALL') continue;
    routes.add(`${route.method} ${route.path}`);
  }
  return [...routes].sort();
}

function documentedRoutes(): string[] {
  const doc = readFileSync(new URL('../blueprint/MODULES.md', import.meta.url), 'utf8');
  const start = doc.indexOf('## Contrato de rutas HTTP');
  if (start < 0) throw new Error('Missing "## Contrato de rutas HTTP" section in MODULES.md');
  const nextSection = doc.indexOf('\n## ', start + 1);
  const section = nextSection >= 0 ? doc.slice(start, nextSection) : doc.slice(start);
  const routes = new Set<string>();
  const rowPattern = /^\|\s*(GET|POST|PATCH|PUT|DELETE)\s*\|\s*`([^`]+)`\s*\|/gm;
  let match: RegExpExecArray | null;
  while ((match = rowPattern.exec(section)) !== null) {
    routes.add(`${match[1]} ${match[2]}`);
  }
  return [...routes].sort();
}

describe('ROUTE-01 route and documentation contract', () => {
  it('ROUTE-01 every route registered in src/app.ts matches the blueprint/MODULES.md table', () => {
    const registered = registeredRoutes();
    const documented = documentedRoutes();
    const missingFromDocs = registered.filter((route) => !documented.includes(route));
    const extraInDocs = documented.filter((route) => !registered.includes(route));
    expect(registered.length).toBeGreaterThan(0);
    expect({ missingFromDocs, extraInDocs }).toEqual({ missingFromDocs: [], extraInDocs: [] });
  });
});

describe('C17 SLO documentation contract', () => {
  it('C17-DOC SLO and Cron runbook documents are Prettier-formatted and complete', async () => {
    for (const name of ['slo.md', 'cron-alert-runbook.md']) {
      const file = new URL(`../docs/ops/${name}`, import.meta.url);
      const content = readFileSync(file, 'utf8');
      expect(await prettier.check(content, { filepath: file.pathname }), name).toBe(true);
      expect(content).toContain('/health');
      expect(content).toContain('503');
      expect(content).toContain('cron_heartbeat');
    }
    const slo = readFileSync(new URL('../docs/ops/slo.md', import.meta.url), 'utf8');
    expect(slo).toContain('SLO_CRON_STALE_SECONDS');
    const runbook = readFileSync(
      new URL('../docs/ops/cron-alert-runbook.md', import.meta.url),
      'utf8',
    );
    expect(runbook).toContain('primer tick');
  });
});
