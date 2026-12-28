import type { Context } from 'hono';
import type { AppEnv } from '../shared/env';
import { getReceiptJwks, verifyReceiptSignature } from '../receipts/service';

export async function handleReceiptJwks(c: Context<AppEnv>) {
  const jwks = await getReceiptJwks(c.env);
  return c.json(jwks);
}

export async function handleVerifyReceipt(c: Context<AppEnv>) {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ valid: false, error: 'invalid_json' }, 400);
  }
  const raw =
    body && typeof body === 'object' && 'receipt' in body
      ? (body as { receipt?: unknown }).receipt
      : body;
  const receipt = raw as
    { payload?: unknown; hash?: unknown; signature?: unknown; key_id?: unknown } | null | undefined;
  if (
    !receipt ||
    typeof receipt.payload !== 'string' ||
    typeof receipt.hash !== 'string' ||
    typeof receipt.signature !== 'string' ||
    typeof receipt.key_id !== 'string'
  ) {
    return c.json({ valid: false, error: 'invalid_receipt' }, 400);
  }
  const valid = await verifyReceiptSignature(c.env, {
    payload: receipt.payload,
    hash: receipt.hash,
    signature: receipt.signature,
    key_id: receipt.key_id,
  });
  return c.json({ valid });
}
