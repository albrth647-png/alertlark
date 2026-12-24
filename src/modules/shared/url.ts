export type UrlValidationResult = { ok: true; url: URL } | { ok: false; message: string };

const MAX_URL_LENGTH = 2048;

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const numbers: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    numbers.push(value);
  }
  return numbers;
}

function isPrivateIpv4(host: string): boolean {
  const parts = parseIpv4(host);
  if (!parts) return false;
  const [a, b, c] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpv6(host: string): boolean {
  const value = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!value.includes(':')) return false;
  if (
    value === '::' ||
    value === '::1' ||
    value === '0:0:0:0:0:0:0:0' ||
    value === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }
  if (value.startsWith('::ffff:')) return true;
  if (/^f[cd][0-9a-f]{0,2}:/.test(value)) return true;
  if (/^fe[89ab][0-9a-f]?:/.test(value)) return true;
  if (/^ff[0-9a-f]{0,2}:/.test(value)) return true;
  return false;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (isPrivateIpv4(host)) return true;
  if (isPrivateIpv6(host)) return true;
  if (!host.includes('.') && !host.includes(':')) return true;
  return false;
}

export function validatePublicUrl(raw: string): UrlValidationResult {
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_URL_LENGTH) {
    return { ok: false, message: 'URL must be between 1 and 2048 characters.' };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, message: 'URL is not valid.' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, message: 'URL must use http or https.' };
  }
  if (url.username.length > 0 || url.password.length > 0) {
    return { ok: false, message: 'URL must not contain credentials.' };
  }
  if (isPrivateHost(url.hostname)) {
    return { ok: false, message: 'URL must be public and must not target local or private hosts.' };
  }
  return { ok: true, url };
}
