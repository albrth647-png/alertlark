#!/usr/bin/env node
// Uploads a D1 SQL export to a private Backblaze B2 bucket using S3 SigV4.
// Credentials come from B2_* environment variables (never printed).
// Writes a SHA-256 sidecar next to the backup object for later verification.
//
// Usage:
//   node scripts/b2-upload-backup.mjs backups/alertlark-20261230T030000Z.sql d1-backups
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { b2PutObject, getB2Config, sha256Hex } from '../src/modules/agent/b2.ts';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const filePath = process.argv[2];
const prefix = process.argv[3] ?? 'd1-backups';

if (!filePath) {
  fail('Usage: node scripts/b2-upload-backup.mjs <file.sql> [prefix]');
}
if (!/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(prefix)) {
  fail('Invalid B2 object prefix.');
}

let info;
try {
  info = await stat(filePath);
} catch {
  fail(`Backup file not found: ${filePath}`);
}
if (!info.isFile() || info.size === 0) {
  fail('Backup file is empty.');
}

let body;
try {
  body = await readFile(filePath, 'utf8');
} catch {
  fail('Could not read backup file.');
}

const cfg = getB2Config({
  B2_ENDPOINT: process.env.B2_ENDPOINT,
  B2_REGION: process.env.B2_REGION,
  B2_BUCKET: process.env.B2_BUCKET,
  B2_APPLICATION_KEY_ID: process.env.B2_APPLICATION_KEY_ID,
  B2_APPLICATION_KEY: process.env.B2_APPLICATION_KEY,
});
if (!cfg) {
  fail(
    'B2 backup storage is not configured. Set B2_ENDPOINT, B2_REGION, B2_BUCKET, B2_APPLICATION_KEY_ID and B2_APPLICATION_KEY as GitHub Actions secrets.',
  );
}

const hash = await sha256Hex(body);
const key = `${prefix}/${basename(filePath)}`;
try {
  await b2PutObject(cfg, key, body);
  await b2PutObject(cfg, `${key}.sha256`, `${hash}  ${basename(filePath)}\n`);
  console.log(`Uploaded ${info.size} bytes to private B2 key ${key} (sha256 ${hash}).`);
} catch (error) {
  fail(`B2 upload failed: ${error instanceof Error ? error.message : 'unknown_error'}`);
}
