import { describe, it, expect, afterEach } from 'vitest';
import {
  buildDirectOpenAiClientOptions,
  isPrivateOrLocalBaseUrl,
  normalizeResponseFormat,
  resolveDirectOpenAiBaseUrl,
  sanitizeSchemaForLocalEndpoint,
  sanitizeToolsForLocalEndpoint,
  stripThinkingBlocks,
  unwrapJsonCodeFence,
} from '../../core/ai/local-ai-compat';
import {
  DEFAULT_KEY_RUN_BUDGET,
  MAX_LOCAL_OWNER_BUILDER_MODEL_CALLS,
  resolveKeyRunBudgetForContext,
} from './key-run-budget';
import {
  isLocalOwnerMcpAdmitted,
  resolveMcpToolRiskTier,
} from '../mcp/mcp.types';
import { RoleEngineService } from './role-engine.service';

describe('Wave K3 — Local-AI Compatibility & Fail-Closed Owner MCP Policy', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
  });

  describe('Direct OpenAI baseURL binding (closes voice/document cloud bypasses)', () => {
    it('omits baseURL when AI_INTEGRATIONS_OPENAI_BASE_URL is unset or blank', () => {
      expect(resolveDirectOpenAiBaseUrl({})).toBeUndefined();
      expect(resolveDirectOpenAiBaseUrl({ AI_INTEGRATIONS_OPENAI_BASE_URL: '   ' })).toBeUndefined();
      expect(buildDirectOpenAiClientOptions('sk-test', {})).toEqual({ apiKey: 'sk-test' });
    });

    it('binds AI_INTEGRATIONS_OPENAI_BASE_URL when configured', () => {
      const opts = buildDirectOpenAiClientOptions('local-pool-key', {
        AI_INTEGRATIONS_OPENAI_BASE_URL: '  http://127.0.0.1:4747/v1  ',
      });
      expect(opts).toEqual({
        apiKey: 'local-pool-key',
        baseURL: 'http://127.0.0.1:4747/v1',
      });
    });

    it('classifies loopback, RFC1918, and Tailscale endpoints as private/local and rejects public URLs', () => {
      expect(isPrivateOrLocalBaseUrl('http://127.0.0.1:4747/v1')).toBe(true);
      expect(isPrivateOrLocalBaseUrl('http://localhost:1234/v1')).toBe(true);
      expect(isPrivateOrLocalBaseUrl('http://192.168.1.50:11434/v1')).toBe(true);
      expect(isPrivateOrLocalBaseUrl('http://10.0.0.8:8000/v1')).toBe(true);
      expect(isPrivateOrLocalBaseUrl('http://172.18.0.4:4747/v1')).toBe(true);
      expect(isPrivateOrLocalBaseUrl('http://100.86.30.31:1234/v1')).toBe(true);
      expect(isPrivateOrLocalBaseUrl('https://node.tail1234.ts.net/v1')).toBe(true);

      // Negative controls — public cloud hosts must NEVER be classified local
      expect(isPrivateOrLocalBaseUrl('https://api.openai.com/v1')).toBe(false);
      expect(isPrivateOrLocalBaseUrl('https://openrouter.ai/api/v1')).toBe(false);
      expect(isPrivateOrLocalBaseUrl('https://8.8.8.8/v1')).toBe(false);
      expect(isPrivateOrLocalBaseUrl('ftp://127.0.0.1/v1')).toBe(false);
      expect(isPrivateOrLocalBaseUrl('not-a-url')).toBe(false);
    });
  });

  describe('Local 8B/14B output & schema sanitization', () => {
    it('strips <think>...</think> blocks without destroying answer or think-only text', () => {
      expect(stripThinkingBlocks('<think>reasoning step</think>\n{"ok":true}')).toBe('{"ok":true}');
      expect(stripThinkingBlocks('plain answer')).toBe('plain answer');
      expect(stripThinkingBlocks('<think>only thought</think>')).toBe('<think>only thought</think>');
    });

    it('unwraps outer ```json fences after stripping thinking blocks', () => {
      const raw = '<think>plan</think>\n```json\n{"status":"ok","count":3}\n```';
      expect(JSON.parse(unwrapJsonCodeFence(raw))).toEqual({ status: 'ok', count: 3 });
      expect(JSON.parse(unwrapJsonCodeFence('{"plain":true}'))).toEqual({ plain: true });
    });

    it('sanitizes OpenAI strict:true and null-union schemas without mutating inputs', () => {
      const inputTools = [
        {
          type: 'function',
          function: {
            name: 'crm_create_contact',
            description: 'Create contact',
            strict: true,
            parameters: {
              type: 'object',
              strict: true,
              properties: {
                firstName: { type: ['string', 'null'] },
                email: { anyOf: [{ type: 'string' }, { type: 'null' }] },
                tags: {
                  type: 'array',
                  items: { oneOf: [{ type: 'string' }, { type: 'null' }] },
                },
              },
            },
          },
        },
      ] as const;

      const sanitized = sanitizeToolsForLocalEndpoint(inputTools);
      expect(sanitized[0].function.strict).toBeUndefined();
      expect((sanitized[0].function.parameters as Record<string, unknown>).strict).toBeUndefined();
      const props = (
        sanitized[0].function.parameters as unknown as { properties: Record<string, unknown> }
      ).properties;
      expect(props.firstName).toEqual({ type: 'string' });
      expect(props.email).toEqual({ type: 'string' });
      expect(props.tags).toEqual({ type: 'array', items: { type: 'string' } });

      // Original tool definition remains immutable
      expect(inputTools[0].function.strict).toBe(true);
      expect(sanitizeSchemaForLocalEndpoint(null)).toBeNull();
    });

    it('normalizes responseFormat for RR-RESPONSE-FORMAT-HONEST', () => {
      expect(normalizeResponseFormat(undefined)).toBeUndefined();
      expect(normalizeResponseFormat('text')).toBeUndefined();
      expect(normalizeResponseFormat('json')).toEqual({ type: 'json_object' });
      expect(normalizeResponseFormat('json_object')).toEqual({ type: 'json_object' });
      expect(normalizeResponseFormat({ type: 'json_object' })).toEqual({ type: 'json_object' });
      expect(
        normalizeResponseFormat({ type: 'json_schema', json_schema: { name: 'out' } }),
      ).toEqual({ type: 'json_schema', json_schema: { name: 'out' } });
    });
  });

  describe('Fail-closed Owner Builder run budget (V1/V2 RR-KEY-RUN-BUDGET preserved)', () => {
    it('NEGATIVE CONTROL: NEVER exceeds default 2 model calls in production', () => {
      const budget = resolveKeyRunBudgetForContext({
        actorRole: 'OWNER',
        hasBoundMcp: true,
        env: { NODE_ENV: 'production', KEY_OWNER_BUILDER_MAX_MODEL_CALLS: '6' },
      });
      expect(budget).toEqual(DEFAULT_KEY_RUN_BUDGET);
      expect(budget.maxModelCallsPerTurn).toBe(2);
    });

    it('NEGATIVE CONTROL: rejects non-OWNER roles or unbound MCP even in development', () => {
      expect(
        resolveKeyRunBudgetForContext({
          actorRole: 'STAFF',
          hasBoundMcp: true,
          env: { NODE_ENV: 'development', KEY_OWNER_BUILDER_MAX_MODEL_CALLS: '5' },
        }),
      ).toEqual(DEFAULT_KEY_RUN_BUDGET);

      expect(
        resolveKeyRunBudgetForContext({
          actorRole: 'OWNER',
          hasBoundMcp: false,
          env: { NODE_ENV: 'development', KEY_OWNER_BUILDER_MAX_MODEL_CALLS: '5' },
        }),
      ).toEqual(DEFAULT_KEY_RUN_BUDGET);
    });

    it('elevates and clamps up to MAX_LOCAL_OWNER_BUILDER_MODEL_CALLS in local dev for OWNER + bound MCP', () => {
      const budget = resolveKeyRunBudgetForContext({
        actorRole: 'OWNER',
        hasBoundMcp: true,
        env: { NODE_ENV: 'development', KEY_OWNER_BUILDER_MAX_MODEL_CALLS: '99' },
      });
      expect(budget.maxModelCallsPerTurn).toBe(MAX_LOCAL_OWNER_BUILDER_MODEL_CALLS);
      expect(budget.maxToolCallsPerResponse).toBe(DEFAULT_KEY_RUN_BUDGET.maxToolCallsPerResponse);
    });
  });

  describe('Fail-closed local owner MCP admission & risk-tier policy (D-352 / D-336 preserved)', () => {
    it('NEGATIVE CONTROL: denies local owner MCP in production or without opt-in flag', () => {
      expect(
        isLocalOwnerMcpAdmitted({
          actorRole: 'OWNER',
          hasBoundMcpServer: true,
          env: { NODE_ENV: 'production', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        }),
      ).toBe(false);

      expect(
        isLocalOwnerMcpAdmitted({
          actorRole: 'OWNER',
          hasBoundMcpServer: true,
          env: { NODE_ENV: 'development' },
        }),
      ).toBe(false);

      expect(
        isLocalOwnerMcpAdmitted({
          actorRole: 'ADMIN',
          hasBoundMcpServer: true,
          env: { NODE_ENV: 'development', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        }),
      ).toBe(false);
    });

    it('admits read-only MCP tools at riskTier 1 only in local dev opt-in; keeps mutating/destructive tools at riskTier 3', () => {
      const cfg = { readOnlyPrefixes: ['github_', 'keyflow_list_'] };
      // Production always preserves legacy tier 2 / 3
      expect(
        resolveMcpToolRiskTier(
          'github_list_prs',
          cfg,
          { readOnlyHint: true },
          { NODE_ENV: 'production', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        ),
      ).toEqual({ riskTier: 2, riskLevel: 'medium' });

      // Local dev opt-in lowers explicitly read-only tools to tier 1
      expect(
        resolveMcpToolRiskTier(
          'github_list_prs',
          cfg,
          { readOnlyHint: true },
          { NODE_ENV: 'development', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        ),
      ).toEqual({ riskTier: 1, riskLevel: 'low' });

      // Destructive or mutating tools NEVER drop below tier 3
      expect(
        resolveMcpToolRiskTier(
          'keyflow_queue_coding_packet',
          cfg,
          { readOnlyHint: false },
          { NODE_ENV: 'development', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        ),
      ).toEqual({ riskTier: 3, riskLevel: 'high' });

      expect(
        resolveMcpToolRiskTier(
          'github_list_prs',
          cfg,
          { readOnlyHint: true, destructiveHint: true },
          { NODE_ENV: 'development', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        ),
      ).toEqual({ riskTier: 2, riskLevel: 'medium' });
    });

    it('RoleEngineService preserves general role denial of mcp__* by default and admits only under 4-guard local owner context', () => {
      const engine = new RoleEngineService(null as never, null as never, null as never);

      // Default V1/V2/V3 posture: general role NEVER allows mcp__*
      expect(engine.isToolAllowed('general', 'mcp__motherland__github_list_prs')).toBe(false);
      expect(
        engine.isToolAllowedWithContext('general', 'mcp__motherland__github_list_prs', {
          actorRole: 'OWNER',
          hasBoundMcpServer: true,
          env: { NODE_ENV: 'production', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        }),
      ).toBe(false);

      // Local dev opt-in OWNER + bound MCP server: admitted
      expect(
        engine.isToolAllowedWithContext('general', 'mcp__motherland__github_list_prs', {
          actorRole: 'OWNER',
          hasBoundMcpServer: true,
          env: { NODE_ENV: 'development', KEY_LOCAL_OWNER_MCP_ENABLED: 'true' },
        }),
      ).toBe(true);
    });
  });
});
