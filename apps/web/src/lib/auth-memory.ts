/**
 * In-memory session token store for browser API requests.
 *
 * Kept in its own zero-dependency module so `api.ts` and `workspace.ts` share
 * the active access/admin tokens without requiring extra exports on unit-test
 * mocks of `@/lib/workspace`.
 *
 * Tokens live in JS closure memory only — never written to `localStorage` or
 * script-readable cookies — while authoritative session persistence lives in
 * `HttpOnly` cookies managed by `/api/auth/session` and `/api/auth/refresh`.
 */

let inMemoryAccessToken: string | null = null;
let inMemoryAdminToken: string | null = null;

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAdminToken(): string | null {
  return inMemoryAdminToken;
}

export function setInMemoryAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
}
