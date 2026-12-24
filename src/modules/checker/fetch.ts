import { validatePublicUrl } from '../shared/url';

export interface FetchedPage {
  status: number;
  content: string;
  rawContent: string;
  selectorFound: boolean;
}

export type FetchOutcome =
  | { ok: true; page: FetchedPage }
  | { ok: false; kind: 'network' | 'http' | 'structural'; reason: string; status?: number };

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

const EXCLUDED_TAGS = ['script', 'style', 'noscript', 'template'];
export const MAX_EXTRACTION_BYTES = 200 * 1024;
export const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;

async function readCappedText(response: Response, maxBytes: number): Promise<string> {
  const body = response.body;
  if (!body) {
    const text = await response.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    const remaining = maxBytes - total;
    if (remaining <= 0) {
      await reader.cancel();
      break;
    }
    if (value.byteLength > remaining) {
      chunks.push(value.slice(0, remaining));
      total += remaining;
      await reader.cancel();
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

async function extractText(html: string, selector: string | null): Promise<FetchOutcome> {
  let selectorFound = true;
  let collected = '';

  const rewriter = new HTMLRewriter();
  // Track when the parser is inside non-content elements so their text is skipped.
  let excludedDepth = 0;
  for (const tag of EXCLUDED_TAGS) {
    rewriter.on(tag, {
      element(element) {
        excludedDepth += 1;
        element.onEndTag(() => {
          excludedDepth = Math.max(0, excludedDepth - 1);
        });
      },
    });
  }

  if (selector && selector.trim().length > 0) {
    let found = false;
    rewriter.on(selector, {
      element() {
        found = true;
      },
      text(chunk) {
        if (excludedDepth === 0) collected += chunk.text;
      },
    });
    const rewritten = rewriter.transform(new Response(html));
    await rewritten.text();
    selectorFound = found;
    if (!found) {
      return { ok: false, kind: 'structural', reason: 'selector_not_found' };
    }
  } else {
    rewriter.on('body', {
      text(chunk) {
        if (excludedDepth === 0) collected += chunk.text;
      },
    });
    const rewritten = rewriter.transform(new Response(html));
    await rewritten.text();
  }

  const normalized = collected.replace(/\s+/g, ' ').trim();
  if (normalized.length === 0) {
    return { ok: false, kind: 'structural', reason: 'content_empty' };
  }
  return {
    ok: true,
    page: {
      status: 200,
      content: normalized,
      rawContent: normalized,
      selectorFound,
    },
  };
}

export async function fetchPage(
  url: string,
  selector: string | null,
  baselineRawLength: number,
  fetcher: Fetcher = fetch,
): Promise<FetchOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const deadline = Date.now() + FETCH_TIMEOUT_MS;

  try {
    let currentUrl = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const validation = validatePublicUrl(currentUrl);
      if (!validation.ok) {
        return {
          ok: false,
          kind: 'structural',
          reason: hop === 0 ? 'invalid_url' : 'redirect_blocked',
        };
      }

      let response: Response;
      try {
        response = await fetcher(validation.url.toString(), {
          redirect: 'manual',
          signal: controller.signal,
        });
      } catch (error) {
        const aborted =
          (error instanceof Error && error.name === 'AbortError') || Date.now() >= deadline;
        return { ok: false, kind: 'network', reason: aborted ? 'timeout' : 'network_error' };
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { ok: false, kind: 'http', reason: 'http_error', status: response.status };
        }
        if (hop === MAX_REDIRECTS) {
          return { ok: false, kind: 'network', reason: 'too_many_redirects' };
        }
        let next: URL;
        try {
          next = new URL(location, validation.url.toString());
        } catch {
          return { ok: false, kind: 'structural', reason: 'redirect_blocked' };
        }
        const nextValidation = validatePublicUrl(next.toString());
        if (!nextValidation.ok) {
          return { ok: false, kind: 'structural', reason: 'redirect_blocked' };
        }
        currentUrl = nextValidation.url.toString();
        continue;
      }

      if (!response.ok) {
        return { ok: false, kind: 'http', reason: 'http_error', status: response.status };
      }

      const html = await readCappedText(response, MAX_EXTRACTION_BYTES);
      const extracted = await extractText(html, selector);
      if (!extracted.ok) {
        // extractText returns page status 200 only; propagate status on success below.
        return extracted;
      }
      const normalized = extracted.page.content;
      const status = response.status;
      if (baselineRawLength >= 200 && normalized.length < baselineRawLength * 0.5) {
        return { ok: false, kind: 'structural', reason: 'content_shrunk' };
      }
      return {
        ok: true,
        page: {
          status,
          content: normalized,
          rawContent: normalized,
          selectorFound: extracted.page.selectorFound,
        },
      };
    }
    return { ok: false, kind: 'network', reason: 'too_many_redirects' };
  } finally {
    clearTimeout(timer);
  }
}
