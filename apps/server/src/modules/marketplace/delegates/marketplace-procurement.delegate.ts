import { NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { ownedProductsAndWarehouses } from '../../../core/inventory/stock-ownership';
import { purchaseOrderLineRefusal, readPurchaseOrderLine } from '../../../core/inventory/purchase-order-lines';
import { FulfillmentRoutingService } from '../fulfillment-routing.service';
import { PreorderDelayedPayload } from '../../../core/event-bus/events.types';

export interface MarketplaceProcurementHost {
  readonly prisma: PrismaService;
  readonly events: EventEmitter2;
  generatePONumber(): string;
  readonly fulfillmentRoutingService: FulfillmentRoutingService;
}

export class MarketplaceProcurementDelegate {
  constructor(private readonly host: MarketplaceProcurementHost) {}

  async createPreOrder(businessId: string, data: any) {
    const product = await this.host.prisma.client.product.findFirst({
      where: { id: data.productId, businessId },
    });
    if (!product) throw new NotFoundException('Product not found');

    const unitPrice = Number(product.price);
    const total = unitPrice * (data.quantity || 1);

    return this.host.prisma.client.preOrder.create({
      data: {
        businessId,
        productId: data.productId,
        customerName: data.customerName,
        customerEmail: data.customerEmail,
        customerPhone: data.customerPhone,
        quantity: data.quantity || 1,
        unitPrice,
        depositAmount: data.depositAmount,
        total,
        currency: data.currency || product.currency,
        expectedDate: data.expectedDate ? new Date(data.expectedDate) : undefined,
        notes: data.notes,
      },
      include: { product: true },
    });
  }

  async updatePreOrder(businessId: string, preOrderId: string, data: any) {
    const po = await this.host.prisma.client.preOrder.findFirst({
      where: { id: preOrderId, businessId },
      include: { product: true },
    });
    if (!po) throw new NotFoundException('Pre-order not found');

    const updateData: Record<string, unknown> = {
      customerName: data.customerName,
      customerEmail: data.customerEmail,
      customerPhone: data.customerPhone,
      quantity: data.quantity,
      depositAmount: data.depositAmount,
      notes: data.notes,
      status: data.status,
    };
    if (data.status === 'FULFILLED' && !po.fulfilledAt) {
      updateData.fulfilledAt = new Date();
    }
    const isDateDelayed = data.expectedDate && po.expectedDate &&
      new Date(data.expectedDate) > po.expectedDate;
    if (data.expectedDate) {
      updateData.expectedDate = new Date(data.expectedDate);
    }

    const updated = await this.host.prisma.client.preOrder.update({
      where: { id: preOrderId },
      data: updateData,
      include: { product: true },
    });

    if (isDateDelayed && updated.customerEmail) {
      this.host.events.emit('preorder.delayed', {
        businessId,
        preOrderId,
        productId: po.productId,
        productName: po.product?.name ?? 'Product',
        customerName: updated.customerName,
        customerEmail: updated.customerEmail,
        originalExpectedDate: po.expectedDate,
        newExpectedDate: new Date(data.expectedDate),
        reason: data.notes ?? null,
      } as PreorderDelayedPayload);
    }

    return updated;
  }

  /**
   * POST .../purchase-orders (body: any) and the KEY tool inventory_create_purchase_order.
   *
   * W11-PO-LINES (owner ruling D-136; F-33): the lines are checked before anything is written. items is absent or a
   * list; every line is read by core/inventory/purchase-order-lines.ts (400 'Purchase order line N ...', naming the
   * line, never an id); then every product and warehouse the lines name must be the business's, read as the receipt
   * reads them (ownedProductsAndWarehouses, raw SQL by the business's own id; a soft-deleted product of the business
   * counts), or 400 in the receipt's wording. These were stored as sent and refused only when the purchase order was
   * received (FulfillmentRoutingService.receivedStockLines, Z4RV-SEC-1). The lines are stored as sent once accepted;
   * lines naming no product (free text, a service, freight) stay accepted, and the totals are computed as before.
   * Review SEC-POL-1, POL-CR-1, SEC-POL-2: a product line's stock quantity is at most STOCK_QUANTITY_MAX, and the
   * shippingCost, taxAmount, subtotal and total are finite numbers (400 otherwise, nothing saved).
   */
  async createPurchaseOrder(businessId: string, data: any) {
    const items: unknown[] = data.items ?? [];
    if (!Array.isArray(items)) throw new BadRequestException('Purchase order items must be a list of lines');
    const lines = items.map((item, index) => {
      const read = readPurchaseOrderLine(item, 'create');
      if (read.problem) throw new BadRequestException(purchaseOrderLineRefusal(index + 1, read.problem));
      return read.line;
    });
    const { products: ownProducts, warehouses: ownWarehouses } = await ownedProductsAndWarehouses(
      this.host.prisma.client,
      businessId,
      lines.map((line) => line.productId),
      lines.map((line) => line.warehouseId),
    );
    const foreign = lines.findIndex(
      (line) =>
        (line.productId !== undefined && !ownProducts.has(line.productId)) ||
        (line.warehouseId !== undefined && !ownWarehouses.has(line.warehouseId)),
    );
    if (foreign >= 0) {
      throw new BadRequestException(
        `Purchase order line ${foreign + 1} names a product or a warehouse that is not this business's; nothing was saved`,
      );
    }

    const poNumber = this.host.generatePONumber();

    let subtotal = 0;
    for (const line of lines) {
      subtotal += (line.unitPrice || 0) * (line.quantity || 1);
    }

    const shippingCost = data.shippingCost || 0;
    const taxAmount = data.taxAmount || 0;
    // W11-PO-LINES review (SEC-POL-2; D-136): every amount stored is a finite number, or 400 with nothing saved. Each line
    // is finite, but quantity * unitPrice can overflow to Infinity (Prisma writes it as null: a 500 on these required
    // columns), and a shippingCost or taxAmount that is text or an object made the total text (a 500 too).
    for (const [field, amount] of [['shippingCost', shippingCost], ['taxAmount', taxAmount]] as const) {
      if (typeof amount !== 'number' || !Number.isFinite(amount)) {
        throw new BadRequestException(`Purchase order ${field} must be a number; nothing was saved`);
      }
    }
    if (!Number.isFinite(subtotal)) throw new BadRequestException('Purchase order subtotal must be a finite number; nothing was saved');
    const total = subtotal + shippingCost + taxAmount;
    if (!Number.isFinite(total)) throw new BadRequestException('Purchase order total must be a finite number; nothing was saved');

    const created = await this.host.prisma.client.purchaseOrder.create({
      data: {
        businessId,
        poNumber,
        supplierName: data.supplierName,
        supplierEmail: data.supplierEmail,
        supplierPhone: data.supplierPhone,
        supplierCountry: data.supplierCountry,
        items: items as Prisma.InputJsonValue,
        subtotal,
        shippingCost,
        taxAmount,
        total,
        currency: data.currency || 'TTD',
        expectedDelivery: data.expectedDelivery ? new Date(data.expectedDelivery) : undefined,
        notes: data.notes,
      },
    });
    return {
      ...created,
      subtotal: Number(created.subtotal),
      shippingCost: Number(created.shippingCost),
      taxAmount: Number(created.taxAmount),
      total: Number(created.total),
    };
  }

  async getPurchaseOrders(businessId: string, filters?: { status?: string }, page = 1, pageSize = 50) {
    const where: any = { businessId };
    if (filters?.status) where.status = filters.status;

    pageSize = Math.min(Math.max(pageSize, 1), 100);
    page = Math.max(page, 1);

    const [data, total] = await Promise.all([
      this.host.prisma.client.purchaseOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.host.prisma.client.purchaseOrder.count({ where }),
    ]);

    return {
      data: data.map((po) => ({
        ...po,
        subtotal: Number(po.subtotal),
        shippingCost: Number(po.shippingCost),
        taxAmount: Number(po.taxAmount),
        total: Number(po.total),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async updatePurchaseOrder(businessId: string, poId: string, data: any) {
    const po = await this.host.prisma.client.purchaseOrder.findFirst({
      where: { id: poId, businessId },
    });
    if (!po) throw new NotFoundException('Purchase order not found');

    if (data.status && data.status !== po.status) {
      return this.host.fulfillmentRoutingService.advancePurchaseOrderStatus(
        businessId,
        poId,
        data.status as 'SUBMITTED' | 'ACKNOWLEDGED' | 'SHIPPED' | 'RECEIVED',
      );
    }

    const updateData: Record<string, unknown> = {
      supplierName: data.supplierName,
      supplierEmail: data.supplierEmail,
      supplierPhone: data.supplierPhone,
      supplierCountry: data.supplierCountry,
      shippingCost: data.shippingCost,
      taxAmount: data.taxAmount,
      notes: data.notes,
    };
    if (data.expectedDelivery) {
      updateData.expectedDelivery = new Date(data.expectedDelivery);
    }

    const updated = await this.host.prisma.client.purchaseOrder.update({
      where: { id: poId },
      data: updateData,
    });
    return {
      ...updated,
      subtotal: Number(updated.subtotal),
      shippingCost: Number(updated.shippingCost),
      taxAmount: Number(updated.taxAmount),
      total: Number(updated.total),
    };
  }
}
