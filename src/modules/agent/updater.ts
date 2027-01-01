import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';

// AUD-40 — Tauri updater endpoint.
// The desktop updater polls this URL. Until a signed release manifest is
// configured in AGENT_UPDATER_MANIFEST the endpoint answers 204 (no update),
// which the Tauri updater treats as "up to date" without downloading anything.

const UPDATER_TARGETS = new Set(['windows', 'darwin', 'linux']);
const UPDATER_ARCHS = new Set(['x86_64', 'aarch64', 'i686', 'armv7']);
const VERSION_PATTERN = /^[0-9A-Za-z.+-]{1,40}$/;

export function handleAgentUpdaterManifest(c: Context<AppEnv>): Response {
  c.header('Cache-Control', 'no-store');
  const target = c.req.param('target') ?? '';
  const arch = c.req.param('arch') ?? '';
  const currentVersion = c.req.param('current_version') ?? '';
  if (
    !UPDATER_TARGETS.has(target) ||
    !UPDATER_ARCHS.has(arch) ||
    !VERSION_PATTERN.test(currentVersion)
  ) {
    return c.json({ error: { code: 'not_found', message: 'Resource not found.' } }, 404);
  }
  const manifest = c.env.AGENT_UPDATER_MANIFEST?.trim();
  if (!manifest) return c.body(null, 204);
  try {
    const parsed = JSON.parse(manifest) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return c.body(null, 204);
    }
  } catch {
    return c.body(null, 204);
  }
  return c.body(manifest, 200, { 'content-type': 'application/json; charset=utf-8' });
}
