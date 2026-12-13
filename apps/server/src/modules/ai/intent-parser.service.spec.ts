/**
 * RR-INTENT-PARSER-ONE-TOOL-LIST (v1 launch track, step 7, server):
 * IntentParserService derives its prompt tool list from FLOW_TOOLS filtered by
 * resolveKeyToolSight (the exact per-business v1 tool set chat offers), never
 * a hand-written static list and never defunct tools like schedule_action.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { FLOW_TOOLS } from './flow-tool-registry';
import { resolveKeyToolSight } from './key-tool-sight';
import { IntentParserService } from './intent-parser.service';
import type { BusinessGraphService } from './business-graph.service';
import type { AiMemoryService } from './ai-memory.service';
import type { AiUsageService } from './ai-usage.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

function makeService(llmResponse?: Record<string, unknown>, prisma?: PrismaService) {
  const capturedPrompts: string[] = [];
  const businessGraph = {
    getSnapshot: vi.fn(async () => ({ business: { name: 'TT Service Co' } })),
    buildContextString: vi.fn(() => 'Business: TT Service Co'),
  } as unknown as BusinessGraphService;
  const memory = {
    buildContextBlock: vi.fn(async () => ({})),
    buildPromptSection: vi.fn(() => ''),
  } as unknown as AiMemoryService;
  const aiUsage = {
    trackAndComplete: vi.fn(
      async (
        _businessId: string,
        _userId: unknown,
        _feature: string,
        req: { messages: Array<{ role: string; content: string }> },
      ) => {
        const sys = req.messages.find((m) => m.role === 'system');
        if (sys) capturedPrompts.push(sys.content);
        return {
          toolCalls: [
            {
              function: {
                name: 'parse_intent',
                arguments: JSON.stringify(
                  llmResponse ?? {
                    objective: 'Create invoice and check receivables',
                    urgency: 'normal',
                    scope: ['commerce'],
                    modules: ['commerce'],
                    missingInfo: [],
                    actionCandidates: [
                      { toolName: 'commerce_create_invoice', description: 'Create invoice', confidence: 0.95, riskTier: 2 },
                      { toolName: 'schedule_action', description: 'Hallucinated defunct tool', confidence: 0.8, riskTier: 1 },
                      { toolName: 'social_publish_post', description: 'Hidden v1 module tool', confidence: 0.7, riskTier: 4 },
                    ],
                    clarificationNeeded: false,
                  },
                ),
              },
            },
          ],
        };
      },
    ),
  } as unknown as AiUsageService;

  const service = new IntentParserService(businessGraph, memory, aiUsage, prisma);
  return { service, capturedPrompts };
}

function extractPromptTools(systemPrompt: string): string[] {
  const match = systemPrompt.match(/AVAILABLE TOOLS:\n([^\n]+)/);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

describe('RR-INTENT-PARSER-ONE-TOOL-LIST — IntentParserService', () => {
  it('offers the exact FLOW_TOOLS names permitted by resolveKeyToolSight and never advertises schedule_action or hidden v1 modules', async () => {
    const { service, capturedPrompts } = makeService();
    const expectedSight = await resolveKeyToolSight(undefined, 'biz_v1_clean');
    const expectedTools = FLOW_TOOLS.map((t) => t.name).filter((name) => expectedSight.offered(name));

    await service.parse('biz_v1_clean', 'Send an invoice to Maria for TTD 500');

    expect(capturedPrompts).toHaveLength(1);
    const offered = extractPromptTools(capturedPrompts[0]);
    expect(offered).toEqual(expectedTools);
    expect(offered).toContain('commerce_create_invoice');
    expect(offered).toContain('payments_create_link');
    expect(offered).toContain('finance_safe_to_spend');
    expect(offered).not.toContain('schedule_action');
    expect(offered).not.toContain('social_publish_post');
    expect(offered).not.toContain('projects_create_task');
    expect(offered).not.toContain('payroll_generate_run');
    expect(offered).not.toContain('execute_custom_logic');
  });

  it('drops defunct and hidden-module actionCandidates returned by the model while keeping offered FLOW_TOOLS', async () => {
    const { service } = makeService();
    const parsed = await service.parse('biz_v1_clean', 'Invoice client and publish social post');

    expect(parsed.actionCandidates.map((c) => c.toolName)).toEqual(['commerce_create_invoice']);
  });

  it('has no hand-written AVAILABLE_TOOLS array or schedule_action literal in intent-parser.service.ts', () => {
    const src = fs.readFileSync(path.join(__dirname, 'intent-parser.service.ts'), 'utf8');
    expect(src).not.toMatch(/\bAVAILABLE_TOOLS\b/);
    expect(src).not.toContain('schedule_action');
  });
});
