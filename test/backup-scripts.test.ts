import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = new URL('..', import.meta.url).pathname;

interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function runScript(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  cwd = repoRoot,
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

function startB2(objects = new Map<string, string>()): {
  server: Server;
  url: string;
  objects: Map<string, string>;
  puts: Map<string, string>;
} {
  const puts = new Map<string, string>();
  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
    const key = urlPath.replace(/^\/[^/]+\//, '');
    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        puts.set(key, body);
        objects.set(key, body);
        res.writeHead(200);
        res.end();
      });
      return;
    }
    if (req.method === 'GET') {
      const body = objects.get(key);
      if (body === undefined) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200);
      res.end(body);
      return;
    }
    res.writeHead(405);
    res.end();
  });
  return {
    server,
    url: '',
    objects,
    puts,
  };
}

async function listenB2(): Promise<{
  server: Server;
  url: string;
  objects: Map<string, string>;
  puts: Map<string, string>;
}> {
  const state = startB2();
  await new Promise<void>((resolve) => state.server.listen(0, '127.0.0.1', resolve));
  const address = state.server.address();
  if (!address || typeof address === 'string') throw new Error('no_server_address');
  return { ...state, url: `http://127.0.0.1:${address.port}` };
}

function b2Env(url: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    B2_ENDPOINT: url,
    B2_REGION: 'us-east-1',
    B2_BUCKET: 'bucket',
    B2_APPLICATION_KEY_ID: 'test-key-id',
    B2_APPLICATION_KEY: 'test-app-key',
  };
}

