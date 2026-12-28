import type { FeedItem } from './service';

export type FeedFormat = 'atom' | 'rss' | 'json';

export interface FeedDocument {
  tokenId: string;
  title: string;
  selfUrl: string;
  homeUrl: string;
  generatedAt: number;
  items: FeedItem[];
}

function stripInvalidXmlChars(value: string): string {
  let output = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    const allowed = code === 0x09 || code === 0x0a || code === 0x0d || code >= 0x20;
    if (allowed) output += char;
  }
  return output;
}

export function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function itemTitle(item: FeedItem): string {
  return item.expected ? `${item.monitor_name} (expected)` : item.monitor_name;
}

function itemContent(item: FeedItem): string {
  return item.diff && item.diff.length > 0 ? item.diff : 'No diff available.';
}

function renderAtom(document: FeedDocument): string {
  const entries = document.items
    .map((item) => {
      const expected = item.expected ? '\n    <category term="expected"/>' : '';
      return `  <entry>
    <id>urn:alertlark:event:${escapeXml(item.id)}</id>
    <title>${escapeXml(itemTitle(item))}</title>
    <link rel="alternate" href="${escapeXml(item.monitor_url)}"/>
    <updated>${new Date(item.created_at).toISOString()}</updated>${expected}
    <content type="text">${escapeXml(itemContent(item))}</content>
  </entry>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(document.title)}</title>
  <id>urn:alertlark:feed:${escapeXml(document.tokenId)}</id>
  <updated>${new Date(document.generatedAt).toISOString()}</updated>
  <link rel="self" type="application/atom+xml" href="${escapeXml(document.selfUrl)}"/>
  <link rel="alternate" href="${escapeXml(document.homeUrl)}"/>
${entries}${document.items.length > 0 ? '\n' : ''}</feed>
`;
}

function renderRss(document: FeedDocument): string {
  const items = document.items
    .map((item) => {
      const expected = item.expected ? '\n      <category>expected</category>' : '';
      return `    <item>
      <title>${escapeXml(itemTitle(item))}</title>
      <link>${escapeXml(item.monitor_url)}</link>
      <guid isPermaLink="false">${escapeXml(item.id)}</guid>
      <pubDate>${new Date(item.created_at).toUTCString()}</pubDate>
      <description>${escapeXml(itemContent(item))}</description>${expected}
    </item>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(document.title)}</title>
    <link>${escapeXml(document.homeUrl)}</link>
    <description>Verified changes from AlertLark.</description>
    <atom:link href="${escapeXml(document.selfUrl)}" rel="self" type="application/rss+xml"/>
${items}${document.items.length > 0 ? '\n' : ''}  </channel>
</rss>
`;
}

function renderJsonFeed(document: FeedDocument): string {
  return `${JSON.stringify(
    {
      version: 'https://jsonfeed.org/version/1.1',
      title: document.title,
      home_page_url: document.homeUrl,
      feed_url: document.selfUrl,
      items: document.items.map((item) => ({
        id: item.id,
        url: item.monitor_url,
        title: itemTitle(item),
        content_text: itemContent(item),
        date_published: new Date(item.created_at).toISOString(),
        tags: item.expected ? ['verified-change', 'expected'] : ['verified-change'],
        _alertlark: {
          monitor_id: item.monitor_id,
          monitor_name: item.monitor_name,
          client_label: item.client_label,
          previous_hash: item.previous_hash,
          current_hash: item.current_hash,
          expected: item.expected,
        },
      })),
    },
    null,
    2,
  )}\n`;
}

export function renderFeed(format: FeedFormat, document: FeedDocument): string {
  if (format === 'json') return renderJsonFeed(document);
  if (format === 'atom') return renderAtom(document);
  return renderRss(document);
}
