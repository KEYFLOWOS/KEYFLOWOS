/**
 * Server-side HTML, URL, CSS color, and CSV formula sanitization utilities.
 *
 * Zero external dependencies. Used across server-rendered email templates,
 * HTML report/unsubscribe responses, and CSV exports to prevent HTML/XSS
 * injection, CSS breakout, `javascript:` URL injection, and spreadsheet
 * formula injection.
 */

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes all five HTML-significant characters for safe text or attribute interpolation. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/** Escapes HTML and converts newlines to `<br>` safely. */
export function escapeHtmlWithBreaks(value: unknown): string {
  return escapeHtml(value).replace(/\r?\n/g, '<br>');
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** Allows only strict hex color codes for inline email CSS interpolation. */
export function safeCssColor(value: string | null | undefined, fallback = '#F97316'): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

/**
 * Validates that a URL uses an explicit `http:` or `https:` scheme and returns
 * its HTML-escaped serialized string, or `null` if invalid/unsafe (`javascript:`,
 * `data:`, relative control-char payloads, etc.).
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return escapeHtml(parsed.toString());
  } catch {
    return null;
  }
}

const PLAIN_NEGATIVE_NUMBER_RE = /^-\d+(?:\.\d+)?$/;
const CSV_FORMULA_PREFIX_RE = /^[\s]*[=+@\t\r]/;
const CSV_MINUS_PREFIX_RE = /^[\s]*-/;

/**
 * RFC-4180 CSV cell encoder with spreadsheet formula injection neutralization.
 * Numeric values (and plain negative numeric strings like `"-42.50"`) remain
 * untouched; string cells beginning with `=`, `+`, `@`, `\t`, `\r`, or a
 * non-numeric `-` prefix are prefixed with `'` so Excel/Sheets treat them as
 * literal text.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let s = String(value);
  if (
    CSV_FORMULA_PREFIX_RE.test(s) ||
    (CSV_MINUS_PREFIX_RE.test(s) && !PLAIN_NEGATIVE_NUMBER_RE.test(s.trim()))
  ) {
    s = `'${s}`;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
