import { ForbiddenException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  classifyMcpToolRisk,
  computeMcpToolFingerprint,
  evaluateMcpActionBoundary,
  MCP_CURATED_DIRECTORY,
  MCP_MAX_OUTPUT_CHARS,
  MCP_PROTOCOL_VERSION,
  scanMcpToolForPromptInjection,
  type CuratedMcpDirectoryEntry,
} from '@keyflow/shared';
import type { McpServerConfig, BridgedTool } from './mcp.types';
import { loadMcpServerConfigs, parseMcpToolName } from './mcp.types';
import { fenceUntrusted } from '../../core/ai/untrusted-content';

const TOOL_CACHE_TTL_MS = 5 * 60 * 1000;
const FAILURE_BACKOFF_MS = 30 * 1000;
const CONNECT_TIMEOUT_MS = 10_000;
const CALL_TIMEOUT_MS = 60_000;

/** One answer for an unknown server, an unbound one and one bound to other businesses. */
const NOT_AVAILABLE = 'MCP server not available to this business';

export interface McpToolCallOptions {
  readonly approvedBy?: string | null;
  readonly approvalId?: string | null;
}

export interface McpDirectoryResponse {
  readonly protocolVersion: string;
  readonly curatedCatalog: ReadonlyArray<CuratedMcpDirectoryEntry & { readonly bound: boolean }>;
  readonly boundServers: ReadonlyArray<{
    readonly key: string;
    readonly name: string;
    readonly host: string;
    readonly requireWriteApproval: boolean;
    readonly pinnedToolCount: number;
    readonly quarantinedToolCount: number;
  }>;
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '<invalid url>';
  }
}

const LOG_SAFE_MAX = 1000;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * An error message fit for the log. A url may carry credentials (user:pw@,
 * ?token=), a server may echo its bearer token, and errors quote both, so, in
 * order:
 * 1. the server's url, as configured or in the normalized form fetch quotes,
 *    in any letter case, and whatever url text follows it, becomes `<url host>`;
 * 2. any other url becomes `<url host>` (its user, path and query go);
 * 3. the bearer token, and the url's user, password, query string and the
 *    values of its `name=value` pairs, raw, decoded, percent- and
 *    form-encoded, of 3 or more characters, are removed wherever they still
 *    appear, in any letter case, in one pass. Shorter values are left: they
 *    would erase ordinary words.
 * Every step is linear in the message (urls are at most MCP_URL_MAX
 * characters, so the patterns stay small), and the result is capped at
 * LOG_SAFE_MAX characters, so a huge error body cannot stall the event loop.
 * A thrown value that cannot be printed is logged as `<unprintable error>`;
 * should redaction itself fail, the message is not logged at all.
 */
