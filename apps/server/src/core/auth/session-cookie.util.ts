import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import type { Request, Response } from 'express';

export const ACCESS_TOKEN_COOKIE = 'kf_token';
export const REFRESH_TOKEN_COOKIE = 'kf_refresh_token';
export const ADMIN_TOKEN_COOKIE = 'kf_admin_token';

const ACCESS_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const REFRESH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const ADMIN_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 hours

/**
 * Parse a raw HTTP `Cookie` header into key/value pairs without third-party
 * dependencies. Malformed percent-encodings fall back to the raw value.
 */
export function parseCookieHeader(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'string') return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name) continue;
    const value = part.slice(eq + 1).trim();
    if (!value) continue;
    try {
      out[name] = decodeURIComponent(value);
    } catch (__nfErr) { __kfNfLogger.warn(`[session-cookie.util] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      out[name] = value;
    }
  }
  return out;
}

/**
 * Extract the bearer token from `Authorization: Bearer <token>` if present,
 * falling back to server-set `HttpOnly` session cookies (`kf_admin_token`
 * takes precedence over `kf_token`, matching the web client's precedence).
 */
export function extractAuthTokenFromRequest(
  req: Pick<Request, 'headers'> | undefined,
): string | undefined {
  if (!req?.headers) return undefined;
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }
  const cookieHeader = req.headers['cookie'];
  const cookies = parseCookieHeader(typeof cookieHeader === 'string' ? cookieHeader : undefined);
  return cookies[ADMIN_TOKEN_COOKIE] || cookies[ACCESS_TOKEN_COOKIE] || undefined;
}

/**
 * Extract the refresh token from the `HttpOnly` `kf_refresh_token` cookie.
 */
export function extractRefreshTokenFromRequest(
  req: Pick<Request, 'headers'> | undefined,
): string | undefined {
  if (!req?.headers) return undefined;
  const cookieHeader = req.headers['cookie'];
  const cookies = parseCookieHeader(typeof cookieHeader === 'string' ? cookieHeader : undefined);
  return cookies[REFRESH_TOKEN_COOKIE] || undefined;
}

function shouldSetSecureCookie(req?: Pick<Request, 'headers' | 'protocol' | 'secure'>): boolean {
  if (process.env.NODE_ENV === 'production') return true;
  if (!req) return false;
  if (req.secure) return true;
  const forwarded = req.headers?.['x-forwarded-proto'];
  if (typeof forwarded === 'string' && forwarded.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return req.protocol === 'https';
}

function serializeHttpOnlyCookie(
  name: string,
  value: string,
  opts: { maxAge: number; secure: boolean },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${opts.maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

function appendSetCookies(res: Response | undefined, cookies: string[]): void {
  if (!res || cookies.length === 0 || typeof res.getHeader !== 'function' || typeof res.setHeader !== 'function') {
    return;
  }
  const existing = res.getHeader('Set-Cookie');
  const list: string[] = [];
  if (Array.isArray(existing)) {
    for (const entry of existing) list.push(String(entry));
  } else if (typeof existing === 'string' && existing.length > 0) {
    list.push(existing);
  }
  list.push(...cookies);
  res.setHeader('Set-Cookie', list);
}

/**
 * Attach `HttpOnly; SameSite=Lax` (`; Secure` on HTTPS/production) session cookies
 * to an Express response. Safe to call when `res` is omitted in unit tests.
 */
export function setSessionCookies(
  res: Response | undefined,
  req: Pick<Request, 'headers' | 'protocol' | 'secure'> | undefined,
  tokens: { accessToken?: string | null; refreshToken?: string | null; adminToken?: string | null },
): void {
  const secure = shouldSetSecureCookie(req);
  const cookies: string[] = [];
  if (tokens.accessToken) {
    cookies.push(
      serializeHttpOnlyCookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
        maxAge: ACCESS_COOKIE_MAX_AGE_SECONDS,
        secure,
      }),
    );
  }
  if (tokens.refreshToken) {
    cookies.push(
      serializeHttpOnlyCookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
        maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS,
        secure,
      }),
    );
  }
  if (tokens.adminToken) {
    cookies.push(
      serializeHttpOnlyCookie(ADMIN_TOKEN_COOKIE, tokens.adminToken, {
        maxAge: ADMIN_COOKIE_MAX_AGE_SECONDS,
        secure,
      }),
    );
  }
  appendSetCookies(res, cookies);
}

/**
 * Expire `HttpOnly` session cookies (`Max-Age=0`).
 */
export function clearSessionCookies(
  res: Response | undefined,
  req: Pick<Request, 'headers' | 'protocol' | 'secure'> | undefined,
  which: ReadonlyArray<'access' | 'refresh' | 'admin'> = ['access', 'refresh', 'admin'],
): void {
  const secure = shouldSetSecureCookie(req);
  const nameByKind: Record<'access' | 'refresh' | 'admin', string> = {
    access: ACCESS_TOKEN_COOKIE,
    refresh: REFRESH_TOKEN_COOKIE,
    admin: ADMIN_TOKEN_COOKIE,
  };
  const cookies = which.map((kind) =>
    serializeHttpOnlyCookie(nameByKind[kind], '', { maxAge: 0, secure }),
  );
  appendSetCookies(res, cookies);
}
