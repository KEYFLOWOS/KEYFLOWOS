/**
 * Client-side URL, redirect, and HTML text sanitization helpers.
 *
 * Blocks `javascript:`, `data:`, `vbscript:`, protocol-relative `//`, and
 * control-character payloads across links, redirects, and printable popups.
 */

const SAFE_EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const SAFE_HTTP_PROTOCOLS = new Set(["http:", "https:"]);

/**
 * Validates an external link URL for `<a href={...}>`.
 * Returns the normalized URL string or `null` when the scheme is unsafe or malformed.
 */
export function safeExternalHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (!SAFE_EXTERNAL_PROTOCOLS.has(parsed.protocol)) return null;
    return parsed.toString();
  } catch (__nfErr) { console.warn(`[safe-url] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return null;
  }
}

/**
 * Validates a web link URL (only `http:` and `https:`) for web/social links.
 * Rejects `mailto:`, `tel:`, `javascript:`, `data:`, `ftp:`, control characters, and malformed URLs.
 */
export function safeHttpHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (!SAFE_HTTP_PROTOCOLS.has(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates a browser redirect target for `window.location.href = ...`.
 * - Relative paths starting with `/` (and NOT `//`) are always allowed.
 * - Absolute URLs must use `https:` (or `http:` only on `localhost`/`127.0.0.1`).
 * - When `sameOriginOnly` is true, absolute URLs must also match `currentOrigin`.
 */
export function safeRedirectUrl(
  raw: string | null | undefined,
  options?: { sameOriginOnly?: boolean; currentOrigin?: string },
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (parsed.protocol !== "https:" && !isLocalHttp) return null;

    if (options?.sameOriginOnly) {
      const origin =
        options.currentOrigin ??
        (typeof window !== "undefined" ? window.location.origin : undefined);
      if (!origin || parsed.origin !== origin) return null;
    }
    return parsed.toString();
  } catch (__nfErr) { console.warn(`[safe-url] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return null;
  }
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes HTML-significant characters for safe text/title interpolation. */
export function escapeHtmlText(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}