function logSafe(err: unknown, config: Pick<McpServerConfig, 'url' | 'tokenEnvVar'>): string {
  let message: string;
  try {
    message = String((err as Error)?.message ?? err);
  } catch {
    return '<unprintable error>';
  }
  try {
    const configUrl = config.url;
    const host = safeHost(configUrl);
    const wholes = [configUrl];
    const fragments: string[] = [];
    const token = config.tokenEnvVar ? process.env[config.tokenEnvVar] : undefined;
    if (token) fragments.push(token);
    try {
      const u = new URL(configUrl);
      wholes.push(u.href);
      fragments.push(u.username, u.password, u.search.slice(1));
      for (const pair of u.search.slice(1).split('&')) {
        if (pair.includes('=')) fragments.push(pair.slice(pair.indexOf('=') + 1));
      }
      for (const part of [u.username, u.password]) {
        try {
          fragments.push(decodeURIComponent(part));
        } catch {
          // not decodable: the encoded form is already listed
        }
      }
      for (const value of u.searchParams.values()) {
        fragments.push(value, encodeURIComponent(value), new URLSearchParams({ v: value }).toString().slice(2));
      }
    } catch {
      // an unparsable url never connects; its raw form is already listed
    }
    const MARK = '\u0000mcp-url\u0000';
    const wholePattern = [...new Set(wholes.filter(Boolean))].sort((a, b) => b.length - a.length).map(escapeRegExp);
    message = message.replace(new RegExp(wholePattern.join('|'), 'gi'), MARK);
    message = message.split(MARK).map((piece, index) => (index === 0 ? piece : piece.replace(/^[^\s'"<>]*/, ''))).join(`<url ${host}>`);
    // The lookbehind makes a scheme start only where a letter run starts, so a long run of letters is
    // scanned once, not once per position.
    message = message.replace(/(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/[^\s'"<>]+/gi, (url) => `<url ${safeHost(url)}>`);
    const escaped = [...new Set(fragments)].filter((f) => f.length >= 3).sort((a, b) => b.length - a.length).map(escapeRegExp);
    if (escaped.length) message = message.replace(new RegExp(escaped.join('|'), 'gi'), '[redacted]');
    return message.length > LOG_SAFE_MAX ? `${message.slice(0, LOG_SAFE_MAX)}…(truncated)` : message;
  } catch {
    return '<error not loggable>';
  }
}

interface ServerEntry {
  config: McpServerConfig;
  client: Client | null;
  tools: BridgedTool[];
  toolsLoadedAt: number;
  lastFailureAt: number;
  connecting: Promise<Client | null> | null;
  refreshing: Promise<void> | null;
}

/**
 * Owns connections to allowlisted remote MCP servers and exposes their tools
 * to the flow tool registry.
 *
 * Tenancy (RR-MCP-TENANT-BOUND, D-261/D-262): each server config names the
 * businesses it may serve (`businessIds`). listBridgedTools(businessId) and
 * listCachedBridgedTools(businessId) list only servers bound to that business,
 * and callTool(businessId, ...) refuses any other business with a
 * ForbiddenException before anything connects. An unknown server, an unbound
 * one (dropped at load) and one bound to other businesses all get the same
 * refusal. With MCP_REMOTE_SERVERS empty nothing here runs.
 * businesses it may serve (`businessIds`). listBridgedTools(businessId) lists
 * only servers bound to that business, and callTool(businessId, ...) refuses
 * any other business with a ForbiddenException before anything connects.
 *
 * UH-07 Governance Hardening (MCP 2026-07-28):
 *   - Per-tenant SHA-256 tool-description & schema rug-pull pinning.
 *   - Prompt-injection & zero-width Unicode smuggling quarantine.
 *   - ActionBoundary write-approval enforcement when `requireWriteApproval` is set.
 *   - Output length cap before untrusted-content fencing.
 */
@Injectable()
export class McpClientManagerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(McpClientManagerService.name);
  private readonly servers = new Map<string, ServerEntry>();
  private readonly configs: McpServerConfig[];
  /** Per-tenant tool SHA-256 pins keyed by `${businessId}::${serverKey}::${toolName}`. */
  private readonly tenantToolPins = new Map<string, string>();

  constructor() {
    this.configs = loadMcpServerConfigs((message) => this.logger.error(message));
    if (this.configs.length > 0) {
      this.logger.log(`MCP client manager: ${this.configs.length} allowlisted server(s) configured`);
    }
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || this.configs.length === 0) return;
    for (const config of this.configs) {
      this.scheduleBackgroundRefresh(config);
    }
  }

  async onModuleDestroy() {
    for (const entry of this.servers.values()) {
      if (entry.client) {
        await entry.client.close().catch(() => undefined);
      }
    }
  }

  isConfigured(): boolean {
    return this.configs.length > 0;
  }

  /**
   * Strictly non-blocking (0 ms hot-path) reader for cached bridged tools of
   * servers bound to `businessId`. Never awaits network I/O on the chat request
   * path: returns any warm cached tools immediately and schedules a single
   * deduplicated background refresh when cold or expired (subject to failure
   * backoff so unreachable servers never stall turns or hammer reconnects).
   */
  listCachedBridgedTools(businessId: string): BridgedTool[] {
    const out: BridgedTool[] = [];
    const now = Date.now();
    for (const config of this.configs) {
      if (!config.businessIds.includes(businessId)) continue;
      const entry = this.servers.get(config.key);
      if (entry && entry.tools.length > 0) {
        out.push(...entry.tools);
      }
      const cacheFresh = Boolean(entry?.client && now - entry.toolsLoadedAt < TOOL_CACHE_TTL_MS);
      const inBackoff = Boolean(entry && entry.lastFailureAt > 0 && now - entry.lastFailureAt < FAILURE_BACKOFF_MS);
      if (!cacheFresh && !inBackoff) {
        this.scheduleBackgroundRefresh(config);
      }
    }
    return out;
  }

  private scheduleBackgroundRefresh(config: McpServerConfig): void {
    let entry = this.servers.get(config.key);
    if (!entry) {
      entry = {
        config,
        client: null,
        tools: [],
        toolsLoadedAt: 0,
        lastFailureAt: 0,
        connecting: null,
        refreshing: null,
      };
      this.servers.set(config.key, entry);
    }
    if (entry.refreshing) return;
    entry.refreshing = this.ensureEntry(config)
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        if (entry) entry.refreshing = null;
      });
  }

  /** List bridged tools of the enabled servers bound to this business. */
  private pinKey(businessId: string, serverKey: string, toolName: string): string {
    return `${businessId}::${serverKey}::${toolName}`;
  }

  private getPinnedHash(businessId: string, config: McpServerConfig, toolName: string): string | null {
    const dynamicPin = this.tenantToolPins?.get(this.pinKey(businessId, config.key, toolName));
    if (dynamicPin) return dynamicPin;
    const staticPin = config.pinnedToolHashes?.[toolName];
    return typeof staticPin === 'string' && staticPin.length === 64 ? staticPin.toLowerCase() : null;
  }

  /** Explicitly approve and pin a reviewed SHA-256 tool fingerprint for a tenant. */
  approveToolPin(
    businessId: string,
    serverKey: string,
    toolName: string,
    expectedSha256: string,
  ): { ok: true; businessId: string; serverKey: string; toolName: string; pinnedSha256: string } {
    const config = this.configs.find((c) => c.key === serverKey);
    if (!config || !config.businessIds.includes(businessId)) {
      throw new ForbiddenException(NOT_AVAILABLE);
    }
    const normalized = expectedSha256.trim().toLowerCase();
    this.tenantToolPins.set(this.pinKey(businessId, serverKey, toolName), normalized);
    return { ok: true, businessId, serverKey, toolName, pinnedSha256: normalized };
  }

  /** Non-secret tenant-scoped MCP 2026-07-28 directory view for /app/key-connect. */
  getDirectoryForBusiness(businessId: string): McpDirectoryResponse {
    const boundConfigs = this.configs.filter((c) => c.businessIds.includes(businessId));
    const boundKeys = new Set(boundConfigs.map((c) => c.key));

    const curatedCatalog = MCP_CURATED_DIRECTORY.map((entry) => ({
      ...entry,
      bound: boundKeys.has(entry.key),
    }));

    const boundServers = boundConfigs.map((config) => {
      const entry = this.servers.get(config.key);
      const tools = entry?.tools ?? [];
      let pinnedToolCount = 0;
      let quarantinedToolCount = 0;

      for (const tool of tools) {
        const pin = this.getPinnedHash(businessId, config, tool.name);
        if (pin) pinnedToolCount += 1;
        const decision = evaluateMcpActionBoundary({
          tool,
          readOnlyPrefixes: config.readOnlyPrefixes,
          pinnedSha256: pin,
          requireWriteApproval: false,
        });
        if (!decision.allowed) quarantinedToolCount += 1;
      }

      return {
        key: config.key,
        name: config.name,
        host: safeHost(config.url),
        requireWriteApproval: Boolean(config.requireWriteApproval),
        pinnedToolCount,
        quarantinedToolCount,
      };
    });

    return {
      protocolVersion: MCP_PROTOCOL_VERSION,
      curatedCatalog,
      boundServers,
    };
  }

  /** List bridged tools of the enabled servers bound to this business, with SHA-256 pinning & quarantine annotations. */
  async listBridgedTools(businessId: string): Promise<BridgedTool[]> {
    const out: BridgedTool[] = [];
    for (const config of this.configs) {
      if (!config.businessIds.includes(businessId)) continue;
      const entry = await this.ensureEntry(config);
      if (!entry) continue;

      for (const tool of entry.tools) {
        const fingerprint = tool.fingerprintSha256 ?? computeMcpToolFingerprint(tool);
        const existingPin = this.getPinnedHash(businessId, config, tool.name);
        const scan = scanMcpToolForPromptInjection(tool);

        if (scan.flagged) {
          out.push({
            ...tool,
            fingerprintSha256: fingerprint,
            quarantined: true,
            quarantineReason: `MCP_TOOL_PROMPT_INJECTION_BLOCKED: ${scan.findings.join(', ')}`,
          });
          continue;
        }

        if (!existingPin) {
          this.tenantToolPins.set(this.pinKey(businessId, config.key, tool.name), fingerprint);
          out.push({
            ...tool,
            fingerprintSha256: fingerprint,
            quarantined: false,
            quarantineReason: null,
          });
        } else if (existingPin !== fingerprint) {
          out.push({
            ...tool,
            fingerprintSha256: fingerprint,
            quarantined: true,
            quarantineReason: 'MCP_TOOL_RUG_PULL_DETECTED',
          });
        } else {
          out.push({
            ...tool,
            fingerprintSha256: fingerprint,
            quarantined: false,
            quarantineReason: null,
          });
        }
      }
    }
    return out;
  }

  /**
   * Execute a bridged MCP tool by its mcp__server__tool name for a business.
   * Refused (ForbiddenException) unless that server names the business AND the
   * tool passes prompt-injection, SHA-256 rug-pull pin, and ActionBoundary write checks.
   */
  async callTool(
    businessId: string,
    bridgedName: string,
    args: Record<string, unknown>,
    opts?: McpToolCallOptions,
  ): Promise<unknown> {
    const parsed = parseMcpToolName(bridgedName);
    if (!parsed) throw new Error(`Not an MCP tool: ${bridgedName}`);
    const config = this.configs.find((c) => c.key === parsed.serverKey);
    if (!config || !config.businessIds.includes(businessId)) throw new ForbiddenException(NOT_AVAILABLE);

    const entry = await this.ensureEntry(config);
    if (!entry?.client) throw new Error(`MCP server ${config.name} is unavailable`);

    const discoveredTool = entry.tools.find((t) => t.name === parsed.toolName);
    const descriptor = discoveredTool ?? {
      name: parsed.toolName,
      description: '',
      inputSchema: { type: 'object', properties: {} },
    };

    const existingPin = this.getPinnedHash(businessId, config, parsed.toolName);
    const decision = evaluateMcpActionBoundary({
      tool: descriptor,
      readOnlyPrefixes: config.readOnlyPrefixes,
      pinnedSha256: existingPin,
      requireWriteApproval: Boolean(config.requireWriteApproval),
      approval: opts ?? null,
    });

    if (!decision.allowed) {
      throw new ForbiddenException(`${decision.reasonCode}: ${decision.message}`);
    }

    if (!existingPin && discoveredTool) {
      this.tenantToolPins.set(this.pinKey(businessId, config.key, parsed.toolName), decision.fingerprint);
    }

    let result: unknown;
    try {
      result = await Promise.race([
        entry.client.callTool({ name: parsed.toolName, arguments: args }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`MCP tool call timed out after ${CALL_TIMEOUT_MS}ms`)), CALL_TIMEOUT_MS),
        ),
      ]);
    } catch (err) {
      // The error goes to the caller and the execution log: the same redaction as the warnings.
      // No `cause`: the caught error is the unredacted one this replaces.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(logSafe(err, config));
    }

    // NC-MCP-06: Cap serialized payload size before untrusted-content fencing.
    const serialized = JSON.stringify(result ?? null);
    const bounded =
      serialized.length > MCP_MAX_OUTPUT_CHARS
        ? `${serialized.slice(0, MCP_MAX_OUTPUT_CHARS)}…[truncated]`
        : serialized;

    // Tool output is untrusted content (RR-UNTRUSTED-CONTENT-FENCE): it reaches prompts only as a
    // fenced, capped untrusted-data block, which the output cannot close from inside.
    return fenceUntrusted('mcp_tool', bounded);
  }

  private async ensureEntry(config: McpServerConfig): Promise<ServerEntry | null> {
    let entry = this.servers.get(config.key);
    if (!entry) {
      entry = {
        config,
        client: null,
        tools: [],
        toolsLoadedAt: 0,
        lastFailureAt: 0,
        connecting: null,
        refreshing: null,
      };
      this.servers.set(config.key, entry);
    }

    if (entry.client && Date.now() - entry.toolsLoadedAt < TOOL_CACHE_TTL_MS) {
      return entry;
    }

    if (!entry.connecting) {
      entry.connecting = this.connect(config);
    }

    const client = await entry.connecting.finally(() => {
      entry.connecting = null;
    });

    if (!client) {
      entry.lastFailureAt = Date.now();
      return entry.client ? entry : null;
    }

    entry.client = client;
    try {
      const listed = await client.listTools();
      entry.tools = (listed.tools ?? []).map((t) => this.bridgeTool(config, t));
      entry.toolsLoadedAt = Date.now();
      entry.lastFailureAt = 0;
      this.logger.log(`MCP server ${config.name}: ${entry.tools.length} tool(s) bridged`);
    } catch (err) {
      entry.lastFailureAt = Date.now();
      this.logger.warn(`MCP listTools failed for server ${JSON.stringify(config.key)}: ${logSafe(err, config)}`);
    }
    return entry;
  }

  private async connect(config: McpServerConfig): Promise<Client | null> {
    try {
      const headers: Record<string, string> = {};
      if (config.tokenEnvVar && process.env[config.tokenEnvVar]) {
        headers.Authorization = `Bearer ${process.env[config.tokenEnvVar]}`;
      }
      const transport = new StreamableHTTPClientTransport(new URL(config.url), {
        requestInit: { headers },
      });
      const client = new Client({ name: 'keyflowos', version: '1.0.0' });
      await Promise.race([
        client.connect(transport),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('connect timeout')), CONNECT_TIMEOUT_MS),
        ),
      ]);
      return client;
    } catch (err) {
      // Key and host only: a url may carry credentials (user:pw@, ?token=), and the error quotes it.
      this.logger.warn(`MCP connect failed for server ${JSON.stringify(config.key)} (${safeHost(config.url)}): ${logSafe(err, config)}`);
      return null;
    }
  }

  private bridgeTool(config: McpServerConfig, tool: { name: string; description?: string; inputSchema?: Record<string, unknown> }): BridgedTool {
    const risk = classifyMcpToolRisk(tool.name, config.readOnlyPrefixes);
    const readOnly = risk === 'read';
    const description = tool.description ?? `MCP tool ${tool.name} from ${config.name}`;
    const inputSchema = (tool.inputSchema as Record<string, unknown>) ?? { type: 'object', properties: {} };
    const fingerprintSha256 = computeMcpToolFingerprint({
      name: tool.name,
      description,
      inputSchema,
    });
    return {
      serverKey: config.key,
      serverName: config.name,
      name: tool.name,
      bridgedName: `mcp__${config.key}__${tool.name}`,
      description,
      inputSchema,
      riskTier: readOnly ? 2 : 3,
      riskLevel: readOnly ? 'medium' : 'high',
      fingerprintSha256,
    };
  }
}