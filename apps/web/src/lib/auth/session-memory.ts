/**
 * R31 Module-Scoped In-Memory Session Store.
 *
 * Holds active session bearer/refresh values strictly in JS memory for the
 * lifetime of the tab (NEVER written to `localStorage` or script-readable
 * `document.cookie`). Durable persistence across reloads lives exclusively in
 * server-set `HttpOnly` cookies (`kf_token`, `kf_refresh_token`, `kf_admin_token`).
 *
 * Kept in its own leaf module so `api.ts` and `require-auth.tsx` can read active
 * tokens without expanding their named import surface on `@/lib/workspace`.
 */

let accessToken: string | null = null;
let refreshToken: string | null = null;
let adminToken: string | null = null;

export function setInMemoryAccessToken(token: string | null): void {
  accessToken = token;
}

export function getInMemoryAccessToken(): string | null {
  return accessToken;
}

export function setInMemoryRefreshToken(token: string | null): void {
  refreshToken = token;
}

export function getInMemoryRefreshToken(): string | null {
  return refreshToken;
}

export function setInMemoryAdminToken(token: string | null): void {
  adminToken = token;
}

export function getInMemoryAdminToken(): string | null {
  return adminToken;
}

export function clearInMemoryAuthTokens(options?: { keepAdmin?: boolean }): void {
  accessToken = null;
  refreshToken = null;
  if (!options?.keepAdmin) {
    adminToken = null;
  }
}
