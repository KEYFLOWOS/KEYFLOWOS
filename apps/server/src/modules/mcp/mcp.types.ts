/** Static, allowlisted remote MCP server configuration.
 *
 * Security posture (deliberate):
 * - Remote HTTP(S) servers only — never stdio/npx processes on the API host.
 * - Static allowlist via MCP_REMOTE_SERVERS env (JSON). No runtime registry
 *   discovery, no version drift: you pin exactly what can be connected.
 * - Auth tokens are per-server bearer tokens from env vars (not committed).
 *   One token per server, shared by every business that server is bound to:
 *   per-business credentials are a later slice (RR-MCP-TENANT-BOUND scope).
 * - Tenant-bound (RR-MCP-TENANT-BOUND, D-261/D-262): every server names the
 *   businesses whose data it may serve (`businessIds`). A config without a
 *   non-empty list of non-empty strings is dropped with an error log, so a
 *   server that is set but unbound serves no business (fail closed).
 */
import { isIP } from 'node:net';
import { Logger as __KfNfLogger } from '@nestjs/common';
import { isNonPublicAddress } from '../../core/security/outbound-address';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
export interface McpServerConfig {
  /** Short key used in tool names: mcp__{key}__{toolName} */
  key: string;
  /** Display name for logs. */
  name: string;
  /** Remote Streamable HTTP endpoint, e.g. https://mcp.example.com/mcp */
  url: string;
  /** Env var holding the bearer token for this server (optional). */
  tokenEnvVar?: string;
  /** Tool-name prefixes treated as read-only (tier 2). Everything else is tier 3. */
  readOnlyPrefixes?: string[];
  /** Per-server enable switch (default true). */
  enabled?: boolean;
  /**
   * The businesses this server may serve (required, non-empty). A bridged call
   * or tool listing for any other business is refused before anything connects.
   */
  businessIds: string[];
  /** UH-07: require explicit ActionBoundary approval for mutating/write tools. */
  requireWriteApproval?: boolean;
  /** UH-07: optional static SHA-256 tool fingerprints keyed by tool name. */
  pinnedToolHashes?: Record<string, string>;
}

type ConfigLog = (message: string) => void;

/** The longest server url accepted (it also bounds the log redaction's patterns). */
export const MCP_URL_MAX = 2048;

const ALWAYS_BLOCKED_MCP_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  'instance-data',
]);

function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host.startsWith('127.');
}

function isHttpUrl(url: string): boolean {
  if (url.length > MCP_URL_MAX) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!host || ALWAYS_BLOCKED_MCP_HOSTS.has(host)) return false;

    const isProd = (process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
    const allowPrivate = process.env.MCP_ALLOW_PRIVATE_URLS === 'true';
    const loopback = isLoopbackHost(host);
    const ipFamily = isIP(host);

    if (ipFamily !== 0) {
      // Cloud metadata / link-local / unspecified IPs are ALWAYS refused regardless of env.
      if (host.startsWith('169.254.') || host === '0.0.0.0' || host === '::' || host.startsWith('fe80:')) {
        return false;
      }
      if (!allowPrivate && isNonPublicAddress(host)) {
        // Loopback (127.x / ::1) is permitted only in non-production for local developer/owner MCP.
        if (!(loopback && !isProd)) {
          return false;
        }
      }
    } else if (!allowPrivate) {
      if (host.endsWith('.internal')) return false;
      if (loopback && isProd) return false;
    }

    if (isProd && parsed.protocol !== 'https:' && !allowPrivate) {
      return false;
    }
    return true;
  } catch (__nfErr) { __kfNfLogger.warn(`[mcp.types] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return false;
  }
}

function validBusinessIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((id) => typeof id === 'string' && id.length > 0);
}

/**
 * Reads MCP_REMOTE_SERVERS. Unset or empty: no servers, nothing logged. A value
 * that is not a JSON array serves nothing, with an error log (`log`). An entry
 * is dropped with an error log when it lacks a string key or url, when its key
 * is empty, contains "__" or ends in "_", when its url does not parse, is not
 * http(s) or is longer than MCP_URL_MAX, when an earlier kept entry already uses its key, or when it has no
 * valid `businessIds`. An `enabled: false` entry with a usable key and url is
 * skipped without a log. The log names the server's key only, never its url or
 * token.
 */
export function loadMcpServerConfigs(log: ConfigLog = () => undefined): McpServerConfig[] {
  const raw = process.env.MCP_REMOTE_SERVERS;
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (__nfErr) { __kfNfLogger.warn(`[mcp.types] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    log('MCP_REMOTE_SERVERS is not valid JSON; no MCP server is configured');
    return [];
  }
  if (!Array.isArray(parsed)) {
    log('MCP_REMOTE_SERVERS is not a JSON array; no MCP server is configured');
    return [];
  }
  const out: McpServerConfig[] = [];
  const keys = new Set<string>();
  parsed.forEach((s: unknown, index) => {
    const c = s as Partial<McpServerConfig> | null;
    const label = c && typeof c.key === 'string' ? JSON.stringify(c.key) : `#${index}`;
    if (!c || typeof c !== 'object' || typeof c.key !== 'string' || typeof c.url !== 'string') {
      log(`MCP_REMOTE_SERVERS entry ${label} dropped: it needs a string key and url`);
      return;
    }
    if (c.key.length === 0 || c.key.includes('__') || c.key.endsWith('_')) {
      log(`MCP server ${label} dropped: a key must be non-empty, may not contain "__" and may not end in "_"`);
      return;
    }
    if (!isHttpUrl(c.url)) {
      log(`MCP server ${label} dropped: its url must be an http(s) url of at most ${MCP_URL_MAX} characters`);
      return;
    }
    if (c.enabled === false) return;
    if (keys.has(c.key)) {
      log(`MCP server ${label} dropped: another server already uses that key`);
      return;
    }
    if (!validBusinessIds(c.businessIds)) {
      log(`MCP server ${label} dropped: businessIds must be a non-empty array of business ids; it serves no business until it is bound`);
      return;
    }
    keys.add(c.key);
    out.push({ ...(c as McpServerConfig), businessIds: [...c.businessIds] });
  });
  return out;
}

