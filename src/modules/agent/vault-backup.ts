import type { Env } from '../shared/env';
import { DomainError } from '../shared/errors';
import { b2PutObject, getB2Config, type B2Fetcher } from './b2';

// E3 — Encrypted vault backups go to B2. The Worker only ever receives an
// already-encrypted envelope from the device; it never sees the DEK or secrets.

export const AGENT_VAULT_BACKUP_MAX_BYTES = 512 * 1024;

export function isVaultBackupId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(value);
}

export function vaultBackupObjectKey(userId: string, deviceId: string, backupId: string): string {
  return `agent-vault-backups/${userId}/${deviceId}/${backupId}.json`;
}

export interface UploadAgentVaultBackupInput {
  userId: string;
  deviceId: string;
  backupId: string;
  encryptedVault: string;
}

export interface UploadAgentVaultBackupResult {
  ref: string;
  bytes: number;
}

export async function uploadAgentVaultBackup(
  env: Env,
  input: UploadAgentVaultBackupInput,
  fetcher: B2Fetcher = fetch,
): Promise<UploadAgentVaultBackupResult> {
  if (!isVaultBackupId(input.backupId)) {
    throw new DomainError(400, 'invalid_backup_id', 'backup_id is invalid.');
  }
  if (typeof input.encryptedVault !== 'string' || input.encryptedVault.trim() === '') {
    throw new DomainError(400, 'invalid_encrypted_vault', 'encrypted_vault is required.');
  }
  const bytes = new TextEncoder().encode(input.encryptedVault).byteLength;
  if (bytes > AGENT_VAULT_BACKUP_MAX_BYTES) {
    throw new DomainError(413, 'backup_too_large', 'Encrypted vault backup is too large.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.encryptedVault);
  } catch {
    throw new DomainError(400, 'invalid_encrypted_vault', 'encrypted_vault must be valid JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new DomainError(400, 'invalid_encrypted_vault', 'encrypted_vault must be an object.');
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.version !== 'number' || !Number.isFinite(obj.version)) {
    throw new DomainError(
      400,
      'invalid_encrypted_vault',
      'encrypted_vault must include a numeric version.',
    );
  }
  if (typeof obj.envelope !== 'object' || obj.envelope === null || Array.isArray(obj.envelope)) {
    throw new DomainError(
      400,
      'invalid_encrypted_vault',
      'encrypted_vault must include an envelope object.',
    );
  }
  const cfg = getB2Config(env);
  if (!cfg) throw new DomainError(503, 'b2_not_configured', 'Backup storage is not configured.');
  const ref = vaultBackupObjectKey(input.userId, input.deviceId, input.backupId);
  await b2PutObject(cfg, ref, input.encryptedVault, fetcher);
  return { ref, bytes };
}
