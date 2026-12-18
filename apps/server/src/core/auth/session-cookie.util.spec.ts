import { describe, it, expect, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import {
  ACCESS_TOKEN_COOKIE,
  ADMIN_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  clearSessionCookies,
  extractAuthTokenFromRequest,
  extractRefreshTokenFromRequest,
  parseCookieHeader,
  setSessionCookies,
} from './session-cookie.util';

function makeRes() {
  const headers = new Map<string, string | string[]>();
  return {
    getHeader: (name: string) => headers.get(name.toLowerCase()),
    setHeader: (name: string, value: string | string[]) => {
      headers.set(name.toLowerCase(), value);
    },
    headers,
  } as unknown as Response & { headers: Map<string, string | string[]> };
}

const env = process.env as Record<string, string | undefined>;
const origNodeEnv = env.NODE_ENV;
afterEach(() => {
  if (origNodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = origNodeEnv;
});

describe('session-cookie.util (Audit Finding 1 — HttpOnly session cookies)', () => {
  it('parses URL-encoded cookies safely and tolerates malformed encodings', () => {
    const parsed = parseCookieHeader('kf_token=a.b.c; kf_refresh_token=r%2B1%3D2; bad=%E0%A4%A');
    expect(parsed[ACCESS_TOKEN_COOKIE]).toBe('a.b.c');
    expect(parsed[REFRESH_TOKEN_COOKIE]).toBe('r+1=2');
    expect(parsed.bad).toBe('%E0%A4%A');
  });

  it('extracts Authorization Bearer first, then falls back to kf_admin_token, then kf_token cookie', () => {
    expect(
      extractAuthTokenFromRequest({
        headers: {
          authorization: 'Bearer header-tok',
          cookie: `${ADMIN_TOKEN_COOKIE}=admin-tok; ${ACCESS_TOKEN_COOKIE}=user-tok`,
        },
      } as unknown as Request),
    ).toBe('header-tok');

    expect(
      extractAuthTokenFromRequest({
        headers: {
          cookie: `${ADMIN_TOKEN_COOKIE}=admin-tok; ${ACCESS_TOKEN_COOKIE}=user-tok`,
        },
      } as unknown as Request),
    ).toBe('admin-tok');

    expect(
      extractAuthTokenFromRequest({
        headers: { cookie: `${ACCESS_TOKEN_COOKIE}=user-tok` },
      } as unknown as Request),
    ).toBe('user-tok');
  });

  it('extracts kf_refresh_token from Cookie header', () => {
    expect(
      extractRefreshTokenFromRequest({
        headers: { cookie: `${REFRESH_TOKEN_COOKIE}=ref_123` },
      } as unknown as Request),
    ).toBe('ref_123');
  });

  it('sets HttpOnly, SameSite=Lax, Path=/, and Secure on HTTPS/production', () => {
    env.NODE_ENV = 'production';
    const res = makeRes();
    setSessionCookies(res, { headers: {} } as unknown as Request, {
      accessToken: 'acc.jwt.sig',
      refreshToken: 'ref.tok',
      adminToken: 'adm.jwt.sig',
    });
    const setCookies = res.headers.get('set-cookie') as string[];
    expect(setCookies).toHaveLength(3);
    for (const c of setCookies) {
      expect(c).toContain('HttpOnly');
      expect(c).toContain('SameSite=Lax');
      expect(c).toContain('Path=/');
      expect(c).toContain('Secure');
    }
    expect(setCookies[0]).toMatch(/^kf_token=/);
    expect(setCookies[1]).toMatch(/^kf_refresh_token=/);
    expect(setCookies[2]).toMatch(/^kf_admin_token=/);
  });

  it('clears HttpOnly cookies with Max-Age=0', () => {
    env.NODE_ENV = 'test';
    const res = makeRes();
    clearSessionCookies(res, { headers: { 'x-forwarded-proto': 'https' } } as unknown as Request);
    const setCookies = res.headers.get('set-cookie') as string[];
    expect(setCookies).toHaveLength(3);
    for (const c of setCookies) {
      expect(c).toContain('Max-Age=0');
      expect(c).toContain('HttpOnly');
      expect(c).toContain('Secure');
    }
  });
});
