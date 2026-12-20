/**
 * FU-SSF-PREVIEW-CHECKOUT-TOP-LEVEL: when the public store page (/book/[slug])
 * is framed inside the owner's own same-origin in-app store preview, payment
 * providers refuse to render inside the iframe (X-Frame-Options / frame-ancestors).
 *
 * Detect same-origin framing (fails closed to false for cross-origin embeds where
 * accessing `win.top.location.origin` throws SecurityError) and open the provider
 * URL top-level (`_blank`, `noopener,noreferrer`) instead of trapping checkout
 * inside the preview frame.
 */

export interface PreviewWindowLike {
  self: unknown;
  top: { location?: { origin?: string } } | null;
  location: { origin: string; href: string };
  open: (url?: string | URL, target?: string, features?: string) => unknown;
}

export function isSameOriginPreviewFrame(
  win: PreviewWindowLike | undefined = typeof window !== "undefined" ? (window as unknown as PreviewWindowLike) : undefined,
): boolean {
  if (!win) return false;
  try {
    if (!win.top || win.self === win.top) return false;
    const topOrigin = win.top.location?.origin;
    return typeof topOrigin === "string" && topOrigin.length > 0 && topOrigin === win.location.origin;
  } catch {
    return false;
  }
}

export function openProviderCheckout(
  url: string,
  opts: {
    sameTabMode?: "href" | "window_self";
    win?: PreviewWindowLike;
  } = {},
): void {
  const win = opts.win ?? (typeof window !== "undefined" ? (window as unknown as PreviewWindowLike) : undefined);
  if (!win) return;
  if (isSameOriginPreviewFrame(win)) {
    win.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  if (opts.sameTabMode === "window_self") {
    win.open(url, "_self");
    return;
  }
  win.location.href = url;
}
