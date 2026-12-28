import { sha256Hex } from '../shared/tokens';

export interface ReceiptPayload {
  v: number;
  type: 'change.receipt';
  event_id: string;
  monitor_id: string;
  created_at: number;
  detected_at: number;
  verified_at: number;
  previous_hash: string | null;
  current_hash: string | null;
  diff_hash: string;
  snapshot_id: string | null;
  key_id: string;
}

export interface SignedReceipt {
  payload: string;
  hash: string;
  signature: string;
  key_id: string;
  algorithm: 'ES256';
  merkle_index: number;
  merkle_root: string;
  anchor_status: 'anchored' | 'failed' | 'skipped';
  anchor_error?: string;
}

export interface ReceiptEnv {
  RECEIPT_PRIVATE_KEY?: string;
  RECEIPT_PRIVATE_KEY_PREVIOUS?: string;
  RECEIPT_KEY_ID?: string;
  RECEIPT_KEY_ID_PREVIOUS?: string;
  TSA_URL?: string;
  DB: D1Database;
}

interface JwkWithKid extends JsonWebKey {
  kid?: string;
  use?: string;
  alg?: string;
  key_ops?: string[];
}

function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('non_finite_number');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(obj[key])}`).join(',')}}`;
  }
  throw new Error('unsupported_value');
}

export function canonicalJson(value: unknown): string {
  return canonicalize(value);
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return fromBase64(padded);
}

export function getKeyId(env: ReceiptEnv, current = true): string {
  if (current) return (env.RECEIPT_KEY_ID ?? 'receipt-v1').trim() || 'receipt-v1';
  return (env.RECEIPT_KEY_ID_PREVIOUS ?? '').trim();
}

async function importPrivateKey(env: ReceiptEnv, current = true): Promise<CryptoKey | null> {
  const raw = current ? env.RECEIPT_PRIVATE_KEY : env.RECEIPT_PRIVATE_KEY_PREVIOUS;
  if (!raw || raw.trim() === '') return null;
  try {
    const bytes = fromBase64(raw.trim());
    return await crypto.subtle.importKey(
      'pkcs8',
      bytes,
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign'],
    );
  } catch {
    return null;
  }
}

export async function exportPublicKeyJwk(
  env: ReceiptEnv,
  current = true,
): Promise<JwkWithKid | null> {
  const privateKey = await importPrivateKey(env, current);
  if (!privateKey) return null;
  const jwk = (await crypto.subtle.exportKey('jwk', privateKey)) as JwkWithKid;
  delete jwk.d;
  jwk.kid = getKeyId(env, current);
  jwk.use = 'sig';
  jwk.alg = 'ES256';
  jwk.key_ops = ['verify'];
  return jwk;
}

export async function getReceiptJwks(env: ReceiptEnv): Promise<{ keys: JwkWithKid[] }> {
  const keys: JwkWithKid[] = [];
  const current = await exportPublicKeyJwk(env, true);
  if (current) keys.push(current);
  if (getKeyId(env, false) !== '') {
    const previous = await exportPublicKeyJwk(env, false);
    if (previous) keys.push(previous);
  }
  return { keys };
}

async function computeMerkleRoot(leaves: string[]): Promise<string> {
  if (leaves.length === 0) return sha256Hex('');
  let level = [...leaves];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = i + 1 < level.length ? level[i + 1]! : left;
      next.push(await sha256Hex(left + right));
    }
    level = next;
  }
  return level[0]!;
}

export async function appendMerkleLeaf(
  db: D1Database,
  leafHash: string,
  now = Date.now(),
): Promise<{ index: number; root: string }> {
  const last = await db
    .prepare('SELECT entry_index FROM merkle_log_entries ORDER BY entry_index DESC LIMIT 1')
    .first<{ entry_index: number }>();
  const index = (last?.entry_index ?? -1) + 1;
  const leavesResult = await db
    .prepare('SELECT leaf_hash FROM merkle_log_entries ORDER BY entry_index ASC')
    .all<{ leaf_hash: string }>();
  const leaves = [...leavesResult.results.map((row) => row.leaf_hash), leafHash];
  const root = await computeMerkleRoot(leaves);
  await db
    .prepare(
      'INSERT INTO merkle_log_entries (id, leaf_hash, entry_index, root_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(`mle_${crypto.randomUUID()}`, leafHash, index, root, now)
    .run();
  return { index, root };
}

function buildTimeStampReq(hashHex: string): Uint8Array<ArrayBuffer> {
  const hashBytes = new Uint8Array(hashHex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)));
  const sha256Oid = [0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01];
  const algId = [0x30, sha256Oid.length + 2, ...sha256Oid, 0x05, 0x00];
  const octet = [0x04, hashBytes.length, ...hashBytes];
  const miContent = [...algId, ...octet];
  const messageImprint = [0x30, miContent.length, ...miContent];
  const version = [0x02, 0x01, 0x01];
  const content = [...version, ...messageImprint];
  const seq = [0x30, content.length, ...content];
  return new Uint8Array(seq);
}

