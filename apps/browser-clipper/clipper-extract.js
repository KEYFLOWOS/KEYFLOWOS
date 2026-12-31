/**
 * KEYFLOW OS Sovereign Clipper — Pure On-Demand Active-Tab Extractor (UH-09).
 *
 * Security invariants:
 *   - Invoked ONLY on explicit user click via Manifest V3 `activeTab` + `scripting`.
 *   - Never reads document.cookie, localStorage, sessionStorage, or password inputs.
 *   - Strictly caps extracted text sizes so payloads stay bounded.
 */

export const MAX_TITLE_CHARS = 240;
export const MAX_SELECTION_CHARS = 8000;
export const MAX_EXCERPT_CHARS = 4000;

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const MONEY_RE = /(?:TT\$|US\$|J\$|BBD\$|EC\$|\$|£|€)\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?/gi;

export function sanitizeClipText(input, maxLen) {
  if (typeof input !== 'string') return '';
  return input
    .split('\0')
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function extractStructuredSignals(text) {
  const safe = typeof text === 'string' ? text : '';
  const emails = Array.from(new Set((safe.match(EMAIL_RE) ?? []).map((e) => e.toLowerCase()))).slice(0, 10);
  const phones = Array.from(new Set((safe.match(PHONE_RE) ?? []).map((p) => p.trim()))).slice(0, 10);
  const amounts = Array.from(new Set((safe.match(MONEY_RE) ?? []).map((m) => m.trim()))).slice(0, 10);
  return { emails, phones, amounts };
}

export function validateClipperEndpointUrl(rawOrigin) {
  let parsed;
  try {
    parsed = new URL(String(rawOrigin ?? '').trim());
  } catch {
    return { ok: false, error: 'KEYFLOW API origin must be a valid HTTPS URL' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'KEYFLOW API origin must use HTTPS' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    return { ok: false, error: `Origin host "${host}" is blocked by SSRF policy` };
  }
  return { ok: true, origin: parsed.origin };
}

/**
 * Pure extractor callable in tests or injected into the active tab on click.
 */
export function extractActiveTabClip(doc, win) {
  const href = String(win?.location?.href ?? doc?.URL ?? '');
  let safeUrl = '';
  try {
    const parsed = new URL(href);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      safeUrl = parsed.href;
    }
  } catch {
    safeUrl = '';
  }

  const title = sanitizeClipText(String(doc?.title ?? ''), MAX_TITLE_CHARS);
  const selectionRaw =
    typeof win?.getSelection === 'function' ? String(win.getSelection()?.toString() ?? '') : '';
  const selection = sanitizeClipText(selectionRaw, MAX_SELECTION_CHARS);

  const metaDescription =
    typeof doc?.querySelector === 'function'
      ? sanitizeClipText(
          String(doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? ''),
          600,
        )
      : '';

  const bodyText = sanitizeClipText(String(doc?.body?.innerText ?? ''), MAX_EXCERPT_CHARS);
  const primaryText = selection || metaDescription || bodyText;
  const signals = extractStructuredSignals(`${title}\n${primaryText}`);

  return {
    source: 'browser_clipper_mv3',
    capturedAtIso: new Date().toISOString(),
    url: safeUrl,
    title,
    selection,
    excerpt: primaryText.slice(0, MAX_EXCERPT_CHARS),
    signals,
  };
}
