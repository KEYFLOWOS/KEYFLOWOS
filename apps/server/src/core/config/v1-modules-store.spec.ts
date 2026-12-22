/**
 * WEDGE-HIDE-STORE (P225; owner ruling D-263 'wedge', orchestrator decision option (A) part 1, #273 7207944212): the
 * hidden-module list (packages/shared/src/v1-modules.ts, the one list, D-152) carries a `store` module. A business with
 * store orders or quick sales (both are marketplace_orders rows; a quick sale's number starts QS-, quick-sale.service.ts)
 * is on its legacy list and keeps selling; any other business is not offered selling online at launch.
 *
 * The module census: `store` is listed, counts every marketplace_orders row of the business (the table has no
 * soft-delete column), reads only business_id (an id: v1-module-usage-count V61-01's allowed columns), hides no route
 * here (/app/store also manages the booking page, journey F; the gates land with the entries, part 2 and the follow-on
 * packets) and classifies the two online-marketplace KEY tools (`marketplace_list_listings`, `marketplace_list_orders`)
 * under D-263 (`FU-KTDH-STOREFRONT`), leaving core Product/Invoice tools in `V1_KEY_TOOLS`.
 */
import { describe, it, expect } from 'vitest';
import { V1_HIDDEN_MODULES, V1_HIDDEN_MODULE_KEYS, v1HiddenModule } from '../../../../../packages/shared/src/v1-modules';
import { keyToolSightFrom } from '../../modules/ai/key-tool-sight';
import { V1_KEY_TOOLS } from '../../modules/ai/v1-tool-allowlist';

describe('WEDGE-HIDE-STORE: the hidden-module list carries the store (D-263)', () => {
  it('[WHS-01] RED-BEFORE: `store` is a hidden module key, listed once', () => {
    expect([...V1_HIDDEN_MODULE_KEYS]).toContain('store');
    expect(V1_HIDDEN_MODULES.filter((m) => m.key === 'store')).toHaveLength(1);
  });

  it('[WHS-02] RED-BEFORE: it is deferred to after launch under D-263, counts marketplace_orders by business_id alone, hides no route and classifies marketplace KEY tools (FU-KTDH-STOREFRONT)', () => {
    const store = v1HiddenModule('store');
    expect(store, 'v1HiddenModule("store")').toBeDefined();
    expect(store!.treatment).toBe('defer-v1plus');
    expect(store!.rulings).toContain('D-263');
    expect(store!.legacyAccess).toBe('read-write');
    expect(store!.routes).toEqual([]);
    expect(store!.pages ?? []).toEqual([]);
    expect(store!.keyTools).toEqual(['marketplace_list_listings', 'marketplace_list_orders']);
    expect(store!.tables).toEqual([
      expect.objectContaining({ table: 'marketplace_orders', businessColumn: 'business_id' }),
    ]);
    const [orders] = store!.tables;
    // Every row counts: store orders and quick sales alike, whatever their status; the table has no soft delete.
    expect(orders.where).toBeUndefined();
    expect(orders.whereColumns ?? []).toEqual([]);
    expect(orders.softDeleteColumn).toBeUndefined();
  });

  it('[WHS-03] FU-KTDH-STOREFRONT (D-263): new businesses cannot see marketplace tools while legacy store businesses keep them; core Product/Invoice tools stay visible to both', () => {
    const newBizSight = keyToolSightFrom('biz_new_store', [], {});
    const legacyStoreSight = keyToolSightFrom('biz_legacy_store', ['store'], {});

    for (const marketplaceTool of ['marketplace_list_listings', 'marketplace_list_orders']) {
      expect(V1_KEY_TOOLS.has(marketplaceTool), `${marketplaceTool} must not be unconditionally in V1_KEY_TOOLS`).toBe(false);
      expect(newBizSight.offered(marketplaceTool), `new business must not be offered ${marketplaceTool}`).toBe(false);
      expect(newBizSight.refusal(marketplaceTool)).toBeTruthy();
      expect(legacyStoreSight.offered(marketplaceTool), `legacy store business keeps ${marketplaceTool}`).toBe(true);
      expect(legacyStoreSight.refusal(marketplaceTool)).toBeNull();
    }

    for (const coreTool of [
      'store_list_products',
      'store_list_recent_orders',
      'fetch_storefront_quality',
      'draft_storefront_copy',
      'apply_storefront_recommendation',
    ]) {
      expect(V1_KEY_TOOLS.has(coreTool), `${coreTool} stays in V1_KEY_TOOLS`).toBe(true);
      expect(newBizSight.offered(coreTool), `new business keeps ${coreTool}`).toBe(true);
      expect(legacyStoreSight.offered(coreTool), `legacy business keeps ${coreTool}`).toBe(true);
    }
  });
});
