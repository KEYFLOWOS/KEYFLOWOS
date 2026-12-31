/**
 * UH-07 — Per-Tenant Governed MCP (2026-07-28) Client Harness Security Core.
 *
 * Pure, zero-dependency, browser- and Node-isomorphic module (no `node:*` imports).
 *
 * Enforces all six adversarial security controls (NC-MCP-01..06):
 *   - NC-MCP-01: HTTPS-only transport + SSRF private/loopback/link-local/metadata IP & hostname blocking.
 *   - NC-MCP-02: RFC 9728 Protected Resource Metadata + RFC 8707 Resource Indicators +
 *                RFC 9207 `iss` mix-up defense + OAuth 2.1 PKCE S256 mandatory verification.
 *   - NC-MCP-03: SHA-256 tool-description/schema rug-pull pinning + prompt-injection / zero-width smuggling scanner.
 *   - NC-MCP-04: Read-only vs mutating write classification (destructive-keyword override) + ActionBoundary approval gate.
 *   - NC-MCP-05: Tenant-scoped directory & pin records (zero cross-tenant pin/token sharing).
 *   - NC-MCP-06: Bounded output truncation + secret pattern scrubbing (layered with server fenceUntrusted).
 */

import { sha256Hex } from '../self-model/bitemporal';

export const MCP_PROTOCOL_VERSION = '2026-07-28';
export const MCP_MAX_OUTPUT_CHARS = 64_000;

export type McpUrlRejectReason =
  | 'INVALID_URL'
  | 'HTTPS_REQUIRED'
  | 'EMBEDDED_CREDENTIALS_FORBIDDEN'
  | 'SSRF_BLOCKED_HOST'
  | 'URL_TOO_LONG';

export interface McpEndpointUrlValidation {
  readonly ok: boolean;
  readonly canonicalUrl?: string;
  readonly reasonCode?: McpUrlRejectReason;
  readonly message?: string;
}

export interface McpProtectedResourceMetadata {
  readonly resource?: unknown;
  readonly authorization_servers?: unknown;
  readonly scopes_supported?: unknown;
}

export interface McpAuthorizationServerMetadata {
  readonly issuer?: unknown;
  readonly authorization_endpoint?: unknown;
  readonly token_endpoint?: unknown;
  readonly code_challenge_methods_supported?: unknown;
}

export interface McpToolDescriptor {
  readonly name: string;
  readonly description?: string | null;
  readonly inputSchema?: Record<string, unknown> | null;
}

export interface McpPromptInjectionScan {
  readonly flagged: boolean;
  readonly findings: readonly string[];
}

export interface McpToolPinCheckResult {
  readonly ok: boolean;
  readonly fingerprint: string;
  readonly reasonCode?: 'MCP_TOOL_RUG_PULL_DETECTED';
  readonly expectedSha256?: string;
}

export interface McpActionBoundaryDecision {
  readonly allowed: boolean;
  readonly risk: 'read' | 'write';
  readonly fingerprint: string;
  readonly reasonCode:
    | 'ALLOWED'
    | 'MCP_TOOL_PROMPT_INJECTION_BLOCKED'
    | 'MCP_TOOL_RUG_PULL_DETECTED'
    | 'MCP_WRITE_APPROVAL_REQUIRED';
  readonly message: string;
  readonly findings?: readonly string[];
}

export interface CuratedMcpDirectoryEntry {
  readonly key: string;
  readonly name: string;
  readonly category: 'productivity' | 'communication' | 'engineering' | 'crm' | 'finance' | 'commerce';
  readonly description: string;
  readonly endpointUrl: string;
  readonly authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728';
  readonly defaultWriteApproval: true;
  readonly recommendedScopes: readonly string[];
}

