import { DomainError } from '../shared/errors';
import {
  listActivePushSubscriptions,
  sendAgentPushWake,
  type AgentPushSubscription,
  type PushFetcher,
  type VapidConfig,
} from './push';

// E10 — ntfy is opt-in, disabled by default, uses a random high-entropy topic
// and sends a generic notice only (no PII, no secrets, no page content).
// It is not end-to-end encrypted and is only used as an explicit fallback.

export const NTFY_BASE_URL = 'https://ntfy.sh';
export const NTFY_TOPIC_MIN_LENGTH = 16;
export const NTFY_TOPIC_MAX_LENGTH = 64;
export const NTFY_TOPIC_ENTROPY_BYTES = 24;

export interface NtfySettings {
  enabled: boolean;
  topic: string | null;
  consentAt: number | null;
  fallbackToNtfy: boolean;
}

export const DEFAULT_NTFY_SETTINGS: NtfySettings = {
  enabled: false,
  topic: null,
  consentAt: null,
  fallbackToNtfy: false,
};

export const NTFY_NOTICE = {
  title: 'AlertLark approval needed',
  message:
    'A monitor needs your review. Open AlertLark to view details. This ntfy message is not end-to-end encrypted and contains no site data.',
  tags: 'lock',
} as const;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateNtfyTopic(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(NTFY_TOPIC_ENTROPY_BYTES));
  return `alertlark-${toBase64Url(bytes)}`;
}

export function isValidNtfyTopic(topic: string): boolean {
  if (topic.length < NTFY_TOPIC_MIN_LENGTH || topic.length > NTFY_TOPIC_MAX_LENGTH) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(topic)) return false;
  // Topics must not look like an email or contain account identifiers.
  if (topic.includes('@') || topic.includes('.')) return false;
  // Reject low-entropy topics (e.g. all identical characters).
  const distinct = new Set(topic.split(''));
  if (distinct.size < 4) return false;
  return true;
}

export async function getNtfySettings(db: D1Database, userId: string): Promise<NtfySettings> {
  const row = await db
    .prepare(
      `SELECT enabled, topic, consent_at, fallback_to_ntfy
         FROM agent_ntfy_settings
        WHERE user_id = ?`,
    )
    .bind(userId)
    .first<{
      enabled: number;
      topic: string | null;
      consent_at: number | null;
      fallback_to_ntfy: number;
    }>();
  if (!row) return { ...DEFAULT_NTFY_SETTINGS };
  return {
    enabled: row.enabled === 1,
    topic: row.topic,
    consentAt: row.consent_at,
    fallbackToNtfy: row.fallback_to_ntfy === 1,
  };
}

export interface SaveNtfySettingsInput {
  enabled: boolean;
  topic?: string | null;
  consent?: boolean;
  fallbackToNtfy?: boolean;
  now?: number;
}

export async function saveNtfySettings(
  db: D1Database,
  userId: string,
  input: SaveNtfySettingsInput,
): Promise<NtfySettings> {
  const now = input.now ?? Date.now();
  if (!input.enabled) {
    await db
      .prepare(
        `INSERT INTO agent_ntfy_settings (user_id, enabled, topic, consent_at, fallback_to_ntfy, updated_at)
         VALUES (?, 0, NULL, NULL, 0, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           enabled = 0, topic = NULL, consent_at = NULL, fallback_to_ntfy = 0, updated_at = excluded.updated_at`,
      )
      .bind(userId, now)
      .run();
    return { ...DEFAULT_NTFY_SETTINGS };
  }
  if (input.consent !== true) {
    throw new DomainError(
      400,
      'ntfy_consent_required',
      'Explicit consent is required to enable ntfy.',
    );
  }
  const topic = input.topic ? input.topic.trim() : generateNtfyTopic();
  if (!isValidNtfyTopic(topic)) {
    throw new DomainError(
      400,
      'invalid_ntfy_topic',
      'ntfy topic must be 16–64 characters of letters, digits, dash or underscore.',
    );
  }
  const fallbackToNtfy = input.fallbackToNtfy === true ? 1 : 0;
  const existing = await getNtfySettings(db, userId);
  const consentAt = existing.consentAt ?? now;
  await db
    .prepare(
      `INSERT INTO agent_ntfy_settings (user_id, enabled, topic, consent_at, fallback_to_ntfy, updated_at)
       VALUES (?, 1, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         enabled = 1,
         topic = excluded.topic,
         consent_at = COALESCE(agent_ntfy_settings.consent_at, excluded.consent_at),
         fallback_to_ntfy = excluded.fallback_to_ntfy,
         updated_at = excluded.updated_at`,
    )
    .bind(userId, topic, consentAt, fallbackToNtfy, now)
    .run();
  const stored = await getNtfySettings(db, userId);
  return stored;
}

export function canUseNtfyFallback(settings: NtfySettings): boolean {
  return (
    settings.enabled &&
    settings.consentAt !== null &&
    settings.topic !== null &&
    settings.fallbackToNtfy
  );
}

export async function sendNtfyNotice(topic: string, fetcher: PushFetcher = fetch): Promise<number> {
  if (!isValidNtfyTopic(topic)) {
    throw new DomainError(400, 'invalid_ntfy_topic', 'Invalid ntfy topic.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetcher(`${NTFY_BASE_URL}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: {
        Title: NTFY_NOTICE.title,
        Tags: NTFY_NOTICE.tags,
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: NTFY_NOTICE.message,
      signal: controller.signal,
    });
    return response.status;
  } finally {
    clearTimeout(timer);
  }
}

export interface DeliverAgentNotificationInput {
  settings: NtfySettings;
  subscriptions?: AgentPushSubscription[];
  vapidConfig?: VapidConfig | null;
  fetcher?: PushFetcher;
  now?: number;
}

export interface DeliverAgentNotificationResult {
  channel: 'push' | 'ntfy' | 'none';
  delivered: boolean;
}

// Push is attempted first. ntfy is used only when the user explicitly enabled
// it with consent and opted into the fallback; otherwise nothing is sent.
export async function deliverAgentNotification(
  input: DeliverAgentNotificationInput,
  db?: D1Database,
  userId?: string,
): Promise<DeliverAgentNotificationResult> {
  const fetcher = input.fetcher ?? fetch;
  const now = input.now ?? Date.now();
  const subscriptions =
    input.subscriptions ?? (db && userId ? await listActivePushSubscriptions(db, userId) : []);
  if (subscriptions.length > 0 && input.vapidConfig) {
    for (const subscription of subscriptions) {
      try {
        const status = await sendAgentPushWake(subscription, input.vapidConfig, fetcher, now);
        if (status >= 200 && status < 300) {
          return { channel: 'push', delivered: true };
        }
      } catch {
        // Try the next subscription, then the explicit ntfy fallback.
      }
    }
  }
  if (canUseNtfyFallback(input.settings) && input.settings.topic) {
    try {
      const status = await sendNtfyNotice(input.settings.topic, fetcher);
      return { channel: 'ntfy', delivered: status >= 200 && status < 300 };
    } catch {
      return { channel: 'ntfy', delivered: false };
    }
  }
  return { channel: 'none', delivered: false };
}
