export interface PayGateProxyEnv {
  PAYGATE_API_ENDPOINT?: string;
  PAYGATE_CHECKOUT_DOMAIN?: string;
}

export type ProxyFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function normalizeEndpoint(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url;
  } catch {
    return null;
  }
  return null;
}

function resolveCheckoutDomain(value: string | undefined, fallbackHost: string): string {
  const raw = (value ?? '').trim();
  if (!raw) return fallbackHost;
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    return url.host || fallbackHost;
  } catch {
    return fallbackHost;
  }
}

function encodeRawQuery(search: string, enforcedDomain: string | null): string {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  const segments = raw.split('&').filter((segment) => {
    if (!segment) return false;
    const rawKey = segment.split('=')[0] ?? '';
    let key: string;
    try {
      key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
    } catch {
      key = rawKey;
    }
    return key.toLowerCase() !== 'domain';
  });
  if (enforcedDomain !== null) {
    segments.push(`domain=${encodeURIComponent(enforcedDomain)}`);
  }
  return segments.join('&');
}

function errorResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
  });
}

export async function handlePayGateProxy(
  request: Request,
  env: PayGateProxyEnv,
  fetcher: ProxyFetcher = fetch,
): Promise<Response> {
  const target = normalizeEndpoint(env.PAYGATE_API_ENDPOINT);
  if (!target) return errorResponse(503, 'Payment page unavailable');

  const incoming = new URL(request.url);
  const targetBase = target.pathname.replace(/\/+$/, '');
  const forwardedPath = `${targetBase}${incoming.pathname}`;
  const checkoutDomain = resolveCheckoutDomain(env.PAYGATE_CHECKOUT_DOMAIN, incoming.host);
  // The hosted process-payment redirect does not take a domain parameter. Every other
  // hosted page gets our checkout domain appended without re-encoding the caller's query.
  const enforcedDomain = incoming.pathname === '/process-payment.php' ? null : checkoutDomain;
  const forwardedQuery = encodeRawQuery(incoming.search, enforcedDomain);
  const forwardedUrl = `${target.origin}${forwardedPath}${forwardedQuery ? `?${forwardedQuery}` : ''}`;

  const headers = new Headers(request.headers);
  headers.delete('host');
  const cf = (request as Request & { cf?: { country?: string } }).cf;
  headers.set('PGTO-IPCountry', cf?.country || 'XX');

  let response: Response;
  try {
    response = await fetcher(forwardedUrl, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });
  } catch {
    return errorResponse(502, 'Payment page unavailable');
  }

  if (response.status >= 300 && response.status < 400) {
    return response;
  }
  if (response.status >= 400) {
    return errorResponse(response.status >= 500 ? 502 : 404, 'Payment page unavailable');
  }

  const proxied = new Response(response.body, response);
  proxied.headers.set('Cache-Control', 'no-store');
  proxied.headers.set('Access-Control-Allow-Origin', '*');
  return proxied;
}

export default {
  async fetch(request, env) {
    return handlePayGateProxy(request, env);
  },
} satisfies ExportedHandler<PayGateProxyEnv>;
