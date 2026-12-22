/**
 * The `sub` claim of a JWT access token, read locally WITHOUT verifying its signature (the server verifies every
 * request), or null for anything that is not a three-part JWT whose payload is JSON with a non-empty string `sub`.
 * It only tells whether a stored token still belongs to a given user: the shell (components/require-auth.tsx) and the
 * token refresh (lib/workspace.ts) read it. Never throws.
 */
export function tokenSubject(token: string | null | undefined): string | null {
  const parts = token?.split(".") ?? [];
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4))) as { sub?: unknown } | null;
    return payload && typeof payload.sub === "string" && payload.sub !== "" ? payload.sub : null;
  } catch (__nfErr) { console.warn(`[token-subject] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return null;
  }
}
