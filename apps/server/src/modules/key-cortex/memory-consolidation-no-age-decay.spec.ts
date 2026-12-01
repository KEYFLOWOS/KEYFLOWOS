/**
 * P439 KEY-MEM-DECAY-STOP (owner ruling D-346; memory question Q9 (a)): consolidation no longer lowers a memory's
 * confidence because it is old.
 *
 * MemoryConsolidationService.run() lowered every CognitionMemory row older than 90 days by 0.1 a night (floor 0.1),
 * whatever its record: a fact that had never been contradicted lost its standing by age alone. D-346 stops that; age
 * already ranks a memory lower in retrieval (KeyCortexLearningService reads cognition memory newest first;
 * UnifiedMemoryRetrievalService weighs recency), and a cognition memory's confidence now changes only on evidence: a
 * user's response (KeyCortexLearningService).
 *
 *   MCD-01  RED-BEFORE  an old, never-contradicted memory keeps its confidence: run() writes no confidence to it
 *   MCD-03  RED-BEFORE  (review R1, correctness MINOR) promotion reads its 50 candidates newest first: with no age
 *                       decay, old accepted rows stay eligible for good, and an unordered take: 50 let the promoted
 *                       value of a key flip between nights once a business has more than 50
 *   MCD-04  RED-BEFORE  (review R2, correctness MINOR) of two rows promoted into the same key, the newer one's value is
 *                       what is written: the read is newest first, so the first row per key wins (not the last)
 *   MCD-02  pin         run() still withdraws, resolves conflicts and promotes (the other three steps run)
 */
import { describe, it, expect, vi, afterAll } from 'vitest';

// The unit run shares one module registry per worker (isolate: false) and shuffles file order
// (vitest.unit.config.ts, FU-UNIT-MOCK-ISOLATION). When parasympathetic-consolidation.spec.ts ran first in
// the same worker, the service imported below was its copy, bound to the real ai-memory.service, and the
// vi.mock below never applied: MCD-04 then called the real upsert against this file's partial Prisma double.
// Reset the registry before the imports so the mock binds, and after the last case so the next file does
// not inherit the mocked copy.
// Replay (failed MCD-04 before this reset): vitest run -c vitest.unit.config.ts --poolOptions.forks.singleFork
//   --sequence.seed=3 src/modules/key-cortex/parasympathetic-consolidation.spec.ts <this file>
vi.hoisted(() => vi.resetModules());
afterAll(() => vi.resetModules());

const doors = vi.hoisted(() => ({ upsert: vi.fn(async () => ({})) }));
vi.mock('../ai/ai-memory.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../ai/ai-memory.service')>()),
  upsertAiMemoryDroppingStaleCopies: doors.upsert,
}));
import { MemoryConsolidationService } from './memory-consolidation.service';

const DAY = 24 * 60 * 60 * 1000;
const OLD = { id: 'cog_old', businessId: 'biz_mcd', userId: null, confidence: 0.6, createdAt: new Date(Date.now() - 200 * DAY) };

function prismaWith() {
  const cognitionMemory = {
    // Any query bounded by age answers the old row (the decay's read); every other read answers nothing.
    findMany: vi.fn(async (args: { where?: Record<string, unknown> }) => (args?.where && 'createdAt' in args.where ? [OLD] : [])),
    update: vi.fn(async () => ({})),
  };
  const aiMemory = { findMany: vi.fn(async () => []), deleteMany: vi.fn(async () => ({ count: 0 })) };
  const aiMemoryEmbedding = { findMany: vi.fn(async () => []), deleteMany: vi.fn(async () => ({ count: 0 })) };
  return { client: { cognitionMemory, aiMemory, aiMemoryEmbedding } } as unknown as ConstructorParameters<typeof MemoryConsolidationService>[0] & {
    client: { cognitionMemory: typeof cognitionMemory; aiMemory: typeof aiMemory };
  };
}

describe('P439: consolidation does not decay confidence by age', () => {
  it('MCD-04 RED-BEFORE: of two rows for the same key, the newer recommendation is the one promoted', async () => {
    doors.upsert.mockClear();
    const prisma = prismaWith();
    const newer = { id: 'cog_new', businessId: 'biz_mcd', userId: null, functionId: 'fn_quotes', recommendation: 'NEWER advice', confidence: 0.95, userResponse: 'accepted', createdAt: new Date(Date.now() - 1 * DAY) };
    const older = { ...newer, id: 'cog_old2', recommendation: 'OLDER advice', createdAt: new Date(Date.now() - 300 * DAY) };
    // The promotion read answers newest first, as its orderBy asks.
    prisma.client.cognitionMemory.findMany.mockImplementation(async (args: { where?: Record<string, unknown>; take?: number }) =>
      args?.where && 'confidence' in args.where && args.take !== undefined ? [newer, older] : [],
    );
    await new MemoryConsolidationService(prisma).run('biz_mcd');
    const values = doors.upsert.mock.calls.map((call: unknown[]) => (call[3] as { update: { value: string } }).update.value);
    expect(values.at(-1), 'the value left in the promoted key').toBe('NEWER advice');
    expect(values, 'an older row overwriting the newer one').not.toContain('OLDER advice');
  });

  it('MCD-03 RED-BEFORE: promotion reads its candidates newest first', async () => {
    const prisma = prismaWith();
    await new MemoryConsolidationService(prisma).run('biz_mcd');
    const promotionRead = prisma.client.cognitionMemory.findMany.mock.calls
      .map((call: unknown[]) => call[0] as { where?: { confidence?: unknown }; orderBy?: unknown; take?: number })
      .find((args) => args?.where?.confidence !== undefined && args?.take !== undefined);
    expect(promotionRead, 'the promotion read').toBeDefined();
    expect(promotionRead!.orderBy, 'newest first, so the cap keeps the latest').toEqual({ createdAt: 'desc' });
  });

  it('MCD-01 RED-BEFORE: an old, never-contradicted memory keeps its confidence', async () => {
    const prisma = prismaWith();
    const service = new MemoryConsolidationService(prisma);
    await service.run('biz_mcd');
    const confidenceWrites = prisma.client.cognitionMemory.update.mock.calls.filter(
      (call: unknown[]) => (call[0] as { data?: Record<string, unknown> })?.data && 'confidence' in (call[0] as { data: Record<string, unknown> }).data,
    );
    expect(confidenceWrites, 'a confidence written to a memory for its age').toEqual([]);
  });

  it('MCD-02 pin: the withdrawal, conflict and promotion steps still run', async () => {
    const prisma = prismaWith();
    const service = new MemoryConsolidationService(prisma);
    const result = await service.run('biz_mcd');
    expect(result).toMatchObject({ promoted: 0, withdrawn: 0, withdrawnCopies: 0, conflictsResolved: 0 });
    // withdrawMemberPromotions and resolveConflicts read AiMemory; promoteFacts reads high-confidence cognition rows.
    expect(prisma.client.aiMemory.findMany).toHaveBeenCalled();
    expect(
      prisma.client.cognitionMemory.findMany.mock.calls.some(
        (call: unknown[]) => (call[0] as { where?: { confidence?: unknown } })?.where?.confidence !== undefined && !('createdAt' in ((call[0] as { where: object }).where)),
      ),
      'promotion still reads high-confidence rows',
    ).toBe(true);
  });
});
