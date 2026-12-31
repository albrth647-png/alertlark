#!/usr/bin/env node
// Downloads a D1 SQL export from private Backblaze B2, verifies its SHA-256
// sidecar, and writes it with mode 0600. Credentials come from B2_* variables.
//
// Usage:
//   node scripts/b2-restore-backup.mjs <prefix/file.sql> <output.sql> [--allow-missing-checksum]
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { b2GetObject, getB2Config, sha256Hex } from '../src/modules/agent/b2.ts';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const allowMissingChecksum = args.includes('--allow-missing-checksum');
const positional = args.filter((arg) => arg !== '--allow-missing-checksum');

if (positional.length !== 2) {
  fail(
    'Usage: node scripts/b2-restore-backup.mjs <prefix/file.sql> <output.sql> [--allow-missing-checksum]',
  );
}

const [key, outputArg] = positional;
if (
  !/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(key) ||
  key.includes('..')
) {
  fail('Invalid B2 object key.');
}
if (!outputArg || outputArg.startsWith('--')) {
  fail('Invalid output path.');
}
const output = resolve(outputArg);

const cfg = getB2Config({
  B2_ENDPOINT: process.env.B2_ENDPOINT,
  B2_REGION: process.env.B2_REGION,
  B2_BUCKET: process.env.B2_BUCKET,
  B2_APPLICATION_KEY_ID: process.env.B2_APPLICATION_KEY_ID,
  B2_APPLICATION_KEY: process.env.B2_APPLICATION_KEY,
});
if (!cfg) {
  fail(
    'B2 backup storage is not configured. Set B2_ENDPOINT, B2_REGION, B2_BUCKET, B2_APPLICATION_KEY_ID and B2_APPLICATION_KEY.',
  );
}

let body;
try {
  body = await b2GetObject(cfg, key);
} catch (error) {
  fail(`B2 download failed: ${error instanceof Error ? error.message : 'unknown_error'}`);
}

let expected = null;
try {
  const sidecar = await b2GetObject(cfg, `${key}.sha256`);
  expected = sidecar.trim().split(/\s+/)[0]?.toLowerCase() ?? null;
} catch (error) {
  const message = error instanceof Error ? error.message : '';
  if (message !== 'b2_not_found') {
    fail(`B2 checksum download failed: ${message || 'unknown_error'}`);
  }
}

const actual = await sha256Hex(body);
if (expected && !/^[0-9a-f]{64}$/.test(expected)) {
  fail('Invalid checksum sidecar in B2.');
}
if (!expected && !allowMissingChecksum) {
  fail(
    'Missing checksum sidecar in B2. Pass --allow-missing-checksum to accept an unverified restore.',
  );
}
if (expected && expected !== actual) {
  fail(`Checksum mismatch: expected ${expected} but downloaded ${actual}.`);
}

try {
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, body, { mode: 0o600 });
  await chmod(output, 0o600);
} catch {
  fail('Could not write restored backup file.');
}

const bytes = Buffer.byteLength(body, 'utf8');
console.log(
  `Restored ${bytes} bytes to ${output} (sha256 ${actual}${expected ? ', checksum verified' : ', checksum missing'}).`,
);
