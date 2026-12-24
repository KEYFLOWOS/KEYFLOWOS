import { BadRequestException, ConflictException, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  InventoryLowPayload,
  InventoryOutPayload,
  PurchaseOrderReceivedPayload,
} from '../../core/event-bus/events.types';
import { ExpensePostingService } from '../finance/expense-posting.service';
import { lockStockRowPairsInOrder } from '../../core/inventory/stock-lock-order';
import {
  createStockRowOrConflict,
  ownedProductsAndWarehouses,
  retryOnOwnStockRowRace,
} from '../../core/inventory/stock-ownership';
import { readPurchaseOrderLine, STOCK_QUANTITY_MAX } from '../../core/inventory/purchase-order-lines';
import { appendOrderTimeline } from './order-metadata';
import {
  PURCHASE_ORDER_CHANGED,
  type InventoryAlert,
  type OrderItemShape,
  type RouteMetadata,
} from './fulfillment-routing.domain';

/**
 * Purchase-order receipt, reorder alerting, preorder activation, and warehouse
 * pick-pack / inventory alert delegate (DM-03; Fowler 2018 Extract Class).
 * Extracted from FulfillmentRoutingService with zero DI or caller contract changes.
 */
export class FulfillmentPoInventoryDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    private readonly expensePosting: ExpensePostingService,
    private readonly logger: Logger,
  ) {}

  async checkAndAlertReorderThreshold(businessId: string, stockId: string): Promise<void> {
    const stock = await this.prisma.client.inventoryStock.findUnique({
      where: { id: stockId },
      include: { product: true, warehouse: true },
    });

    if (!stock || stock.businessId !== businessId || !stock.reorderAt) return;

    const available = stock.quantity - stock.reserved;

    if (available <= 0) {
      this.logger.warn(
        `[STOCK ALERT] OUT OF STOCK: Product "${stock.product.name}" ` +
          `(${stock.product.sku ?? stock.productId}) in warehouse "${stock.warehouse.name}". ` +
          `Business: ${businessId}`,
      );
      this.events.emit('inventory.out', {
        businessId,
        productId: stock.productId,
        productName: stock.product.name,
        productSku: stock.product.sku,
        warehouseId: stock.warehouseId,
        warehouseName: stock.warehouse.name,
      } as InventoryOutPayload);
    } else if (available <= stock.reorderAt) {
      this.logger.warn(
        `[STOCK ALERT] LOW STOCK: Product "${stock.product.name}" ` +
          `(${stock.product.sku ?? stock.productId}) in warehouse "${stock.warehouse.name}". ` +
          `Available: ${available}, Reorder threshold: ${stock.reorderAt}. Business: ${businessId}`,
      );
      this.events.emit('inventory.low', {
        businessId,
        productId: stock.productId,
        productName: stock.product.name,
        productSku: stock.product.sku,
        warehouseId: stock.warehouseId,
        warehouseName: stock.warehouse.name,
        quantity: available,
        reorderAt: stock.reorderAt,
      } as InventoryLowPayload);
    }
  }

  /**
   * W10-Z4-ROUTE-FIX review (Z4RV-SEC-1): the stock a purchase order received
   * adds, one entry per line that adds any (a product, a warehouse, a quantity
   * above 0): the line's product, its warehouse or else the business's default
   * one, and its quantity (received, else ordered).
   *
   * Each line's product and warehouse must be the business's (a soft-deleted
   * product of the business counts), or the receipt is refused (400) before
   * anything is written. A purchase order's items are stored as its creator
   * sent them (createPurchaseOrder, body: any), and the receipt wrote the stock
   * row of whatever (productId, warehouseId) a line named: another business's
   * row (its quantity, and its weighted-average cost), or a new row of this
   * business for another business's product, which makes that product read as
   * stock-tracked (resolveInventoryMode) and its storefront refuse to sell it.
   *
   * W11-PO-LINES (owner ruling D-136; F-40): each stored line is read first by
   * core/inventory/purchase-order-lines.ts, the reader createPurchaseOrder
   * checks a line with. A line naming a product whose ids are not non-empty
   * strings, or whose stock quantity is not a whole number of 0 or more, is
   * refused (400 'Purchase order line N is malformed; nothing was received')
   * before any stock is read or written; only the strings and numbers read are
   * passed on (the ownership check, the stock locks and the writes). The ids
   * were coerced with String() for the check and passed raw after it, so a
   * one-element array (String(['x']) is 'x') reached Prisma (500), digit text
   * was added to an integer column (500) and a fraction was stored truncated.
   * A legacy quantity stored as digit text ('5') is received as that number
   * (D-136), and the line's cost is Number(unitCost) when finite and above 0,
   * on an updated and a created stock row alike (a text cost on a new row was
   * a 500). A line that is not an object, or names no product, adds no stock
   * and is passed over, as before.
   */
  private async receivedStockLines(
    businessId: string,
    items: Prisma.JsonValue,
    defaultWarehouseId: string | undefined,
  ): Promise<Array<{ line: number; productId: string; warehouseId: string; quantity: number; unitCost: number | undefined }>> {
    const lines = (Array.isArray(items) ? items : []).flatMap((item, index) => {
      const read = readPurchaseOrderLine(item, 'receipt');
      if (read.problem) {
        if (read.problem.field === 'line') return [];
        throw new BadRequestException(`Purchase order line ${index + 1} is malformed; nothing was received`);
      }
      const { productId, stockQuantity: quantity = 0, unitCost } = read.line;
      const warehouseId = read.line.warehouseId ?? defaultWarehouseId;
      return productId && warehouseId && quantity > 0 ? [{ line: index + 1, productId, warehouseId, quantity, unitCost }] : [];
    });
    if (lines.length === 0) return lines;

    // Read with no soft-delete or tenant filter (raw SQL), by the business's own id (core/inventory/stock-ownership.ts,
    // the check a transfer makes too, W10-Z5-TRANSFER-FIX Z5SEC-2).
    const { products: ownProducts, warehouses: ownWarehouses } = await ownedProductsAndWarehouses(
      this.prisma.client,
      businessId,
      lines.map((l) => l.productId),
      lines.map((l) => l.warehouseId),
    );
    const foreign = lines.find((l) => !ownProducts.has(l.productId) || !ownWarehouses.has(l.warehouseId));
    if (foreign) {
      throw new BadRequestException(
        `Purchase order line ${foreign.line} names a product or a warehouse that is not this business's; nothing was received`,
      );
    }
    return lines;
  }

  async advancePurchaseOrderStatus(
    businessId: string,
    poId: string,
    targetStatus: 'SUBMITTED' | 'ACKNOWLEDGED' | 'SHIPPED' | 'RECEIVED',
  ) {
    const po = await this.prisma.client.purchaseOrder.findFirst({
      where: { id: poId, businessId },
    });
    if (!po) throw new BadRequestException('Purchase order not found');

    const validTransitions: Record<string, string[]> = {
      DRAFT: ['SUBMITTED'],
      SUBMITTED: ['ACKNOWLEDGED', 'DRAFT'],
      ACKNOWLEDGED: ['SHIPPED', 'SUBMITTED'],
      SHIPPED: ['RECEIVED'],
      RECEIVED: [],
    };

    if (!validTransitions[po.status]?.includes(targetStatus)) {
      throw new BadRequestException(
        `Cannot transition PO from ${po.status} to ${targetStatus}`,
      );
    }

    const updateData: Record<string, unknown> = { status: targetStatus };

    if (targetStatus === 'SUBMITTED' && !po.submittedAt) {
      updateData.submittedAt = new Date();
    }
    if (targetStatus === 'ACKNOWLEDGED' && !po.acknowledgedAt) {
      updateData.acknowledgedAt = new Date();
    }
    if (targetStatus === 'SHIPPED' && !po.shippedAt) {
      updateData.shippedAt = new Date();
    }
    if (targetStatus === 'RECEIVED' && !po.receivedAt) {
      updateData.receivedAt = new Date();
    }

    let updatedPO: typeof po;

    if (targetStatus === 'RECEIVED') {
      const warehouses = await this.prisma.client.warehouse.findMany({
        where: { businessId, isActive: true },
        orderBy: { createdAt: 'asc' },
      });
      const defaultWarehouseId = warehouses[0]?.id;
      // W10-Z4-ROUTE-FIX review (Z4RV-SEC-1): the stock each line adds, every line's product and warehouse checked to
      // be the business's first (400 otherwise, nothing written).
      const receipts = await this.receivedStockLines(businessId, po.items, defaultWarehouseId);

      // W11-STOCK-ROW-RACE (D-137): a line's stock row created meanwhile by another writer of the business (a transfer or
      // an inventory set into the same new pair) runs the transaction once more, which then adds to that row; a row of
      // another business_id (a planted row) keeps the 409 (retryOnOwnStockRowRace, core/inventory/stock-ownership.ts).
      // The run again repeats the status compare-and-set below (W11-PO-RECEIPT-CLAIM): the first run rolled back, so the
      // purchase order is received once, or the run again answers 409 when another request moved it meanwhile.
      updatedPO = await retryOnOwnStockRowRace(this.prisma.client, businessId, () => this.prisma.client.$transaction(async (rawTx) => {
        const tx = rawTx as unknown as Prisma.TransactionClient;
        // W10-Z4-ROUTE-FIX (SEAMZ4-CR-1): the stock rows the lines add to, locked first, at once, in the global order
        // (core/inventory/stock-lock-order.ts), then the purchase order, its routes and the stock written. Updated line
        // by line in line order and held to commit, a receipt with lines [B, A] and a routing reserving [A, B] each
        // held one row and waited for the other's (40P01), and one was rolled back. Review Z4RV-CR-1: only the
        // (product, warehouse) rows the lines write; every warehouse's row of a line's product made a receipt hold two
        // rows of it, which a transfer writing them in the other order deadlocked with, and the receipt was rolled back.
        await lockStockRowPairsInOrder(rawTx, businessId, receipts);
        // W11-PO-LINES review (SEC-POL-4): the purchase order moves from the status read above, compared and set here.
        // The status was read before this transaction and the update did not compare it, so two receipts of one SHIPPED
        // purchase order at once both committed and added its stock twice (two RECEIPT movements). The second now waits
        // for the first's row lock (behind the stock locks above, as before), reads RECEIVED and updates nothing.
        // W11-PO-RECEIPT-CLAIM: this is the transaction's first purchase order write, and a lost claim is a 409 (the
        // purchase order was changed by another request after it was read), no longer the transition table's 400 (that
        // stays for a RECEIVED made after the first committed: it reads RECEIVED above). Thrown before any route, stock
        // row, movement or posting is written, the transaction rolls back and purchaseOrder.received is not emitted. A
        // line into a pair with no stock row takes no stock lock: this update's row lock serializes the two receipts,
        // and the loser's update matches nothing once the winner commits.
        const moved = await tx.purchaseOrder.updateMany({
          where: { id: poId, businessId, status: po.status },
          data: updateData,
        });
        if (moved.count !== 1) throw new ConflictException(PURCHASE_ORDER_CHANGED);
        const updated = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId } });

        await tx.fulfillmentRoute.updateMany({
          where: { businessId, purchaseOrderId: poId },
          data: { status: 'PICKING_PACKING' },
        });

        // The purchase order's lines as read above (no writer changes a purchase order's items after it is created).
        for (const { line, productId, warehouseId, quantity: qty, unitCost } of receipts) {
          // Review Z4RV-SEC-1: the business's own row, read under the lock above. This read the row of the line's
          // (productId, warehouseId) with no business filter, so a line naming another business's product and
          // warehouse added to that business's stock and rewrote its weighted-average cost.
          const existing = await tx.inventoryStock.findFirst({
            where: { businessId, productId, warehouseId },
          });

          if (existing) {
            // W11-PO-LINES review (POL-CR-1): the row holds at most STOCK_QUANTITY_MAX (int4); a line taking it above
            // that answered 500 (P2020). Read under the lock, after any earlier line of this receipt into the same row.
            if (existing.quantity + qty > STOCK_QUANTITY_MAX) {
              throw new BadRequestException(
                `Purchase order line ${line} would take its stock row above ${STOCK_QUANTITY_MAX}; nothing was received`,
              );
            }
            // FIN3 — Weighted-average cost recompute on receipt:
            //   newAvg = (oldQty*oldCost + recvQty*recvCost) / (oldQty + recvQty)
            // Falls back to the existing cost if the PO line carries no
            // unitCost (treats freight-only or zero-cost receipts as
            // not-priced rather than blowing away an established cost).
            // W11-PO-LINES: unitCost is the line's Number(unitCost) when finite and above 0, read once
            // (receivedStockLines), else undefined.
            let nextCostPerUnit: number | null = existing.costPerUnit != null ? Number(existing.costPerUnit) : null;
            if (unitCost !== undefined) {
              const oldQty = Math.max(existing.quantity, 0);
              const oldCost = existing.costPerUnit != null ? Number(existing.costPerUnit) : 0;
              const denom = oldQty + qty;
              nextCostPerUnit = denom > 0
                ? (oldQty * oldCost + qty * unitCost) / denom
                : unitCost;
              // W11-PO-LINES review (found reproducing SEC-POL-2): a cost so large the average overflows to Infinity was
              // written as NULL (Prisma sends Infinity as null), erasing the row's cost. Refused instead.
              if (!Number.isFinite(nextCostPerUnit)) {
                throw new BadRequestException(
                  `Purchase order line ${line} has a cost too large to average into its stock row; nothing was received`,
                );
              }
            }
            await tx.inventoryStock.update({
              where: { id: existing.id },
              data: {
                quantity: existing.quantity + qty,
                ...(nextCostPerUnit != null ? { costPerUnit: nextCostPerUnit } : {}),
              },
            });
          } else {
            // W10-Z5-TRANSFER-FIX (Z5SEC-2): a row of another business_id holding this (product, warehouse), planted by
            // the old cross-business receipt, is a 409 naming no ids (the purchase order stays as it was), not an
            // unhandled P2002 (a 500). The row is left for an operator to repair. W11-STOCK-ROW-RACE: the pair is carried
            // on the 409 so the run again above can tell such a row from the business's own, created meanwhile.
            await createStockRowOrConflict({ productId, warehouseId }, () =>
              tx.inventoryStock.create({
                data: {
                  businessId,
                  productId,
                  warehouseId,
                  quantity: qty,
                  reserved: 0,
                  currency: updated.currency ?? 'TTD',
                  // W11-PO-LINES: the same cost as the update path (item.unitCost passed raw: a text cost was a 500).
                  ...(unitCost !== undefined ? { costPerUnit: unitCost } : {}),
                },
              }),
            );
          }

          await tx.stockMovement.create({
            data: {
              businessId,
              warehouseId,
              productId,
              type: 'RECEIPT',
              quantityChange: qty,
              reasonCode: 'PO_RECEIPT',
              note: `Received via PO ${updated.poNumber}`,
              referenceId: poId,
            },
          });
        }

        // FIN3 — post the inventory leg in the SAME transaction as the
        // PO update + stock writes. A failed posting must roll back the
        // PO state change (no half-received PO without a ledger entry).
        if (Number(updated.total) > 0) {
          await this.expensePosting.onPurchaseOrderReceived(
            {
              id: updated.id,
              businessId: updated.businessId,
              total: Number(updated.total),
              currency: updated.currency,
              receivedAt: updated.receivedAt ?? new Date(),
              paymentStatus: (updated as { paymentStatus?: string }).paymentStatus ?? 'UNPAID',
              paymentMethod:
                (updated as { paymentStatus?: string }).paymentStatus === 'PAID'
                  ? 'bank_transfer'
                  : null,
              supplierName: updated.supplierName,
              poNumber: updated.poNumber,
            },
            tx,
          );
        }

        return updated;
      }));
    } else {
      // W11-PO-RECEIPT-CLAIM: compared and set on the status read above, as the receipt is. Written unconditionally, two
      // changes from SUBMITTED at once (to ACKNOWLEDGED and to DRAFT) both answered and the last write won. One update
      // (the row and its status checked together, Prisma P2025 when it no longer matches): the loser answers 409.
      updatedPO = await this.prisma.client.purchaseOrder
        .update({
          where: { id: poId, businessId, status: po.status },
          data: updateData,
        })
        .catch((err: unknown) => {
          if ((err as { code?: unknown } | null)?.code === 'P2025') throw new ConflictException(PURCHASE_ORDER_CHANGED);
          throw err;
        });
    }

    if (targetStatus === 'RECEIVED') {
      const poItems = (Array.isArray(updatedPO.items) ? updatedPO.items : []) as PurchaseOrderReceivedPayload['items'];
      this.events.emit('purchaseOrder.received', {
        businessId,
        purchaseOrderId: poId,
        poNumber: updatedPO.poNumber,
        supplierName: updatedPO.supplierName,
        items: poItems,
        total: Number(updatedPO.total),
        currency: updatedPO.currency,
      } as PurchaseOrderReceivedPayload);
    }

    return {
      ...updatedPO,
      subtotal: Number(updatedPO.subtotal),
      shippingCost: Number(updatedPO.shippingCost),
      taxAmount: Number(updatedPO.taxAmount),
      total: Number(updatedPO.total),
    };
  }

  async activatePreorderRoute(businessId: string, routeId: string) {
    const route = await this.prisma.client.fulfillmentRoute.findFirst({
      where: { id: routeId, businessId, strategy: 'PREORDER' },
      include: { order: { include: { items: true } } },
    });

    if (!route) throw new BadRequestException('Preorder route not found');

    if (route.status !== 'PREORDER_ACCEPTED') {
      throw new BadRequestException(
        `Preorder route must be in PREORDER_ACCEPTED status to activate. Current: ${route.status}`,
      );
    }

    const updatedRoute = await this.prisma.client.fulfillmentRoute.update({
      where: { id: routeId },
      data: {
        status: 'PICKING_PACKING',
        resolvedAt: new Date(),
        metadata: {
          ...((route.metadata as RouteMetadata) ?? {}),
          activatedAt: new Date().toISOString(),
          note: 'Preorder stock arrived — advanced to pick/pack',
        },
      },
    });

    const allRoutes = await this.prisma.client.fulfillmentRoute.findMany({
      where: { orderId: route.orderId, businessId },
    });

    const allReady = allRoutes.every((r) =>
      ['PICKING_PACKING', 'SHIPPED', 'DELIVERED', 'COMPLETED'].includes(r.status),
    );

    if (allReady) {
      const now = new Date().toISOString();
      // W10-SOP-FIX (SOP-V4): status and step in one statement, not the metadata read with the route written back.
      await appendOrderTimeline(
        this.prisma.client,
        businessId,
        route.orderId,
        [{ status: 'picking_packing', timestamp: now, note: 'All preorder items ready — advanced to pick/pack' }],
        { status: 'picking_packing' },
      );
    }

    return updatedRoute;
  }

  async createPickPackTasks(
    businessId: string,
    orderId: string,
    items: OrderItemShape[],
  ): Promise<void> {
    const now = new Date().toISOString();

    const routes = await this.prisma.client.fulfillmentRoute.findMany({
      where: { businessId, orderId },
    });

    if (routes.length === 0) {
      for (const item of items) {
        await this.prisma.client.fulfillmentRoute.create({
          data: {
            businessId,
            orderId,
            orderItemId: item.id,
            strategy: 'MANUAL',
            status: 'PICKING_PACKING',
            sourceType: 'WAREHOUSE',
            notes: `Pick/pack task created for ${item.name} x${item.quantity}`,
            metadata: {
              task: {
                type: 'PICK_AND_PACK',
                productId: item.productId,
                productName: item.name,
                sku: item.sku,
                quantity: item.quantity,
                createdAt: now,
                status: 'PENDING',
              },
            },
          },
        });
      }
    } else {
      for (const route of routes) {
        if (['RESERVED', 'PO_RAISED', 'PREORDER_ACCEPTED', 'AWAITING_MANUAL'].includes(route.status)) {
          const item = items.find((i) => i.id === route.orderItemId);
          await this.prisma.client.fulfillmentRoute.update({
            where: { id: route.id },
            data: {
              status: 'PICKING_PACKING',
              metadata: {
                ...((route.metadata as RouteMetadata) ?? {}),
                task: {
                  type: 'PICK_AND_PACK',
                  productName: item?.name,
                  sku: item?.sku,
                  quantity: item?.quantity,
                  createdAt: now,
                  status: 'PENDING',
                },
              },
            },
          });
        }
      }
    }
  }

  async getInventoryAlerts(businessId: string): Promise<InventoryAlert[]> {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [stocks, recentOrderItems] = await Promise.all([
      this.prisma.client.inventoryStock.findMany({
        where: { businessId },
        include: { product: true, warehouse: true },
      }),
      this.prisma.client.marketplaceOrderItem.findMany({
        where: {
          order: { businessId, createdAt: { gte: thirtyDaysAgo } },
        },
        select: { productId: true, quantity: true },
      }),
    ]);

    const salesByProduct: Record<string, number> = {};
    for (const item of recentOrderItems) {
      if (!item.productId) continue;
      salesByProduct[item.productId] = (salesByProduct[item.productId] || 0) + (item.quantity || 0);
    }

    const alerts: InventoryAlert[] = [];

    for (const stock of stocks) {
      if (!stock.reorderAt) continue;
      const available = stock.quantity - stock.reserved;

      const salesVelocity30d = salesByProduct[stock.productId] || 0;
      const avgDailySales = salesVelocity30d / 30;
      const daysOfStockLeft = avgDailySales > 0 ? Math.round(available / avgDailySales) : null;
      const leadTimeDays = 14;
      const safetyStockDays = 7;
      const suggestedReorderQty = avgDailySales > 0
        ? Math.ceil(avgDailySales * (leadTimeDays + safetyStockDays))
        : Math.max(stock.reorderAt * 3, 10);

      const velocityFields = {
        salesVelocity30d,
        avgDailySales: Math.round(avgDailySales * 10) / 10,
        daysOfStockLeft: daysOfStockLeft ?? undefined,
        suggestedReorderQty,
      };

      if (available <= 0) {
        alerts.push({
          type: 'OUT_OF_STOCK',
          severity: 'critical',
          productId: stock.productId,
          productName: stock.product.name,
          productSku: stock.product.sku,
          warehouseId: stock.warehouseId,
          warehouseName: stock.warehouse.name,
          quantity: stock.quantity,
          reserved: stock.reserved,
          available: 0,
          reorderAt: stock.reorderAt,
          ...velocityFields,
        });
      } else if (available <= stock.reorderAt) {
        alerts.push({
          type: 'LOW_STOCK',
          severity: 'warning',
          productId: stock.productId,
          productName: stock.product.name,
          productSku: stock.product.sku,
          warehouseId: stock.warehouseId,
          warehouseName: stock.warehouse.name,
          quantity: stock.quantity,
          reserved: stock.reserved,
          available,
          reorderAt: stock.reorderAt,
          ...velocityFields,
        });
      }
    }

    return alerts.sort((a, b) => {
      if (a.severity === 'critical' && b.severity !== 'critical') return -1;
      if (b.severity === 'critical' && a.severity !== 'critical') return 1;
      return (b.avgDailySales || 0) - (a.avgDailySales || 0);
    });
  }
}