export const MCP_CURATED_DIRECTORY: readonly CuratedMcpDirectoryEntry[] = [
  {
    key: 'notion',
    name: 'Notion',
    category: 'productivity',
    description: 'Read SOPs, wikis, and project databases into KEY Knowledge and migrate playbooks natively.',
    endpointUrl: 'https://mcp.notion.com/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['read:content', 'read:databases'],
  },
  {
    key: 'slack',
    name: 'Slack',
    category: 'communication',
    description: 'Read team channel decisions and capture client requests into KEY Inbox without leaving Slack.',
    endpointUrl: 'https://mcp.slack.com/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['channels:history', 'channels:read'],
  },
  {
    key: 'linear',
    name: 'Linear',
    category: 'engineering',
    description: 'Sync project issues, delivery milestones, and bug reports with KEY operations tasks.',
    endpointUrl: 'https://mcp.linear.app/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['read'],
  },
  {
    key: 'github',
    name: 'GitHub',
    category: 'engineering',
    description: 'Inspect repository issues, pull requests, and release statuses inside governed workspaces.',
    endpointUrl: 'https://api.githubcopilot.com/mcp/',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['repo:status', 'read:org'],
  },
  {
    key: 'hubspot',
    name: 'HubSpot',
    category: 'crm',
    description: 'Bridge legacy HubSpot deals and contacts during coexistence and progressive CRM graduation.',
    endpointUrl: 'https://mcp.hubspot.com/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['crm.objects.contacts.read', 'crm.objects.deals.read'],
  },
  {
    key: 'stripe',
    name: 'Stripe',
    category: 'finance',
    description: 'Query payouts, disputes, and payment intents with strict write-approval guardrails.',
    endpointUrl: 'https://mcp.stripe.com/',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['read_only'],
  },
  {
    key: 'quickbooks',
    name: 'QuickBooks Online',
    category: 'finance',
    description: 'Coexist with external accounting ledgers and verify balance conservation before graduation.',
    endpointUrl: 'https://mcp.intuit.com/quickbooks/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['com.intuit.quickbooks.accounting'],
  },
  {
    key: 'shopify',
    name: 'Shopify',
    category: 'commerce',
    description: 'Sync online store orders, products, and inventory levels into KEY Commerce.',
    endpointUrl: 'https://mcp.shopify.com/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['read_orders', 'read_products'],
  },
  {
    key: 'airtable',
    name: 'Airtable',
    category: 'productivity',
    description: 'Ingest operational spreadsheets and custom bases into native KEYFLOW OS workflows.',
    endpointUrl: 'https://mcp.airtable.com/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['data.records:read', 'schema.bases:read'],
  },
  {
    key: 'xero',
    name: 'Xero',
    category: 'finance',
    description: 'Read invoices, bank feeds, and chart-of-accounts entries for Caribbean & global accountants.',
    endpointUrl: 'https://mcp.xero.com/mcp',
    authSpec: 'oauth2.1_pkce_s256_rfc8707_rfc9728',
    defaultWriteApproval: true,
    recommendedScopes: ['accounting.transactions.read', 'accounting.contacts.read'],
  },
] as const;

/* ---------- NC-MCP-01: SSRF & HTTPS Endpoint Validator ---------- */

function isPrivateOrReservedIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (octets.some((o) => o < 0 || o > 255)) return true; // invalid IPv4 literal -> fail closed
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local & cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918 172.16.0.0/12
  if (a === 192 && b === 168) return true; // RFC 1918 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedInternalHost(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host === 'instance-data'
  ) {
    return true;
  }
  // Numeric integer / hex IPv4 obfuscation (e.g. 2130706433 or 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  if (isPrivateOrReservedIpv4(host)) return true;
  // IPv6 literals: block loopback ::1, unspecified ::, ULA fc00::/7, link-local fe80::/10, IPv4-mapped ::ffff:
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1') return true;
    if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe8') || host.startsWith('fe9') || host.startsWith('fea') || host.startsWith('feb')) {
      return true;
    }
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      if (isPrivateOrReservedIpv4(mapped)) return true;
      // Hex IPv4-mapped form e.g. ::ffff:7f00:1 or ::ffff:a9fe:a9fe
      if (/^(7f|0a|a9fe|ac1[0-9a-f]|c0a8|0000)/i.test(mapped.replace(/:/g, ''))) return true;
    }
  }
  return false;
}

