import { log } from '../shared/log';

// E15 — CAPTCHA: pause the job and notify. Never solve or bypass a challenge.

const CAPTCHA_MARKERS = [
  'g-recaptcha',
  'h-captcha',
  'cf-turnstile',
  'challenge-platform',
  'captcha-delivery.com',
  'are you a robot',
  'verify you are human',
  'verifying you are human',
  'please complete the security check',
  'captcha',
];

export function detectCaptcha(pageHtml: string): boolean {
  const lower = pageHtml.toLowerCase();
  return CAPTCHA_MARKERS.some((marker) => lower.includes(marker));
}

export interface PauseAgentJobCaptchaResult {
  paused: boolean;
  jobId: string;
  notice: 'captcha_required';
}

export async function pauseAgentJobForCaptcha(
  db: D1Database,
  userId: string,
  jobId: string,
  now: number = Date.now(),
): Promise<PauseAgentJobCaptchaResult | null> {
  const job = await db
    .prepare('SELECT id, status FROM agent_jobs WHERE id = ? AND user_id = ?')
    .bind(jobId, userId)
    .first<{ id: string; status: string }>();
  if (!job) return null;
  await db.batch([
    db
      .prepare(
        `UPDATE agent_jobs
            SET status = 'paused', last_error = 'captcha_required', updated_at = ?
          WHERE id = ? AND user_id = ?`,
      )
      .bind(now, jobId, userId),
    db
      .prepare(
        `UPDATE agent_leases
            SET released_at = ?
          WHERE job_id = ? AND released_at IS NULL`,
      )
      .bind(now, jobId),
  ]);
  // Notice is returned to the caller and logged without page content or PII.
  log('info', 'agent.job.captcha_paused', {
    job_id: jobId,
    notice: 'captcha_required',
    action: 'paused',
  });
  return { paused: true, jobId, notice: 'captcha_required' };
}
