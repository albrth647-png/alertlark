import { z } from 'zod';

function requiredText(max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : value),
    z.string().min(1).max(max),
  );
}

function optionalNullableText(max: number) {
  return z.preprocess((value) => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }, z.string().max(max).nullable().optional());
}

function numericPreprocess(value: unknown, fallback?: number): unknown {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return /^-?\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  }
  return value;
}

function booleanish(value: unknown): unknown {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === 1 || value === '1' || value === 'true' || value === 'on') return 1;
  if (value === 0 || value === '0' || value === 'false' || value === 'off') return 0;
  return value;
}

const intervalCreate = z.preprocess(
  (value) => numericPreprocess(value),
  z.number().int().min(1).max(525600),
);
const intervalUpdate = z.preprocess(
  (value) => numericPreprocess(value),
  z.number().int().min(1).max(525600).optional(),
);
const delayCreate = z.preprocess(
  (value) => (value === '' ? 60 : numericPreprocess(value, 60)),
  z.number().int().min(30).max(3600),
);
const delayUpdate = z.preprocess(
  (value) => numericPreprocess(value),
  z.number().int().min(30).max(3600).optional(),
);
const verifyEnabledCreate = z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? 1 : booleanish(value)),
  z.union([z.literal(0), z.literal(1)]),
);
const verifyEnabledUpdate = z.preprocess(
  (value) => (value === undefined ? undefined : booleanish(value)),
  z.union([z.literal(0), z.literal(1)]).optional(),
);
const retryAttemptsCreate = z.preprocess(
  (value) =>
    value === undefined || value === null || value === '' ? undefined : numericPreprocess(value),
  z.number().int().min(1).max(3).optional(),
);
const retryAttemptsUpdate = z.preprocess(
  (value) =>
    value === undefined || value === null || value === '' ? undefined : numericPreprocess(value),
  z.number().int().min(1).max(3).optional(),
);
const retryBaseCreate = z.preprocess(
  (value) =>
    value === undefined || value === null || value === '' ? undefined : numericPreprocess(value),
  z.number().int().min(10).max(3600).optional(),
);
const retryBaseUpdate = z.preprocess(
  (value) =>
    value === undefined || value === null || value === '' ? undefined : numericPreprocess(value),
  z.number().int().min(10).max(3600).optional(),
);
const reviewRequiredCreate = z.preprocess(
  (value) =>
    value === undefined || value === null || value === '' ? undefined : booleanish(value),
  z.union([z.literal(0), z.literal(1)]).optional(),
);
const reviewRequiredUpdate = z.preprocess(
  (value) => (value === undefined ? undefined : booleanish(value)),
  z.union([z.literal(0), z.literal(1)]).optional(),
);

const monitorKindCreate = z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? undefined : value),
  z.enum(['page', 'radar']).optional(),
);
const monitorKindUpdate = z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? undefined : value),
  z.enum(['page', 'radar']).optional(),
);
const radarModeCreate = z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? undefined : value),
  z.enum(['auto', 'sitemap', 'feed']).optional(),
);
const radarModeUpdate = z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? undefined : value),
  z.enum(['auto', 'sitemap', 'feed']).optional(),
);

export const monitorCreateSchema = z.object({
  name: requiredText(100),
  client_label: optionalNullableText(100),
  source_type: z.enum(['web_html', 'connected_app', 'mcp', 'webmcp']).optional(),
  monitor_kind: monitorKindCreate,
  radar_mode: radarModeCreate,
  connection_id: optionalNullableText(100),
  source_config: optionalNullableText(8192),
  source_label: optionalNullableText(120),
  url: requiredText(2048),
  selector: optionalNullableText(500),
  interval_minutes: intervalCreate,
  webhook_url: requiredText(2048),
  verify_enabled: verifyEnabledCreate,
  verify_delay_seconds: delayCreate,
  webhook_max_attempts: retryAttemptsCreate,
  webhook_retry_base_seconds: retryBaseCreate,
  review_required: reviewRequiredCreate,
});

export const monitorUpdateSchema = z.object({
  name: requiredText(100).optional(),
  client_label: optionalNullableText(100),
  source_type: z.enum(['web_html', 'connected_app', 'mcp', 'webmcp']).optional(),
  monitor_kind: monitorKindUpdate,
  radar_mode: radarModeUpdate,
  connection_id: optionalNullableText(100),
  source_config: optionalNullableText(8192),
  source_label: optionalNullableText(120),
  url: requiredText(2048).optional(),
  selector: optionalNullableText(500),
  interval_minutes: intervalUpdate,
  webhook_url: requiredText(2048).optional(),
  verify_enabled: verifyEnabledUpdate,
  verify_delay_seconds: delayUpdate,
  webhook_max_attempts: retryAttemptsUpdate,
  webhook_retry_base_seconds: retryBaseUpdate,
  review_required: reviewRequiredUpdate,
});

export type MonitorCreateInput = z.infer<typeof monitorCreateSchema>;
export type MonitorUpdateInput = z.infer<typeof monitorUpdateSchema>;

export type InputResult<T> = { ok: true; value: T } | { ok: false; message: string };

function parseResult<T>(schema: z.ZodType<T>, raw: unknown): InputResult<T> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    message: parsed.error.issues[0]?.message ?? 'Invalid monitor data.',
  };
}

export function parseMonitorCreate(raw: unknown): InputResult<MonitorCreateInput> {
  return parseResult(monitorCreateSchema, raw);
}

export function parseMonitorUpdate(raw: unknown): InputResult<MonitorUpdateInput> {
  return parseResult(monitorUpdateSchema, raw);
}