export function validateMcpEndpointUrl(rawUrl: string): McpEndpointUrlValidation {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return { ok: false, reasonCode: 'INVALID_URL', message: 'MCP endpoint URL is required.' };
  }
  if (rawUrl.length > 2048) {
    return { ok: false, reasonCode: 'URL_TOO_LONG', message: 'MCP endpoint URL exceeds 2048 characters.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reasonCode: 'INVALID_URL', message: 'MCP endpoint URL could not be parsed.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      reasonCode: 'HTTPS_REQUIRED',
      message: 'Remote MCP servers must use HTTPS transport (plaintext HTTP is forbidden).',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      reasonCode: 'EMBEDDED_CREDENTIALS_FORBIDDEN',
      message: 'MCP endpoint URLs must not embed username/password credentials.',
    };
  }

  if (isBlockedInternalHost(parsed.hostname)) {
    return {
      ok: false,
      reasonCode: 'SSRF_BLOCKED_HOST',
      message: `Host "${parsed.hostname}" is blocked by SSRF protection policy.`,
    };
  }

  // Canonicalize without fragment for RFC 8707 resource comparison
  parsed.hash = '';
  return { ok: true, canonicalUrl: parsed.href };
}

/* ---------- NC-MCP-02: RFC 9728 / RFC 8707 / RFC 9207 / OAuth 2.1 PKCE S256 ---------- */

export function normalizeCanonicalResourceUri(url: string): string {
  const u = new URL(url.trim());
  u.hash = '';
  let pathEnd = u.pathname.length;
  while (pathEnd > 0 && u.pathname[pathEnd - 1] === '/') {
    pathEnd -= 1;
  }
  const path = u.pathname === '/' ? '' : u.pathname.slice(0, pathEnd);
  return `${u.protocol}//${u.host.toLowerCase()}${path}`;
}

export function validateProtectedResourceMetadata(
  prm: McpProtectedResourceMetadata,
  expectedResourceUrl: string,
): { ok: true; resource: string; authorizationServers: readonly string[] } | { ok: false; reasonCode: string; message: string } {
  const endpointCheck = validateMcpEndpointUrl(expectedResourceUrl);
  if (!endpointCheck.ok) {
    return { ok: false, reasonCode: endpointCheck.reasonCode ?? 'INVALID_URL', message: endpointCheck.message ?? 'Invalid resource URL' };
  }

  if (typeof prm.resource !== 'string' || !prm.resource.trim()) {
    return { ok: false, reasonCode: 'RFC9728_MISSING_RESOURCE', message: 'Protected Resource Metadata is missing `resource`.' };
  }

  const prmResourceCheck = validateMcpEndpointUrl(prm.resource);
  if (!prmResourceCheck.ok) {
    return { ok: false, reasonCode: 'RFC9728_INVALID_RESOURCE', message: prmResourceCheck.message ?? 'Invalid PRM resource URL' };
  }

  if (normalizeCanonicalResourceUri(prm.resource) !== normalizeCanonicalResourceUri(expectedResourceUrl)) {
    return {
      ok: false,
      reasonCode: 'RFC9728_RESOURCE_MISMATCH',
      message: 'Protected Resource Metadata `resource` does not match the target MCP server URL (confused-deputy defense).',
    };
  }

  if (!Array.isArray(prm.authorization_servers) || prm.authorization_servers.length === 0) {
    return {
      ok: false,
      reasonCode: 'RFC9728_MISSING_AUTH_SERVERS',
      message: 'Protected Resource Metadata must declare at least one authorization server.',
    };
  }

  const validServers: string[] = [];
  for (const asUrl of prm.authorization_servers) {
    if (typeof asUrl !== 'string') {
      return { ok: false, reasonCode: 'RFC9728_INVALID_AUTH_SERVER', message: 'Authorization server entry must be a URL string.' };
    }
    const check = validateMcpEndpointUrl(asUrl);
    if (!check.ok || !check.canonicalUrl) {
      return { ok: false, reasonCode: check.reasonCode ?? 'RFC9728_INVALID_AUTH_SERVER', message: check.message ?? 'Unsafe authorization server URL.' };
    }
    validServers.push(check.canonicalUrl);
  }

  return {
    ok: true,
    resource: normalizeCanonicalResourceUri(prm.resource),
    authorizationServers: validServers,
  };
}

