const DEFAULT_ORIGIN = 'https://alertlark.relvidra.workers.dev';
const SECURITY_TXT_EXPIRES = '2027-12-30T00:00:00.000Z';
const SITEMAP_PATHS = ['/', '/sample-report', '/terms', '/privacy', '/refund-policy'];

function normalizeOrigin(appUrl?: string): string {
  const raw = (appUrl ?? '').trim();
  if (!raw) return DEFAULT_ORIGIN;
  return raw.replace(/\/+$/, '');
}

export function renderSecurityTxt(appUrl?: string, contactEmail?: string): string {
  const contact = (contactEmail ?? '').replace(/[\r\n]/g, '').trim() || 'sopothlark@gmail.com';
  const origin = normalizeOrigin(appUrl);
  return [
    `Contact: mailto:${contact}`,
    `Expires: ${SECURITY_TXT_EXPIRES}`,
    `Canonical: ${origin}/.well-known/security.txt`,
    'Preferred-Languages: es, en',
    '',
  ].join('\n');
}

export function renderRobotsTxt(appUrl?: string): string {
  const origin = normalizeOrigin(appUrl);
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /app',
    'Disallow: /admin',
    'Disallow: /api',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function renderSitemapXml(appUrl?: string): string {
  const origin = normalizeOrigin(appUrl);
  const urls = SITEMAP_PATHS.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
