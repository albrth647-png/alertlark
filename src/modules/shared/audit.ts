export type AuditActorType = 'user' | 'admin' | 'system';

export interface AuditLogInput {
  actorUserId?: string | null;
  actorType?: AuditActorType;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  now: number;
}

export async function writeAuditLog(db: D1Database, input: AuditLogInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_logs (id, actor_user_id, actor_type, action, target_type, target_id, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      `aud_${crypto.randomUUID()}`,
      input.actorUserId ?? null,
      input.actorType ?? 'user',
      input.action,
      input.targetType,
      input.targetId,
      JSON.stringify(input.metadata ?? {}),
      input.now,
    )
    .run();
}
