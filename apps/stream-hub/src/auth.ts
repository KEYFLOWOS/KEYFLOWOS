import crypto from "node:crypto";
import fs from "node:fs";
import type http from "node:http";
import path from "node:path";

export interface ScopedIngestToken {
  id: string;
  label: string;
  sourceId: string;
  tokenHash: string;
  createdAt: string;
}

interface PersistedTokens {
  adminToken: string;
  ingestTokens: ScopedIngestToken[];
}

export interface AuthResult {
  ok: boolean;
  role?: "admin" | "ingest";
  actor?: string;
  allowedSourceId?: string;
  reason?: string;
}

export interface AuthManagerOptions {
  dataDir: string;
  adminTokenOverride?: string;
  allowedTailscaleUsers?: string[];
  trustLoopbackHeader?: boolean;
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isLoopbackAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  return (
    remoteAddress === "127.0.0.1" ||
    remoteAddress === "::1" ||
    remoteAddress === "::ffff:127.0.0.1"
  );
}

export class AuthManager {
  private readonly tokensFile: string;
  private readonly allowedTailscaleUsers: Set<string>;
  private readonly trustLoopbackHeader: boolean;
  private state: PersistedTokens;

  constructor(options: AuthManagerOptions) {
    fs.mkdirSync(options.dataDir, { recursive: true });
    this.tokensFile = path.join(options.dataDir, "tokens.json");
    this.allowedTailscaleUsers = new Set(
      (options.allowedTailscaleUsers ?? [])
        .map((u) => u.trim().toLowerCase())
        .filter((u) => u.length > 0),
    );
    this.trustLoopbackHeader = options.trustLoopbackHeader ?? true;
    this.state = this.loadOrInit(options.adminTokenOverride);
  }

  private loadOrInit(adminTokenOverride?: string): PersistedTokens {
    if (fs.existsSync(this.tokensFile)) {
      const raw = JSON.parse(
        fs.readFileSync(this.tokensFile, "utf8"),
      ) as Partial<PersistedTokens>;
      const adminToken =
        adminTokenOverride?.trim() ||
        (typeof raw.adminToken === "string" && raw.adminToken.length > 0
          ? raw.adminToken
          : `sh_adm_${crypto.randomBytes(24).toString("hex")}`);
      const next: PersistedTokens = {
        adminToken,
        ingestTokens: Array.isArray(raw.ingestTokens) ? raw.ingestTokens : [],
      };
      if (adminTokenOverride?.trim() && adminTokenOverride !== raw.adminToken) {
        this.persist(next);
      }
      return next;
    }

    const created: PersistedTokens = {
      adminToken:
        adminTokenOverride?.trim() ||
        `sh_adm_${crypto.randomBytes(24).toString("hex")}`,
      ingestTokens: [],
    };
    this.persist(created);
    return created;
  }

  private persist(state: PersistedTokens): void {
    fs.writeFileSync(this.tokensFile, JSON.stringify(state, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  getAdminToken(): string {
    return this.state.adminToken;
  }

  createIngestToken(
    label: string,
    sourceId = "*",
  ): { token: string; meta: Omit<ScopedIngestToken, "tokenHash"> } {
    const token = `sh_ing_${crypto.randomBytes(24).toString("hex")}`;
    const entry: ScopedIngestToken = {
      id: crypto.randomUUID(),
      label: label.trim().slice(0, 80) || "linked-app",
      sourceId: sourceId.trim().slice(0, 128) || "*",
      tokenHash: sha256Hex(token),
      createdAt: new Date().toISOString(),
    };
    this.state.ingestTokens.push(entry);
    this.persist(this.state);
    return {
      token,
      meta: {
        id: entry.id,
        label: entry.label,
        sourceId: entry.sourceId,
        createdAt: entry.createdAt,
      },
    };
  }

  listIngestTokens(): Array<Omit<ScopedIngestToken, "tokenHash">> {
    return this.state.ingestTokens.map(({ id, label, sourceId, createdAt }) => ({
      id,
      label,
      sourceId,
      createdAt,
    }));
  }

  revokeIngestToken(id: string): boolean {
    const before = this.state.ingestTokens.length;
    this.state.ingestTokens = this.state.ingestTokens.filter((t) => t.id !== id);
    if (this.state.ingestTokens.length !== before) {
      this.persist(this.state);
      return true;
    }
    return false;
  }

  private extractBearerToken(
    req: http.IncomingMessage,
    url: URL,
  ): string | undefined {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
      const candidate = authHeader.slice(7).trim();
      if (candidate.length > 0) return candidate;
    }
    const xToken = req.headers["x-stream-hub-token"];
    if (typeof xToken === "string" && xToken.trim().length > 0) {
      return xToken.trim();
    }
    const queryToken = url.searchParams.get("token")?.trim();
    if (queryToken) return queryToken;
    return undefined;
  }

  authorizeRead(req: http.IncomingMessage, url: URL): AuthResult {
    const remote = req.socket?.remoteAddress;
    if (this.trustLoopbackHeader && isLoopbackAddress(remote)) {
      const tsUser = req.headers["tailscale-user-login"];
      if (typeof tsUser === "string" && tsUser.trim().length > 0) {
        const normalized = tsUser.trim().toLowerCase();
        if (
          this.allowedTailscaleUsers.size === 0 ||
          this.allowedTailscaleUsers.has(normalized)
        ) {
          return { ok: true, role: "admin", actor: `tailscale:${normalized}` };
        }
        return { ok: false, reason: "Tailscale user not in allowlist" };
      }
    }

    const token = this.extractBearerToken(req, url);
    if (token && timingSafeEqualStr(token, this.state.adminToken)) {
      return { ok: true, role: "admin", actor: "admin-token" };
    }

    return { ok: false, reason: "Missing or invalid admin credentials" };
  }

  authorizeIngest(
    req: http.IncomingMessage,
    url: URL,
    sourceIds: string[],
  ): AuthResult {
    const readAuth = this.authorizeRead(req, url);
    if (readAuth.ok) return readAuth;

    const token = this.extractBearerToken(req, url);
    if (!token) {
      return { ok: false, reason: "Missing ingest token" };
    }
    const candidateHash = sha256Hex(token);
    const matched = this.state.ingestTokens.find((entry) =>
      timingSafeEqualStr(entry.tokenHash, candidateHash),
    );
    if (!matched) {
      return { ok: false, reason: "Invalid ingest token" };
    }
    if (matched.sourceId !== "*") {
      const unauthorized = sourceIds.find((sid) => sid !== matched.sourceId);
      if (unauthorized) {
        return {
          ok: false,
          reason: `Token is scoped to source '${matched.sourceId}', cannot write to '${unauthorized}'`,
        };
      }
    }
    return {
      ok: true,
      role: "ingest",
      actor: `ingest:${matched.label}`,
      allowedSourceId: matched.sourceId,
    };
  }
}
