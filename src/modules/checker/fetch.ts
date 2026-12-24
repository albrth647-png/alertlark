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

export async function fetchPage(
  url: string,
  selector: string | null,
  baselineRawLength: number,
  fetcher: Fetcher = fetch,
): Promise<FetchOutcome> {
  let response: Response;
  try {
    response = await fetcher(url);
  } catch {
    return { ok: false, kind: 'network', reason: 'network_error' };
  }

  if (!response.ok) {
    return { ok: false, kind: 'http', reason: 'http_error', status: response.status };
  }

  const html = await response.text();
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
  if (baselineRawLength >= 200 && normalized.length < baselineRawLength * 0.5) {
    return { ok: false, kind: 'structural', reason: 'content_shrunk' };
  }

  return {
    ok: true,
    page: {
      status: response.status,
      content: normalized,
      rawContent: normalized,
      selectorFound,
    },
  };
}
