import type { Env } from '../shared/env';
import { DomainError } from '../shared/errors';
import type { Fetcher } from '../checker/fetch';

export const PAYGATE_TIMEOUT_MS = 10_000;
const EVM_ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const SAFE_ADDRESS_IN_PATTERN = /^[A-Za-z0-9%._~+/=-]+$/;
const KEY_ID_PATTERN = /^[A-Za-z0-9._-]{1,32}$/;
const RESERVED_KEY_IDS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
]);

function isValidKeyId(value: string): boolean {
  return KEY_ID_PATTERN.test(value) && !RESERVED_KEY_IDS.has(value);
}

export interface PayGateConfig {
  apiEndpoint: string;
  checkoutDomain: string;
  walletAddress: string;
  publicKeyPem: string;
  publicKeyId: string;
  /** Key id -> public key PEM accepted for signed callbacks. Includes the current key and optional previous key. */
  publicKeys: Record<string, string>;
}

export interface PayGateCheckoutRequest {
  orderId: string;
  amountCents: number;
  email: string;
  callbackUrl: string;
}

export interface PayGateCheckout {
  checkoutUrl: string;
  providerOrderId: string | null;
  ipnToken: string | null;
}

export interface PayGatePaymentStatus {
  paid: boolean;
  valueCoin: string | null;
  coin: string | null;
  txidOut: string | null;
}

