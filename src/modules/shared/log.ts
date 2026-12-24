export type LogLevel = 'info' | 'warn' | 'error';

const SENSITIVE_KEY =
  /(pass(word)?|secret|token|authorization|cookie|api[_-]?key|signature|private[_-]?key|public[_-]?key|email|body|content|payload|raw)/i;
const MAX_STRING_LENGTH = 500;
const MAX_DEPTH = 5;

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return { name: value.name, message: redactValue(value.message, depth + 1) };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      result[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redactValue(item, depth + 1);
    }
    return result;
  }
  return String(value);
}

export function redactFields(fields: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redactValue(value);
  }
  return result;
}

export function log(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      event,
      ...redactFields(fields),
    }),
  );
}
