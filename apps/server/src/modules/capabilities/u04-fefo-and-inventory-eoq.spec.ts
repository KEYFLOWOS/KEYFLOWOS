import { describe, it, expect, vi } from 'vitest';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { InventoryRiskService } from '../commerce/inventory-risk.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('U04: Atomic FEFO Stock Allocation (Defect D-02) & Native E05 Inventory Replenishment', () => {
  it('CONCURRENCY PROOF: 5 parallel consumeLotsFefo calls conserve stock with zero double-allocation or negative balance', async () => {
    let persistedComplianceData: Record<string, unknown> = {
      complianceMode: 'STANDARD',
      capabilityState: {
        inventoryLots: [
          {
            lotId: 'LOT-EARLY',
            sku: 'MED-SYR-10ML',
            quantityAvailable: 10,
            expiresAt: '2027-02-01T00:00:00.000Z',
          },
          {
            lotId: 'LOT-LATE',
            sku: 'MED-SYR-10ML',
            quantityAvailable: 5,
            expiresAt: '2027-06-01T00:00:00.000Z',
          },
        ],
      },
    };

    const lockCalls: string[] = [];
    const txStub = {
      // ATLAS-E6 PRE-E6-1: the business row lock (lockBusinessComplianceData) beside the FEFO advisory lock.
      $queryRaw: vi.fn().mockResolvedValue([]),
      $executeRaw: vi.fn().mockImplementation(async (_tpl: TemplateStringsArray, val: unknown) => {
        lockCalls.push(String(val));
        return 1;
      }),
      business: {
        findUnique: vi.fn().mockImplementation(async () => {
          // Simulate async DB read latency that previously triggered TOCTOU races
          await new Promise((r) => setTimeout(r, 5));
          return {
            archetype: 'MEDICAL',
            complianceData: structuredClone(persistedComplianceData),
          };
        }),
        update: vi.fn().mockImplementation(async (args: { data: { complianceData: Record<string, unknown> } }) => {
          persistedComplianceData = structuredClone(args.data.complianceData);
          return { id: 'biz_med_1' };
        }),
      },
    };

    const prismaStub = {
      client: {
        ...txStub,
        $transaction: vi.fn().mockImplementation(async <T>(fn: (tx: typeof txStub) => Promise<T>) => fn(txStub)),
      },
    } as unknown as PrismaService;

    const store = new WorkspaceCapabilityStoreService(prismaStub, new NonPhiBoundaryService());
    const asOf = new Date('2026-12-15T00:00:00.000Z');

    // Launch 5 simultaneous requests for 4 units each (20 requested vs 15 total available)
    const results = await Promise.all([
      store.consumeLotsFefo('biz_med_1', 'MED-SYR-10ML', 4, asOf),
      store.consumeLotsFefo('biz_med_1', 'MED-SYR-10ML', 4, asOf),
      store.consumeLotsFefo('biz_med_1', 'MED-SYR-10ML', 4, asOf),
      store.consumeLotsFefo('biz_med_1', 'MED-SYR-10ML', 4, asOf),
      store.consumeLotsFefo('biz_med_1', 'MED-SYR-10ML', 4, asOf),
    ]);

    const totalAllocated = results.reduce((sum, r) => sum + r.allocation.allocatedQty, 0);
    const totalShortfall = results.reduce((sum, r) => sum + r.allocation.shortfallQty, 0);
    const finalState = (persistedComplianceData.capabilityState as { inventoryLots: Array<{ quantityAvailable: number }> });
    const totalRemaining = finalState.inventoryLots.reduce((sum, l) => sum + l.quantityAvailable, 0);

    expect(lockCalls.length).toBe(5);
    expect(totalAllocated).toBe(15);
    expect(totalShortfall).toBe(5);
    expect(totalRemaining).toBe(0);
    expect(totalAllocated + totalRemaining).toBe(15);
    for (const lot of finalState.inventoryLots) {
      expect(lot.quantityAvailable).toBeGreaterThanOrEqual(0);
    }
  });

  it('NEGATIVE CONTROL: rejects negative or NaN FEFO requestedQty before touching DB', async () => {
    const prismaStub = { client: {} } as unknown as PrismaService;
    const store = new WorkspaceCapabilityStoreService(prismaStub, new NonPhiBoundaryService());
    await expect(store.consumeLotsFefo('biz_1', 'SKU-1', -5)).rejects.toThrow(/non-negative/);
    await expect(store.consumeLotsFefo('biz_1', 'SKU-1', Number.NaN)).rejects.toThrow(/non-negative/);
  });

  it('InventoryRiskService.recommendReplenishment consumes Engine E05 Holt + EOQ with naive WAPE comparator and advisory-only flag', async () => {
    const now = new Date();
    const mkDate = (monthsAgo: number) =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 10));

    const prismaStub = {
      client: {
        product: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'prod_hvac_filter',
            name: 'HEPA Filter 16x25',
            inventoryMode: 'tracked',
            fulfillmentModel: 'in_house',
            inventoryStocks: [
              { quantity: 8, reserved: 2, reorderAt: 10, warehouse: { id: 'wh_1', name: 'POS Depot' } },
            ],
            sourceLinks: [],
          }),
        },
        invoiceItem: {
          findMany: vi.fn().mockResolvedValue([
            { quantity: 20, invoice: { createdAt: mkDate(5) } },
            { quantity: 24, invoice: { createdAt: mkDate(4) } },
            { quantity: 28, invoice: { createdAt: mkDate(3) } },
            { quantity: 30, invoice: { createdAt: mkDate(2) } },
            { quantity: 34, invoice: { createdAt: mkDate(1) } },
            { quantity: 38, invoice: { createdAt: mkDate(0) } },
          ]),
        },
      },
    } as unknown as PrismaService;

    const svc = new InventoryRiskService(prismaStub);
    const rec = await svc.recommendReplenishment('biz_hvac', 'prod_hvac_filter', {
      orderingCost: 100,
      holdingCostPerUnit: 6,
      leadTimeDays: 10,
      lookbackMonths: 6,
    });

    expect(rec).not.toBeNull();
    expect(rec!.engine).toBe('E05');
    expect(rec!.llmCalls).toBe(0);
    expect(rec!.advisoryOnly).toBe(true);
    expect(rec!.requiresHumanApproval).toBe(true);
    expect(rec!.availableQty).toBe(6);
    expect(rec!.nextMonthForecast).toBeGreaterThan(30);
    expect(rec!.economicOrderQuantity).toBeGreaterThan(0);
    expect(rec!.shouldReorder).toBe(true);
    expect(rec!.suggestedOrderQty).toBeGreaterThan(0);
    expect(rec!.holtWape).not.toBeNull();
    expect(rec!.naiveWape).not.toBeNull();
  });

  it('handles sparse/zero-demand series cleanly without NaN or unauthorized reorder', async () => {
    const prismaStub = {
      client: {
        product: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'prod_sparse',
            name: 'Rare Valve',
            inventoryMode: 'tracked',
            fulfillmentModel: 'in_house',
            inventoryStocks: [
              { quantity: 3, reserved: 0, reorderAt: 1, warehouse: { id: 'wh_1', name: 'Main' } },
            ],
            sourceLinks: [],
          }),
        },
        invoiceItem: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      },
    } as unknown as PrismaService;

    const svc = new InventoryRiskService(prismaStub);
    const rec = await svc.recommendReplenishment('biz_1', 'prod_sparse');

    expect(rec).not.toBeNull();
    expect(rec!.nextMonthForecast).toBe(0);
    expect(rec!.economicOrderQuantity).toBe(0);
    expect(rec!.shouldReorder).toBe(false);
    expect(rec!.suggestedOrderQty).toBe(0);
    expect(rec!.holtWape).toBeNull();
  });
});
