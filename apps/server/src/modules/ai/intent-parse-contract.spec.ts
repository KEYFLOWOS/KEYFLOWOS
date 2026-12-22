/**
 * RR-AI-CONTRACT-ZOD-FIRST (D-261, D-262):
 * IntentParseSchema in Zod is the single authoritative definition for the
 * `intent_parse` contract: deriving its TypeScript type, validateOutputContract
 * validation (with dotted/indexed error paths), and PARSE_INTENT_FUNCTION's
 * JSON Schema tool parameters.
 */
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  IntentParseSchema,
  validateOutputContract,
  zodToToolParameters,
} from './ai-output-contracts';
import { IntentParserService, PARSE_INTENT_FUNCTION } from './intent-parser.service';
import type { BusinessGraphService } from './business-graph.service';
import type { AiMemoryService } from './ai-memory.service';
import type { AiUsageService } from './ai-usage.service';

describe('RR-AI-CONTRACT-ZOD-FIRST: single Zod source for intent_parse', () => {
  it('rejects out-of-enum module, invalid nested actionCandidate field types, and missing clarificationNeeded with exact paths', () => {
    const res = validateOutputContract(
      {
        objective: 'x',
        urgency: 'normal',
        modules: ['payroll'],
        actionCandidates: [{ toolName: 7, riskTier: 'high' }],
      },
      'intent_parse',
    );

    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('modules[0]'))).toBe(true);
    expect(res.errors.some((e) => e.includes('actionCandidates[0].toolName'))).toBe(true);
    expect(res.errors.some((e) => e.includes('actionCandidates[0].riskTier'))).toBe(true);
    expect(res.errors.some((e) => e.includes('clarificationNeeded'))).toBe(true);
  });

  it('negative control: accepts a valid intent_parse payload', () => {
    const res = validateOutputContract(
      {
        objective: 'Send invoice to Maria for TTD 500',
        urgency: 'normal',
        scope: ['cash flow'],
        modules: ['commerce'],
        missingInfo: [],
        actionCandidates: [
          {
            toolName: 'commerce_create_invoice',
            description: 'Create and send invoice',
            confidence: 0.92,
            riskTier: 2,
          },
        ],
        clarificationNeeded: false,
      },
      'intent_parse',
    );

    expect(res).toEqual({ valid: true, errors: [] });
  });

  it('derives PARSE_INTENT_FUNCTION.function.parameters from IntentParseSchema so required keys always match', () => {
    const params = PARSE_INTENT_FUNCTION.function.parameters as {
      type: string;
      properties: Record<string, unknown>;
      required: string[];
    };

    const schemaRequired = Object.entries(IntentParseSchema.shape)
      .filter(([, field]) => !field.isOptional())
      .map(([key]) => key)
      .sort();

    expect(params.type).toBe('object');
    expect([...params.required].sort()).toEqual(schemaRequired);
    expect(params.required).toHaveLength(7);
    expect(params.properties).toHaveProperty('clarificationQuestion');

    // Proof of derivation: adding a field to the Zod schema automatically adds it to tool parameters.
    const extended = IntentParseSchema.extend({
      priorityHint: z.string().describe('Optional operator hint'),
    });
    const extendedParams = zodToToolParameters(extended) as {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(extendedParams.properties).toHaveProperty('priorityHint');
    expect(extendedParams.required).toContain('priorityHint');
  });

  it('IntentParserService.parse preserves behavior on a valid parse_intent tool call', async () => {
    const businessGraph = {
      getSnapshot: vi.fn(async () => ({ business: { name: 'Demo Clinic' } })),
      buildContextString: vi.fn(() => 'Business: Demo Clinic'),
    } as unknown as BusinessGraphService;
    const memory = {
      buildContextBlock: vi.fn(async () => ({})),
      buildPromptSection: vi.fn(() => ''),
    } as unknown as AiMemoryService;
    const aiUsage = {
      trackAndComplete: vi.fn(async () => ({
        toolCalls: [
          {
            function: {
              name: 'parse_intent',
              arguments: JSON.stringify({
                objective: 'Create invoice for Maria',
                urgency: 'high',
                scope: ['cash flow'],
                modules: ['commerce'],
                missingInfo: [],
                actionCandidates: [
                  {
                    toolName: 'commerce_create_invoice',
                    description: 'Create invoice',
                    confidence: 0.9,
                    riskTier: 2,
                  },
                ],
                clarificationNeeded: false,
              }),
            },
          },
        ],
      })),
    } as unknown as AiUsageService;

    const parser = new IntentParserService(businessGraph, memory, aiUsage);
    const parsed = await parser.parse('biz_1', 'Urgently create an invoice for Maria');

    expect(parsed.objective).toBe('Create invoice for Maria');
    expect(parsed.urgency).toBe('high');
    expect(parsed.modules).toEqual(['commerce']);
    expect(parsed.actionCandidates).toHaveLength(1);
    expect(parsed.actionCandidates[0].toolName).toBe('commerce_create_invoice');
    expect(parsed.clarificationNeeded).toBe(false);
    expect(parsed.rawInput).toBe('Urgently create an invoice for Maria');
  });
});
