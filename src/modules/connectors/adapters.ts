import type { ConnectionRow } from './service';
import type { Keyring } from './crypto';

export interface ConnectedSnapshot {
  content: string;
  rawContent: string;
  status?: number;
}

export interface ConnectorAdapter {
  provider: string;
  listResources(connection: ConnectionRow, keyring: Keyring, fetcher: Fetcher): Promise<unknown[]>;
  getSnapshot(
    connection: ConnectionRow,
    config: Record<string, unknown>,
    keyring: Keyring,
    fetcher: Fetcher,
  ): Promise<ConnectedSnapshot>;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

// Fake adapter used for H1 tests and local development. Returns content from
// config.content (string) or a default marker so the checker pipeline can run.
export const fakeAdapter: ConnectorAdapter = {
  provider: 'fake',
  async listResources() {
    return [];
  },
  async getSnapshot(_connection, config) {
    const content = typeof config.content === 'string' ? config.content : 'fake connected content';
    return { content, rawContent: content, status: 200 };
  },
};

const adapters = new Map<string, ConnectorAdapter>([['fake', fakeAdapter]]);

export function registerAdapter(adapter: ConnectorAdapter): void {
  adapters.set(adapter.provider, adapter);
}

export function getAdapter(provider: string): ConnectorAdapter | undefined {
  return adapters.get(provider);
}

export function listAdapters(): ConnectorAdapter[] {
  return [...adapters.values()];
}
