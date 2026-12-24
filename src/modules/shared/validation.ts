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
  if (/\\[1-9]/.test(pattern) || /\\k</.test(pattern)) return true;
  // Reject lookbehinds, lookaheads and named groups; keep the supported surface small.
  if (/\(\?/.test(pattern) && !/\(\?:/.test(pattern)) return true;
  if (/\(\?<[=!A-Za-z]/.test(pattern)) return true;

  let inClass = false;
  let prevWasQuantifier = false;
  let prevWasQuantifiedGroup = false;
  let wildcardQuantifiers = 0;
  const stack: Array<{ quantifier: boolean; alternation: boolean }> = [];

  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index]!;
    if (char === '\\') {
      index += 1;
      prevWasQuantifier = false;
      prevWasQuantifiedGroup = false;
      continue;
    }
    if (inClass) {
      if (char === ']') inClass = false;
      continue;
    }
    if (char === '[') {
      inClass = true;
      prevWasQuantifier = false;
      prevWasQuantifiedGroup = false;
      continue;
    }
    if (char === '(') {
      if (pattern[index + 1] === '?') {
        if (pattern[index + 2] !== ':') return true;
        stack.push({ quantifier: false, alternation: false });
        index += 2;
      } else {
        stack.push({ quantifier: false, alternation: false });
      }
      prevWasQuantifier = false;
      prevWasQuantifiedGroup = false;
      continue;
    }
    if (char === ')') {
      const group = stack.pop();
      const dangerous = Boolean(group && (group.quantifier || group.alternation));
      if (dangerous && stack.length > 0) {
        stack[stack.length - 1]!.quantifier = true;
      }
      prevWasQuantifiedGroup = dangerous;
      prevWasQuantifier = false;
      continue;
    }
    if (char === '|') {
      if (stack.length > 0) stack[stack.length - 1]!.alternation = true;
      prevWasQuantifier = false;
      prevWasQuantifiedGroup = false;
      continue;
    }
    if (char === '*' || char === '+' || char === '?') {
      if (prevWasQuantifier) {
        if (char === '?') {
          // Lazy modifier such as a+? or a*?.
          continue;
        }
        return true;
      }
      if (prevWasQuantifiedGroup) return true;
      if (char !== '?' && pattern[index - 1] === '.') {
        wildcardQuantifiers += 1;
        if (wildcardQuantifiers > 1) return true;
      }
      prevWasQuantifier = true;
      prevWasQuantifiedGroup = false;
      if (stack.length > 0) stack[stack.length - 1]!.quantifier = true;
      continue;
    }
    if (char === '{') {
      const match = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(index));
      if (match) {
        if (prevWasQuantifier || prevWasQuantifiedGroup) return true;
        const min = Number(match[1]);
        const max =
          match[2] === undefined
            ? min
            : match[2] === ''
              ? Number.POSITIVE_INFINITY
              : Number(match[2]);
        if (!Number.isFinite(min) || min > 500 || max > 500 || max < min) return true;
        if (pattern[index - 1] === '.') {
          wildcardQuantifiers += 1;
          if (wildcardQuantifiers > 1) return true;
        }
        prevWasQuantifier = true;
        prevWasQuantifiedGroup = false;
        if (stack.length > 0) stack[stack.length - 1]!.quantifier = true;
        index += match[0].length - 1;
        continue;
      }
    }
    prevWasQuantifier = false;
    prevWasQuantifiedGroup = false;
  }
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
