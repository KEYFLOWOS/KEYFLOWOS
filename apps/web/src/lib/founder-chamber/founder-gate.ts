import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Dual-Lock Founder-Only Security Gate (`CHAMBER-01`)
 *
 * Strictly protects `/founder-chamber` and `/api/founder-chamber/*` so ONLY
 * the Founder (`SUPER_ADMIN` session OR private Founder Chamber Passkey) can
 * inspect the living codebase organism. Fails closed `403` to everyone else.
 */

export const FOUNDER_COOKIE_NAME = "kf_founder_chamber";
const COOKIE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const LOCAL_SECRET_FILE = path.join(os.tmpdir(), "keyflow-founder-chamber-key.v1");

let cachedSecret: string | null = null;

/**
 * Resolves the Founder Chamber passkey & signing secret.
 * - Production: MUST be set via `KEYFLOW_FOUNDER_CHAMBER_KEY` env var (fails closed if missing).
 * - Local dev (XPS 13): reads `KEYFLOW_FOUNDER_CHAMBER_KEY`, or generates a persistent
 *   random 24-char local-only key inside `os.tmpdir()` (NEVER hardcoded in git).
 */
export function getFounderChamberSecret(): string | null {
  const fromEnv = process.env.KEYFLOW_FOUNDER_CHAMBER_KEY?.trim();
  if (fromEnv && fromEnv.length >= 8) return fromEnv;

  if (process.env.NODE_ENV === "production") {
    return null;
  }

  if (cachedSecret) return cachedSecret;

  try {
    if (fs.existsSync(LOCAL_SECRET_FILE)) {
      const existing = fs.readFileSync(LOCAL_SECRET_FILE, "utf8").trim();
      if (existing.length >= 12) {
        cachedSecret = existing;
        return cachedSecret;
      }
    }
    const generated = `KF-SOVEREIGN-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    fs.writeFileSync(LOCAL_SECRET_FILE, generated, { encoding: "utf8", mode: 0o600 });
    cachedSecret = generated;
    return cachedSecret;
  } catch {
    return null;
  }
}

export function verifyFounderPasskey(candidate: string): boolean {
  const secret = getFounderChamberSecret();
  if (!secret || typeof candidate !== "string") return false;
  const a = Buffer.from(candidate.trim(), "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signFounderSessionToken(subject = "founder"): string | null {
  const secret = getFounderChamberSecret();
  if (!secret) return null;
  const exp = Date.now() + COOKIE_TTL_MS;
  const payload = `${subject}.${exp}`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifyFounderSessionToken(token: string | null | undefined): boolean {
  const secret = getFounderChamberSecret();
  if (!secret || !token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [subject, expRaw, sig] = parts;
  const exp = Number(expRaw);
  if (!subject || !Number.isFinite(exp) || Date.now() > exp) return false;
  const expectedSig = crypto.createHmac("sha256", secret).update(`${subject}.${expRaw}`).digest("hex");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

/**
 * Dual-Lock Server Gate:
 *   1. Accepts valid signed `kf_founder_chamber` HttpOnly cookie, OR
 *   2. Verifies `Authorization: Bearer <token>` against local NestJS `/identity/me`
 *      and confirms `role === "SUPER_ADMIN"`.
 *   3. Fails closed (`{ authorized: false }`) to everyone else.
 */
export async function authorizeFounderRequest(
  req: Request,
): Promise<{ authorized: true; via: "passkey-cookie" | "passkey-header" | "super-admin-jwt" } | { authorized: false }> {
  const headerToken = req.headers.get("x-founder-session")?.trim();
  if (verifyFounderSessionToken(headerToken)) {
    return { authorized: true, via: "passkey-header" };
  }

  // Security: query-string ?founderToken= authentication was removed because
  // URL query tokens leak to proxy logs, browser history, and Referer headers.
  // Use the HttpOnly kf_founder_chamber cookie or x-founder-session header instead.

  const cookieToken = parseCookieHeader(req.headers.get("cookie"), FOUNDER_COOKIE_NAME);
  if (verifyFounderSessionToken(cookieToken)) {
    return { authorized: true, via: "passkey-cookie" };
  }

  const adminCookieToken = parseCookieHeader(req.headers.get("cookie"), "kf_admin_token");
  const authHeader = req.headers.get("authorization");
  const bearerHeader =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader
      : adminCookieToken
        ? `Bearer ${adminCookieToken}`
        : null;

  if (bearerHeader) {
    const apiBase = (
      process.env.KEYFLOW_API_INTERNAL_URL?.trim() ||
      process.env.KEYFLOW_INTERNAL_API_URL?.trim() ||
      "http://127.0.0.1:3001"
    ).replace(/\/+$/, "");
    for (const endpoint of ["/api/admin/auth/me", "/identity/me"]) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2000);
        const res = await fetch(`${apiBase}${endpoint}`, {
          headers: { Authorization: bearerHeader },
          signal: controller.signal,
          cache: "no-store",
        });
        clearTimeout(timer);
        if (res.ok) {
          const payload = (await res.json()) as { role?: string; user?: { role?: string } };
          const role = payload?.role ?? payload?.user?.role;
          if (role === "SUPER_ADMIN") {
            return { authorized: true, via: "super-admin-jwt" };
          }
        }
      } catch {
        // Fail closed on API unreachable
      }
    }
  }

  return { authorized: false };
}

/**
 * Resolves the repository root cleanly whether running from `apps/web` or repo root.
 */
export function resolveRepoRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "architecture", "CANONICAL-STATE.md"))) {
    return cwd;
  }
  const twoUp = path.resolve(cwd, "..", "..");
  if (fs.existsSync(path.join(twoUp, "architecture", "CANONICAL-STATE.md"))) {
    return twoUp;
  }
  return cwd;
}

const FORBIDDEN_PATH_RE =
  /(^|[\\/])(\.env(\..+)?|\.git|node_modules|\.next|dist|coverage)([\\/]|$)|\.(pem|key|p12|pfx|crt|jks)$|secret|credential/i;

/**
 * Strict Path-Traversal & Secret Jail for Founder Chamber Code Inspection.
 * Guarantees no request can ever escape the repository root or read `.env` / secrets.
 */
export function resolveSafeRepoFile(
  relPath: string,
  repoRoot = resolveRepoRoot(),
): { ok: true; absPath: string; relPath: string } | { ok: false; error: string } {
  if (!relPath || typeof relPath !== "string") {
    return { ok: false, error: "File path is required." };
  }
  const normalizedInput = relPath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (normalizedInput.includes("\0") || normalizedInput.includes("..")) {
    return { ok: false, error: "Path traversal rejected." };
  }
  if (FORBIDDEN_PATH_RE.test(normalizedInput)) {
    return { ok: false, error: "Access to environment, git, build, or secret files is strictly blocked." };
  }

  const rootAbs = path.resolve(repoRoot);
  const targetAbs = path.resolve(rootAbs, normalizedInput);
  if (!targetAbs.startsWith(rootAbs + path.sep) && targetAbs !== rootAbs) {
    return { ok: false, error: "Path escapes repository root." };
  }
  if (!fs.existsSync(targetAbs) || !fs.statSync(targetAbs).isFile()) {
    return { ok: false, error: "File not found in repository." };
  }

  // Security: resolve symlinks via realpathSync so in-repo symlinks cannot
  // escape the repository root or bypass secret-file filtering.
  let realRoot: string;
  let realTarget: string;
  try {
    realRoot = fs.realpathSync(rootAbs);
    realTarget = fs.realpathSync(targetAbs);
  } catch {
    return { ok: false, error: "Unable to resolve canonical file path." };
  }
  if (!realTarget.startsWith(realRoot + path.sep) && realTarget !== realRoot) {
    return { ok: false, error: "Symlink escapes repository root." };
  }
  const realRel = path.relative(realRoot, realTarget).replace(/\\/g, "/");
  if (FORBIDDEN_PATH_RE.test(realRel)) {
    return { ok: false, error: "Symlink target points to a forbidden secret or environment file." };
  }

  return {
    ok: true,
    absPath: realTarget,
    relPath: realRel,
  };
}