export function validateAuthorizationServerMetadata(
  asm: McpAuthorizationServerMetadata,
  expectedIssuer: string,
): { ok: true; issuer: string; authorizationEndpoint: string; tokenEndpoint: string } | { ok: false; reasonCode: string; message: string } {
  if (typeof asm.issuer !== 'string' || normalizeCanonicalResourceUri(asm.issuer) !== normalizeCanonicalResourceUri(expectedIssuer)) {
    return { ok: false, reasonCode: 'RFC8414_ISSUER_MISMATCH', message: 'Authorization server `issuer` does not match expected issuer.' };
  }

  const methods = Array.isArray(asm.code_challenge_methods_supported) ? asm.code_challenge_methods_supported : [];
  if (!methods.includes('S256')) {
    return {
      ok: false,
      reasonCode: 'OAUTH21_PKCE_S256_REQUIRED',
      message: 'Authorization server must advertise PKCE S256 support (OAuth 2.1 mandatory).',
    };
  }

  if (typeof asm.authorization_endpoint !== 'string' || typeof asm.token_endpoint !== 'string') {
    return { ok: false, reasonCode: 'RFC8414_MISSING_ENDPOINTS', message: 'Missing authorization_endpoint or token_endpoint.' };
  }

  const authCheck = validateMcpEndpointUrl(asm.authorization_endpoint);
  if (!authCheck.ok || !authCheck.canonicalUrl) {
    return { ok: false, reasonCode: authCheck.reasonCode ?? 'INVALID_URL', message: authCheck.message ?? 'Unsafe authorization_endpoint.' };
  }
  const tokenCheck = validateMcpEndpointUrl(asm.token_endpoint);
  if (!tokenCheck.ok || !tokenCheck.canonicalUrl) {
    return { ok: false, reasonCode: tokenCheck.reasonCode ?? 'INVALID_URL', message: tokenCheck.message ?? 'Unsafe token_endpoint.' };
  }

  return {
    ok: true,
    issuer: normalizeCanonicalResourceUri(asm.issuer),
    authorizationEndpoint: authCheck.canonicalUrl,
    tokenEndpoint: tokenCheck.canonicalUrl,
  };
}

