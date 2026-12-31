import type { Env } from '../shared/env';

function flagEnabledDefaultFalse(raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === '') return false;
  const normalized = raw.trim().toLowerCase();
  return (
    normalized !== 'false' && normalized !== '0' && normalized !== 'off' && normalized !== 'no'
  );
}

function parseAllowlist(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function agentReaderEnabled(env: Env): boolean {
  return flagEnabledDefaultFalse(env.AGENT_READER_ENABLED);
}

export function agentReaderBetaUsers(env: Env): string[] {
  return parseAllowlist(env.AGENT_READER_BETA_USER_IDS);
}

export function agentReaderBetaAllowed(env: Env, userId?: string): boolean {
  if (!agentReaderEnabled(env)) return false;
  const allowlist = agentReaderBetaUsers(env);
  if (allowlist.length === 0) return false;
  if (!userId) return false;
  if (allowlist.includes('*')) return true;
  return allowlist.includes(userId);
}
