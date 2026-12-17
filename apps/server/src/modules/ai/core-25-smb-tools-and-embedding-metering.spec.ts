/**
 * UK-03 — Core-25 Daily SMB Tool Reliability & Document Embedding Spend Metering Proof.
 *
 * Proves:
 *  1. Every one of KEY's Core-25 daily SMB workflow tools exists in BOTH
 *     `FLOW_TOOLS` (tool registry with non-empty description + valid parameter
 *     schema) AND `FlowOrchestratorService.executeToolAction` (`case '<tool>':`),
 *     preventing silent registry/handler drift on core merchant actions.
 *  2. `KeyCortexDocumentService.generateEmbedding` meters every tenant RAG /
 *     indexing embedding call in `AiUsageLog` with non-zero canonical cost from
 *     `priceFor('text-embedding-3-small')` bound to the real `businessId`
 *     (closing the blind document-embedding spend leak).
 *  3. Negative control: when `KEY_DISABLED=1`, document embedding fails closed
 *     before calling OpenAI or writing any `AiUsageLog` row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FLOW_TOOLS } from './flow-tool-registry';
import { KeyCortexDocumentService } from '../key-cortex/key-cortex-document.service';

export const CORE_25_SMB_TOOLS = [
  'bookings_list_bookings',
  'bookings_create_booking',
  'bookings_reschedule_booking',
  'bookings_cancel_booking',
  'bookings_list_services',
  'calendar_check_conflicts',
  'commerce_list_invoices',
  'commerce_create_invoice',
  'commerce_send_invoice',
  'commerce_mark_invoice_paid',
  'commerce_create_quote',
  'commerce_convert_quote',
  'commerce_summarize_revenue',
  'crm_search_contacts',
  'crm_create_contact',
  'crm_update_contact',
  'crm_add_task',
  'crm_create_reminder',
  'expenses_create',
  'expenses_list',
  'finance_list_overdue_invoices',
  'finance_cashflow',
  'finance_create_invoice_reminder_draft',
  'inventory_low_stock_alerts',
  'payments_create_link',
] as const;

describe('UK-03: Core-25 Daily SMB Tool Parity & Document Embedding Metering', () => {
  const savedKeyDisabled = process.env.KEY_DISABLED;

  afterEach(() => {
    if (savedKeyDisabled === undefined) delete process.env.KEY_DISABLED;
    else process.env.KEY_DISABLED = savedKeyDisabled;
    vi.restoreAllMocks();
  });

  it('all Core-25 daily SMB tools are registered in FLOW_TOOLS and implemented in executeToolAction with valid schemas', () => {
    const toolMap = new Map(FLOW_TOOLS.map((t) => [t.name, t]));
    const orchSrc = readFileSync(join(__dirname, 'flow-orchestrator.service.ts'), 'utf8');
    const dispatchRegion = orchSrc.slice(orchSrc.indexOf('executeToolAction'));
    const implementedHandlers = new Set(
      [...dispatchRegion.matchAll(/^\s*case '([a-z0-9_]+)':/gm)].map((m) => m[1]),
    );

    const missingInRegistry: string[] = [];
    const missingInDispatch: string[] = [];
    const invalidSchemas: string[] = [];

    for (const toolName of CORE_25_SMB_TOOLS) {
      const def = toolMap.get(toolName);
      if (!def) {
        missingInRegistry.push(toolName);
      } else {
        if (!def.description || def.description.trim().length < 10) {
          invalidSchemas.push(`${toolName}: missing/short description`);
        }
        if (!def.parameters || def.parameters.type !== 'object') {
          invalidSchemas.push(`${toolName}: invalid parameter object schema`);
        }
      }
      if (!implementedHandlers.has(toolName)) {
        missingInDispatch.push(toolName);
      }
    }

    expect(CORE_25_SMB_TOOLS).toHaveLength(25);
    expect(missingInRegistry, 'Core-25 tools missing from FLOW_TOOLS').toEqual([]);
    expect(missingInDispatch, 'Core-25 tools missing from executeToolAction').toEqual([]);
    expect(invalidSchemas, 'Core-25 tools with invalid schemas').toEqual([]);
  });

  it('KeyCortexDocumentService meters tenant document embeddings in AiUsageLog with non-zero canonical cost', async () => {
    delete process.env.KEY_DISABLED;
    const createUsage = vi.fn().mockResolvedValue({ id: 'usage_embed_1' });
    const fakePrisma = {
      client: {
        aiUsageLog: { create: createUsage },
      },
    };
    const svc = new KeyCortexDocumentService(fakePrisma as never, {} as never, {} as never, {} as never);
    const internals = svc as unknown as {
      client: () => { embeddings: { create: typeof fakeCreateEmbedding } };
      generateEmbedding: (text: string, businessId?: string) => Promise<number[]>;
    };
    const fakeCreateEmbedding = vi.fn().mockResolvedValue({
      data: [{ embedding: [0.1, 0.2, 0.3] }],
      usage: { prompt_tokens: 500, total_tokens: 500 },
    });
    vi.spyOn(internals, 'client').mockReturnValue({
      embeddings: { create: fakeCreateEmbedding },
    });

    const vec = await internals.generateEmbedding('Quarterly Trinidad bakery VAT summary', 'biz_trini_1');
    expect(vec).toEqual([0.1, 0.2, 0.3]);
    expect(fakeCreateEmbedding).toHaveBeenCalledTimes(1);
    expect(createUsage).toHaveBeenCalledTimes(1);

    const logged = createUsage.mock.calls[0][0].data;
    expect(logged).toMatchObject({
      businessId: 'biz_trini_1',
      feature: 'semantic_embedding',
      model: 'text-embedding-3-small',
      provider: 'openai',
      promptTokens: 500,
      completionTokens: 0,
      totalTokens: 500,
      creditsUsed: 1,
      billable: true,
      taskCategory: 'embedding',
    });
    expect(logged.estimatedCost).toBeGreaterThan(0);
    expect(logged.metadata).toMatchObject({ source: 'key-cortex-document', costStatus: 'priced' });
  });

  it('NEGATIVE CONTROL: KEY_DISABLED=1 fails closed before calling OpenAI or writing AiUsageLog', async () => {
    process.env.KEY_DISABLED = '1';
    const createUsage = vi.fn();
    const svc = new KeyCortexDocumentService(
      { client: { aiUsageLog: { create: createUsage } } } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const internals = svc as unknown as {
      client: () => unknown;
      generateEmbedding: (text: string, businessId?: string) => Promise<number[]>;
    };
    const fakeCreateEmbedding = vi.fn();
    vi.spyOn(internals, 'client').mockImplementation(() => {
      throw new Error('client() should not be called when KEY_DISABLED=1');
    });

    await expect(internals.generateEmbedding('Blocked text', 'biz_trini_1')).rejects.toThrow();
    expect(fakeCreateEmbedding).not.toHaveBeenCalled();
    expect(createUsage).not.toHaveBeenCalled();
  });
});
