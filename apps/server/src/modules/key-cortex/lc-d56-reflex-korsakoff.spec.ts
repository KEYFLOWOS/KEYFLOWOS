import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CognitiveTriageService } from './cognitive-triage.service';
import { AdaptiveRouterService } from './adaptive-router.service';
import { UnifiedMemoryRetrievalService } from './unified-memory-retrieval.service';
import { NO_MODULE_SIGHT } from './key-cortex-salience.service';

describe('LC-D56 Lens 1 & 3: CognitiveRiskContext floor, Korsakoff outage honesty & theatre cleanup', () => {
  it('BG-2: CognitiveRiskContext floors bare acknowledgements out of reflex when a confirmation/destructive effect/contradiction is active', () => {
    const router = new AdaptiveRouterService();
    const triage = new CognitiveTriageService(router);

    const baseline = triage.triage('biz_1', 'hi', false, NO_MODULE_SIGHT);
    expect(baseline.tier).toBe('reflex');

    const withPending = triage.triage('biz_1', 'hi', false, NO_MODULE_SIGHT, {
      hasPendingConfirmation: true,
    });
    expect(withPending.tier).toBe('standard');

    const withDestructive = triage.triage('biz_1', 'thanks', false, NO_MODULE_SIGHT, {
      destructiveEffect: true,
    });
    expect(withDestructive.tier).toBe('standard');

    const withContradiction = triage.triage('biz_1', 'hello', false, NO_MODULE_SIGHT, {
      contradictoryEvidence: true,
    });
    expect(withContradiction.tier).toBe('standard');
  });

  it('MEM-HONEST-RETRIEVAL: retrieveContextWithStatus flags failing stores as UNAVAILABLE without swallowing outage as empty', async () => {
    const throwingFindMany = vi.fn(async () => {
      throw new Error('pg connection reset');
    });
    const emptyFindMany = vi.fn(async () => []);
    const prisma = {
      client: {
        aiMemory: { findMany: throwingFindMany },
        genomeMemoryEvent: { findMany: emptyFindMany },
        temporalFlowMemory: { findMany: emptyFindMany },
        cognitionMemory: { findMany: emptyFindMany },
        cognitiveEvent: { findMany: emptyFindMany },
        businessEvent: { findMany: emptyFindMany },
        aiExecutionLog: { findMany: emptyFindMany },
        cortexActionLog: { findMany: emptyFindMany },
      },
    };
    const semantic = {
      search: vi.fn(async () => {
        throw new Error('embedding provider 503');
      }),
    };

    const retrieval = new UnifiedMemoryRetrievalService(prisma as never, semantic as never);
    const res = await retrieval.retrieveContextWithStatus('biz_1', {
      query: 'overdue invoices',
      semanticSight: {
        includeDocumentExtractionCopies: false,
        visibleTo: async (hits) => hits.map(() => true),
      } as never,
    });

    expect(res.fragments).toEqual([]);
    expect(res.degradedChannels).toContain('aiMemory');
    expect(res.degradedChannels).toContain('semanticMemory');
    const aiChan = res.channels.find((c) => c.channel === 'aiMemory');
    expect(aiChan?.status).toBe('UNAVAILABLE');
    const genomeChan = res.channels.find((c) => c.channel === 'genomeMemoryEvent');
    expect(genomeChan?.status).toBe('NO_MATCH');
  });

  it('Lens 3: unbacked cognitive-theatre line ("Active reasoning layers:") is removed from query pipeline', () => {
    const src = readFileSync(join(__dirname, 'key-cortex-query-pipeline.service.ts'), 'utf8');
    expect(src).not.toContain('Active reasoning layers:');
  });
});
