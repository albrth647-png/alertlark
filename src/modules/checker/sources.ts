import { getAdapter } from '../connectors/adapters';
import { getConnection, ensureFreshAccessToken } from '../connectors/service';
import { connectorsEnabled } from '../connectors/registry';
import type { Keyring } from '../connectors/crypto';
import type { Env } from '../shared/env';
import type { FetchOutcome, FetchedPage, Fetcher } from './fetch';

export interface ConnectedSourceConfig {
  connectionId: string;
  [key: string]: unknown;
}

export function parseSourceConfig(raw: string | null): ConnectedSourceConfig | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ConnectedSourceConfig;
    if (!parsed || typeof parsed.connectionId !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

import { updateConnectionStatus } from '../connectors/service';

export async function fetchConnectedSnapshot(
  db: D1Database,
  userId: string,
  monitor: { id: string; connection_id: string | null; source_config: string | null },
  baselineRawLength: number,
  keyring: Keyring,
  fetcher: Fetcher = fetch,
  connectorsEnabledFlag = true,
  env?: Env,
): Promise<FetchOutcome> {
  if (!connectorsEnabledFlag) {
    return { ok: false, kind: 'structural', reason: 'connectors_disabled' };
  }
  if (env && !connectorsEnabled(env)) {
    return { ok: false, kind: 'structural', reason: 'connectors_disabled' };
  }
  const config = parseSourceConfig(monitor.source_config);
  if (!config || !monitor.connection_id) {
    return { ok: false, kind: 'structural', reason: 'invalid_source_config' };
  }

  let connection = await getConnection(db, userId, monitor.connection_id);
  if (!connection) {
    return { ok: false, kind: 'structural', reason: 'connection_not_found' };
  }
  if (env) {
    connection = await ensureFreshAccessToken(db, userId, connection, keyring, fetcher, env);
  }
  if (connection.status !== 'active') {
    return { ok: false, kind: 'structural', reason: `connection_${connection.status}` };
  }

  const adapter = getAdapter(connection.provider);
  if (!adapter) {
    return { ok: false, kind: 'structural', reason: 'provider_not_supported' };
  }

  let snapshot;
  try {
    snapshot = await adapter.getSnapshot(connection, config, keyring, fetcher);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'provider_error';
    const authFailure = /unauthoriz|401|missing_access_token|missing_token|forbidden/i.test(
      message,
    );
    if (authFailure && connection) {
      await updateConnectionStatus(
        db,
        userId,
        connection.id,
        'needs_reauth',
        'connection_needs_reauth',
      ).catch(() => {});
    }
    return {
      ok: false,
      kind: authFailure ? 'structural' : 'network',
      reason: authFailure ? 'connection_needs_reauth' : message,
    };
  }

  const content = snapshot.content.slice(0, 200 * 1024).trim();
  if (content.length === 0) {
    return { ok: false, kind: 'structural', reason: 'content_empty' };
  }
  if (baselineRawLength >= 200 && content.length < baselineRawLength * 0.5) {
    return { ok: false, kind: 'structural', reason: 'content_shrunk' };
  }

  const page: FetchedPage = {
    status: snapshot.status ?? 200,
    content,
    rawContent: snapshot.rawContent ?? content,
    selectorFound: true,
  };
  return { ok: true, page };
}
