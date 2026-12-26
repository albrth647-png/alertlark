export type PlanId = 'free' | 'starter' | 'pro';

export interface PlanLimits {
  id: PlanId;
  name: string;
  priceUsd: number;
  maxMonitors: number;
  minIntervalMinutes: number;
  retentionDays: number;
  evidenceReportsPerMonth: number;
  maxConnectedMonitors: number;
  maxConnections: number;
  maxConnectedChecksPerDay: number;
}

export const PLANS: Readonly<Record<PlanId, PlanLimits>> = {
  free: {
    id: 'free',
    name: 'Free',
    priceUsd: 0,
    maxMonitors: 2,
    minIntervalMinutes: 360,
    retentionDays: 7,
    evidenceReportsPerMonth: 0,
    maxConnectedMonitors: 0,
    maxConnections: 0,
    maxConnectedChecksPerDay: 0,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    priceUsd: 19,
    maxMonitors: 15,
    minIntervalMinutes: 60,
    retentionDays: 90,
    evidenceReportsPerMonth: 10,
    maxConnectedMonitors: 8,
    maxConnections: 5,
    maxConnectedChecksPerDay: 48,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceUsd: 49,
    maxMonitors: 60,
    minIntervalMinutes: 15,
    retentionDays: 365,
    evidenceReportsPerMonth: 50,
    maxConnectedMonitors: 30,
    maxConnections: 15,
    maxConnectedChecksPerDay: 48,
  },
};

export const PLAN_LIST: readonly PlanLimits[] = [PLANS.free, PLANS.starter, PLANS.pro];

export function getPlanLimits(plan: PlanId): PlanLimits {
  return PLANS[plan];
}

export function formatInterval(minutes: number): string {
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? 'every day' : `every ${days} days`;
  }

  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? 'every hour' : `every ${hours} hours`;
  }

  return minutes === 1 ? 'every minute' : `every ${minutes} minutes`;
}
