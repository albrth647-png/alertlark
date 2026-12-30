export interface WebBotAuthEnv {
  WEB_BOT_AUTH_ENABLED?: string;
  WEB_BOT_AUTH_PRIVATE_KEY?: string;
  WEB_BOT_AUTH_KEY_ID?: string;
  WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS?: string;
  WEB_BOT_AUTH_KEY_ID_PREVIOUS?: string;
}

interface JwkWithKid extends JsonWebKey {
  kid?: string;
  use?: string;
  alg?: string;
  key_ops?: string[];
}

function base64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function webBotAuthEnabled(env: WebBotAuthEnv): boolean {
  const raw = env.WEB_BOT_AUTH_ENABLED;
  if (raw === undefined || raw.trim() === '') return false;
  const normalized = raw.trim().toLowerCase();
  return (
    normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no'
  );
}

export function getKeyId(env: WebBotAuthEnv, current = true): string {
  if (current) return (env.WEB_BOT_AUTH_KEY_ID ?? '').trim();
  return (env.WEB_BOT_AUTH_KEY_ID_PREVIOUS ?? '').trim();
}

export async function importPrivateKey(
  env: WebBotAuthEnv,
  current = true,
): Promise<CryptoKey | null> {
  const raw = current ? env.WEB_BOT_AUTH_PRIVATE_KEY : env.WEB_BOT_AUTH_PRIVATE_KEY_PREVIOUS;
  if (!raw || raw.trim() === '') return null;
  try {
    const bytes = fromBase64(raw.trim());
    return await crypto.subtle.importKey('pkcs8', bytes, { name: 'Ed25519' }, true, ['sign']);
  } catch {
    return null;
  }
}

export async function exportPublicKeyJwk(
  env: WebBotAuthEnv,
  current = true,
): Promise<JwkWithKid | null> {
  const privateKey = await importPrivateKey(env, current);
  if (!privateKey) return null;
  const jwk = (await crypto.subtle.exportKey('jwk', privateKey)) as JwkWithKid;
  delete jwk.d;
  jwk.kid = getKeyId(env, current);
  jwk.use = 'sig';
  jwk.alg = 'EdDSA';
  jwk.key_ops = ['verify'];
  return jwk;
}

export async function getWebBotAuthJwks(env: WebBotAuthEnv): Promise<{ keys: JwkWithKid[] }> {
  const keys: JwkWithKid[] = [];
  const current = await exportPublicKeyJwk(env, true);
  if (current) keys.push(current);
  if (getKeyId(env, false) !== '') {
    const previous = await exportPublicKeyJwk(env, false);
    if (previous) keys.push(previous);
  }
  return { keys };
}

// Compute JWK thumbprint (RFC 7638 / RFC 8037 for Ed25519) for use as kid
export async function computeJwkThumbprint(jwk: JsonWebKey): Promise<string> {
  // Canonical member order for OKP: crv, kty, x
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return base64Url(new Uint8Array(hash));
}

// Helper to generate a new key pair and return base64-encoded private key + kid
export async function generateKeyPair(): Promise<{
  privateKeyBase64: string;
  publicKeyJwk: JwkWithKid;
  kid: string;
}> {
  const keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
  const privateKeyBase64 = base64(pkcs8);
  const jwk = (await crypto.subtle.exportKey('jwk', keyPair.publicKey)) as JwkWithKid;
  jwk.use = 'sig';
  jwk.alg = 'EdDSA';
  jwk.key_ops = ['verify'];
  const kid = await computeJwkThumbprint(jwk);
  jwk.kid = kid;
  return { privateKeyBase64, publicKeyJwk: jwk, kid };
}