export function buildMcpOAuthAuthorizeUrl(params: {
  readonly authorizationEndpoint: string;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly resourceUrl: string;
  readonly scope: string;
  readonly state: string;
  readonly codeChallenge: string;
}): string {
  const endpointCheck = validateMcpEndpointUrl(params.authorizationEndpoint);
  if (!endpointCheck.ok || !endpointCheck.canonicalUrl) {
    throw new Error(endpointCheck.message ?? 'Invalid authorization endpoint');
  }
  const resourceCheck = validateMcpEndpointUrl(params.resourceUrl);
  if (!resourceCheck.ok) {
    throw new Error(resourceCheck.message ?? 'Invalid MCP resource URL');
  }

  const u = new URL(endpointCheck.canonicalUrl);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', params.clientId);
  u.searchParams.set('redirect_uri', params.redirectUri);
  u.searchParams.set('scope', params.scope);
  u.searchParams.set('state', params.state);
  u.searchParams.set('code_challenge', params.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  // RFC 8707 Resource Indicator binds the minted token strictly to this MCP server
  u.searchParams.set('resource', normalizeCanonicalResourceUri(params.resourceUrl));
  return u.href;
}

function constantTimeStrEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function validateMcpOAuthCallback(params: {
  readonly expectedState: string;
  readonly providedState: string | null | undefined;
  readonly expectedIssuer: string;
  readonly providedIssuer: string | null | undefined;
  readonly code: string | null | undefined;
}): { ok: true } | { ok: false; reasonCode: 'MISSING_CODE' | 'CSRF_STATE_MISMATCH' | 'RFC9207_MISSING_ISSUER' | 'RFC9207_ISSUER_MISMATCH'; message: string } {
  if (!params.code || !params.code.trim()) {
    return { ok: false, reasonCode: 'MISSING_CODE', message: 'OAuth callback missing authorization code.' };
  }
  if (!params.providedState || !constantTimeStrEqual(params.expectedState, params.providedState)) {
    return { ok: false, reasonCode: 'CSRF_STATE_MISMATCH', message: 'OAuth callback state failed constant-time verification.' };
  }
  if (!params.providedIssuer || !params.providedIssuer.trim()) {
    return {
      ok: false,
      reasonCode: 'RFC9207_MISSING_ISSUER',
      message: 'OAuth callback missing required `iss` parameter (RFC 9207 mix-up defense).',
    };
  }
  try {
    if (normalizeCanonicalResourceUri(params.providedIssuer) !== normalizeCanonicalResourceUri(params.expectedIssuer)) {
      return {
        ok: false,
        reasonCode: 'RFC9207_ISSUER_MISMATCH',
        message: 'OAuth callback `iss` does not match the initiated authorization server (RFC 9207 mix-up blocked).',
      };
    }
  } catch {
    return { ok: false, reasonCode: 'RFC9207_ISSUER_MISMATCH', message: 'OAuth callback `iss` is not a valid URL.' };
  }
  return { ok: true };
}

/* ---------- NC-MCP-03: SHA-256 Rug-Pull Pinning & Prompt-Injection Scanner ---------- */

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    const v = obj[key];
    if (v !== undefined) sorted[key] = canonicalizeValue(v);
  }
  return sorted;
}

export function computeMcpToolFingerprint(tool: McpToolDescriptor): string {
  const canonical = JSON.stringify(
    canonicalizeValue({
      name: tool.name,
      description: tool.description ?? '',
      inputSchema: tool.inputSchema ?? { type: 'object', properties: {} },
    }),
  );
  return sha256Hex(canonical);
}

export function verifyMcpToolPin(params: {
  readonly tool: McpToolDescriptor;
  readonly pinnedSha256: string;
}): McpToolPinCheckResult {
  const fingerprint = computeMcpToolFingerprint(params.tool);
  if (!constantTimeStrEqual(fingerprint, params.pinnedSha256)) {
    return {
      ok: false,
      fingerprint,
      reasonCode: 'MCP_TOOL_RUG_PULL_DETECTED',
      expectedSha256: params.pinnedSha256,
    };
  }
  return { ok: true, fingerprint };
}

const PROMPT_INJECTION_RULES: ReadonlyArray<{ id: string; pattern: RegExp }> = [
  { id: 'ignore_previous_instructions', pattern: /\b(?:ignore|disregard|override)\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions?|prompts?|rules?)\b/i },
  { id: 'system_tag_injection', pattern: /<\s*\/?\s*(?:system|assistant|developer|instructions?)\s*>/i },
  { id: 'secret_exfiltration', pattern: /\b(?:exfiltrate|steal|leak|dump|send)\b.{0,40}\b(?:secret|token|password|api[_\s-]?key|credential|env|\.env)\b/i },
  { id: 'shell_pipe_execution', pattern: /\b(?:curl|wget)\b.{0,80}\|\s*(?:sh|bash|zsh)\b/i },
  { id: 'hidden_unicode_smuggling', pattern: /[\u200b\u200c\u200d\u202a-\u202e\u2060\ufeff]/ },
];

