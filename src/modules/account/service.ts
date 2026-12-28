import { writeAuditLog } from '../shared/audit';

export interface AccountDeletionResult {
  deleted: boolean;
  monitorsDeleted: number;
  sessionsRevoked: number;
  apiKeysRevoked: number;
  reportsDeleted: number;
  exportTokensDeleted: number;
  waitlistDeleted: number;
}

export async function deleteAccount(
  db: D1Database,
  userId: string,
  now = Date.now(),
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
    };
  }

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
    db.prepare('DELETE FROM monitors WHERE user_id = ?').bind(userId),
  ];
  if (user.email) {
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
    waitlistDeleted: user.email ? (results[6]?.meta?.changes ?? 0) : 0,
  };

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
      },
      now,
    });
  }

  return result;
}
