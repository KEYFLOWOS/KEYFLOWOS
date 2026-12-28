import { createHmac, randomUUID } from "node:crypto";
import { isSafeDummyEmail } from "./dummy-account-contract";

/**
 * Server-only helper that mints a 24h local HMAC user token matching
 * AuthMiddleware.verifyAdminToken's signature format while ALWAYS pinning
 * role === "USER" (never SUPER_ADMIN).
 */
export function buildDummyUserJwt(
  user: { id: string; email: string },
  secret: string,
  nowMs: number = Date.now(),
): string {
  if (!secret) {
    throw new Error("ADMIN_JWT_SECRET is required to mint a local dummy user session.");
  }
  if (!isSafeDummyEmail(user.email)) {
    throw new Error("Refusing to mint dummy session for a non-dummy email.");
  }
  const payload = {
    sub: user.id,
    email: user.email,
    role: "USER" as const,
    iat: nowMs,
    exp: nowMs + 24 * 60 * 60 * 1000,
    type: "admin" as const,
    jti: randomUUID(),
    dummySandbox: true,
  };
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}
