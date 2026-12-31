/**
 * Normalizes and validates `NEXT_PUBLIC_SUPABASE_URL` before any `new URL(...)` call.
 *
 * Prevents runtime `TypeError: Failed to construct 'URL': Invalid URL` crashes when
 * `.env` values contain surrounding quotes, trailing whitespace, missing `https://`,
 * or non-URL placeholders (e.g. `your-project.supabase.co`, `your_supabase_url`).
 */
export function normalizeSupabaseUrl(raw: string | undefined | null): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim();
  // Strip accidental matching quotes copied into .env files
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  if (
    lower.includes("your-project") ||
    lower.includes("your_project") ||
    lower.includes("your-supabase") ||
    lower.includes("your_supabase") ||
    lower === "placeholder" ||
    lower === "changeme"
  ) {
    return null;
  }

  // Allow bare hostnames like `abcdef.supabase.co` by promoting to HTTPS
  if (!/^https?:\/\//i.test(cleaned)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:\/.*)?$/i.test(cleaned)) {
      cleaned = `https://${cleaned}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      // Allow localhost / 127.0.0.1 for local Supabase CLI dev
      if (parsed.hostname !== "localhost") return null;
    }
    // Supabase project base URL is strictly the origin; strip any accidental
    // `/rest/v1`, `/auth/v1`, or trailing path so `/auth/v1/authorize` never hits PostgREST.
    return parsed.origin;
  } catch {
    return null;
  }
}

export function buildGoogleOAuthUrl(args: {
  authorizeEndpoint: string;
  redirectTo: string;
  codeChallenge: string;
}): string | null {
  try {
    const parsed = new URL(args.authorizeEndpoint);
    const base = normalizeSupabaseUrl(parsed.origin);
    if (!base) return null;
    const url = new URL(`${base}${parsed.pathname}`);
    url.searchParams.set("provider", "google");
    url.searchParams.set("redirect_to", args.redirectTo);
    url.searchParams.set("code_challenge", args.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    return url.toString();
  } catch {
    return null;
  }
}