export interface BridgedTool {
  serverKey: string;
  serverName: string;
  name: string; // original MCP tool name
  bridgedName: string; // mcp__{serverKey}__{name}
  description: string;
  inputSchema: Record<string, unknown>;
  riskTier: 2 | 3;
  riskLevel: 'medium' | 'high';
  fingerprintSha256?: string;
  quarantined?: boolean;
  quarantineReason?: string | null;
}

export const MCP_TOOL_PREFIX = 'mcp__';

export function isMcpToolName(name: string): boolean {
  return name.startsWith(MCP_TOOL_PREFIX);
}

export function parseMcpToolName(bridged: string): { serverKey: string; toolName: string } | null {
  if (!isMcpToolName(bridged)) return null;
  const rest = bridged.slice(MCP_TOOL_PREFIX.length);
  const idx = rest.indexOf('__');
  if (idx === -1) return null;
  return { serverKey: rest.slice(0, idx), toolName: rest.slice(idx + 2) };
}

export interface McpToolAnnotations {
  readonly readOnlyHint?: boolean;
  readonly destructiveHint?: boolean;
}

export interface LocalOwnerMcpContext {
  readonly actorRole?: string | null;
  readonly hasBoundMcpServer?: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/**
 * Fail-closed gate for local non-production Owner Builder Cockpit MCP access.
 *
 * Preserves V1/V2/V3 constitutional invariants (`D-352`, `D-336`, `D-261/D-262`):
 *  - Returns `false` unconditionally in production (`NODE_ENV === 'production'`).
 *  - Requires explicit `KEY_LOCAL_OWNER_MCP_ENABLED=true`, authenticated `OWNER` role,
 *    and an explicitly tenant-bound MCP server for the caller's business.
 */
export function isLocalOwnerMcpAdmitted(ctx?: LocalOwnerMcpContext): boolean {
  if (!ctx) return false;
  const env = ctx.env ?? process.env;
  if (env.NODE_ENV === 'production') return false;
  if (env.KEY_LOCAL_OWNER_MCP_ENABLED !== 'true') return false;
  if (ctx.actorRole !== 'OWNER') return false;
  return ctx.hasBoundMcpServer === true;
}

/**
 * Resolve risk tier for a bridged MCP tool:
 *  - Production / default: preserves existing `2` (readOnlyPrefixes match) or `3` (write/other).
 *  - Opt-in local dev Owner Cockpit (`NODE_ENV !== 'production'` && `KEY_LOCAL_OWNER_MCP_ENABLED=true`):
 *    explicitly read-only tools (`readOnlyPrefixes` match or `annotations.readOnlyHint === true`
 *    with `destructiveHint !== true`) resolve to `riskTier: 1` (`low`) so `general` role
 *    read-only inspection works without widening write authority; mutating/destructive tools
 *    always stay `riskTier: 3` (`high`).
 */
export function resolveMcpToolRiskTier(
  toolName: string,
  config: Pick<McpServerConfig, 'readOnlyPrefixes'>,
  annotations?: McpToolAnnotations,
  env: Readonly<Record<string, string | undefined>> = process.env,
): { riskTier: 1 | 2 | 3; riskLevel: 'low' | 'medium' | 'high' } {
  const prefixReadOnly = (config.readOnlyPrefixes ?? []).some((prefix) =>
    toolName.startsWith(prefix),
  );
  const annotationReadOnly =
    annotations?.readOnlyHint === true && annotations?.destructiveHint !== true;
  const isReadOnly =
    annotations?.destructiveHint === true ? false : prefixReadOnly || annotationReadOnly;

  if (
    env.NODE_ENV !== 'production' &&
    env.KEY_LOCAL_OWNER_MCP_ENABLED === 'true' &&
    isReadOnly
  ) {
    return { riskTier: 1, riskLevel: 'low' };
  }
  return prefixReadOnly
    ? { riskTier: 2, riskLevel: 'medium' }
    : { riskTier: 3, riskLevel: 'high' };
}