describe('AUD-44 B2 backup checksum and restore', () => {
  it('AUD-44 upload stores the SQL backup and its SHA-256 sidecar', async () => {
    const b2 = await listenB2();
    const dir = mkdtempSync(join(tmpdir(), 'b2-upload-'));
    try {
      const file = join(dir, 'backup.sql');
      const body = 'CREATE TABLE demo (id INTEGER);\nINSERT INTO demo VALUES (1);\n';
      writeFileSync(file, body);
      const hash = createHash('sha256').update(body, 'utf8').digest('hex');
      const result = await runScript(
        process.execPath,
        ['scripts/b2-upload-backup.mjs', file, 'd1-backups'],
        b2Env(b2.url),
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(hash);
      expect(b2.puts.get('d1-backups/backup.sql')).toBe(body);
      expect(b2.puts.get('d1-backups/backup.sql.sha256')).toBe(`${hash}  backup.sql\n`);
    } finally {
      b2.server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('AUD-44 restore verifies the checksum and writes the backup with mode 0600', async () => {
    const b2 = await listenB2();
    const dir = mkdtempSync(join(tmpdir(), 'b2-restore-'));
    try {
      const body = 'CREATE TABLE demo (id INTEGER);\n';
      const hash = createHash('sha256').update(body, 'utf8').digest('hex');
      b2.objects.set('d1-backups/backup.sql', body);
      b2.objects.set('d1-backups/backup.sql.sha256', `${hash}  backup.sql\n`);
      const output = join(dir, 'restored.sql');
      const result = await runScript(
        process.execPath,
        ['scripts/b2-restore-backup.mjs', 'd1-backups/backup.sql', output],
        b2Env(b2.url),
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('checksum verified');
      expect(readFileSync(output, 'utf8')).toBe(body);
      expect(statSync(output).mode & 0o777).toBe(0o600);
    } finally {
      b2.server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('AUD-44 restore rejects a tampered backup and does not write it', async () => {
    const b2 = await listenB2();
    const dir = mkdtempSync(join(tmpdir(), 'b2-tamper-'));
    try {
      const hash = createHash('sha256').update('original', 'utf8').digest('hex');
      b2.objects.set('d1-backups/backup.sql', 'tampered');
      b2.objects.set('d1-backups/backup.sql.sha256', `${hash}  backup.sql\n`);
      const output = join(dir, 'restored.sql');
      const result = await runScript(
        process.execPath,
        ['scripts/b2-restore-backup.mjs', 'd1-backups/backup.sql', output],
        b2Env(b2.url),
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Checksum mismatch');
      expect(existsSync(output)).toBe(false);
    } finally {
      b2.server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('AUD-44 restore requires the checksum sidecar unless explicitly allowed', async () => {
    const b2 = await listenB2();
    const dir = mkdtempSync(join(tmpdir(), 'b2-nosidecar-'));
    try {
      const body = 'SELECT 1;\n';
      b2.objects.set('d1-backups/old.sql', body);
      const output = join(dir, 'restored.sql');
      const denied = await runScript(
        process.execPath,
        ['scripts/b2-restore-backup.mjs', 'd1-backups/old.sql', output],
        b2Env(b2.url),
      );
      expect(denied.status).toBe(1);
      expect(denied.stderr).toContain('Missing checksum sidecar');
      expect(existsSync(output)).toBe(false);

      const allowed = await runScript(
        process.execPath,
        ['scripts/b2-restore-backup.mjs', 'd1-backups/old.sql', output, '--allow-missing-checksum'],
        b2Env(b2.url),
      );
      expect(allowed.status).toBe(0);
      expect(allowed.stdout).toContain('checksum missing');
      expect(readFileSync(output, 'utf8')).toBe(body);
    } finally {
      b2.server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('AUD-45 safe D1 export', () => {
  function makeFakeWrangler(dir: string, body: string): string {
    const path = join(dir, 'fake-wrangler');
    writeFileSync(path, `#!/usr/bin/env bash\nset -euo pipefail\n${body}\n`);
    chmodSync(path, 0o755);
    return path;
  }

  it('AUD-45 fails and redacts when export output contains a signed URL', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'd1-export-leak-'));
    try {
      const fake = makeFakeWrangler(
        dir,
        `out=""
while [[ $# -gt 0 ]]; do
  if [[ "$1" == "--output" ]]; then out="$2"; shift 2; else shift; fi
done
echo "🌀 Exporting..."
echo "You can also download your export from the following URL manually. This link will be valid for one hour: https://example.test/export?X-Amz-Signature=secret-token"
echo "SELECT 1;" > "$out"`,
      );
      const output = join(dir, 'backup.sql');
      const result = await runScript('bash', ['scripts/d1-export-safe.sh', output], {
        ...process.env,
        ALERTLARK_WRANGLER_BIN: fake,
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Export output contained a URL or signed link');
      expect(`${result.stdout}${result.stderr}`).not.toContain('http');
      expect(`${result.stdout}${result.stderr}`).not.toContain('secret-token');
      expect(existsSync(output)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('AUD-45 writes the export with mode 0600 when output has no URL', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'd1-export-safe-'));
    try {
      const fake = makeFakeWrangler(
        dir,
        `out=""
while [[ $# -gt 0 ]]; do
  if [[ "$1" == "--output" ]]; then out="$2"; shift 2; else shift; fi
done
echo "🌀 Exporting..."
echo "SELECT 1;" > "$out"
echo "Done!"`,
      );
      const output = join(dir, 'nested', 'backup.sql');
      const result = await runScript('bash', ['scripts/d1-export-safe.sh', output], {
        ...process.env,
        ALERTLARK_WRANGLER_BIN: fake,
      });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('D1 export written to');
      expect(existsSync(output)).toBe(true);
      expect(statSync(output).mode & 0o777).toBe(0o600);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('AUD-46 local backup hygiene', () => {
  it('AUD-46 sets private permissions and keeps retention as a dry run by default', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'backup-hygiene-'));
    try {
      chmodSync(dir, 0o755);
      const oldFile = join(dir, 'old.sql');
      const newFile = join(dir, 'new.sql');
      writeFileSync(oldFile, 'old');
      writeFileSync(newFile, 'new');
      chmodSync(oldFile, 0o644);
      chmodSync(newFile, 0o644);
      const oldDate = new Date(Date.now() - 40 * 86400 * 1000);
      utimesSync(oldFile, oldDate, oldDate);

      const dryRun = await runScript('bash', [
        'scripts/backup-hygiene.sh',
        '--dir',
        dir,
        '--retention-days',
        '30',
      ]);
      expect(dryRun.status).toBe(0);
      expect(dryRun.stdout).toContain('Would remove:');
      expect(dryRun.stdout).toContain('Dry run: would remove=1 kept=2');
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      expect(statSync(oldFile).mode & 0o777).toBe(0o600);
      expect(statSync(newFile).mode & 0o777).toBe(0o600);
      expect(existsSync(oldFile)).toBe(true);

      const applied = await runScript('bash', [
        'scripts/backup-hygiene.sh',
        '--dir',
        dir,
        '--retention-days',
        '30',
        '--apply',
      ]);
      expect(applied.status).toBe(0);
      expect(applied.stdout).toContain('Retention applied: removed=1 kept=1');
      expect(existsSync(oldFile)).toBe(false);
      expect(existsSync(newFile)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
