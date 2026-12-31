import type { WebBotAuthEnv } from './service';
import { getKeyId, importPrivateKey } from './service';

export interface SignedHeaders {
  Signature: string;
  'Signature-Input': string;
  'Signature-Agent': string;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Sign an outgoing request per RFC 9421 + Web Bot Auth draft.
 *
 * Covers components: @authority and signature-agent.
 * Returns the three headers needed: Signature, Signature-Input, Signature-Agent.
 */
export async function signRequest(
  env: WebBotAuthEnv,
  targetUrl: string,
  signatureAgentUrl: string,
  now = Date.now(),
): Promise<SignedHeaders | null> {
  const privateKey = await importPrivateKey(env, true);
  if (!privateKey) return null;

  const keyId = getKeyId(env, true);
  if (!keyId) return null;

  const url = new URL(targetUrl);
  const authority = url.host;
  const path = url.pathname + url.search;

  const created = Math.floor(now / 1000);
  const expires = created + 60; // 1 min window (Cloudflare recommendation)

  const label = 'sig1';

  // Signature-Agent header value (quoted string form, per Cloudflare)
  const signatureAgentValue = `"${signatureAgentUrl}"`;

  // Build signature base per RFC 9421
  // Covered components: @authority, @path, signature-agent
  const lines: string[] = [];
  lines.push(`"@authority": ${authority}`);
  lines.push(`"@path": ${path}`);
  lines.push(`"signature-agent": ${signatureAgentValue}`);
  lines.push(
    `"@signature-params": ("@authority" "@path" "signature-agent");created=${created};expires=${expires};keyid="${keyId}";alg="ed25519";tag="web-bot-auth"`,
  );

  const signatureBase = lines.join('\n');

  const signatureBytes = await crypto.subtle.sign(
    'Ed25519',
    privateKey,
    new TextEncoder().encode(signatureBase),
  );
  const signatureB64 = base64Url(new Uint8Array(signatureBytes));

  const signatureInput = `${label}=("@authority" "@path" "signature-agent");created=${created};expires=${expires};keyid="${keyId}";alg="ed25519";tag="web-bot-auth"`;

  return {
    Signature: `${label}=:${signatureB64}:`,
    'Signature-Input': signatureInput,
    'Signature-Agent': signatureAgentValue,
  };
}

/**
 * Verify a signature given the public key JWK.
 * Useful for testing and for sites that verify manually.
 */
export async function verifySignature(
  publicKeyJwk: JsonWebKey,
  targetUrl: string,
  signatureAgentUrl: string,
  headers: SignedHeaders,
  now = Date.now(),
): Promise<boolean> {
  try {
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      publicKeyJwk,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );

    // Parse Signature-Input to extract params
    const inputMatch = headers['Signature-Input'].match(
      /sig1=\("@authority" "@path" "signature-agent"\);created=(\d+);expires=(\d+);keyid="([^"]+)";alg="([^"]+)";tag="([^"]+)"/,
    );
    if (!inputMatch) return false;

    const created = parseInt(inputMatch[1]!, 10);
    const expires = parseInt(inputMatch[2]!, 10);
    const alg = inputMatch[4]!;
    const tag = inputMatch[5]!;
    if (alg !== 'ed25519') return false;
    if (tag !== 'web-bot-auth') return false;
    const nowSec = Math.floor(now / 1000);
    if (nowSec < created || nowSec > expires) return false;

    // Signature-Agent header must match the expected agent URL.
    const headerAgent = headers['Signature-Agent'];
    const expectedAgentValue = `"${signatureAgentUrl}"`;
    if (headerAgent !== expectedAgentValue) return false;

    const url = new URL(targetUrl);
    const authority = url.host;
    const path = url.pathname + url.search;
    const signatureAgentValue = headerAgent;

    const lines: string[] = [];
    lines.push(`"@authority": ${authority}`);
    lines.push(`"@path": ${path}`);
    lines.push(`"signature-agent": ${signatureAgentValue}`);
    lines.push(
      `"@signature-params": ("@authority" "@path" "signature-agent");created=${created};expires=${expires};keyid="${inputMatch[3]}";alg="${inputMatch[4]}";tag="${inputMatch[5]}"`,
    );

    const signatureBase = lines.join('\n');

    // Parse Signature header to extract base64
    const sigMatch = headers['Signature'].match(/sig1=:([^:]+):/);
    if (!sigMatch) return false;

    const sigBytes = Uint8Array.from(
      atob(sigMatch[1]!.replace(/-/g, '+').replace(/_/g, '/')),
      (c) => c.charCodeAt(0),
    );

    return crypto.subtle.verify(
      'Ed25519',
      publicKey,
      sigBytes,
      new TextEncoder().encode(signatureBase),
    );
  } catch {
    return false;
  }
}
