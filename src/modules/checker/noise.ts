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
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function containsLiteral(segment: string, pattern: string): boolean {
  return segment.includes(pattern);
}

function matchesRegex(segment: string, pattern: string): boolean {
  try {
    // Pattern was validated with isDangerousRegex() before storage.
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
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

  const lines = splitNoiseSegments(text);
  if (lines.length === 0) {
    return { text, removedLines: 0 };
  }

  let removedLines = 0;
  const kept: string[] = [];

  for (const line of lines) {
    let removed = false;
    for (const rule of rules) {
      try {
        if (isNoiseLine(line, rule)) {
          removed = true;
          break;
        }
      } catch {
        // Runtime rule failures must never abort the monitor check.
        continue;
      }
    }
    if (removed) {
      removedLines += 1;
    } else {
      kept.push(line);
    }
  }

  if (removedLines === 0) {
    return { text, removedLines: 0 };
  }

  return { text: kept.join('\n').trim(), removedLines };
}

export function previewNoiseRules(
  text: string,
  rules: NoiseRuleInput[],
): { filtered: string; removedLines: number } {
  const result = applyNoiseRules(text, rules);
  return { filtered: result.text, removedLines: result.removedLines };
}