function normalizeBaseUrl(value: string, label: string): string {
  let url: URL;
  try {
    url = new URL(value.includes('://') ? value : `https://${value}`);
  } catch {
    throw new DomainError(503, 'payments_unconfigured', `${label} is not a valid URL.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new DomainError(503, 'payments_unconfigured', `${label} must use http or https.`);
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

export function parsePayGatePublicKey(value: string | undefined): string {
  let normalized = (value ?? '').trim();
  if (
    (normalized.startsWith('"') && normalized.endsWith('"')) ||
    (normalized.startsWith("'") && normalized.endsWith("'"))
  ) {
    normalized = normalized.slice(1, -1);
  }
  return normalized.replace(/\\n/g, '\n').trim();
}

export function getPayGateConfig(
  env: Pick<
    Env,
    | 'PAYGATE_API_ENDPOINT'
    | 'PAYGATE_API_BASE'
    | 'PAYGATE_CHECKOUT_DOMAIN'
    | 'PAYGATE_WALLET_ADDRESS'
    | 'PAYGATE_WALLET'
    | 'PAYGATE_PUBLIC_KEY'
    | 'PAYGATE_PUBLIC_KEY_ID'
    | 'PAYGATE_PUBLIC_KEY_PREVIOUS'
    | 'PAYGATE_PUBLIC_KEY_ID_PREVIOUS'
  >,
): PayGateConfig | null {
  const apiEndpointRaw = env.PAYGATE_API_ENDPOINT ?? env.PAYGATE_API_BASE ?? '';
  const checkoutDomainRaw = env.PAYGATE_CHECKOUT_DOMAIN ?? '';
  const walletAddress = (env.PAYGATE_WALLET_ADDRESS ?? env.PAYGATE_WALLET ?? '').trim();
  const publicKeyPem = parsePayGatePublicKey(env.PAYGATE_PUBLIC_KEY);
  const publicKeyId = (env.PAYGATE_PUBLIC_KEY_ID ?? 'v1').trim();
  if (!apiEndpointRaw || !checkoutDomainRaw || !walletAddress || !publicKeyPem) return null;
  if (!EVM_ADDRESS_PATTERN.test(walletAddress)) return null;
  if (!isValidKeyId(publicKeyId)) return null;
  if (!isValidPublicKey(publicKeyPem)) return null;

  const publicKeys: Record<string, string> = Object.create(null) as Record<string, string>;
  publicKeys[publicKeyId] = publicKeyPem;
  const previousKeyPem = parsePayGatePublicKey(env.PAYGATE_PUBLIC_KEY_PREVIOUS);
  const previousKeyId = (env.PAYGATE_PUBLIC_KEY_ID_PREVIOUS ?? '').trim();
  if (previousKeyPem.length > 0 || previousKeyId.length > 0) {
    if (!previousKeyPem || !previousKeyId) return null;
    if (!isValidKeyId(previousKeyId)) return null;
    if (previousKeyId === publicKeyId) return null;
    if (!isValidPublicKey(previousKeyPem)) return null;
    publicKeys[previousKeyId] = previousKeyPem;
  }

  try {
    return {
      apiEndpoint: normalizeBaseUrl(apiEndpointRaw, 'PayGate API endpoint'),
      checkoutDomain: normalizeBaseUrl(checkoutDomainRaw, 'PayGate checkout domain'),
      walletAddress,
      publicKeyPem,
      publicKeyId,
      publicKeys,
    };
  } catch {
    return null;
  }
}

function decodeBase64(value: string): Uint8Array | null {
  try {
    const binary = atob(value.replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}

function pemToDer(pem: string): Uint8Array | null {
  const body = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  if (body.length === 0) return null;
  return decodeBase64(body);
}

function isValidPublicKey(pem: string): boolean {
  return pemToDer(pem) !== null;
}

export async function verifyPayGateSignatureWithKeyring(
  publicKeys: Record<string, string>,
  signedUrl: string,
  signatureBase64: string,
  keyId: string | undefined,
): Promise<boolean> {
  const normalizedId = (keyId ?? '').trim();
  if (!normalizedId || !isValidKeyId(normalizedId)) return false;
  if (!Object.prototype.hasOwnProperty.call(publicKeys, normalizedId)) return false;
  const pem = publicKeys[normalizedId];
  if (typeof pem !== 'string' || pem.length === 0) return false;
  return verifyPayGateSignature(pem, signedUrl, signatureBase64, normalizedId, normalizedId);
}

export async function verifyPayGateSignature(
  publicKeyPem: string,
  signedUrl: string,
  signatureBase64: string,
  keyId: string | undefined,
  expectedKeyId = 'v1',
): Promise<boolean> {
  if (!keyId || keyId.trim() !== expectedKeyId) return false;
  if (!signatureBase64 || signatureBase64.length > 4096) return false;
  const der = pemToDer(publicKeyPem);
  const signature = decodeBase64(signatureBase64);
  if (!der || !signature) return false;
  try {
    const key = await crypto.subtle.importKey(
      'spki',
      der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength) as ArrayBuffer,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    return await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      signature.buffer.slice(
        signature.byteOffset,
        signature.byteOffset + signature.byteLength,
      ) as ArrayBuffer,
      new TextEncoder().encode(signedUrl),
    );
  } catch {
    return false;
  }
}

export async function createPayGateCheckout(
  config: PayGateConfig,
  request: PayGateCheckoutRequest,
  fetcher: Fetcher = fetch,
): Promise<PayGateCheckout> {
  if (!Number.isInteger(request.amountCents) || request.amountCents <= 0) {
    throw new DomainError(400, 'invalid_amount', 'The order amount is not valid.');
  }
  const email = request.email.trim();
  if (email.length === 0) {
    throw new DomainError(
      422,
      'email_required',
      'A verified email is required before creating a payment order.',
    );
  }

  const walletUrl = new URL(`${config.apiEndpoint}/control/wallet.php`);
  walletUrl.searchParams.set('address', config.walletAddress);
  walletUrl.searchParams.set('callback', request.callbackUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAYGATE_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetcher(walletUrl.toString(), {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
  } catch {
    throw new DomainError(
      502,
      'paygate_unavailable',
      'Could not reach the payment provider. Please try again.',
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new DomainError(
      502,
      'paygate_error',
      'The payment provider could not create a checkout link. Please try again.',
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new DomainError(
      502,
      'paygate_error',
      'The payment provider returned an invalid response.',
    );
  }
  const data =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  const addressIn = typeof data.address_in === 'string' ? data.address_in.trim() : '';
  if (
    addressIn.length === 0 ||
    addressIn.length > 4096 ||
    !SAFE_ADDRESS_IN_PATTERN.test(addressIn)
  ) {
    throw new DomainError(
      502,
      'paygate_error',
      'The payment provider returned an invalid checkout address.',
    );
  }
  const polygonAddressIn =
    typeof data.polygon_address_in === 'string' ? data.polygon_address_in.trim() : '';
  if (!EVM_ADDRESS_PATTERN.test(polygonAddressIn)) {
    throw new DomainError(
      502,
      'paygate_error',
      'The payment provider returned an invalid receiving address.',
    );
  }
  const providerOrderId = polygonAddressIn;

  const ipnTokenRaw = typeof data.ipn_token === 'string' ? data.ipn_token.trim() : '';
  const ipnToken =
    ipnTokenRaw.length > 0 &&
    ipnTokenRaw.length <= 2048 &&
    /^[A-Za-z0-9%._~+/=-]+$/.test(ipnTokenRaw)
      ? ipnTokenRaw
      : null;

  const checkoutHost = new URL(config.checkoutDomain).host;
  const amount = (request.amountCents / 100).toFixed(2);
  const checkoutUrl =
    `${config.checkoutDomain}/pay.php?address=${addressIn}` +
    `&amount=${amount}` +
    `&email=${encodeURIComponent(email)}` +
    `&currency=USD` +
    `&domain=${encodeURIComponent(checkoutHost)}`;

  return { checkoutUrl, providerOrderId, ipnToken };
}

export async function checkPayGatePaymentStatus(
  config: PayGateConfig,
  ipnToken: string,
  fetcher: Fetcher = fetch,
): Promise<PayGatePaymentStatus | null> {
  const token = (ipnToken ?? '').trim();
  if (token.length === 0 || token.length > 2048) return null;
  const statusUrl = new URL(`${config.apiEndpoint}/control/payment-status.php`);
  statusUrl.searchParams.set('ipn_token', token);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAYGATE_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetcher(statusUrl.toString(), {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) return null;
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const data = payload as Record<string, unknown>;
  const status = typeof data.status === 'string' ? data.status.trim().toLowerCase() : '';
  return {
    paid: status === 'paid',
    valueCoin: typeof data.value_coin === 'string' ? data.value_coin.trim() : null,
    coin: typeof data.coin === 'string' ? data.coin.trim() : null,
    txidOut: typeof data.txid_out === 'string' ? data.txid_out.trim() : null,
  };
}
