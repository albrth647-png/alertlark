import { writeAuditLog } from '../shared/audit';
import type { Env } from '../shared/env';
import type { B2Fetcher } from '../agent/b2';
import { collectAgentStructuredRefs, deleteAgentObjects } from '../agent/cascade';

export interface AccountDeletionResult {
  deleted: boolean;
  monitorsDeleted: number;
  sessionsRevoked: number;
  apiKeysRevoked: number;
  reportsDeleted: number;
  exportTokensDeleted: number;
  waitlistDeleted: number;
  agentSnapshotsDeleted: number;
  agentObjectsDeleted: number;
}

export interface DeleteAccountOptions {
  env?: Env;
  fetcher?: B2Fetcher;
}

export async function deleteAccount(
  db: D1Database,
  userId: string,
  now = Date.now(),
  options: DeleteAccountOptions = {},
): Promise<AccountDeletionResult> {
  const user = await db
    .prepare('SELECT id, email FROM users WHERE id = ? AND deleted_at IS NULL')
    .bind(userId)
    .first<{ id: string; email: string | null }>();
  if (!user) {
    return {
      deleted: false,
      monitorsDeleted: 0,
      sessionsRevoked: 0,
      apiKeysRevoked: 0,
      reportsDeleted: 0,
      exportTokensDeleted: 0,
      waitlistDeleted: 0,
      agentSnapshotsDeleted: 0,
      agentObjectsDeleted: 0,
    };
  }

  // Collect agent B2 references before D1 rows are removed.
  const agentRefs = await collectAgentStructuredRefs(db, userId);
  const vaultRefs = await db
    .prepare(
      'SELECT backup_ref FROM agent_vault_metadata WHERE user_id = ? AND backup_ref IS NOT NULL',
    )
    .bind(userId)
    .all<{ backup_ref: string }>();
  for (const row of vaultRefs.results) {
    agentRefs.push(row.backup_ref);
  }
  const agentSnapshotsCount = await db
    .prepare('SELECT COUNT(*) AS count FROM agent_snapshots WHERE user_id = ?')
    .bind(userId)
    .first<{ count: number }>();

  const statements = [
    db
      .prepare(
        `UPDATE users
            SET deleted_at = ?, github_id = ?, github_login = 'deleted-user', email = NULL,
                plan = 'free', plan_expires_at = NULL, updated_at = ?
          WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(now, `deleted:${userId}`, now, userId),
    db
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, userId),
    db
      .prepare('UPDATE api_keys SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(now, userId),
    db.prepare('DELETE FROM evidence_reports WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM export_tokens WHERE user_id = ?').bind(userId),
    db
      .prepare(
        'DELETE FROM connector_usage_daily WHERE connection_id IN (SELECT id FROM connections WHERE user_id = ?)',
      )
      .bind(userId),
    db.prepare('DELETE FROM oauth_connection_states WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM connections WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM monitors WHERE user_id = ?').bind(userId),
    db
      .prepare('UPDATE orders SET checkout_url = NULL, ipn_token = NULL WHERE user_id = ?')
      .bind(userId),
    db.prepare('DELETE FROM agent_push_subscriptions WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_ntfy_settings WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_approvals WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_vault_metadata WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_snapshots WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_jobs WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM agent_devices WHERE user_id = ?').bind(userId),
  ];
  let waitlistIndex = -1;
  if (user.email) {
    waitlistIndex = statements.length;
    statements.push(
      db.prepare('DELETE FROM waitlist WHERE email = ?').bind(user.email.trim().toLowerCase()),
    );
  }

  const results = await db.batch(statements);
  const result: AccountDeletionResult = {
    deleted: (results[0]?.meta?.changes ?? 0) > 0,
    sessionsRevoked: results[1]?.meta?.changes ?? 0,
    apiKeysRevoked: results[2]?.meta?.changes ?? 0,
    reportsDeleted: results[3]?.meta?.changes ?? 0,
    exportTokensDeleted: results[4]?.meta?.changes ?? 0,
    monitorsDeleted: results[5]?.meta?.changes ?? 0,
    agentSnapshotsDeleted: agentSnapshotsCount?.count ?? 0,
    agentObjectsDeleted: 0,
    waitlistDeleted: waitlistIndex >= 0 ? (results[waitlistIndex]?.meta?.changes ?? 0) : 0,
  };

  if (options.env && agentRefs.length > 0) {
    result.agentObjectsDeleted = await deleteAgentObjects(
      options.env,
      agentRefs,
      options.fetcher ?? fetch,
    );
  }

  if (result.deleted) {
    await writeAuditLog(db, {
      actorUserId: userId,
      actorType: 'user',
      action: 'account.delete',
      targetType: 'user',
      targetId: userId,
      metadata: {
        monitors_deleted: result.monitorsDeleted,
        sessions_revoked: result.sessionsRevoked,
        api_keys_revoked: result.apiKeysRevoked,
        reports_deleted: result.reportsDeleted,
        export_tokens_deleted: result.exportTokensDeleted,
        waitlist_deleted: result.waitlistDeleted,
        agent_snapshots_deleted: result.agentSnapshotsDeleted,
        agent_objects_deleted: result.agentObjectsDeleted,
      },
      now,
    });
  }

  return result;
}
