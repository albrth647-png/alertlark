// C12: safe parser for Sitemap, RSS and Atom Radar documents.
// No DOM/DOMParser dependency: a small strict XML tokenizer extracts only the
// fields the Radar needs, rejects DTD/entities and enforces structural limits.

export type RadarMode = 'auto' | 'sitemap' | 'feed';
export type RadarFormat = 'sitemap' | 'sitemapindex' | 'rss' | 'atom';

export type RadarParseError =
  | 'not_xml'
  | 'malformed_xml'
  | 'forbidden_doctype'
  | 'unsupported_format'
  | 'format_mismatch'
  | 'too_large'
  | 'too_many_entries'
  | 'too_complex'
  | 'no_entries';

export type RadarParseResult =
  { ok: true; format: RadarFormat; entries: string[] } | { ok: false; reason: RadarParseError };

export const MAX_RADAR_XML_BYTES = 1024 * 1024;
export const MAX_RADAR_ENTRIES = 2000;
export const MAX_RADAR_OUTPUT_LENGTH = 200 * 1024;
const MAX_XML_DEPTH = 64;
const MAX_XML_ELEMENTS = 50_000;

interface XmlElement {
  name: string;
  local: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

class XmlError extends Error {
  constructor(readonly reason: RadarParseError) {
    super(reason);
  }
}

function decodeXmlEntities(input: string): string {
  let output = '';
  let cursor = 0;
  while (cursor < input.length) {
    const amp = input.indexOf('&', cursor);
    if (amp === -1) {
      output += input.slice(cursor);
      break;
    }
    output += input.slice(cursor, amp);
    const semi = input.indexOf(';', amp + 1);
    if (semi === -1 || semi - amp > 16) throw new XmlError('malformed_xml');
    const entity = input.slice(amp + 1, semi);
    if (entity === 'amp') output += '&';
    else if (entity === 'lt') output += '<';
    else if (entity === 'gt') output += '>';
    else if (entity === 'quot') output += '"';
    else if (entity === 'apos') output += "'";
    else if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const hex = entity.slice(2);
      if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) throw new XmlError('malformed_xml');
      output += codePoint(Number.parseInt(hex, 16));
    } else if (entity.startsWith('#')) {
      const dec = entity.slice(1);
      if (!/^[0-9]{1,7}$/.test(dec)) throw new XmlError('malformed_xml');
      output += codePoint(Number.parseInt(dec, 10));
    } else {
      throw new XmlError('malformed_xml');
    }
    cursor = semi + 1;
  }
  return output;
}

function codePoint(value: number): string {
  if (
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 0x10ffff ||
    (value >= 0xd800 && value <= 0xdfff)
  ) {
    throw new XmlError('malformed_xml');
  }
  return String.fromCodePoint(value);
}

function localName(name: string): string {
  const separator = name.lastIndexOf(':');
  return separator === -1 ? name : name.slice(separator + 1);
}

function validName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(name);
}

function findMarkupEnd(input: string, start: number, stop: string): number {
  const index = input.indexOf(stop, start);
  if (index === -1) throw new XmlError('malformed_xml');
  return index;
}

