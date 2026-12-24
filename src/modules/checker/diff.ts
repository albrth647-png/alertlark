const MAX_DIFF_CHARS = 4000;
const MAX_SEGMENT_CHARS = 900;
const MAX_SEGMENTS = 400;

function clip(value: string): string {
  if (value.length <= MAX_SEGMENT_CHARS) return value;
  return `${value.slice(0, MAX_SEGMENT_CHARS)}…`;
}

function splitSegments(text: string): string[] {
  const matches = text.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return text.trim().length > 0 ? [text.trim()] : [];
  return matches.map((segment) => segment.trim()).filter((segment) => segment.length > 0);
}

function segmentDiff(previous: string, current: string): string {
  const oldSegments = splitSegments(previous);
  const newSegments = splitSegments(current);

  let prefix = 0;
  const minLength = Math.min(oldSegments.length, newSegments.length);
  while (prefix < minLength && oldSegments[prefix] === newSegments[prefix]) prefix += 1;

  let suffix = 0;
  while (
    suffix < minLength - prefix &&
    oldSegments[oldSegments.length - 1 - suffix] === newSegments[newSegments.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const removed = oldSegments.slice(prefix, oldSegments.length - suffix);
  const added = newSegments.slice(prefix, newSegments.length - suffix);
  if (removed.length === 0 && added.length === 0) return '';

  const lines: string[] = [];
  if (prefix > 0) lines.push(`  ${clip(oldSegments[prefix - 1]!)}`);
  for (const segment of removed) lines.push(`- ${clip(segment)}`);
  for (const segment of added) lines.push(`+ ${clip(segment)}`);
  if (suffix > 0) lines.push(`  ${clip(oldSegments[oldSegments.length - suffix]!)}`);
  return lines.join('\n');
}

function clippedRegionDiff(previous: string, current: string): string {
  let start = 0;
  const minLength = Math.min(previous.length, current.length);
  while (start < minLength && previous[start] === current[start]) start += 1;
  let end = 0;
  while (
    end < minLength - start &&
    previous[previous.length - 1 - end] === current[current.length - 1 - end]
  ) {
    end += 1;
  }
  const removed = previous.slice(start, previous.length - end);
  const added = current.slice(start, current.length - end);
  const lines: string[] = [];
  if (removed.length > 0) lines.push(`- ${clip(removed)}`);
  if (added.length > 0) lines.push(`+ ${clip(added)}`);
  return lines.join('\n');
}

/**
 * Produces a readable, bounded diff between the previous baseline content and the new content.
 * Splits content into sentence-like segments and lists removed and added segments.
 */
export function computeDiff(previous: string, current: string): string {
  if (previous === current) return '';
  const oldSegments = splitSegments(previous);
  const newSegments = splitSegments(current);
  const diff =
    oldSegments.length > MAX_SEGMENTS || newSegments.length > MAX_SEGMENTS
      ? clippedRegionDiff(previous, current)
      : segmentDiff(previous, current);
  if (diff.length <= MAX_DIFF_CHARS) return diff;
  return `${diff.slice(0, MAX_DIFF_CHARS)}\n… (truncated)`;
}
