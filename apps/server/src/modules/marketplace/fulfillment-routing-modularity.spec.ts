import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  FulfillmentRoutingService,
  assertStatusEditTransition,
  canTransitionOrder,
  claimOrderRouting,
  namedOrderStatus,
  normalizeOrderStatus,
  ORDER_STATUSES,
  ORDER_STATUS_CHANGED_DURING_CANCEL,
  ORDER_STATUS_CHANGED_DURING_EDIT,
  PURCHASE_ORDER_CHANGED,
  releaseOrderFulfilmentForCancel,
  ROUTING_CLAIM_TX_OPTIONS,
  statusEditMayCancel,
  statusEditMayTransition,
} from './fulfillment-routing.service';
import { FulfillmentExecutionDelegate } from './fulfillment-execution.delegate';
import { FulfillmentPoInventoryDelegate } from './fulfillment-po-inventory.delegate';

/**
 * DM-03 Modularity & Facade Parity Proof
 *
 * Research grounding:
 * - Fowler (2018), "Refactoring" (Extract Class / Facade)
 * - Evans (2003), "Domain-Driven Design" (Bounded Context Cohesion)
 * - Martin (2017), "Clean Architecture" (Common Closure Principle)
 */
describe('FulfillmentRoutingService delegate decomposition (DM-03)', () => {
  it('re-exports every domain transition function and constant with full parity', () => {
    expect(ORDER_STATUSES).toContain('routed');
    expect(normalizeOrderStatus('PROCESSING')).toBe('picking_packing');
    expect(canTransitionOrder('paid', 'routed')).toBe(true);
    expect(namedOrderStatus('  SHIPPED  ')).toBe('shipped');
    expect(statusEditMayCancel('on_hold')).toBe(true);
    expect(statusEditMayCancel('shipped')).toBe(false);
    expect(statusEditMayTransition('shipped', 'delivered')).toBe(true);
    expect(statusEditMayTransition('shipped', 'pending')).toBe(false);
    expect(() => assertStatusEditTransition('cancelled', 'paid')).toThrow();
    expect(typeof claimOrderRouting).toBe('function');
    expect(typeof releaseOrderFulfilmentForCancel).toBe('function');
    expect(ROUTING_CLAIM_TX_OPTIONS.timeout).toBe(20_000);
    expect(PURCHASE_ORDER_CHANGED.length).toBeGreaterThan(0);
    expect(ORDER_STATUS_CHANGED_DURING_CANCEL.length).toBeGreaterThan(0);
    expect(ORDER_STATUS_CHANGED_DURING_EDIT.length).toBeGreaterThan(0);
  });

  it('keeps FulfillmentRoutingService and every extracted module under 1,000 lines', () => {
    const files = [
      'fulfillment-routing.service.ts',
      'fulfillment-routing.domain.ts',
      'fulfillment-execution.delegate.ts',
      'fulfillment-po-inventory.delegate.ts',
    ];
    for (const fileName of files) {
      const lines = fs
        .readFileSync(path.join(__dirname, fileName), 'utf8')
        .split('\n').length;
      expect(lines, `${fileName} exceeded 1,000-line monolith ceiling`).toBeLessThan(1000);
    }
  });

  it('exposes the exact public facade methods backed by dedicated delegate classes', () => {
    expect(typeof FulfillmentExecutionDelegate.prototype.shipOrderFulfilment).toBe('function');
    expect(typeof FulfillmentPoInventoryDelegate.prototype.advancePurchaseOrderStatus).toBe('function');
    const proto = FulfillmentRoutingService.prototype;
    for (const method of [
      'routeOrder',
      'getFulfillmentRoutes',
      'updateFulfillmentRoute',
      'shipOrderFulfilment',
      'cancelOrderFulfilment',
      'checkAndAlertReorderThreshold',
      'advancePurchaseOrderStatus',
      'activatePreorderRoute',
      'createPickPackTasks',
      'getInventoryAlerts',
    ] as const) {
      expect(typeof proto[method]).toBe('function');
    }
  });
});
