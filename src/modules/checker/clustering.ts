// MinHash + LSH helpers for C3 clustering.
// We keep 128 min-hash values computed over 3-word shingles.

const SHINGLE_SIZE = 3;
const NUM_HASHES = 128;
const LSH_BANDS = 16;
const ROWS_PER_BAND = NUM_HASHES / LSH_BANDS; // 8

function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function shingles(words: string[]): string[] {
  const out: string[] = [];
  if (words.length < SHINGLE_SIZE) {
    if (words.length > 0) out.push(words.join(' '));
    return out;
  }
  for (let i = 0; i <= words.length - SHINGLE_SIZE; i++) {
    out.push(words.slice(i, i + SHINGLE_SIZE).join(' '));
  }
  return out;
}

// Deterministic hash with seed (FNV-1a variant).
function hashString(value: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function computeMinHash(text: string): number[] {
  const words = normalize(text);
  const sh = shingles(words);
  const sig: number[] = new Array(NUM_HASHES).fill(0xffffffff);
  if (sh.length === 0) return sig;
  for (let k = 0; k < NUM_HASHES; k++) {
    let min = 0xffffffff;
    for (const s of sh) {
      const h = hashString(s, k + 1);
      if (h < min) min = h;
    }
    sig[k] = min;
  }
  return sig;
}

export function signatureSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let equal = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) equal++;
  }
  return equal / a.length;
}

// LSH: returns band keys; two signatures sharing any band key are candidates.
export function lshBands(sig: number[]): string[] {
  const bands: string[] = [];
  for (let b = 0; b < LSH_BANDS; b++) {
    const slice = sig.slice(b * ROWS_PER_BAND, (b + 1) * ROWS_PER_BAND);
    bands.push(`${b}:${slice.join(',')}`);
  }
  return bands;
}

export function signaturesCandidatePair(a: number[], b: number[]): boolean {
  const ba = lshBands(a);
  const bb = lshBands(b);
  for (let i = 0; i < ba.length; i++) {
    if (ba[i] === bb[i]) return true;
  }
  return false;
}
