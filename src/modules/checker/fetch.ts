import { validatePublicUrl } from '../shared/url';
import {
  MAX_RADAR_OUTPUT_LENGTH,
  looksLikeRadarXml,
  parseRadarDocument,
  parseSitemapOrFeed,
  type RadarMode,
  type RadarParseError,
} from './radar';

export { parseSitemapOrFeed } from './radar';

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
const BLOCK_TAGS = [
  'address',
  'article',
  'aside',
  'blockquote',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
];
export const MAX_EXTRACTION_BYTES = 200 * 1024;
export const MAX_RESPONSE_BYTES = 1024 * 1024;
export const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

async function readCappedText(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  const body = response.body;
  if (!body) {
    const text = await response.text();
    return text.length > maxBytes
      ? { text: text.slice(0, maxBytes), truncated: true }
      : { text, truncated: false };
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    const remaining = maxBytes - total;
    if (remaining <= 0) {
      truncated = true;
      await reader.cancel();
      break;
    }
    if (value.byteLength > remaining) {
      chunks.push(value.slice(0, remaining));
      total += remaining;
      truncated = true;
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
  return { text: new TextDecoder().decode(combined), truncated };
}

function radarFailureReason(error: RadarParseError): string {
  if (error === 'too_large') return 'response_too_large';
  if (error === 'too_many_entries') return 'radar_too_many_entries';
  if (error === 'no_entries') return 'radar_empty';
  return 'radar_invalid_document';
}

async function extractText(html: string, selector: string | null): Promise<FetchOutcome> {
  let selectorFound = true;
  let collected = '';
  // Track when the parser is inside non-content elements so their text is skipped.
  let excludedDepth = 0;
  let selectorDepth = selector ? 0 : 1;

  const collecting = () => (selector ? selectorDepth > 0 : true);
  const appendText = (text: string) => {
    if (excludedDepth === 0 && collecting()) {
      collected += text.replace(/[ \t\r\n\f]+/g, ' ');
    }
  };
  const appendBoundary = () => {
    if (excludedDepth === 0 && collecting()) {
      collected += '\n';
    }
  };

  const rewriter = new HTMLRewriter();
  // Excluded tags (script, style, ...) are stripped only for full-page extraction.
  // A CSS selector that explicitly targets one of them (e.g. JSON-LD script) must
  // still be able to read its text content.
  if (!selector || selector.trim().length === 0) {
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
  }

  // Preserve block boundaries as lines so Noise Guard rules operate on readable lines.
  for (const tag of BLOCK_TAGS) {
    rewriter.on(tag, {
      element(element) {
        element.onEndTag(() => {
          appendBoundary();
        });
      },
    });
  }
  for (const tag of ['br', 'hr']) {
    rewriter.on(tag, {
      element() {
        appendBoundary();
      },
    });
  }

  if (selector && selector.trim().length > 0) {
    let found = false;
    rewriter.on(selector, {
      element(element) {
        found = true;
        selectorDepth += 1;
        element.onEndTag(() => {
          selectorDepth = Math.max(0, selectorDepth - 1);
        });
      },
      text(chunk) {
        appendText(chunk.text);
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
        appendText(chunk.text);
      },
    });
    const rewritten = rewriter.transform(new Response(html));
    await rewritten.text();
  }

  const lines = collected
    .split(/\r?\n/)
    .map((line) => line.replace(/ +/g, ' ').trim())
    .filter((line) => line.length > 0);
  const normalized = lines.join('\n');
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
  radarMode: RadarMode | null = null,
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

      const { text, truncated } = await readCappedText(response, MAX_RESPONSE_BYTES);
      let extractedPage: { content: string; rawContent: string; selectorFound: boolean };
      if (radarMode) {
        if (truncated) {
          return { ok: false, kind: 'structural', reason: 'response_too_large' };
        }
        const parsedRadar = parseRadarDocument(text, radarMode);
        if (!parsedRadar.ok) {
          return { ok: false, kind: 'structural', reason: radarFailureReason(parsedRadar.reason) };
        }
        const radarText = parsedRadar.entries.join('\n');
        if (radarText.length > Math.min(MAX_RADAR_OUTPUT_LENGTH, MAX_EXTRACTION_BYTES)) {
          return { ok: false, kind: 'structural', reason: 'radar_output_too_large' };
        }
        extractedPage = {
          content: radarText,
          rawContent: radarText,
          selectorFound: true,
        };
      } else {
        let sitemapLines: string[] | null = null;
        if (!truncated && looksLikeRadarXml(text)) {
          sitemapLines = parseSitemapOrFeed(text);
        }
        if (sitemapLines) {
          const radarText = sitemapLines.join('\n');
          if (radarText.length > Math.min(MAX_RADAR_OUTPUT_LENGTH, MAX_EXTRACTION_BYTES)) {
            return { ok: false, kind: 'structural', reason: 'radar_output_too_large' };
          }
          extractedPage = {
            content: radarText,
            rawContent: radarText,
            selectorFound: true,
          };
        } else {
          const extracted = await extractText(text, selector);
          if (extracted.ok) {
            extractedPage = extracted.page;
          } else if (
            extracted.reason === 'content_empty' &&
            (!selector || selector.trim().length === 0)
          ) {
            // Non-HTML/plain-text documents (robots.txt, security.txt, llms.txt) do not
            // contain a <body>; fall back to the raw text so they can still be monitored.
            const normalized = text
              .split(/\r?\n/)
              .map((line) => line.replace(/ +/g, ' ').trim())
              .filter((line) => line.length > 0)
              .join('\n');
            if (normalized.length === 0) {
              return { ok: false, kind: 'structural', reason: 'content_empty' };
            }
            extractedPage = {
              content: normalized,
              rawContent: normalized,
              selectorFound: true,
            };
          } else {
            // extractText returns page status 200 only; propagate status on success below.
            return extracted;
          }
        }
      }
      const normalized = extractedPage.content.slice(0, MAX_EXTRACTION_BYTES).trim();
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
          selectorFound: extractedPage.selectorFound,
        },
      };
    }
    return { ok: false, kind: 'network', reason: 'too_many_redirects' };
  } finally {
    clearTimeout(timer);
  }
}
