import { z } from 'zod';

export const emailSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z.email().max(254),
);

const optionalText = (max: number) =>
  z.preprocess((value) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }, z.string().max(max).optional());

const requiredText = (max: number, min = 1) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : value),
    z.string().min(min).max(max),
  );

const clientCountSchema = z.preprocess((value) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return value;
}, z.number().int().min(0).max(100000).optional());

const consentSchema = z.preprocess(
  (value) => value === true || value === 'true' || value === 'on' || value === '1' || value === 1,
  z.literal(true, { message: 'Consent is required to join the waitlist.' }),
);

export const waitlistRoleSchema = z.enum(['agency', 'freelancer', 'developer', 'other']);

export type WaitlistRole = z.infer<typeof waitlistRoleSchema>;

export const waitlistSchema = z
  .object({
    email: emailSchema,
    role: waitlistRoleSchema,
    client_count: clientCountSchema,
    current_tool: optionalText(500),
    main_pain: requiredText(500, 2),
    willingness_to_pay: requiredText(500, 1),
    source: optionalText(100),
    consent: consentSchema,
    website: z.string().max(200).optional(),
  })
  .superRefine((value, ctx) => {
    if (
      (value.role === 'agency' || value.role === 'freelancer') &&
      value.client_count === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['client_count'],
        message: 'Number of clients is required for agencies and freelancers.',
      });
    }
  });

export type WaitlistInput = z.infer<typeof waitlistSchema>;

export type RuleType = 'ignore_line_contains' | 'ignore_regex';

export const ruleTypeSchema = z.enum(['ignore_line_contains', 'ignore_regex']);

export const rulePatternLimits = {
  ignore_line_contains: 500,
  ignore_regex: 200,
} as const;

export function isDangerousRegex(pattern: string): boolean {
  // Backreferences can force exponential work in some engines.
  if (/\\[1-9]/.test(pattern)) return true;
  // Nested quantifiers such as (a+)+ or (a*)*.
  if (/\([^)]*[*+{][^)]*\)[*+{]/.test(pattern)) return true;
  // Adjacent quantifiers such as a++ or a**.
  if (/[*+?]\s*[*+?]/.test(pattern)) return true;
  return false;
}

export function validateRulePattern(
  type: RuleType,
  pattern: string,
): { ok: true } | { ok: false; message: string; code: 'invalid_rule' | 'pattern_too_complex' } {
  const limit = rulePatternLimits[type];
  if (pattern.trim().length === 0) {
    return { ok: false, code: 'invalid_rule', message: 'Pattern is required.' };
  }
  if (pattern.length > limit) {
    return {
      ok: false,
      code: 'invalid_rule',
      message: `Pattern must be at most ${limit} characters.`,
    };
  }

  if (type === 'ignore_regex') {
    if (isDangerousRegex(pattern)) {
      return {
        ok: false,
        code: 'pattern_too_complex',
        message: 'Pattern contains a dangerous or unsupported construct.',
      };
    }
    try {
      new RegExp(pattern);
    } catch {
      return {
        ok: false,
        code: 'invalid_rule',
        message: 'Pattern is not a valid regular expression.',
      };
    }
  }

  return { ok: true };
}
