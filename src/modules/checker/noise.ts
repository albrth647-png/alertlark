const SEGMENT_PATTERN = /[^.!?]+[.!?]*\s*/g;

export interface NoiseRuleInput {
  type: 'ignore_line_contains' | 'ignore_regex';
  pattern: string;
  active?: number;
}

export interface NoiseApplyResult {
  text: string;
  removedLines: number;
}

export function splitNoiseSegments(text: string): string[] {
  const matches = text.match(SEGMENT_PATTERN);
  if (!matches) return text.trim().length > 0 ? [text.trim()] : [];
  return matches.map((segment) => segment.trim()).filter((segment) => segment.length > 0);
}

function containsLiteral(segment: string, pattern: string): boolean {
  return segment.includes(pattern);
}

function matchesRegex(segment: string, pattern: string): boolean {
  try {
    return new RegExp(pattern).test(segment);
  } catch {
    return false;
  }
}

export function isNoiseLine(segment: string, rule: NoiseRuleInput): boolean {
  try {
    if (rule.active === 0) return false;
    if (rule.type === 'ignore_line_contains') {
      return containsLiteral(segment, rule.pattern);
    }
    return matchesRegex(segment, rule.pattern);
  } catch {
    return false;
  }
}

export function applyNoiseRules(text: string, rules: NoiseRuleInput[]): NoiseApplyResult {
  if (text.trim().length === 0) {
    return { text, removedLines: 0 };
  }

  const segments = splitNoiseSegments(text);
  if (segments.length === 0) {
    return { text, removedLines: 0 };
  }

  let removedLines = 0;
  const kept: string[] = [];

  for (const segment of segments) {
    const removed = rules.some((rule) => isNoiseLine(segment, rule));
    if (removed) {
      removedLines += 1;
    } else {
      kept.push(segment);
    }
  }

  if (removedLines === 0) {
    return { text, removedLines: 0 };
  }

  const filtered = kept.join(' ').replace(/\s+/g, ' ').trim();
  return { text: filtered.length > 0 ? filtered : '', removedLines };
}

export function previewNoiseRules(
  text: string,
  rules: NoiseRuleInput[],
): { filtered: string; removedLines: number } {
  const result = applyNoiseRules(text, rules);
  return { filtered: result.text, removedLines: result.removedLines };
}
