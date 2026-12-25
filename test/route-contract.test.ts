import { readFileSync } from 'node:fs';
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