function parseXml(input: string): XmlElement {
  let index = input.charCodeAt(0) === 0xfeff ? 1 : 0;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  let elementCount = 0;

  const appendText = (raw: string, decode: boolean) => {
    if (raw.length === 0) return;
    const text = decode ? decodeXmlEntities(raw) : raw;
    const current = stack[stack.length - 1];
    if (!current) {
      if (text.trim().length > 0) throw new XmlError('malformed_xml');
      return;
    }
    current.text += text;
  };

  while (index < input.length) {
    const char = input[index];
    if (char !== '<') {
      const next = input.indexOf('<', index);
      const end = next === -1 ? input.length : next;
      appendText(input.slice(index, end), true);
      index = end;
      continue;
    }

    if (input.startsWith('<!--', index)) {
      const end = findMarkupEnd(input, index + 4, '-->');
      index = end + 3;
      continue;
    }
    if (input.startsWith('<![CDATA[', index)) {
      if (stack.length === 0) throw new XmlError('malformed_xml');
      const end = findMarkupEnd(input, index + 9, ']]>');
      appendText(input.slice(index + 9, end), false);
      index = end + 3;
      continue;
    }
    if (input.startsWith('<?', index)) {
      const end = findMarkupEnd(input, index + 2, '?>');
      index = end + 2;
      continue;
    }
    if (input.startsWith('<!', index)) {
      const upper = input.slice(index, index + 12).toUpperCase();
      if (upper.startsWith('<!DOCTYPE') || upper.startsWith('<!ENTITY')) {
        throw new XmlError('forbidden_doctype');
      }
      throw new XmlError('malformed_xml');
    }
    if (input.startsWith('</', index)) {
      const end = findMarkupEnd(input, index + 2, '>');
      const name = input.slice(index + 2, end).trim();
      if (!validName(name)) throw new XmlError('malformed_xml');
      const current = stack.pop();
      if (!current || current.name !== name) throw new XmlError('malformed_xml');
      if (stack.length === 0) root = current;
      index = end + 1;
      continue;
    }

    // Opening tag with attributes.
    let cursor = index + 1;
    const nameStart = cursor;
    while (cursor < input.length && !/[\s/>]/.test(input[cursor] ?? '')) cursor += 1;
    const name = input.slice(nameStart, cursor);
    if (!validName(name)) throw new XmlError('malformed_xml');
    const attrs: Record<string, string> = {};
    let selfClosing = false;
    let closed = false;
    while (cursor < input.length) {
      while (cursor < input.length && /\s/.test(input[cursor] ?? '')) cursor += 1;
      const ch = input[cursor];
      if (ch === '>') {
        cursor += 1;
        closed = true;
        break;
      }
      if (ch === '/' && input[cursor + 1] === '>') {
        cursor += 2;
        selfClosing = true;
        closed = true;
        break;
      }
      const attrStart = cursor;
      while (cursor < input.length && !/[\s=/>]/.test(input[cursor] ?? '')) cursor += 1;
      const attrName = input.slice(attrStart, cursor);
      if (!validName(attrName)) throw new XmlError('malformed_xml');
      while (cursor < input.length && /\s/.test(input[cursor] ?? '')) cursor += 1;
      if (input[cursor] !== '=') throw new XmlError('malformed_xml');
      cursor += 1;
      while (cursor < input.length && /\s/.test(input[cursor] ?? '')) cursor += 1;
      const quote = input[cursor];
      if (quote !== '"' && quote !== "'") throw new XmlError('malformed_xml');
      const valueEnd = input.indexOf(quote, cursor + 1);
      if (valueEnd === -1) throw new XmlError('malformed_xml');
      const rawValue = input.slice(cursor + 1, valueEnd);
      if (rawValue.includes('<')) throw new XmlError('malformed_xml');
      attrs[attrName] = decodeXmlEntities(rawValue);
      cursor = valueEnd + 1;
    }
    if (!closed) throw new XmlError('malformed_xml');

    const element: XmlElement = {
      name,
      local: localName(name),
      attrs,
      children: [],
      text: '',
    };
    elementCount += 1;
    if (elementCount > MAX_XML_ELEMENTS) throw new XmlError('too_complex');
    if (stack.length >= MAX_XML_DEPTH) throw new XmlError('too_complex');
    const parent = stack[stack.length - 1];
    if (parent) {
      parent.children.push(element);
    } else {
      if (root) throw new XmlError('malformed_xml');
      root = element;
    }
    if (!selfClosing) stack.push(element);
    index = cursor;
  }

  if (stack.length > 0) throw new XmlError('malformed_xml');
  if (!root) throw new XmlError('not_xml');
  return root;
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function fullText(element: XmlElement): string {
  let output = element.text;
  for (const child of element.children) output += fullText(child);
  return output;
}

function childText(element: XmlElement, local: string): string {
  for (const child of element.children) {
    if (child.local.toLowerCase() === local) return normalizeText(fullText(child));
  }
  return '';
}

function childrenByLocal(element: XmlElement, local: string): XmlElement[] {
  return element.children.filter((child) => child.local.toLowerCase() === local);
}

function normalizeUrl(raw: string): string | null {
  const value = raw.replace(/\s+/g, '');
  if (value.length === 0 || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return value;
}

function stripControlCharacters(value: string): string {
  let output = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code >= 0x20 && code !== 0x7f) output += char;
  }
  return output;
}

function normalizeDate(raw: string): string {
  const value = stripControlCharacters(normalizeText(raw));
  return value.slice(0, 200);
}

function attrValue(element: XmlElement, local: string): string {
  const target = local.toLowerCase();
  for (const [key, value] of Object.entries(element.attrs)) {
    if (localName(key).toLowerCase() === target) return value;
  }
  return '';
}

function isAtomAlternateLink(element: XmlElement): boolean {
  const rel = attrValue(element, 'rel').toLowerCase();
  return rel === '' || rel === 'alternate';
}

