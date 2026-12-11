import { BadRequestException } from '@nestjs/common';

const SIMPLE_SQL_PATTERNS = [
  /\bunion[ \t]+select\b/gi,
  /\bdrop[ \t]+table\b/gi,
  /\binsert[ \t]+into\b/gi,
  /\bdelete[ \t]+from\b/gi,
];

function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

function stripScriptTags(raw: string): string {
  const lower = raw.toLowerCase();
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const start = lower.indexOf('<script', i);
    if (start === -1) {
      out += raw.slice(i);
      break;
    }
    const end = lower.indexOf('</script>', start + 7);
    if (end === -1) {
      out += raw.slice(i);
      break;
    }
    out += raw.slice(i, start);
    i = end + 9;
  }
  return out;
}

function stripInlineEventHandlers(raw: string): string {
  const lower = raw.toLowerCase();
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const idx = lower.indexOf('on', i);
    if (idx === -1) {
      out += raw.slice(i);
      break;
    }
    let j = idx + 2;
    while (j < raw.length && isWordChar(raw[j])) j++;
    if (j > idx + 2) {
      let k = j;
      while (k < raw.length && (raw[k] === ' ' || raw[k] === '\t' || raw[k] === '\r' || raw[k] === '\n')) k++;
      if (k < raw.length && raw[k] === '=') {
        out += raw.slice(i, idx);
        i = k + 1;
        continue;
      }
    }
    out += raw.slice(i, j);
    i = j;
  }
  return out;
}

function stripSqlSpan(raw: string, startWord: string, endWord: string): string {
  const lower = raw.toLowerCase();
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const start = lower.indexOf(startWord, i);
    if (start === -1) {
      out += raw.slice(i);
      break;
    }
    const startAfter = start + startWord.length;
    const validStart =
      !isWordChar(raw[start - 1]) &&
      startAfter < raw.length &&
      /\s/.test(raw[startAfter]);
    if (!validStart) {
      out += raw.slice(i, startAfter);
      i = startAfter;
      continue;
    }
    // Find matching endWord on the same line (preceded by whitespace, followed by word boundary)
    const lineEnd = raw.indexOf('\n', startAfter);
    const searchLimit = lineEnd === -1 ? raw.length : lineEnd;
    let foundEnd = -1;
    let cursor = startAfter;
    while (cursor < searchLimit) {
      const pos = lower.indexOf(endWord, cursor);
      if (pos === -1 || pos >= searchLimit) break;
      const endAfter = pos + endWord.length;
      if (/\s/.test(raw[pos - 1]) && !isWordChar(raw[endAfter])) {
        foundEnd = endAfter;
      }
      cursor = endAfter;
    }
    if (foundEnd !== -1) {
      out += raw.slice(i, start);
      i = foundEnd;
    } else {
      out += raw.slice(i, startAfter);
      i = startAfter;
    }
  }
  return out;
}

export function sanitizeString(input: string | null | undefined, maxLength = 5000): string | null {
  return sanitize(input, maxLength);
}

function stripHtmlTags(raw: string): string {
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const lt = raw.indexOf('<', i);
    if (lt === -1) {
      out += raw.slice(i);
      break;
    }
    const gt = raw.indexOf('>', lt + 1);
    if (gt === -1) {
      out += raw.slice(i);
      break;
    }
    out += raw.slice(i, lt);
    i = gt + 1;
  }
  return out;
}

export function sanitize(input: string | null | undefined, maxLength = 5000): string | null {
  if (input === null || input === undefined) return null;
  let value = stripHtmlTags(String(input));
  value = stripScriptTags(value);
  value = value.replace(/(?:javascript|data|vbscript):/gi, '');
  value = stripInlineEventHandlers(value);
  for (const pat of SIMPLE_SQL_PATTERNS) value = value.replace(pat, '');
  value = stripSqlSpan(value, 'select', 'from');
  value = stripSqlSpan(value, 'update', 'set');
  value = value.replace(/\/\*|\*\//g, '').replace(/;[ \t]*--/g, '').replace(/--/g, '');
  value = value.trim();
  if (value.length > maxLength) value = value.slice(0, maxLength);
  return value || null;
}

export function sanitizeRequired(input: string | null | undefined, fieldName: string, maxLength = 5000): string {
  const cleaned = sanitize(input, maxLength);
  if (!cleaned) {
    throw new BadRequestException(`${fieldName} is required`);
  }
  return cleaned;
}

export function sanitizeObject<T extends Record<string, unknown>>(obj: T, maxLength = 5000): T {
  if (!obj || typeof obj !== 'object') return obj;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string') {
      out[k] = sanitize(v, maxLength);
    } else if (Array.isArray(v)) {
      out[k] = v.map((item) => (typeof item === 'string' ? sanitize(item, maxLength) : item));
    } else if (v && typeof v === 'object') {
      out[k] = sanitizeObject(v as Record<string, unknown>, maxLength);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}