async function anchorRoot(
  env: ReceiptEnv,
  rootHash: string,
): Promise<{ status: 'anchored' | 'failed'; error?: string; token?: string }> {
  const tsaUrl = (env.TSA_URL ?? '').trim();
  if (tsaUrl === '') return { status: 'failed', error: 'tsa_not_configured' };
  try {
    const der = buildTimeStampReq(rootHash);
    const response = await fetch(tsaUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/timestamp-query' },
      body: der as unknown as BodyInit,
    });
    if (!response.ok) {
      const error = `tsa_http_${response.status}`;
      await env.DB.prepare(
        'INSERT INTO receipt_anchors (id, root_hash, tsa_url, status, attempted_at, error) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(`anc_${crypto.randomUUID()}`, rootHash, tsaUrl, 'failed', Date.now(), error)
        .run();
      return { status: 'failed', error };
    }
    const buffer = await response.arrayBuffer();
    const token = base64(buffer);
    await env.DB.prepare(
      'INSERT INTO receipt_anchors (id, root_hash, tsa_url, status, tsa_token, attempted_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(`anc_${crypto.randomUUID()}`, rootHash, tsaUrl, 'anchored', token, Date.now())
      .run();
    return { status: 'anchored', token };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'tsa_error';
    await env.DB.prepare(
      'INSERT INTO receipt_anchors (id, root_hash, tsa_url, status, attempted_at, error) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(`anc_${crypto.randomUUID()}`, rootHash, tsaUrl, 'failed', Date.now(), message)
      .run();
    return { status: 'failed', error: message };
  }
}

export async function signChangeReceipt(
  env: ReceiptEnv,
  input: {
    event_id: string;
    monitor_id: string;
    created_at: number;
    detected_at: number;
    verified_at: number;
    previous_hash: string | null;
    current_hash: string | null;
    diff: string;
    snapshot_id: string | null;
  },
  now = Date.now(),
): Promise<SignedReceipt | null> {
  const privateKey = await importPrivateKey(env, true);
  if (!privateKey) return null;
  const keyId = getKeyId(env, true);
  const diffHash = await sha256Hex(input.diff);
  const payload: ReceiptPayload = {
    v: 1,
    type: 'change.receipt',
    event_id: input.event_id,
    monitor_id: input.monitor_id,
    created_at: input.created_at,
    detected_at: input.detected_at,
    verified_at: input.verified_at,
    previous_hash: input.previous_hash,
    current_hash: input.current_hash,
    diff_hash: diffHash,
    snapshot_id: input.snapshot_id,
    key_id: keyId,
  };
  const canonical = canonicalJson(payload);
  const hash = await sha256Hex(canonical);
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    new TextEncoder().encode(canonical),
  );
  const signature = base64Url(new Uint8Array(signatureBuffer));
  const merkle = await appendMerkleLeaf(env.DB, hash, now);
  let anchorStatus: 'anchored' | 'failed' | 'skipped' = 'skipped';
  let anchorError: string | undefined;
  if ((env.TSA_URL ?? '').trim() !== '') {
    const anchor = await anchorRoot(env, merkle.root);
    anchorStatus = anchor.status;
    anchorError = anchor.error;
  }
  return {
    payload: canonical,
    hash,
    signature,
    key_id: keyId,
    algorithm: 'ES256',
    merkle_index: merkle.index,
    merkle_root: merkle.root,
    anchor_status: anchorStatus,
    anchor_error: anchorError,
  };
}

export async function verifyReceiptSignature(
  env: ReceiptEnv,
  receipt: { payload: string; hash: string; signature: string; key_id: string },
): Promise<boolean> {
  const hash = await sha256Hex(receipt.payload);
  if (hash !== receipt.hash) return false;
  const currentId = getKeyId(env, true);
  const previousId = getKeyId(env, false);
  if (receipt.key_id !== currentId && receipt.key_id !== previousId) return false;
  const publicJwk = await exportPublicKeyJwk(env, receipt.key_id === currentId);
  if (!publicJwk) return false;
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    publicJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  const signatureBytes = fromBase64Url(receipt.signature);
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    signatureBytes as unknown as BufferSource,
    new TextEncoder().encode(receipt.payload),
  );
}
