export interface PayGateProxyEnv {
  PAYGATE_API_ENDPOINT?: string;
  PAYGATE_CHECKOUT_DOMAIN?: string;
}

export type ProxyFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const ALLOWED_ROUTES: Record<string, ReadonlySet<string>> = {
  '/pay.php': new Set(['GET', 'HEAD']),
  '/process-payment.php': new Set(['GET', 'HEAD']),
};

const STRIPPED_REQUEST_HEADERS = [
  'cookie',
  'authorization',
  'proxy-authorization',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'forwarded',
  'cf-connecting-ip',
  'cf-ipcountry',
];

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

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

function normalizeQueryKey(rawKey: string): string {
  let key: string;
  try {
    key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
  } catch {
    key = rawKey;
  }
  let normalized = '';
  for (const char of key.toLowerCase()) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f || char.trim() === '') continue;
    normalized += char;
  }
  while (/\[[^\]]*\]$/.test(normalized)) {
    normalized = normalized.replace(/\[[^\]]*\]$/, '');
  }
  return normalized;
}

function encodeRawQuery(search: string, enforcedDomain: string | null): string {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  const segments = raw.split('&').filter((segment) => {
    if (!segment) return false;
    const rawKey = segment.split('=')[0] ?? '';
    return normalizeQueryKey(rawKey) !== 'domain';
  });
  if (enforcedDomain !== null) {
    segments.push(`domain=${encodeURIComponent(enforcedDomain)}`);
  }
  return segments.join('&');
}

function stripRequestHeaders(headers: Headers): void {
  const connectionTokens = (headers.get('connection') ?? '')
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  for (const name of [
    ...STRIPPED_REQUEST_HEADERS,
    ...HOP_BY_HOP_HEADERS,
    ...connectionTokens,
    'host',
  ]) {
    headers.delete(name);
  }
}

function stripResponseHeaders(headers: Headers): void {
  const connectionTokens = (headers.get('connection') ?? '')
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  for (const name of [
    ...HOP_BY_HOP_HEADERS,
    ...connectionTokens,
    'set-cookie',
    'access-control-allow-origin',
  ]) {
    headers.delete(name);
  }
}

function errorResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export async function handlePayGateProxy(
  request: Request,
  env: PayGateProxyEnv,
  fetcher: ProxyFetcher = fetch,
): Promise<Response> {
  const incoming = new URL(request.url);
  if (incoming.pathname === '/health') {
    return new Response(JSON.stringify({ ok: true, app: 'alertlark-paygate' }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const target = normalizeEndpoint(env.PAYGATE_API_ENDPOINT);
  if (!target) return errorResponse(503, 'Payment page unavailable');
  const allowedMethods = ALLOWED_ROUTES[incoming.pathname];
  if (!allowedMethods) return errorResponse(404, 'Payment page unavailable');
  const method = request.method.toUpperCase();
  if (!allowedMethods.has(method)) {
    const response = errorResponse(405, 'Method not allowed');
    response.headers.set('allow', [...allowedMethods].join(', '));
    return response;
  }

  const targetBase = target.pathname.replace(/\/+$/, '');
  const forwardedPath = `${targetBase}${incoming.pathname}`;
  const checkoutDomain = resolveCheckoutDomain(env.PAYGATE_CHECKOUT_DOMAIN, incoming.host);
  // The hosted process-payment redirect does not take a domain parameter. Every other
  // hosted page gets our checkout domain appended without re-encoding the caller's query.
  const enforcedDomain = incoming.pathname === '/process-payment.php' ? null : checkoutDomain;
  const forwardedQuery = encodeRawQuery(incoming.search, enforcedDomain);
  const forwardedUrl = `${target.origin}${forwardedPath}${forwardedQuery ? `?${forwardedQuery}` : ''}`;

  const headers = new Headers(request.headers);
  stripRequestHeaders(headers);
  const cf = (request as Request & { cf?: { country?: string } }).cf;
  headers.set('PGTO-IPCountry', cf?.country || 'XX');

  let response: Response;
  try {
    response = await fetcher(forwardedUrl, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });
  } catch {
    return errorResponse(502, 'Payment page unavailable');
  }

  if (response.status >= 400 && response.status < 500) {
    return errorResponse(404, 'Payment page unavailable');
  }
  if (response.status >= 500) {
    return errorResponse(502, 'Payment page unavailable');
  }

  const proxied = new Response(response.body, response);
  stripResponseHeaders(proxied.headers);
  proxied.headers.set('Cache-Control', 'no-store');
  return proxied;
}

export default {
  async fetch(request, env) {
    return handlePayGateProxy(request, env);
  },
} satisfies ExportedHandler<PayGateProxyEnv>;