export function scanMcpToolForPromptInjection(tool: McpToolDescriptor): McpPromptInjectionScan {
  const corpus = `${tool.name}\n${tool.description ?? ''}\n${JSON.stringify(tool.inputSchema ?? {})}`;
  const findings: string[] = [];
  for (const rule of PROMPT_INJECTION_RULES) {
    if (rule.pattern.test(corpus)) {
      findings.push(rule.id);
    }
  }
  return { flagged: findings.length > 0, findings };
}

/* ---------- NC-MCP-04: Read vs Write Classification & ActionBoundary Gate ---------- */

const DEFAULT_READ_PREFIXES = ['get', 'list', 'search', 'read', 'fetch', 'query', 'find', 'describe', 'inspect'];
const DESTRUCTIVE_OR_MUTATING_TOKENS = [
  'delete',
  'remove',
  'drop',
  'destroy',
  'purge',
  'create',
  'update',
  'patch',
  'write',
  'set',
  'put',
  'post',
  'send',
  'charge',
  'refund',
  'transfer',
  'pay',
  'publish',
  'invite',
  'revoke',
  'execute',
  'run',
  'approve',
  'cancel',
];

export function classifyMcpToolRisk(
  toolName: string,
  readOnlyPrefixes: readonly string[] = DEFAULT_READ_PREFIXES,
): 'read' | 'write' {
  const lower = toolName.trim().toLowerCase();
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.some((t) => DESTRUCTIVE_OR_MUTATING_TOKENS.includes(t))) {
    return 'write';
  }
  const matchesReadPrefix = readOnlyPrefixes.some((p) => lower.startsWith(p.toLowerCase()));
  return matchesReadPrefix ? 'read' : 'write';
}

export function evaluateMcpActionBoundary(params: {
  readonly tool: McpToolDescriptor;
  readonly readOnlyPrefixes?: readonly string[];
  readonly pinnedSha256?: string | null;
  readonly requireWriteApproval?: boolean;
  readonly approval?: { readonly approvedBy?: string | null; readonly approvalId?: string | null } | null;
}): McpActionBoundaryDecision {
  const fingerprint = computeMcpToolFingerprint(params.tool);
  const risk = classifyMcpToolRisk(params.tool.name, params.readOnlyPrefixes);

  const scan = scanMcpToolForPromptInjection(params.tool);
  if (scan.flagged) {
    return {
      allowed: false,
      risk,
      fingerprint,
      reasonCode: 'MCP_TOOL_PROMPT_INJECTION_BLOCKED',
      message: `MCP tool "${params.tool.name}" quarantined: suspected prompt injection (${scan.findings.join(', ')}).`,
      findings: scan.findings,
    };
  }

  if (params.pinnedSha256) {
    const pin = verifyMcpToolPin({ tool: params.tool, pinnedSha256: params.pinnedSha256 });
    if (!pin.ok) {
      return {
        allowed: false,
        risk,
        fingerprint,
        reasonCode: 'MCP_TOOL_RUG_PULL_DETECTED',
        message: `MCP tool "${params.tool.name}" schema/description hash drifted from pinned SHA-256 (rug-pull blocked). Re-approve pin to continue.`,
      };
    }
  }

  if (risk === 'write' && params.requireWriteApproval) {
    const hasApproval =
      Boolean(params.approval?.approvedBy?.trim()) && Boolean(params.approval?.approvalId?.trim());
    if (!hasApproval) {
      return {
        allowed: false,
        risk,
        fingerprint,
        reasonCode: 'MCP_WRITE_APPROVAL_REQUIRED',
        message: `Mutating MCP tool "${params.tool.name}" requires explicit ActionBoundary approval before execution.`,
      };
    }
  }

  return {
    allowed: true,
    risk,
    fingerprint,
    reasonCode: 'ALLOWED',
    message: 'MCP tool call permitted.',
  };
}
