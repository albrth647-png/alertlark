import { describe, expect, it } from 'vitest';
import { handlePayGateProxy } from '../paygate-worker/index';

const env = {
  PAYGATE_API_ENDPOINT: 'https://api-example.paygate.to',
  PAYGATE_CHECKOUT_DOMAIN: 'checkout.alertlark.test',
};

describe('PAYGATE-PROXY-01 hosted checkout proxy', () => {
  it('PAYGATE-PROXY-01 forwards requests to the dedicated endpoint with enforced domain and country header', async () => {
    let captured: { url: string; init?: RequestInit } | null = null;
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      captured = { url: String(input), init };
      return new Response('<html>hosted</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };
    const request = new Request(
      'https://checkout.alertlark.test/pay.php?address=enc&amount=19.00&domain=evil.example&email=a%40b.test',
      { headers: { accept: 'text/html' } },
    );
    Object.defineProperty(request, 'cf', { value: { country: 'ES' } });
    const response = await handlePayGateProxy(request, env, fetcher);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(captured).not.toBeNull();
    const forwarded = new URL(captured!.url);
    expect(forwarded.origin).toBe('https://api-example.paygate.to');
    expect(forwarded.pathname).toBe('/pay.php');
    expect(forwarded.searchParams.get('address')).toBe('enc');
    expect(forwarded.searchParams.get('amount')).toBe('19.00');
    expect(forwarded.searchParams.get('email')).toBe('a@b.test');
    expect(forwarded.searchParams.get('domain')).toBe('checkout.alertlark.test');
    const forwardedHeaders = new Headers(captured!.init?.headers);
    expect(forwardedHeaders.get('PGTO-IPCountry')).toBe('ES');
    expect(captured!.init?.redirect).toBe('manual');
  });

  it('PAYGATE-PROXY-01 preserves redirects, hides upstream errors and fails closed when unconfigured', async () => {
    const redirectFetcher = async (): Promise<Response> =>
      new Response(null, { status: 302, headers: { location: 'https://provider.example/pay' } });
    const redirect = await handlePayGateProxy(
      new Request('https://checkout.alertlark.test/process-payment.php?address=enc'),
      env,
      redirectFetcher,
    );
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get('location')).toBe('https://provider.example/pay');

    const upstreamError = await handlePayGateProxy(
      new Request('https://checkout.alertlark.test/pay.php?address=enc'),
      env,
      async () => new Response('sensitive upstream error', { status: 500 }),
    );
    expect(upstreamError.status).toBe(502);
    expect(await upstreamError.text()).not.toContain('sensitive');

    const notFound = await handlePayGateProxy(
      new Request('https://checkout.alertlark.test/pay.php?address=enc'),
      env,
      async () => new Response('missing', { status: 404 }),
    );
    expect(notFound.status).toBe(404);

    const unconfigured = await handlePayGateProxy(
      new Request('https://checkout.alertlark.test/pay.php?address=enc'),
      {},
      async () => new Response('should not run', { status: 200 }),
    );
    expect(unconfigured.status).toBe(503);

    const networkError = await handlePayGateProxy(
      new Request('https://checkout.alertlark.test/pay.php?address=enc'),
      env,
      async () => {
        throw new Error('network down');
      },
    );
    expect(networkError.status).toBe(502);
  });
});
