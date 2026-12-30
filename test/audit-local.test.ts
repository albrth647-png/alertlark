import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = new URL('..', import.meta.url).pathname;

function writeShim(path: string, status: number): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/usr/bin/env bash\nexit ${status}\n`);
  chmodSync(path, 0o755);
}

function makeSandbox(failingCommand?: string): { root: string; home: string } {
  const root = mkdtempSync(join(tmpdir(), 'audit-local-'));
  const home = join(root, 'home');
  mkdirSync(join(root, 'scripts'), { recursive: true });
  cpSync(join(repoRoot, 'scripts/audit-local.sh'), join(root, 'scripts/audit-local.sh'));

  const pathCommands = ['npm', 'gitleaks', 'actionlint', 'shellcheck', 'semgrep'];
  for (const command of pathCommands) {
    writeShim(join(home, '.local/bin', command), command === failingCommand ? 1 : 0);
  }
  writeShim(
    join(home, '.local/share/alertlark-tools/node_modules/.bin/madge'),
    failingCommand === 'madge' ? 1 : 0,
  );
  for (const command of ['knip', 'depcruise', 'wrangler']) {
    writeShim(join(root, 'node_modules/.bin', command), command === failingCommand ? 1 : 0);
  }
  return { root, home };
}

function runAudit(failingCommand?: string): { status: number | null; output: string } {
  const sandbox = makeSandbox(failingCommand);
  try {
    const result = spawnSync('bash', [join(sandbox.root, 'scripts/audit-local.sh')], {
      cwd: sandbox.root,
      env: { ...process.env, HOME: sandbox.home },
      encoding: 'utf8',
    });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(sandbox.root, { recursive: true, force: true });
  }
}

describe('AUD-06 audit-local.sh failure propagation', () => {
  it('AUD-06 returns 0 and runs every control when all controls pass', () => {
    const { status, output } = runAudit();
    expect(status).toBe(0);
    expect(output).toContain('=== lint ===');
    expect(output).toContain('=== dryrun-paygate ===');
    expect(output).toContain('=== audit:local done ===');
    expect(output).not.toContain('exit=1');
  });

  it('AUD-06 returns non-zero and keeps running controls after a failure', () => {
    const { status, output } = runAudit('npm');
    expect(status).toBe(1);
    expect(output).toContain('exit=1');
    expect(output).toContain('=== dryrun-paygate ===');
    expect(output).toContain('control(s) failed');
  });
});
