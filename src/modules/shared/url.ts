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

function ipv4ToHextets(parts: number[]): string[] {
  return [((parts[0]! << 8) | parts[1]!).toString(16), ((parts[2]! << 8) | parts[3]!).toString(16)];
}

/**
 * Parses an IPv6 literal (without brackets) into eight 16-bit pieces.
 * Returns null when the value is not a valid IPv6 address.
 */
function parseIpv6(host: string): number[] | null {
  let value = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!value.includes(':')) return null;
  if (value.includes('%')) return null;

  const lastColon = value.lastIndexOf(':');
  const tail = value.slice(lastColon + 1);
  if (tail.includes('.')) {
    const ipv4 = parseIpv4(tail);
    if (!ipv4) return null;
    const hextets = ipv4ToHextets(ipv4);
    value = `${value.slice(0, lastColon + 1)}${hextets[0]}:${hextets[1]}`;
  }

  const doubleIndex = value.indexOf('::');
  if (doubleIndex !== -1 && value.indexOf('::', doubleIndex + 1) !== -1) return null;

  let left: string[];
  let right: string[];
  if (doubleIndex === -1) {
    left = value.split(':');
    right = [];
    if (left.length !== 8) return null;
  } else {
    const leftRaw = value.slice(0, doubleIndex);
    const rightRaw = value.slice(doubleIndex + 2);
    left = leftRaw.length > 0 ? leftRaw.split(':') : [];
    right = rightRaw.length > 0 ? rightRaw.split(':') : [];
    if (left.length + right.length > 7) return null;
  }

  const parseGroup = (group: string): number | null => {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    return Number.parseInt(group, 16);
  };

  const groups: number[] = [];
  for (const group of left) {
    const parsed = parseGroup(group);
    if (parsed === null) return null;
    groups.push(parsed);
  }
  if (doubleIndex !== -1) {
    const missing = 8 - left.length - right.length;
    for (let index = 0; index < missing; index += 1) groups.push(0);
  }
  for (const group of right) {
    const parsed = parseGroup(group);
    if (parsed === null) return null;
    groups.push(parsed);
  }
  return groups.length === 8 ? groups : null;
}

function isPrivateIpv6(host: string): boolean {
  if (!host.includes(':')) return false;
  const groups = parseIpv6(host);
  if (!groups) return true;
  const [first, second, third, fourth, fifth] = groups as [
    number,
    number,
    number,
    number,
    number,
    ...number[],
  ];

  // ::/96 (unspecified, loopback, IPv4-compatible) and IPv4-mapped/translated prefixes.
  if (first === 0 && second === 0 && third === 0 && fourth === 0) {
    if (fifth === 0 || fifth === 0xffff) return true;
  }
  // fc00::/7 unique local.
  if ((first & 0xfe00) === 0xfc00) return true;
  // fe80::/10 link-local and fec0::/10 site-local.
  if ((first & 0xffc0) === 0xfe80 || (first & 0xffc0) === 0xfec0) return true;
  // ff00::/8 multicast.
  if ((first & 0xff00) === 0xff00) return true;
  // 64:ff9b::/96 and 64:ff9b:1::/48 NAT64 prefixes.
  if (first === 0x0064 && second === 0xff9b) return true;
  // 2002::/16 6to4 relays.
  if (first === 0x2002) return true;
  // 100::/64 discard-only prefix.
  if (first === 0x0100 && second === 0 && third === 0 && fourth === 0) return true;
  return false;
}

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.localdomain',
  '.internal',
  '.home.arpa',
  '.lan',
  '.corp',
  '.svc',
  '.cluster.local',
];

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost') return true;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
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
