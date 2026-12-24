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