export function parseRadarDocument(text: string, mode: RadarMode = 'auto'): RadarParseResult {
  if (new TextEncoder().encode(text).length > MAX_RADAR_XML_BYTES) {
    return { ok: false, reason: 'too_large' };
  }
  if (text.trim().length === 0) return { ok: false, reason: 'not_xml' };

  let root: XmlElement;
  try {
    root = parseXml(text);
  } catch (error) {
    if (error instanceof XmlError) return { ok: false, reason: error.reason };
    return { ok: false, reason: 'malformed_xml' };
  }

  const rootName = root.local.toLowerCase();
  let format: RadarFormat;
  if (rootName === 'urlset') format = 'sitemap';
  else if (rootName === 'sitemapindex') format = 'sitemapindex';
  else if (rootName === 'rss') format = 'rss';
  else if (rootName === 'feed') format = 'atom';
  else return { ok: false, reason: 'unsupported_format' };

  if (mode === 'sitemap' && format !== 'sitemap' && format !== 'sitemapindex') {
    return { ok: false, reason: 'format_mismatch' };
  }
  if (mode === 'feed' && format !== 'rss' && format !== 'atom') {
    return { ok: false, reason: 'format_mismatch' };
  }

  const entries = new Map<string, string>();
  let limitExceeded = false;
  const addEntry = (rawUrl: string, label: string, rawDate: string, extras: string[] = []) => {
    const url = normalizeUrl(rawUrl);
    if (!url) return;
    const date = normalizeDate(rawDate);
    const parts: string[] = [];
    if (date) parts.push(`${label}=${date}`);
    for (const extra of extras) {
      const normalizedExtra = stripControlCharacters(normalizeText(extra));
      if (normalizedExtra.length > 0) parts.push(normalizedExtra);
    }
    const line = parts.length > 0 ? `${url} | ${parts.join(' | ')}` : url;
    const existing = entries.get(url);
    if (!existing) {
      if (entries.size >= MAX_RADAR_ENTRIES) {
        limitExceeded = true;
        return;
      }
      entries.set(url, line);
      return;
    }
    if (!existing.includes(' | ') && date) entries.set(url, line);
  };

  if (format === 'sitemap' || format === 'sitemapindex') {
    const entryName = format === 'sitemap' ? 'url' : 'sitemap';
    for (const child of childrenByLocal(root, entryName)) {
      const loc = childText(child, 'loc');
      if (loc.length === 0) continue;
      const extras: string[] = [];
      const priority = childText(child, 'priority');
      const changefreq = childText(child, 'changefreq');
      if (priority.length > 0) extras.push(`priority=${priority}`);
      if (changefreq.length > 0) extras.push(`changefreq=${changefreq}`);
      addEntry(loc, 'lastmod', childText(child, 'lastmod'), extras);
    }
  } else if (format === 'rss') {
    const channels = childrenByLocal(root, 'channel');
    const scopes = channels.length > 0 ? channels : [root];
    for (const scope of scopes) {
      for (const item of childrenByLocal(scope, 'item')) {
        const linkElements = childrenByLocal(item, 'link');
        let link = childText(item, 'link');
        if (link.length === 0) {
          for (const element of linkElements) {
            link = attrValue(element, 'href');
            if (link.length > 0) break;
          }
        }
        if (link.length === 0) {
          for (const guid of childrenByLocal(item, 'guid')) {
            if (attrValue(guid, 'ispermalink').toLowerCase() !== 'false') {
              link = normalizeText(fullText(guid));
            }
            if (link.length > 0) break;
          }
        }
        if (link.length === 0) continue;
        const date =
          childText(item, 'pubdate') || childText(item, 'published') || childText(item, 'date');
        addEntry(link, 'pubDate', date);
      }
    }
  } else {
    for (const entry of childrenByLocal(root, 'entry')) {
      const links = childrenByLocal(entry, 'link');
      let link = '';
      let fallback = '';
      for (const element of links) {
        const href = attrValue(element, 'href');
        if (href.length === 0) continue;
        if (isAtomAlternateLink(element)) {
          link = href;
          break;
        }
        if (fallback.length === 0) fallback = href;
      }
      if (link.length === 0) link = fallback;
      if (link.length === 0) {
        for (const element of links) {
          const textValue = normalizeText(fullText(element));
          if (textValue.length > 0) {
            link = textValue;
            break;
          }
        }
      }
      if (link.length === 0) continue;
      const date = childText(entry, 'updated') || childText(entry, 'published');
      addEntry(link, 'updated', date);
    }
  }

  if (limitExceeded) return { ok: false, reason: 'too_many_entries' };
  if (entries.size === 0) return { ok: false, reason: 'no_entries' };
  const sorted = [...entries.values()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { ok: true, format, entries: sorted };
}

export function looksLikeRadarXml(text: string): boolean {
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  return /^<(?:\?xml|(?:[A-Za-z_][A-Za-z0-9_.-]*:)?(?:urlset|sitemapindex|rss|feed)\b)/i.test(
    trimmed,
  );
}

export function parseSitemapOrFeed(text: string): string[] | null {
  if (!looksLikeRadarXml(text)) return null;
  const result = parseRadarDocument(text, 'auto');
  return result.ok ? result.entries : null;
}
