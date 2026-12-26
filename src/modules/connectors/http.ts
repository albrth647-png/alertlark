import type { Fetcher } from './adapters';

export const CONNECTOR_TIMEOUT_MS = 10_000;
export const CONNECTOR_MAX_BYTES = 200 * 1024;
export const CONNECTOR_MAX_PAGE_SIZE = 100;

export async function fetchLimited(
  fetcher: Fetcher,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONNECTOR_TIMEOUT_MS);
  try {
    return await fetcher(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function readTextLimited(response: Response): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > CONNECTOR_MAX_BYTES) {
      throw new Error('content_too_large');
    }
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > CONNECTOR_MAX_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error('content_too_large');
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export function clampLimit(value: unknown, fallback = CONNECTOR_MAX_PAGE_SIZE): number {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), CONNECTOR_MAX_PAGE_SIZE);
}
