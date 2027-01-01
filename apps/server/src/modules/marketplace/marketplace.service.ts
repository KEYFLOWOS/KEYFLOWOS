import { Logger as __KfNfLogger } from '@nestjs/common';
import { Injectable, Logger, NotFoundException, BadRequestException, ConflictException, UnauthorizedException, Inject, forwardRef } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import ExcelJS from 'exceljs';
import { createHash, randomBytes } from 'crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { ownStockRows } from '../../core/inventory/inventory-mode';
import { STORE_ORDER_PORT, type StoreOrderPort } from '../../core/ports/store-order.port';
import { TransactionalEmailService } from '../notifications/transactional-email.service';
import { FulfillmentRoutingService } from './fulfillment-routing.service';
import { ExpensePostingService } from '../finance/expense-posting.service';
import { appendOrderTimeline, recordOrderRefundedTotal, setOrderPublicTokenOnce, takeBackOrderTimelineStep } from './order-metadata';
import { CommerceService } from '../commerce/commerce.service';
import { balanceOfStoredRows } from '../commerce/invoice-workflow.service';
import { fromCents, toCents } from '../commerce/money';
import { CommerceIntegrationService } from './commerce-integration.service';
import { QuickSaleService } from './quick-sale.service';
import type { CreateQuickSaleDto } from './dto/quick-sale.dto';
import { StoreOrderShippedPayload, StoreOrderDeliveredPayload, StoreOrderCancelledPayload, StoreOrderRefundedPayload } from '../../core/event-bus/events.types';
import { MarketplaceInventoryExcelDelegate, type MarketplaceInventoryExcelHost } from './delegates/marketplace-inventory-excel.delegate';
import { MarketplaceOrdersFulfillmentDelegate, type MarketplaceOrdersFulfillmentHost } from './delegates/marketplace-orders-fulfillment.delegate';
import { MarketplaceProcurementDelegate, type MarketplaceProcurementHost } from './delegates/marketplace-procurement.delegate';

const __kfNfLogger = new __KfNfLogger('NonFatalError');

/**
 * D-77 / D-112: the method a payment a member records on a marketplace order
 * is taken in. Offline methods only (the money is recorded here, not taken by
 * a provider); anything else is recorded as 'manual'.
 */
const OFFLINE_RECORDED_METHODS = new Set(['cash', 'bank_transfer', 'check', 'manual']);

export function offlinePaymentMethod(requested: unknown): string {
  const method = String(requested ?? 'manual').trim().toLowerCase();
  return OFFLINE_RECORDED_METHODS.has(method) ? method : 'manual';
}

/**
 * W11-ORDER-PAID-VALUES (owner ruling D-117): the payment status PATCH .../status reads, compared and stored as
 * trimmed and upper-cased (assertPlainStatusBody has refused a value that is not a string). ' PAID' was stored raw,
 * and a lowercase 'paid' replaced an order's stored PAID.
 */
export function normalisedPaymentStatus(paymentStatus: unknown): string | undefined {
  return typeof paymentStatus === 'string' ? paymentStatus.trim().toUpperCase() : undefined;
}

/** D-112 / D-117: a payment status written on an order that marks it paid (any case, trimmed). */
export function marksPaymentPaid(paymentStatus: unknown): boolean {
  return normalisedPaymentStatus(paymentStatus) === 'PAID';
}

/**
 * W11-ORDER-PAID-VALUES (owner ruling D-117; SOP-V3, CR-W10SOP-6): the payment statuses PATCH .../status writes (upper-
 * cased) on an order not on the doors, besides PAID, which goes through the paid door (D-112). Any other value is
 * refused (400): COMPLETED (counted as paid by customer-referral.service.ts, site.service.ts and case-study.service.ts,
 * and dropped from the open payables by payments-ops.service.ts), SETTLED, SUCCEEDED and every other synonym a reader
 * may treat as paid were stored with no invoice, no payment and no books. An allow-list, as a deny-list cannot name
 * every synonym.
 * Review SEC-W11OPV-1 (D-117, D-14): REFUNDED is not on it. It took an UNPAID order off the open payables with nothing
 * recorded (both paid doors then refused it, 409) and refunded a PAID one with no Expense and no store_order.refunded,
 * as the status 'refunded' did (assertNotRefundingThroughStatus): an order is refunded through the fulfil 'refund'
 * action or the D-14 refund door. REFUNDED on an order already stored REFUNDED records nothing new and is kept
 * (assertWritablePaymentStatus), as PAID on an order stored PAID is.
 */
const PATCH_WRITABLE_PAYMENT_STATUSES = new Set(['UNPAID', 'PENDING', 'PARTIAL']);

/** W10-STORE-ORDER-PAID review (SEC-SOP-4, D-112): the order fields that record its money. */
export const ORDER_PAYMENT_FIELDS = ['paymentStatus', 'paymentMethod', 'paymentRef'] as const;

/**
 * W11-ORDER-PAID-VALUES review SEC-W11OPV-2 (D-117): the 409 a PATCH .../status payment write answers when the order's
 * payment status changed between its read and its compare-and-set write.
 */
export const ORDER_PAYMENT_STATUS_CHANGED =
  "This order's payment status changed while it was being edited (it was marked paid or refunded meanwhile): nothing was " +
  'written. Reload the order and edit it again';

/**
 * W11-ORDER-CANCEL-RELEASE (F-35): a PATCH .../status that cancels the order: 'cancelled' in any case, with any
 * surrounding spaces (the web's orders tab sends CANCELLED).
 */
export function cancelsOrder(status: string): boolean {
  return status.trim().toLowerCase() === 'cancelled';
}

/** inventory_stocks.quantity, reserved and reorder_at are Postgres integers: the largest whole number they hold. */
const STOCK_INT_MAX = 2_147_483_647;

/** W11-INV-UPSERT-SCOPE: a POST .../inventory body once read (ids, then each field absent or of its shape). */
interface InventoryUpsertFields {
  productId: string;
  warehouseId: string;
  quantity?: number;
  reserved?: number;
  reorderAt?: number;
  costPerUnit?: number;
  currency?: string;
}

/**
 * W11-INV-UPSERT-SCOPE (D-136 whole stock quantities): reads a POST
 * .../inventory body (body: any, no DTO; or the Excel import's row), 400
 * naming the field otherwise, before anything is read. productId and
 * warehouseId are non-empty strings: the row is read by findFirst, where a
 * filter object such as {not:''} would match any row of the business and a
 * missing id would be no filter at all (W10-Z5 Z5SEC-1). Every other field is
 * absent (undefined, null or '', kept as it is on an update) or of its shape:
 * quantity, reserved and reorderAt a whole number of 0 or more, as a number
 * or as digit text (the web form sends its number inputs as text: '7' is 7);
 * costPerUnit a finite number of 0 or more, as a number or as decimal text;
 * currency a non-empty string.
 */
export function readInventoryUpsert(data: unknown): InventoryUpsertFields {
  const body = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const id = (field: 'productId' | 'warehouseId'): string => {
    const value = body[field];
    if (typeof value !== 'string' || value.length === 0) {
      throw new BadRequestException(`Inventory ${field} is required (a non-empty string)`);
    }
    return value;
  };
  const absent = (value: unknown) => value === undefined || value === null || value === '';
  const whole = (field: 'quantity' | 'reserved' | 'reorderAt'): number | undefined => {
    const value = body[field];
    if (absent(value)) return undefined;
    const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > STOCK_INT_MAX) {
      throw new BadRequestException(`Inventory ${field} must be a whole number of 0 or more`);
    }
    return n;
  };
  const productId = id('productId');
  const warehouseId = id('warehouseId');
  const quantity = whole('quantity');
  const reserved = whole('reserved');
  const reorderAt = whole('reorderAt');

  let costPerUnit: number | undefined;
  const cost = body.costPerUnit;
  if (!absent(cost)) {
    const n = typeof cost === 'number' ? cost : typeof cost === 'string' && /^\d+(\.\d+)?$/.test(cost) ? Number(cost) : NaN;
    if (!Number.isFinite(n) || n < 0) throw new BadRequestException('Inventory costPerUnit must be a number of 0 or more');
    costPerUnit = n;
  }
  let currency: string | undefined;
  if (!absent(body.currency)) {
    if (typeof body.currency !== 'string' || body.currency.trim().length === 0) {
      throw new BadRequestException('Inventory currency must be a non-empty string');
    }
    currency = body.currency;
  }
  return { productId, warehouseId, quantity, reserved, reorderAt, costPerUnit, currency };
}

/** W11-INV-SET-MOVEMENT (D-139): the stable codes of a stock set's refusals (the response body's `code`). */
export const INVENTORY_RESERVED_NOT_EDITABLE = 'RESERVED_NOT_EDITABLE';

export const INVENTORY_QUANTITY_BELOW_RESERVED = 'QUANTITY_BELOW_RESERVED';

/**
 * W11-INV-SET-MOVEMENT (D-139): what a stock set's one movement is recorded
 * as. Chosen by the caller in code (the route's handler, the Excel import),
 * never read from a request body.
 */
export type InventorySetRecord =
  /** POST .../inventory: reasonCode SET, createdBy the acting member. */
  | { reasonCode: 'SET'; createdBy: string }
  /** The Excel import's row: reasonCode EXCEL_IMPORT with its note, as the import wrote it before. */
  | { reasonCode: 'EXCEL_IMPORT'; label: string };

/**
 * W10-STORE-ORDER-PAID review (SEC-SOP-1, D-112): a field the order routes
 * write is a plain string (or null, where it may be cleared), 400 otherwise.
 * The routes take an `any` body and no ValidationPipe runs, so an object
 * reached the Prisma update as an operation: paymentStatus {"set":"PAID"} is
 * no 'PAID' string to marksPaymentPaid, so the revenue write check never ran,
 * and Prisma stored PAID.
 */
export function assertPlainField(field: string, value: unknown, nullable: boolean): void {
  if (value === undefined || typeof value === 'string' || (nullable && value === null)) return;
  const got = value === null ? 'null' : Array.isArray(value) ? 'an array' : typeof value === 'object' ? 'an object' : typeof value;
  throw new BadRequestException(`${field} must be a string${nullable ? ' or null' : ''} (got ${got})`);
}

/**
 * W10-STORE-ORDER-PAID review (CR-W10SOP-5): the customer a member names when
 * marking paid an order that has none to invoice (no email and no phone: a
 * walk-in order, which createOrder allows when it is not created paid). No
 * route writes an existing order's customer, so the paid door's "give the
 * order a customer email or phone first" left such an order unpayable for
 * good. The marking may carry customerEmail and/or customerPhone; they fill
 * only an order that has neither (an order's customer is never replaced
 * here). 400 for a value that is not a plain email or phone.
 */
function namedMarkingCustomer(body: Record<string, unknown> | null | undefined): { customerEmail?: string; customerPhone?: string } {
  const named: { customerEmail?: string; customerPhone?: string } = {};
  const email = body?.customerEmail;
  const phone = body?.customerPhone;
  assertPlainField('customerEmail', email, true);
  assertPlainField('customerPhone', phone, true);
  const emailText = typeof email === 'string' ? email.trim() : '';
  const phoneText = typeof phone === 'string' ? phone.trim() : '';
  if (emailText) {
    if (emailText.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailText)) {
      throw new BadRequestException('customerEmail is not an email address');
    }
    named.customerEmail = emailText;
  }
  if (phoneText) {
    if (phoneText.length > 32 || !/^[+0-9()\-.\s]+$/.test(phoneText) || (phoneText.match(/[0-9]/g) ?? []).length < 7) {
      throw new BadRequestException('customerPhone is not a phone number');
    }
    named.customerPhone = phoneText;
  }
  return named;
}

@Injectable()
export class MarketplaceService {
  private readonly logger = new Logger(MarketplaceService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TransactionalEmailService)
    private readonly emailService: TransactionalEmailService,
    @Inject(FulfillmentRoutingService) private readonly fulfillmentRoutingService: FulfillmentRoutingService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(ExpensePostingService) private readonly expensePosting: ExpensePostingService,
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
  ) {}

  private _inventoryExcelDelegate?: MarketplaceInventoryExcelDelegate;
  private get inventoryExcelDelegate(): MarketplaceInventoryExcelDelegate {
    return (this._inventoryExcelDelegate ??= new MarketplaceInventoryExcelDelegate(this as unknown as MarketplaceInventoryExcelHost));
  }

  private _ordersFulfillmentDelegate?: MarketplaceOrdersFulfillmentDelegate;
  private get ordersFulfillmentDelegate(): MarketplaceOrdersFulfillmentDelegate {
    return (this._ordersFulfillmentDelegate ??= new MarketplaceOrdersFulfillmentDelegate(this as unknown as MarketplaceOrdersFulfillmentHost));
  }

  private _procurementDelegate?: MarketplaceProcurementDelegate;
  private get procurementDelegate(): MarketplaceProcurementDelegate {
    return (this._procurementDelegate ??= new MarketplaceProcurementDelegate(this as unknown as MarketplaceProcurementHost));
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS: the order money doors, StoreOrderService's
   * paid door (completeCheckout) and refund door (refundOrder, the D-14
   * refund). It lives in SiteModule, which this module does not import, so it
   * is resolved from the application when a door is used.
   */
  private storeOrders(): StoreOrderPort {
    return this.moduleRef.get<StoreOrderPort>(STORE_ORDER_PORT, { strict: false });
  }

  private quickSales(): QuickSaleService {
    try {
      return this.moduleRef.get(QuickSaleService, { strict: false });
    } catch (__nfErr) { __kfNfLogger.warn(`[marketplace.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return new QuickSaleService(this.prisma, this.moduleRef);
    }
  }

  async createQuickSale(
    businessId: string,
    body: CreateQuickSaleDto,
    actorId: string | null = null,
    idempotencyHeader?: string,
  ) {
    return this.quickSales().createQuickSale(businessId, body, actorId, idempotencyHeader);
  }

  /**
   * W11-SHIPPING-EXPENSE-ONCE (owner ruling D-126; F-24): after a shipped status written by this service has
   * committed, CommerceIntegrationService.bookShippingExpenseOnce books the order's shipping fee once per order, for a
   * member with revenue write (anyone else's ship books nothing). Resolved from the application as storeOrders() is;
   * a failure (or no such service in a harness) is logged and never fails the status change.
   */
  private async bookShippingExpenseOnce(businessId: string, orderId: string, actorId: string | null): Promise<void> {
    let integration: CommerceIntegrationService;
    try {
      integration = this.moduleRef.get(CommerceIntegrationService, { strict: false });
    } catch (err) {
      this.logger.warn(`Order ${orderId} shipped: CommerceIntegrationService unavailable, no shipping Expense booked (${(err as Error).message})`);
      return;
    }
    await integration
      .bookShippingExpenseOnce(businessId, orderId, actorId)
      .catch((err) => this.logger.error(`Shipping Expense for order ${orderId} not booked: ${(err as Error).message}`));
  }

  private generateOrderNumber(): string {
    const prefix = 'MKT';
    const timestamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `${prefix}-${timestamp}-${rand}`;
  }

  private generatePONumber(): string {
    const prefix = 'PO';
    const timestamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `${prefix}-${timestamp}-${rand}`;
  }

  async createListing(businessId: string, data: any) {
    return this.prisma.client.marketplaceListing.create({
      data: {
        businessId,
        productId: data.productId,
        marketReach: data.marketReach || 'LOCAL',
        countries: data.countries || [],
        regions: data.regions || [],
        fulfillmentStrategy: data.fulfillmentStrategy || 'LOCAL_STOCK',
        supplierName: data.supplierName,
        supplierEmail: data.supplierEmail,
        supplierPhone: data.supplierPhone,
        supplierCountry: data.supplierCountry,
        depositPercent: data.depositPercent,
        pricingOverrides: data.pricingOverrides,
        shippingEnabled: data.shippingEnabled ?? true,
        digitalDelivery: data.digitalDelivery ?? false,
        hsCode: data.hsCode,
        originCountry: data.originCountry,
        weight: data.weight,
        weightUnit: data.weightUnit || 'kg',
        dimensions: data.dimensions,
        minOrderQty: data.minOrderQty || 1,
        maxOrderQty: data.maxOrderQty,
        leadTimeDays: data.leadTimeDays,
      },
      include: { product: true },
    });
  }

  async getListings(businessId: string, filters?: { marketReach?: string; isActive?: boolean }, page = 1, pageSize = 50) {
    const where: any = { businessId };
    if (filters?.marketReach) where.marketReach = filters.marketReach;
    if (filters?.isActive !== undefined) where.isActive = filters.isActive;

    pageSize = Math.min(Math.max(pageSize, 1), 100);
    page = Math.max(page, 1);

    const [data, total] = await Promise.all([
      this.prisma.client.marketplaceListing.findMany({
        where,
        include: { product: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.marketplaceListing.count({ where }),
    ]);

    return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async updateListing(businessId: string, listingId: string, data: any) {
    const listing = await this.prisma.client.marketplaceListing.findFirst({
      where: { id: listingId, businessId },
    });
    if (!listing) throw new NotFoundException('Listing not found');

    return this.prisma.client.marketplaceListing.update({
      where: { id: listingId },
      data: {
        marketReach: data.marketReach,
        countries: data.countries,
        regions: data.regions,
        fulfillmentStrategy: data.fulfillmentStrategy,
        supplierName: data.supplierName,
        supplierEmail: data.supplierEmail,
        supplierPhone: data.supplierPhone,
        supplierCountry: data.supplierCountry,
        depositPercent: data.depositPercent,
        pricingOverrides: data.pricingOverrides,
        shippingEnabled: data.shippingEnabled,
        digitalDelivery: data.digitalDelivery,
        hsCode: data.hsCode,
        originCountry: data.originCountry,
        weight: data.weight,
        weightUnit: data.weightUnit,
        dimensions: data.dimensions,
        minOrderQty: data.minOrderQty,
        maxOrderQty: data.maxOrderQty,
        leadTimeDays: data.leadTimeDays,
        isActive: data.isActive,
      },
      include: { product: true },
    });
  }

  async deleteListing(businessId: string, listingId: string) {
    const listing = await this.prisma.client.marketplaceListing.findFirst({
      where: { id: listingId, businessId },
    });
    if (!listing) throw new NotFoundException('Listing not found');
    await this.prisma.client.marketplaceListing.delete({ where: { id: listingId } });
    return { success: true };
  }

  async createShippingZone(businessId: string, data: any) {
    return this.prisma.client.shippingZone.create({
      data: {
        businessId,
        name: data.name,
        countries: data.countries || [],
        regions: data.regions || [],
        baseFee: data.baseFee || 0,
        perKgRate: data.perKgRate || 0,
        freeAbove: data.freeAbove,
        currency: data.currency || 'TTD',
        estimatedDays: data.estimatedDays,
        carrier: data.carrier,
      },
    });
  }

  async getShippingZones(businessId: string) {
    return this.prisma.client.shippingZone.findMany({
      where: { businessId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async updateShippingZone(businessId: string, zoneId: string, data: any) {
    const zone = await this.prisma.client.shippingZone.findFirst({
      where: { id: zoneId, businessId },
    });
    if (!zone) throw new NotFoundException('Shipping zone not found');

    return this.prisma.client.shippingZone.update({
      where: { id: zoneId },
      data: {
        name: data.name,
        countries: data.countries,
        regions: data.regions,
        baseFee: data.baseFee,
        perKgRate: data.perKgRate,
        freeAbove: data.freeAbove,
        currency: data.currency,
        estimatedDays: data.estimatedDays,
        carrier: data.carrier,
        isActive: data.isActive,
      },
    });
  }

  async deleteShippingZone(businessId: string, zoneId: string) {
    const zone = await this.prisma.client.shippingZone.findFirst({
      where: { id: zoneId, businessId },
    });
    if (!zone) throw new NotFoundException('Shipping zone not found');
    await this.prisma.client.shippingZone.delete({ where: { id: zoneId } });
    return { success: true };
  }

  async createWarehouse(businessId: string, data: any) {
    return this.prisma.client.warehouse.create({
      data: {
        businessId,
        name: data.name,
        address: data.address,
        city: data.city,
        country: data.country,
        type: data.type || 'STORAGE',
        capacity: data.capacity,
      },
    });
  }

  async getWarehouses(businessId: string) {
    return this.prisma.client.warehouse.findMany({
      where: { businessId, isActive: true },
      include: {
        inventoryStocks: {
          where: ownStockRows(businessId),
          include: { product: true },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async updateWarehouse(businessId: string, warehouseId: string, data: any) {
    const wh = await this.prisma.client.warehouse.findFirst({
      where: { id: warehouseId, businessId },
    });
    if (!wh) throw new NotFoundException('Warehouse not found');

    return this.prisma.client.warehouse.update({
      where: { id: warehouseId },
      data: {
        name: data.name,
        address: data.address,
        city: data.city,
        country: data.country,
        type: data.type,
        capacity: data.capacity,
        isActive: data.isActive,
      },
    });
  }

  async deleteWarehouse(businessId: string, warehouseId: string) {
    const wh = await this.prisma.client.warehouse.findFirst({
      where: { id: warehouseId, businessId },
    });
    if (!wh) throw new NotFoundException('Warehouse not found');
    await this.prisma.client.warehouse.update({
      where: { id: warehouseId },
      data: { isActive: false },
    });
    return { success: true };
  }

  /**
   * W11-INV-UPSERT-SCOPE (the Z4RV-SEC-1 sibling; D-136, D-137): POST
   * .../inventory (body: any, no DTO) and importInventoryExcel write only the
   * business's own stock row of the pair named.
   *
   * It read the row by (productId, warehouseId) alone (findUnique, unique
   * across every business), updated it by id, else created a row of the
   * business for whatever pair the body named, neither id checked. With no
   * ambient tenant (a direct call, as any non-HTTP caller makes) a member of
   * one business rewrote another business's row named by its ids; with the
   * TenantInterceptor's ambient tenant the read was scoped, so the create hit
   * the other business's row on the unique pair (500, P2002), and a pair with
   * no row planted a row of this business for another business's product or
   * warehouse (which then read as stock-tracked, and held the pair against
   * the other business's own receipts and transfers).
   *
   * Now, as the transfer does (core/inventory/stock-ownership.ts): the body is
   * read first (readInventoryUpsert, 400 naming the field); the product and
   * the warehouse must be the business's (raw SQL by its own id; a soft-deleted
   * product of the business counts), 404 'Product not found' / 'Warehouse not
   * found' otherwise, the same for a missing and another business's id, naming
   * no id; then one transaction locks the business's row of the pair
   * (core/inventory/stock-lock-order.ts), reads it by (business, product,
   * warehouse), and updates only the fields sent, or creates the row, where a
   * row of another record holding the pair (planted by the old cross-business
   * receipt; D-137, an operator repairs it) answers 409, not a 500.
   *
   * W11-INV-UPSERT-SCOPE review (SEC-UPS-1; D-137): the pair lock locks
   * nothing while the pair has no row, so two requests creating the same new
   * pair at once (a double submit, a retry; or a receipt or a transfer
   * creating it meanwhile) both read no row and both insert: the second waits
   * on the unique pair, then fails on it (P2002) once the first commits. That
   * was answered 409 'held by another record', sending an operator to repair a
   * planted row that does not exist (the row holding the pair is the
   * business's own). So a create that fails on the pair runs the transaction
   * once more: it then locks and reads the row just committed and updates it
   * with the fields sent; only a pair still held by a row the business does
   * not read (a planted row) answers the 409. No advisory lock: the retry
   * covers every creator of the pair and adds no lock to the stock lock order.
   *
   * W11-STOCK-ROW-RACE: that retry is now the one every stock row creator
   * shares (retryOnOwnStockRowRace, core/inventory/stock-ownership.ts): the
   * transaction is run once more only when the row holding the pair is the
   * business's own (or gone), read outside the rolled-back transaction; a
   * planted row's 409 (D-137) is answered after one run, not two.
   *
   * W11-INV-SET-MOVEMENT (owner ruling D-139; the review's SEC-UPS-2): a set
   * wrote no stock movement and named no actor (the controller passed no
   * member), took a quantity below the row's reserved quantity, and let a
   * member rewrite reserved by hand (clearing what routed orders hold). Now,
   * in the same transaction as the stock write and under the same row lock:
   *   - a set that changes the quantity writes one ADJUSTMENT movement,
   *     reasonCode SET, quantityChange the new quantity minus the quantity
   *     this transaction read under the lock (a new row: its whole quantity),
   *     createdBy the acting member, referenceId null; an unchanged quantity,
   *     or a body naming none, writes no movement;
   *   - a quantity below the row's reserved quantity is refused with 400
   *     (QUANTITY_BELOW_RESERVED), nothing written;
   *   - reserved is never written here: a body naming it is refused with 400
   *     (RESERVED_NOT_EDITABLE) unless it is the stored value (0 for a pair
   *     with no row); only order reservations change it.
   * `actorId` is the authenticated member (MarketplaceController, req.user.id
   * as AuthGuard set it), required in the type; the check below is for a
   * caller that passes none at run time. A set with no member is refused
   * (401) before anything is read: no stock change is recorded without who
   * made it. The body never names the actor or the movement's reason.
   */
  async upsertInventory(businessId: string, data: any, actorId: string) {
    if (typeof actorId !== 'string' || actorId.length === 0) {
      throw new UnauthorizedException('An inventory set needs the member making it');
    }
    return this.setInventoryStock(businessId, data, { reasonCode: 'SET', createdBy: actorId });
  }

  /**
   * The stock set itself (upsertInventory's doc): POST .../inventory and each
   * row of the Excel import. `record` says what the one movement of a quantity
   * change is written as, so the import keeps its single EXCEL_IMPORT movement
   * (D-139) and no SET movement is written beside it.
   */
  private async setInventoryStock(businessId: string, data: unknown, record: InventorySetRecord) {
    return this.inventoryExcelDelegate.setInventoryStock(businessId, data, record);
  }

  async getInventory(businessId: string, warehouseId?: string) {
    return this.inventoryExcelDelegate.getInventory(businessId, warehouseId);
  }

  /**
   * @param actorId the authenticated member (MarketplaceController). An order
   *   created paid (`paymentOnCreation`) records its payment through the paid
   *   door with this member as the recorder.
   *
   * G6PUB-R3-STORE-ORDER-DOORS (D-77, recheck G6PUB-RC1-5): an order created
   * paid goes through the paid door, StoreOrderService.completeCheckout: one
   * PAID invoice INV-<orderNumber>, one SUCCESSFUL payment of the order total
   * recorded by the member, its payment_recorded posting and the revenue
   * attribution, in one transaction, then the order paid / PAID and one
   * store_order.paid carrying the invoice. It used to be created 'paid' with
   * paymentStatus UNPAID, no invoice and no payment, and its store_order.paid
   * made the listener write a raw PAID invoice INV-ORD-<n> with no payment and
   * no posting. Recording a payment takes a member with revenue write (D-46:
   * 403 otherwise) and an invoice is made out to a customer (an email or a
   * phone; 400 otherwise); both are checked before anything is written. The
   * order's stock still moves through its fulfilment routes, and its COGS is
   * posted once the payment is recorded.
   */
  async createOrder(businessId: string, data: any, actorId: string | null = null) {
    return this.ordersFulfillmentDelegate.createOrder(businessId, data, actorId);
  }

  private serializeOrder<T extends Record<string, any>>(order: T): T {
    if (!order) return order;
    return {
      ...order,
      ...(order.subtotal !== undefined ? { subtotal: Number(order.subtotal) } : {}),
      ...(order.shippingFee !== undefined ? { shippingFee: Number(order.shippingFee) } : {}),
      ...(order.taxAmount !== undefined ? { taxAmount: Number(order.taxAmount) } : {}),
      ...(order.dutyAmount !== undefined ? { dutyAmount: Number(order.dutyAmount) } : {}),
      ...(order.discountAmount !== undefined ? { discountAmount: Number(order.discountAmount) } : {}),
      ...(order.total !== undefined ? { total: Number(order.total) } : {}),
      ...(Array.isArray(order.items)
        ? {
            items: order.items.map((item: any) => ({
              ...item,
              ...(item.unitPrice !== undefined ? { unitPrice: Number(item.unitPrice) } : {}),
              ...(item.total !== undefined ? { total: Number(item.total) } : {}),
            })),
          }
        : {}),
    };
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-4): an order figure from the
   * request body (shippingFee, taxAmount, dutyAmount, discountAmount): absent
   * is 0; otherwise a finite number of 0 or more (400 otherwise).
   */
  private orderAmount(data: Record<string, unknown>, field: string): number {
    const raw = data[field];
    if (raw === undefined || raw === null || raw === '') return 0;
    const amount = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : Number.NaN;
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException(`${field} must be a number of 0 or more (got ${JSON.stringify(raw)})`);
    }
    return amount;
  }

  private autoRouteOrder(businessId: string, orderId: string, isPaid: boolean): void {
    const doRoute = async () => {
      const routingNote = isPaid
        ? 'Order paid — routing fulfillment'
        : 'Order placed — routing fulfillment and reserving inventory';

      // W10-SOP-FIX (SOP-V4): the step is appended in one statement (order-metadata.ts), noting the order's status as
      // stored then. It read the metadata and wrote its copy back while the paid door's listeners and routeOrder wrote
      // the same metadata, and one of them lost its step or the contact link.
      await appendOrderTimeline(
        this.prisma.client,
        businessId,
        orderId,
        [{ timestamp: new Date().toISOString(), note: routingNote }],
        { stampRowStatus: true },
      );

      await this.fulfillmentRoutingService.routeOrder(businessId, orderId);
    };

    doRoute().catch((err) =>
      this.logger.error(`Auto-routing failed for order ${orderId}: ${(err as Error).message}`),
    );
  }

  private async sendSellerNewOrderNotification(businessId: string, order: any, items: any[]) {
    return this.ordersFulfillmentDelegate.sendSellerNewOrderNotification(businessId, order, items);
  }

  async getOrders(businessId: string, filters?: { status?: string; type?: string }, page = 1, pageSize = 50) {
    const where: any = { businessId };
    if (filters?.status) where.status = filters.status;
    if (filters?.type) where.type = filters.type;

    pageSize = Math.min(Math.max(pageSize, 1), 100);
    page = Math.max(page, 1);

    const [data, total] = await Promise.all([
      this.prisma.client.marketplaceOrder.findMany({
        where,
        include: {
          items: { include: { product: true } },
          shipments: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.marketplaceOrder.count({ where }),
    ]);

    return { data: data.map((o) => this.serializeOrder(o)), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async getOrder(businessId: string, orderId: string) {
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      include: {
        items: { include: { product: true } },
        shipments: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return this.serializeOrder(order);
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-1, SEC-R3-3): whether the
   * order's money moves only through the paid door (completeCheckout) and the
   * refund door (StoreOrderService.refundOrder): a STOREFRONT order, or an
   * order with a checkout invoice (StoreOrderService.hasCheckoutInvoice), which
   * is what a STANDARD order created paid (D-77) has: a PAID invoice, a
   * SUCCESSFUL payment and its posting. The guards below read the STOREFRONT
   * type only, so the recorded sale of a D-77 order could be set back to
   * UNPAID, marked paid again or refunded by any member, its invoice still
   * PAID and its payment still SUCCESSFUL.
   */
  private async moneyOnTheDoors(order: { businessId: string; type?: string | null; orderNumber: string }): Promise<boolean> {
    const orderType = (order.type ?? '').toUpperCase();
    if (orderType === 'STOREFRONT' || orderType === 'QUICK_SALE') return true;
    return this.storeOrders().hasCheckoutInvoice(order.businessId, order.orderNumber);
  }

  /**
   * Trial-N review (G6PUB-SEC-3, NEW-2, G6ML-1; V18-T1, SEC-V18-2/3): a
   * STOREFRONT order is paid only through StoreOrderService.completeCheckout,
   * which writes its invoice, its payment and that payment's posting with the
   * PAID status: a provider settlement (WiPay callback, Stripe or PayPal
   * webhook) or, for cash and manual orders, POST
   * /site/businesses/:businessId/orders/:orderId/complete-offline (revenue
   * write, a member). These routes (any member) set PAID with none of that,
   * and every door after them (the offline completion, the provider
   * settlements) answered "already paid" and recorded nothing, so the
   * customer's money never reached the books; their store_order.paid reached
   * listeners that do not read the stored payment status. Refused (400).
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-3): so is an order created paid
   * (`onDoors`, moneyOnTheDoors).
   */
  private assertNotPayingDoorOrder(onDoors: boolean, status?: string | null, paymentStatus?: unknown): void {
    if (!onDoors) return;
    const marksPaid =
      (typeof status === 'string' && status.toLowerCase() === 'paid') ||
      (typeof paymentStatus === 'string' && paymentStatus.toUpperCase() === 'PAID');
    if (!marksPaid) return;
    throw new BadRequestException(
      'A storefront order (or an order created paid) is paid through its checkout: its payment provider settles it, or a cash or manual ' +
        'payment is recorded with POST /site/businesses/:businessId/orders/:orderId/complete-offline. Marking it paid here records no invoice and no payment',
    );
  }

  /**
   * Trial-N repair round 2 (G6RC-2, G6PUB-SEC-3 remainder): a STOREFRONT
   * order's payment fields (paymentStatus, paymentMethod, paymentRef) are
   * written only by completeCheckout, with its invoice, payment and posting:
   * a provider settlement, or the offline completion (revenue write, a
   * member). PATCH .../status (any member) copied them verbatim in every
   * direction but PAID, so a settled order could be set back to UNPAID with
   * its books still on, and the provider paths then took it as payable again.
   * Refused (400); the status alone still moves. G6PUB-R3-STORE-ORDER-DOORS
   * review (SEC-R3-3): so are an order created paid's (`onDoors`).
   */
  private assertNoDoorPaymentFields(onDoors: boolean, paymentData?: Record<string, unknown> | null): void {
    if (!onDoors || !paymentData) return;
    const written = ['paymentStatus', 'paymentMethod', 'paymentRef'].filter((k) => paymentData[k] !== undefined);
    if (written.length === 0) return;
    throw new BadRequestException(
      `A storefront order's (or an order created paid's) payment fields (${written.join(', ')}) are set by its checkout only: its payment ` +
        'provider settles it, or a cash or manual payment is recorded with POST /site/businesses/:businessId/orders/:orderId/complete-offline; ' +
        'it is refunded with POST /site/businesses/:businessId/orders/:orderId/refund',
    );
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-1): a STOREFRONT order is
   * refunded only through the D-14 refund door (StoreOrderService.refundOrder:
   * a member with revenue write, a negative REFUNDED row on its checkout
   * invoice, the posting reversed, the invoice reopened). PATCH .../status
   * 'refunded' (any member) wrote the status and emitted store_order.refunded
   * with no refund recorded, whose listener booked the order total as an
   * Expense beside a PAID invoice. Refused (400).
   *
   * Review (SEC-R3-1): for every order. An order created paid (D-77) is
   * refunded on its invoice the same way, and any other order's refund books
   * an Expense, which takes revenue write and an amount (the fulfil 'refund'
   * action); this route checks neither.
   */
  private assertNotRefundingThroughStatus(status?: string | null): void {
    if (typeof status !== 'string' || status.trim().toLowerCase() !== 'refunded') return;
    throw new BadRequestException(
      "An order is refunded with the fulfil 'refund' action (POST .../orders/:orderId/fulfill) or, for a storefront order or an " +
        'order created paid, POST /site/businesses/:businessId/orders/:orderId/refund, which record the refund. Setting its status ' +
        'to refunded records no refund',
    );
  }

  /**
   * W11-ORDER-PAID-VALUES (owner ruling D-117; SOP-V3, CR-W10SOP-6): PATCH .../status writes a payment status only
   * from the allow-list (PATCH_WRITABLE_PAYMENT_STATUSES), upper-cased; PAID is recorded through the paid door
   * (D-112). Anything else is refused (400) with nothing written and no event: COMPLETED (in any case), SETTLED,
   * SUCCEEDED and every other value a reader may count as paid was stored as sent, with no invoice, no payment and
   * no books.
   * Review SEC-W11OPV-1 (D-117, D-14): REFUNDED is refused (400 naming the refund routes) unless the order is already
   * stored REFUNDED (any case), where it records nothing new.
   */
  private assertWritablePaymentStatus(paymentStatus: string | undefined, storedPaymentStatus: string | null | undefined): void {
    if (paymentStatus === undefined || marksPaymentPaid(paymentStatus) || PATCH_WRITABLE_PAYMENT_STATUSES.has(paymentStatus)) return;
    if (paymentStatus === 'REFUNDED') {
      if (normalisedPaymentStatus(storedPaymentStatus) === 'REFUNDED') return;
      throw new BadRequestException(
        "An order is refunded with the fulfil 'refund' action (POST .../orders/:orderId/fulfill) or, for a storefront order or an " +
          'order created paid, POST /site/businesses/:businessId/orders/:orderId/refund, which record the refund. Setting its payment ' +
          'status to REFUNDED records no refund',
      );
    }
    throw new BadRequestException(
      "An order is marked paid only through the paid door, which records its invoice, its payment and its books: the fulfil 'mark_paid' " +
        'action (POST .../orders/:orderId/fulfill) or PATCH .../status with paymentStatus PAID. The other payment statuses written here are ' +
        `${[...PATCH_WRITABLE_PAYMENT_STATUSES].join(', ')}`,
    );
  }

  /**
   * W11-ORDER-PAID-VALUES (owner ruling D-117): a paid marking (paymentStatus PAID) whose status is 'cancelled' is
   * refused (400) before anything is read or written. completeCheckout's refuseClosedOrder checks only the stored
   * status, so the door recorded the payment of an order it then stored cancelled, and the store_order.paid that
   * followed made StoreOrderRoutingListener try to route it. ('refunded' is refused by assertNotRefundingThroughStatus.)
   */
  private assertNotPaidAndCancelled(status: string, paymentStatus: string | undefined): void {
    if (!marksPaymentPaid(paymentStatus) || status.trim().toLowerCase() !== 'cancelled') return;
    throw new BadRequestException(
      'An order is not marked paid and cancelled at once: mark it paid (paymentStatus PAID with its fulfilment status), or cancel it ' +
        'without a payment status',
    );
  }

  /**
   * W10-STORE-ORDER-PAID (owner ruling D-112; V18-T2c, review STL-SEC-1): a
   * STANDARD order not created paid is marked PAID (PATCH .../status with
   * paymentStatus PAID, the fulfil 'mark_paid' action) only through the paid
   * door, StoreOrderService.completeCheckout, as an order created paid is
   * (D-77): one PAID invoice INV-<orderNumber>, one SUCCESSFUL payment of the
   * order total recorded by the member (Payment.recordedBy, the posting's
   * createdById), its payment_recorded posting and the revenue attribution in
   * one transaction, then the order PAID and one store_order.paid carrying the
   * invoice. Both routes wrote paid/PAID for any member (also revenue:read)
   * with no invoice, no payment and no posting; their store_order.paid made
   * the listener write a raw PAID INV-ORD invoice, and the paid listeners
   * trusted that stored PAID. The caller has checked revenue write first
   * (StoreOrderService.assertMemberMayRecordPayments, D-46: 403); this checks
   * that there is a customer to invoice and a total of 0 or more to record
   * (400) before anything is written. The door refuses a cancelled or
   * refunded order (409).
   * The COGS leg follows the recorded sale (FIN3, idempotent).
   *
   * Review repairs (W10-STORE-ORDER-PAID review):
   * - CR-W10SOP-1: what the marking writes on the order itself (the customer
   *   it names, the fulfilment timeline step `timelineEntry`) is written
   *   BEFORE the door, so the door's store_order.paid and the listeners it
   *   starts read it. StoreOrderRoutingListener ({async:true}) rewrites the
   *   order's status and timeline when the event fires; the 'paid' step
   *   written after the door overwrote its 'routed' step or was overwritten
   *   by it. A door that refuses (400, 409, or anything else) takes that
   *   write back, so a refused marking leaves the order as it was. After the
   *   door only columns no listener writes are set (paymentMethod, and the
   *   member's paymentRef).
   * - CR-W10SOP-4: the member's own reference (`paymentRef`, a bank or
   *   receipt number) is the order's paymentRef again, as it was before
   *   D-112. The payment's providerPaymentId stays the door's generated
   *   reference: it is unique across every business, so a member's reference
   *   there could collide with another order's (or tenant's) payment.
   * - CR-W10SOP-5: an order with no customer to invoice may be given one with
   *   the marking (namedMarkingCustomer), and an order totalling 0 is
   *   recorded through the door like any other (a PAID invoice and a
   *   SUCCESSFUL payment of 0; RevenuePostingService posts nothing for 0):
   *   both were refused for good, since no route writes an existing order's
   *   customer and nothing else marks an order PAID (D-112).
   *
   * Returns the status the door wrote (null where a concurrent marking that
   * committed first recorded the payment, not this one).
   *
   * W10-SOP-FIX (SOP-V1, SOP-V2; D-112): a marking that recorded nothing
   * (doorStatus null) takes back its own timeline step here, and its caller
   * runs nothing that follows a payment (no routing, no paid notification, no
   * lifecycle event): the marking that recorded the payment does that once.
   * Concurrent markings all answered 200 and each ran the post-door work, so
   * an order was routed once per marking (one LOCAL_STOCK RESERVED route each)
   * and its customer was sent one order_confirmed email per marking. The
   * customer a losing marking named is kept: the recorder's invoice may have
   * been made out to it.
   */
  private async recordPaymentThroughDoor(
    order: {
      id: string;
      businessId: string;
      total: number | { toNumber(): number };
      customerEmail: string | null;
      customerPhone: string | null;
    },
    input: {
      actorId: string | null;
      paymentMethod?: unknown;
      paymentRef?: unknown;
      /** The request body: its customerEmail / customerPhone name the customer of an order that has none. */
      customer?: Record<string, unknown> | null;
      paidStatus: string;
      timelineEntry?: Record<string, unknown>;
    },
  ): Promise<{ doorStatus: string | null }> {
    const named = order.customerEmail || order.customerPhone ? {} : namedMarkingCustomer(input.customer);
    if (!order.customerEmail && !order.customerPhone && !named.customerEmail && !named.customerPhone) {
      throw new BadRequestException(
        'Marking an order paid records an invoice for its customer, and this order has no customer email or phone: ' +
          'give one with the marking (customerEmail or customerPhone)',
      );
    }
    const total = Number(order.total);
    if (!Number.isFinite(total) || total < 0) {
      throw new BadRequestException(`Marking an order paid records a payment of its total, and this order totals ${order.total}`);
    }
    const method = offlinePaymentMethod(input.paymentMethod);
    const memberRef = typeof input.paymentRef === 'string' && input.paymentRef.trim() ? input.paymentRef.trim() : null;

    await this.writeMarking(order, named, input.timelineEntry);
    const paymentRef = `marketplace_paid_${order.id}_${randomBytes(16).toString('hex')}`;
    let door: { status: string; paymentRef: string | null } | null = null;
    try {
      door = await this.storeOrders().completeCheckout({
        orderId: order.id,
        paymentRef,
        provider: method,
        method,
        actorId: input.actorId,
        paidStatus: input.paidStatus,
        stockMovesOnFulfilment: true,
        refuseClosedOrder: true,
      });
    } catch (err) {
      const settled = await this.prisma.client.marketplaceOrder.findFirst({
        where: { id: order.id, businessId: order.businessId },
        select: { paymentStatus: true },
      });
      if ((settled?.paymentStatus ?? '').toUpperCase() !== 'PAID') {
        // Refused, nothing recorded: what the marking wrote before the door is taken back.
        await this.takeBackMarking(order, named, input.timelineEntry).catch((undoErr) =>
          this.logger.error(`Could not take back the refused paid marking of order ${order.id}: ${(undoErr as Error).message}`),
        );
        throw err;
      }
      // The order is paid: a concurrent marking committed first (INV-<orderNumber> is unique in the business), and it
      // is answered as paid once. Any other failure after the payment was recorded is answered as it is.
      if ((err as { code?: string } | null)?.code !== 'P2002') throw err;
    }
    // The door answers an order a concurrent marking has just paid with that order as it is (its own reference): only
    // the marking whose reference the door wrote recorded the payment, and only it writes the method and reference.
    const recordedHere = door?.paymentRef === paymentRef;
    if (!recordedHere && input.timelineEntry) {
      // SOP-V1: recorded nothing, so its step (written before the door, CR-W10SOP-1) is taken back: the recorder's is
      // the order's paid step.
      await this.takeBackMarking(order, {}, input.timelineEntry).catch((undoErr) =>
        this.logger.error(`Could not take back the paid marking step of order ${order.id}: ${(undoErr as Error).message}`),
      );
    }
    if (recordedHere) {
      await this.prisma.client.marketplaceOrder.update({
        where: { id: order.id },
        data: { paymentMethod: method.toUpperCase(), ...(memberRef ? { paymentRef: memberRef } : {}) },
        select: { id: true },
      });
    }
    // W11-CHECKOUT-COGS-TX (owner ruling D-127; F-18): the COGS leg was posted by the door, in its transaction, with
    // the payment; it is no longer posted here after the door commits (a failure there left a paid order with no COGS).
    return { doorStatus: recordedHere && door ? door.status : null };
  }

  /**
   * CR-W10SOP-1 / CR-W10SOP-5: the marking's own writes on the order, before the paid door (recordPaymentThroughDoor).
   * W10-SOP-FIX (SOP-V4): its timeline step is appended in one statement (order-metadata.ts), not read and written back.
   */
  private async writeMarking(
    order: { id: string; businessId: string },
    named: { customerEmail?: string; customerPhone?: string },
    timelineEntry?: Record<string, unknown>,
  ): Promise<void> {
    if (Object.keys(named).length > 0) {
      const data: Prisma.MarketplaceOrderUpdateInput = { ...named };
      await this.prisma.client.marketplaceOrder.update({ where: { id: order.id }, data, select: { id: true } });
    }
    if (timelineEntry) await appendOrderTimeline(this.prisma.client, order.businessId, order.id, [timelineEntry]);
  }

  /**
   * A refused marking: its customer and its timeline step are taken off the order again; a marking that recorded
   * nothing (SOP-V1): its timeline step. The step is the last entry equal to it, taken off in one statement
   * (W10-SOP-FIX, SOP-V4).
   */
  private async takeBackMarking(
    order: { id: string; businessId: string },
    named: { customerEmail?: string; customerPhone?: string },
    timelineEntry?: Record<string, unknown>,
  ): Promise<void> {
    const data: Prisma.MarketplaceOrderUpdateInput = {
      ...(named.customerEmail ? { customerEmail: null } : {}),
      ...(named.customerPhone ? { customerPhone: null } : {}),
    };
    if (Object.keys(data).length > 0) {
      await this.prisma.client.marketplaceOrder.update({ where: { id: order.id }, data, select: { id: true } });
    }
    if (timelineEntry) await takeBackOrderTimelineStep(this.prisma.client, order.businessId, order.id, timelineEntry);
  }

  /**
   * W10-STORE-ORDER-PAID review (SEC-SOP-1): PATCH .../status takes a status
   * (a non-empty string) and payment fields that are plain strings
   * (paymentMethod and paymentRef may be null, cleared), 400 otherwise, before
   * anything is read or written. An object reached the Prisma update as an
   * operation: paymentStatus {"set":"PAID"} passed the D-112 gate (no 'PAID'
   * string, so no revenue write check) and Prisma stored PAID, and a status
   * object passed the 'refunded' and 'paid' guards the same way.
   */
  private assertPlainStatusBody(status: unknown, paymentData?: Record<string, unknown> | null): void {
    if (typeof status !== 'string' || !status.trim()) {
      throw new BadRequestException('status must be a non-empty string');
    }
    if (paymentData === undefined || paymentData === null) return;
    assertPlainField('paymentStatus', paymentData.paymentStatus, false);
    assertPlainField('paymentMethod', paymentData.paymentMethod, true);
    assertPlainField('paymentRef', paymentData.paymentRef, true);
  }

  /**
   * @param actorId the authenticated member (MarketplaceController). Marking
   *   the order PAID (paymentStatus PAID) takes revenue write and records its
   *   payment through the paid door with this member as the recorder (D-112).
   *   W10-STORE-ORDER-PAID review (SEC-SOP-4): so does writing any of its
   *   payment fields (paymentStatus, paymentMethod, paymentRef).
   *
   * W11-ORDER-CANCEL-RELEASE (F-35; D-136): a status that cancels the order
   * ('cancelled', any case, padded) releases its fulfilment under the order's
   * routing claim, as the fulfil 'cancel' action does (400 for an order that
   * can no longer be cancelled). Every other status is written as before.
   * Review repairs: the cancel is stored trimmed (SEC-W11OCR-1), an open
   * order in any spelling may be cancelled (OCR-COR-1), and the write is a
   * compare-and-set on the status read under the claim (OCR-COR-2: 409).
   */
  async updateOrderStatus(businessId: string, orderId: string, status: string, paymentData?: any, actorId: string | null = null) {
    return this.ordersFulfillmentDelegate.updateOrderStatus(businessId, orderId, status, paymentData, actorId);
  }

  async createShipment(businessId: string, data: any) {
    return this.prisma.client.shipment.create({
      data: {
        businessId,
        orderId: data.orderId,
        trackingNumber: data.trackingNumber,
        carrier: data.carrier,
        status: data.status || 'PREPARING',
        originCountry: data.originCountry,
        destinationCountry: data.destinationCountry,
        destinationAddress: data.destinationAddress,
        weight: data.weight,
        weightUnit: data.weightUnit || 'kg',
        dimensions: data.dimensions,
        shippingCost: data.shippingCost,
        currency: data.currency || 'TTD',
        estimatedDelivery: data.estimatedDelivery ? new Date(data.estimatedDelivery) : undefined,
      },
      include: { order: true },
    });
  }

  async getShipments(businessId: string, filters?: { status?: string }, page = 1, pageSize = 50) {
    const where: any = { businessId };
    if (filters?.status) where.status = filters.status;

    pageSize = Math.min(Math.max(pageSize, 1), 100);
    page = Math.max(page, 1);

    const [data, total] = await Promise.all([
      this.prisma.client.shipment.findMany({
        where,
        include: { order: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.shipment.count({ where }),
    ]);

    return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async updateShipment(businessId: string, shipmentId: string, data: any) {
    return this.ordersFulfillmentDelegate.updateShipment(businessId, shipmentId, data);
  }

  async createCustomsDeclaration(businessId: string, data: any) {
    return this.prisma.client.customsDeclaration.create({
      data: {
        businessId,
        declarationType: data.declarationType || 'EXPORT',
        referenceNumber: data.referenceNumber,
        hsCode: data.hsCode,
        goodsDescription: data.goodsDescription,
        originCountry: data.originCountry,
        destinationCountry: data.destinationCountry,
        declaredValue: data.declaredValue,
        currency: data.currency || 'TTD',
        dutyRate: data.dutyRate,
        dutyAmount: data.dutyAmount,
        vatAmount: data.vatAmount,
        totalCharges: data.totalCharges,
        documents: data.documents,
        notes: data.notes,
      },
    });
  }

  async getCustomsDeclarations(businessId: string, filters?: { status?: string; type?: string }, page = 1, pageSize = 50) {
    const where: any = { businessId };
    if (filters?.status) where.status = filters.status;
    if (filters?.type) where.declarationType = filters.type;

    pageSize = Math.min(Math.max(pageSize, 1), 100);
    page = Math.max(page, 1);

    const [data, total] = await Promise.all([
      this.prisma.client.customsDeclaration.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.customsDeclaration.count({ where }),
    ]);

    return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async updateCustomsDeclaration(businessId: string, declId: string, data: any) {
    return this.ordersFulfillmentDelegate.updateCustomsDeclaration(businessId, declId, data);
  }

  async createPreOrder(businessId: string, data: any) {
    return this.procurementDelegate.createPreOrder(businessId, data);
  }

  async getPreOrders(businessId: string, filters?: { status?: string }, page = 1, pageSize = 50) {
    const where: any = { businessId };
    if (filters?.status) where.status = filters.status;

    pageSize = Math.min(Math.max(pageSize, 1), 100);
    page = Math.max(page, 1);

    const [data, total] = await Promise.all([
      this.prisma.client.preOrder.findMany({
        where,
        include: { product: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.preOrder.count({ where }),
    ]);

    return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async updatePreOrder(businessId: string, preOrderId: string, data: any) {
    return this.procurementDelegate.updatePreOrder(businessId, preOrderId, data);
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
    return this.procurementDelegate.createPurchaseOrder(businessId, data);
  }

  async getPurchaseOrders(businessId: string, filters?: { status?: string }, page = 1, pageSize = 50) {
    return this.procurementDelegate.getPurchaseOrders(businessId, filters, page, pageSize);
  }

  async updatePurchaseOrder(businessId: string, poId: string, data: any) {
    return this.procurementDelegate.updatePurchaseOrder(businessId, poId, data);
  }

  async advancePurchaseOrderStatus(
    businessId: string,
    poId: string,
    data: { status: 'SUBMITTED' | 'ACKNOWLEDGED' | 'SHIPPED' | 'RECEIVED' },
  ) {
    return this.fulfillmentRoutingService.advancePurchaseOrderStatus(businessId, poId, data.status);
  }

  async getFulfillmentRoutes(businessId: string, orderId: string) {
    return this.fulfillmentRoutingService.getFulfillmentRoutes(businessId, orderId);
  }

  async updateFulfillmentRoute(businessId: string, routeId: string, data: any) {
    return this.fulfillmentRoutingService.updateFulfillmentRoute(businessId, routeId, data);
  }

  async routeOrder(businessId: string, orderId: string) {
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
    });
    if (!order) throw new NotFoundException('Order not found');

    const validRoutingStatuses = ['placed', 'awaiting_fulfillment', 'paid'];
    if (!validRoutingStatuses.includes(order.status)) {
      throw new BadRequestException(
        `Cannot manually route order in status "${order.status}". ` +
          `Order must be in placed, paid, or awaiting_fulfillment status.`,
      );
    }

    return this.fulfillmentRoutingService.routeOrder(businessId, orderId);
  }

  async activatePreorderRoute(businessId: string, routeId: string) {
    return this.fulfillmentRoutingService.activatePreorderRoute(businessId, routeId);
  }

  async getInventoryAlerts(businessId: string) {
    return this.fulfillmentRoutingService.getInventoryAlerts(businessId);
  }

  async getDashboard(businessId: string) {
    return this.ordersFulfillmentDelegate.getDashboard(businessId);
  }

  /**
   * V1-AR-ACCESS-2 (AR-07, owner ruling D-375): a new order's public tracking
   * token is 24 random bytes (base64url), unrelated to the order or to any
   * configuration value. Tokens already stored keep working: getOrderToken
   * writes one only where none is stored (setOrderPublicTokenOnce).
   */
  private generateOrderToken(): string {
    return randomBytes(24).toString('base64url');
  }

  /**
   * V1-AR-ACCESS-2 (AR-08, owner ruling D-375): the anonymous order-status read
   * (GET /marketplace/order-status/:token) answers an explicit projection, what
   * a customer needs to follow the order: its number, status, payment status,
   * totals, currency, created date, its items (name, quantity, prices), its
   * shipments' tracking status, the fulfilment steps of its timeline and the
   * business's public contact. No payment reference, metadata, customer
   * contact, address, internal id or product row.
   */
  async getOrderByToken(token: string) {
    return this.ordersFulfillmentDelegate.getOrderByToken(token);
  }

  /**
   * W10-Z4-ROUTE-FIX (seam review SEAMZ4-CR-4): the token is written in one
   * statement, only where none is stored (order-metadata.ts
   * setOrderPublicTokenOnce), the rest of the metadata as stored. This read
   * the whole metadata and wrote its copy back with the token, undoing a
   * routing step or link committed in between, and replacing a token another
   * call had just stored and handed out. The token stored first is returned.
   */
  async getOrderToken(businessId: string, orderId: string): Promise<string> {
    const token = await setOrderPublicTokenOnce(this.prisma.client, businessId, orderId, this.generateOrderToken());
    if (!token) throw new NotFoundException('Order not found');
    return token;
  }

  /**
   * @param actorId the authenticated member (MarketplaceController); the
   *   refunder of a 'refund' (refundThroughDoor, or the Expense refund below).
   *
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-1): the 'refund' of an order
   * whose money is on its checkout invoice (moneyOnTheDoors: a STOREFRONT
   * order, or a STANDARD order created paid, D-77) is the D-14 refund door,
   * refundThroughDoor. Only STOREFRONT orders went there, so a D-77 order's
   * refund set paymentStatus REFUNDED for any member (also one the paid create
   * refuses, revenue:read) and booked the client's refundAmount as an Expense,
   * its invoice still PAID and its payment SUCCESSFUL. Any other order's
   * refund books an Expense of the amount refunded: it takes revenue write
   * (D-46: 403 otherwise) and an amount above 0 up to the order total (400
   * otherwise), both checked before anything is written.
   */
  async fulfillOrder(businessId: string, orderId: string, action: string, data?: any, actorId: string | null = null) {
    return this.ordersFulfillmentDelegate.fulfillOrder(businessId, orderId, action, data, actorId);
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-1): the amount the fulfil
   * 'refund' of an order with no payment on its books (no checkout invoice)
   * records: its store_order.refunded books this amount as an Expense. Absent,
   * the order total; otherwise a number above 0 and up to the order total
   * (400 otherwise). It was the client's refundAmount as sent, any amount.
   */
  private expenseRefundAmount(order: { total: number | { toNumber(): number }; currency: string }, requested: unknown): number {
    const total = Number(order.total);
    if (requested === undefined || requested === null || requested === '') return total;
    const amount = typeof requested === 'number' || typeof requested === 'string' ? Number(requested) : Number.NaN;
    if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) > Math.round(total * 100)) {
      throw new BadRequestException(
        `A refund of this order is above 0 and at most its total (${total.toFixed(2)} ${order.currency}); got ${JSON.stringify(requested)}`,
      );
    }
    return amount;
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-1): the fulfil 'refund' of a
   * STOREFRONT order is the D-14 refund door, StoreOrderService.refundOrder: a
   * member with revenue write (D-46: 403 otherwise, checked first), the order's
   * SUCCESSFUL payments refunded on its checkout invoice (one negative REFUNDED
   * row each, naming the refunder, the posting reversed, the invoice back to
   * SENT), the order REFUNDED and one store_order.refunded naming the invoice,
   * so no Expense is booked. An order nothing was paid on is 409, one already
   * refunded 400, and nothing is written. W10 refunded the order in full only
   * (a refundAmount other than the order total was 400); since W11-PARTIAL-
   * REFUND-DOOR (owner ruling D-121) a refundAmount below what is left of what
   * was paid is a partial refund through the same door (refundPartThroughDoor),
   * one above it is 400, and one that is what is left is this full refund. So
   * is one that is the order total (W11-PARTIAL-REFUND-DOOR review CRR-PRD-1):
   * the W10 contract's full refund, and what the store fulfillment panel sends
   * by default, refunds what is left after earlier refunds (a D-121 partial,
   * a provider refund linked to the payment). A partial refund already
   * recorded is not recorded again (SEC-PRD-1, partialRefundOf).
   * This action used to set paymentStatus REFUNDED
   * for any member, with no refund recorded, also on an UNPAID order, and its
   * store_order.refunded booked the client's refundAmount as an Expense.
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-1): also a STANDARD order
   * created paid (D-77), whose money is on its checkout invoice the same way
   * (moneyOnTheDoors).
   */
  private async refundThroughDoor(
    businessId: string,
    order: { id: string; orderNumber: string; total: number | { toNumber(): number }; currency: string; paymentStatus: string },
    data: { refundAmount?: unknown; currency?: unknown; reason?: unknown; note?: unknown } | undefined,
    actorId: string | null,
  ) {
    const storeOrders = this.storeOrders();
    await storeOrders.assertMemberMayRecordPayments(businessId, actorId);
    // The amount is checked on a paid order; any other is answered by the door (409 nothing paid, 400 already refunded).
    // W11-PARTIAL-REFUND-DOOR (owner ruling D-121): an amount below what is left of what was paid is a partial refund
    // through the same door (refundPartThroughDoor); one that is all that is left, or none, is the full refund below.
    const paid = (order.paymentStatus ?? '').toUpperCase() === 'PAID';
    const door = paid ? await this.doorRefundState(businessId, order.orderNumber) : null;
    const part = paid ? await this.partialRefundOf(businessId, order, data, door) : null;
    if (part) {
      return this.refundPartThroughDoor(businessId, order, part.paymentId, fromCents(part.cents), part.once, data, actorId);
    }

    await storeOrders.refundOrder(order.id, businessId, actorId);

    // The fulfilment timeline (not money state): what the other fulfil actions record, appended in one statement
    // (W10-SOP-FIX, SOP-V4: it was read and written back whole). D-121: the amount is what this refund took (what was
    // left after any partial refunds), and the order's refunded total is recorded with it (recordOrderRefundedTotal).
    const refundAmount = door ? fromCents(Math.max(door.leftCents, 0)) : Number(order.total);
    const after = await this.doorRefundState(businessId, order.orderNumber);
    await recordOrderRefundedTotal(this.prisma.client, businessId, order.id, after ? fromCents(after.refundedCents) : refundAmount, [
      { status: 'refunded', timestamp: new Date().toISOString(), refundAmount, reason: data?.reason, note: data?.note },
    ]);
    const updated = await this.prisma.client.marketplaceOrder.findFirstOrThrow({
      where: { id: order.id, businessId },
      include: { items: { include: { product: true } }, shipments: true, business: { select: { name: true } } },
    });
    this.sendFulfillmentNotification(businessId, updated, 'refunded', { ...data, refundAmount }).catch((err) =>
      this.logger.error(`Failed to send refund notification: ${(err as Error).message}`),
    );
    return this.serializeOrder(updated);
  }

  /**
   * W11-PARTIAL-REFUND-DOOR (owner ruling D-121): what the order's checkout invoice (INV-<orderNumber>, written only by
   * the paid door) holds: its first SUCCESSFUL payment (the door records one per order), and, in integer cents, what
   * is refunded and what is left of what was paid (the balance read contract, balanceOfStoredRows). Null without the
   * invoice.
   */
  private async doorRefundState(
    businessId: string,
    orderNumber: string,
  ): Promise<{ paymentId: string | null; refundedCents: number; leftCents: number } | null> {
    if (!orderNumber) return null;
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { businessId, invoiceNumber: `INV-${orderNumber}` },
      select: { id: true, total: true, currency: true },
    });
    if (!invoice) return null;
    const rows = await this.prisma.client.payment.findMany({
      where: { businessId, invoiceId: invoice.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, amount: true, status: true },
    });
    const balance = balanceOfStoredRows(Number(invoice.total), rows, invoice.currency);
    return {
      paymentId: rows.find((r) => r.status === 'SUCCESSFUL')?.id ?? null,
      refundedCents: toCents(balance.refunded),
      leftCents: toCents(balance.net),
    };
  }

  /**
   * W11-PARTIAL-REFUND-DOOR (owner ruling D-121): the partial refund the fulfil 'refund' of a paid door order asks
   * for (its cents, the door payment and what identifies it), or null for the full refund (no refundAmount, one that
   * is all that is left, or one that is the order total). The amount is a number (or plain decimal text) above 0 with
   * at most two decimals, in the order's currency (a currency other than the order's is refused), and at most what is
   * left of what was paid after earlier refunds; anything else is 400 with nothing written. The door checks it again
   * under its invoice lock (CommerceService.markPaymentRefunded), so refunds racing on one order never refund more
   * than was paid. W10 refused every amount but the order total (400).
   *
   * Review repairs (D-121): CRR-PRD-1, the order total is the full refund of what is left, as W10's contract had it
   * and as the store fulfillment panel sends by default (fulfillment-panel.tsx posts refundAmount: order.total); at
   * d3937867 it refunded what was left after a linked provider refund, and the D-121 check against what is left
   * answered it 400 once anything was refunded. SEC-PRD-1, a partial refund already recorded on this order (the same
   * amount and reason, partialRefundOnce) is 409 with nothing written, before what is left is weighed: a replay of
   * it (a client retry, a double submit) was recorded twice, and a replay that matched what was left would have been
   * taken as the full refund. The door refuses it again under its lock, so identical refunds racing record one.
   */
  private async partialRefundOf(
    businessId: string,
    order: { total: number | { toNumber(): number }; currency: string },
    data: { refundAmount?: unknown; currency?: unknown; reason?: unknown } | undefined,
    door: { paymentId: string | null; leftCents: number } | null,
  ): Promise<{ cents: number; paymentId: string; once: { providerPaymentId: string; refusal: string; reported?: string } } | null> {
    const requested = data?.refundAmount;
    if (requested === undefined || requested === null || requested === '') return null;
    const text = typeof requested === 'string' ? requested.trim() : null;
    const amount = typeof requested === 'number' ? requested : text !== null && /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
    const cents = Number.isFinite(amount) ? toCents(amount) : Number.NaN;
    if (!(cents > 0) || fromCents(cents) !== amount) {
      throw new BadRequestException(
        `A refund amount is a number above 0 with at most two decimals, in the order's currency (${order.currency}); got ${JSON.stringify(requested)}`,
      );
    }
    const currency = data?.currency;
    if (currency !== undefined && currency !== null && currency !== '') {
      if (typeof currency !== 'string' || currency.trim().toUpperCase() !== String(order.currency ?? '').toUpperCase()) {
        throw new BadRequestException(`This order is refunded in its own currency (${order.currency}); got ${JSON.stringify(currency)}`);
      }
    }
    // CRR-PRD-1 (D-121): the order total asks for the full refund, of what is left.
    if (cents === toCents(Number(order.total))) return null;
    if (!door?.paymentId) throw new ConflictException('This order has no recorded payment to refund');
    // SEC-PRD-1 (D-121): this partial refund, already recorded, is not recorded again (the door re-checks under its lock).
    const once = MarketplaceService.partialRefundOnce(door.paymentId, cents, data?.reason, order.currency);
    const recorded = await this.prisma.client.payment.findFirst({
      where: { businessId, providerPaymentId: once.providerPaymentId },
      select: { id: true },
    });
    if (recorded) throw new ConflictException(once.refusal);
    // PR210 review (COR-PR210-2, D-121): a refund of a PayPal payment that PayPal already reported (recorded from its
    // notice) is not recorded again by hand, also when it is all that is left (it is not taken as the full refund). The
    // door checks it again under its invoice lock, where PayPal's notice pairs with a hand refund in the other order.
    const reported = await this.paypalReportedRefundOf(businessId, door.paymentId, cents, order.currency);
    if (reported) {
      if (reported.refundId) throw new ConflictException(reported.refusal);
      once.reported = reported.refusal;
    }
    const left = Math.max(door.leftCents, 0);
    if (cents > left) {
      throw new BadRequestException(
        `A refund of this order is at most what is left of what was paid (${fromCents(left).toFixed(2)} ${order.currency} of ` +
          `${Number(order.total).toFixed(2)}); got ${fromCents(cents).toFixed(2)}`,
      );
    }
    return cents === left ? null : { cents, paymentId: door.paymentId, once };
  }

  /**
   * PR210-PAYPAL-STORE-REFUND review (COR-PR210-2, owner ruling D-121): for an order whose door payment PayPal took,
   * the refusal a hand refund of `cents` gets when PayPal has already reported a refund of that amount of it (its
   * notice recorded the refund: PaymentsService.processPaypalRefund), and that refund's id (null while none is
   * recorded: the refusal is then handed to the door, which checks it again under its invoice lock). Null for a
   * payment PayPal did not take. KeyFlow's refund calls no provider, so a refund of a PayPal payment is made in
   * PayPal, whose notice records it; recording it by hand as well took it twice.
   */
  private async paypalReportedRefundOf(
    businessId: string,
    paymentId: string,
    cents: number,
    currency: string,
  ): Promise<{ refundId: string | null; refusal: string } | null> {
    const payment = await this.prisma.client.payment.findFirst({
      where: { id: paymentId, businessId },
      select: { provider: true, providerPaymentId: true, invoiceId: true },
    });
    if (payment?.provider !== 'paypal') return null;
    const rows = await this.prisma.client.payment.findMany({
      where: { businessId, invoiceId: payment.invoiceId },
      select: { amount: true, status: true, provider: true, providerPaymentId: true, reference: true },
    });
    const refundId = CommerceService.providerReportedRefundOf(payment, rows, cents);
    return {
      refundId,
      refusal:
        `PayPal has already reported a refund of ${fromCents(cents).toFixed(2)} ${currency} of this order` +
        `${refundId ? ` (PayPal refund ${refundId})` : ''}, and it is recorded on the order, so this refund is not recorded ` +
        "again (nothing was written). A further refund of a PayPal payment is made in PayPal, and PayPal's notice records it here",
    };
  }

  /**
   * W11-PARTIAL-REFUND-DOOR review (SEC-PRD-1, owner ruling D-121): what identifies a partial refund of the order's
   * door payment, so that its replay (a client retry, a double submit, the same refund sent by two members) is refused
   * rather than recorded twice: the payment, the amount in cents and the reason (trimmed, inner spaces collapsed, case
   * ignored; none is the empty reason). Its refund row's providerPaymentId is built from them (manual_refund_<payment>_
   * part_<sha256>, the manual refund prefix kept), so the row is the record and the unique index backs the door's check
   * under its invoice lock (CommerceService.markPaymentRefunded `once`). A second refund of the same amount is told to
   * carry its own reason. No schema change (D-121): no key column is added, and the fulfil body takes no new field.
   */
  private static partialRefundOnce(
    paymentId: string,
    cents: number,
    reason: unknown,
    currency: string,
  ): { providerPaymentId: string; refusal: string; reported?: string } {
    const said = typeof reason === 'string' ? reason.trim().replace(/\s+/g, ' ').toLowerCase() : '';
    const digest = createHash('sha256').update(`${cents}\n${said}`, 'utf8').digest('hex').slice(0, 32);
    return {
      providerPaymentId: `manual_refund_${paymentId}_part_${digest}`,
      refusal:
        `A refund of ${fromCents(cents).toFixed(2)} ${currency} with this reason is already recorded on this order, so it is ` +
        'not recorded again (nothing was written); to refund the same amount again, give that refund its own reason',
    };
  }

  /**
   * W11-PARTIAL-REFUND-DOOR (owner ruling D-121; CR-W10SOP-2): a partial refund of an order paid through the paid door
   * (D-112), through the same audited door as its full refund, the member (revenue write, checked by the caller) the
   * refunder. One negative REFUNDED row of `amount` is recorded against the order's door payment and its books are
   * reversed by that amount (CommerceService.markPaymentRefunded with the amount: the partial refund posting, the
   * invoice reconciled to PARTIALLY_PAID, the FINANCE audit row naming the refunder, in one transaction under the
   * invoice lock). The order keeps its status and its paymentStatus PAID: the order vocabulary has no partly refunded
   * value and D-121 makes no schema change, so metadata.refundedTotal (recordOrderRefundedTotal, one statement) and a
   * 'partially_refunded' timeline step show it. No store_order.refunded and no customer email: the order is not
   * refunded, and the email's dedupe key is the full refund's.
   *
   * A partial refund that leaves nothing received (refunds racing it took the rest) ends as the full refund
   * (StoreOrderService.refundOrder: the order REFUNDED once, one store_order.refunded naming the invoice; the door
   * reversed the posting and the partials when what was left was refunded). A concurrent full refund that flipped the
   * order first answered for the flip; this refund, recorded, is not refused for it.
   *
   * Review SEC-PRD-1: the refund is named (`once`, partialRefundOnce), so the door records it once: a replay that
   * reaches the door after it committed, or races it, is 409 under the invoice lock with nothing written.
   */
  private async refundPartThroughDoor(
    businessId: string,
    order: { id: string; orderNumber: string; total: number | { toNumber(): number }; currency: string },
    paymentId: string,
    amount: number,
    once: { providerPaymentId: string; refusal: string; reported?: string },
    data: { reason?: unknown; note?: unknown } | undefined,
    actorId: string | null,
  ) {
    const reason = typeof data?.reason === 'string' && data.reason.trim() ? `: ${data.reason.trim()}` : '';
    const refund = await this.commerceRefundDoor().markPaymentRefunded(
      paymentId,
      businessId,
      `Order ${order.orderNumber} partly refunded (${amount.toFixed(2)} ${order.currency})${reason}`,
      actorId,
      amount,
      once,
      { allowApiGatewayBookkeeping: true },
    );
    const refundedTotal = fromCents(toCents(refund.balance.refunded));
    const allRefunded = !(toCents(refund.balance.net) > 0);
    if (allRefunded) {
      await this.storeOrders()
        .refundOrder(order.id, businessId, actorId)
        .catch((err) => {
          // 400: a concurrent full refund flipped the order REFUNDED first, and answered for it.
          if (!(err instanceof BadRequestException)) throw err;
        });
    }
    const timestamp = new Date().toISOString();
    const step = allRefunded
      ? { status: 'refunded', timestamp, refundAmount: amount, reason: data?.reason, note: data?.note }
      : { status: 'partially_refunded', timestamp, refundAmount: amount, refundedTotal, reason: data?.reason, note: data?.note };
    await recordOrderRefundedTotal(this.prisma.client, businessId, order.id, refundedTotal, [step]);
    const updated = await this.prisma.client.marketplaceOrder.findFirstOrThrow({
      where: { id: order.id, businessId },
      include: { items: { include: { product: true } }, shipments: true, business: { select: { name: true } } },
    });
    if (allRefunded) {
      this.sendFulfillmentNotification(businessId, updated, 'refunded', { ...data, refundAmount: amount }).catch((err) =>
        this.logger.error(`Failed to send refund notification: ${(err as Error).message}`),
      );
    }
    return this.serializeOrder(updated);
  }

  /**
   * W11-PARTIAL-REFUND-DOOR (D-121): the D-14 refund door (CommerceService.markPaymentRefunded), which records a
   * refund against one payment. It lives in CommerceModule, which this module does not import, so it is resolved
   * from the application when a refund is made, as storeOrders() is.
   */
  private commerceRefundDoor(): CommerceService {
    return this.moduleRef.get(CommerceService, { strict: false });
  }

  /**
   * W10-STORE-ORDER-PAID review (SEC-SOP-2, SEC-SOP-3; D-112): no
   * store_order.paid from here. It says money arrived, and money arrives
   * only through the paid door (StoreOrderService.completeCheckout), which
   * emits it with its invoice once the invoice, the payment and its posting
   * have committed. PATCH .../status 'paid' alone (a fulfilment status change,
   * open to every member) emitted it for an order stored UNPAID, which
   * AgentTriggerService (onAny, it reads no stored order) took as the
   * business's "order paid" automation trigger; and for an order stored PAID
   * outside the door (a Shopify sync, a legacy row) it emitted it on every
   * call, so the paid listeners acted again each time (a raw PAID INV-ORD
   * invoice, another notification and timeline event, the webhook, routing).
   */
  private emitOrderLifecycleEvent(businessId: string, order: any, status: string, extra?: { refundAmount?: number }) {
    const normalizedStatus = status.trim().toLowerCase();
    switch (normalizedStatus) {
      case 'shipped':
        this.events.emit('store_order.shipped', { order, businessId } as StoreOrderShippedPayload);
        break;
      case 'delivered':
        this.events.emit('store_order.delivered', { order, businessId } as StoreOrderDeliveredPayload);
        break;
      case 'cancelled':
        this.events.emit('store_order.cancelled', { order, businessId } as StoreOrderCancelledPayload);
        break;
      case 'refunded':
        this.events.emit('store_order.refunded', {
          order,
          businessId,
          refundAmount: extra?.refundAmount != null ? Number(extra.refundAmount) : Number(order.total),
        } as StoreOrderRefundedPayload);
        break;
    }
  }

  private async sendFulfillmentNotification(
    businessId: string,
    order: any,
    status: string,
    data?: any,
  ) {
    return this.ordersFulfillmentDelegate.sendFulfillmentNotification(businessId, order, status, data);
  }

  async getDeliveryConfig(businessId: string) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { metaData: true },
    });
    if (!business) throw new NotFoundException('Business not found');
    const meta = (business.metaData as Record<string, any>) ?? {};
    return meta.storefront?.deliveryConfig ?? {
      shipping: { enabled: false, zones: [] },
      localPickup: { enabled: false, address: '', hours: '' },
      digital: { enabled: false },
      service: { enabled: false },
    };
  }

  /**
   * FOLLOW3-D12: metaData is read and written under the business row lock
   * (lockBusinessMeta), so a metaData write that commits meanwhile (an owner's
   * cleared payment secret, a storefront config save) is not undone by this
   * one's copy.
   */
  async updateDeliveryConfig(businessId: string, config: Record<string, any>) {
    await this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId, { live: true });
      if (!business) throw new NotFoundException('Business not found');

      const meta = (business.metaData as Record<string, any>) ?? {};
      const storefront = meta.storefront ?? {};
      storefront.deliveryConfig = config;

      await tx.business.update({
        where: { id: businessId },
        data: { metaData: { ...meta, storefront } },
      });
    });

    return config;
  }

  async getInventorySummary(businessId: string) {
    return this.inventoryExcelDelegate.getInventorySummary(businessId);
  }

  async adjustInventory(businessId: string, data: { stockId: string; quantityChange: number; reasonCode: string; note?: string; userId?: string }) {
    return this.inventoryExcelDelegate.adjustInventory(businessId, data);
  }

  /**
   * W10-Z4-ROUTE-FIX review (Z4RV-CR-1): one interactive transaction that
   * locks its two stock rows (the from row and the to row) first, at once, in
   * the global order (core/inventory/stock-lock-order.ts), then reads them and
   * writes them. It was a batch transaction writing the from row, then the to
   * row, out of that order: a fulfil cancel, a purchase order received or a
   * routing holding the to row and waiting for the from row deadlocked with it
   * (40P01), and the other side was rolled back. The from row is read under the
   * lock, so the quantity written counts every write committed before it (it
   * was read before the transaction and written back as read, less the
   * transfer).
   *
   * W10-Z5-TRANSFER-FIX (Z5SEC-1 / Z5-CR-1): `data` is the route's body as sent
   * (POST .../inventory/transfer, body: any, no DTO) or a KEY tool's arguments.
   * The rows are read by findFirst, which reads a missing (undefined) field as
   * no filter, and the lock skips a pair with a missing id: a body with no
   * fromWarehouseId read the to row as the from row (stock made from nothing),
   * one with no toWarehouseId took any warehouse and any row of the product,
   * one with no productId moved stock between rows of different products, none
   * of them locked, and each answered success. So the ids must be non-empty
   * strings and the quantity a positive whole number (400 otherwise), before
   * any transaction, and the from row and the to row must be two rows.
   *
   * W10-Z5-TRANSFER-FIX (Z5SEC-2): the product and both warehouses must be the
   * business's (core/inventory/stock-ownership.ts, the check the purchase
   * order receipt makes): a row whose business_id is this business's on
   * another business's product or warehouse (planted by the old cross-business
   * receipt) is not moved out of (404 'Source inventory not found'), and no row
   * of this business is made for another business's product. A to row it
   * would create where such a row holds the pair is a 409, not a 500.
   *
   * The refusals of a well-formed transfer keep their texts and their order:
   * the quantity, the same warehouse, the source (its product and warehouse,
   * then its row), the stock available, the destination warehouse.
   */
  async transferInventory(businessId: string, data: { productId: string; fromWarehouseId: string; toWarehouseId: string; quantity: number; note?: string; userId?: string }) {
    return this.inventoryExcelDelegate.transferInventory(businessId, data);
  }

  async getInventoryMovements(businessId: string, limit = 100) {
    const movements = await this.prisma.client.stockMovement.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const productIds = [...new Set(movements.map(m => m.productId).filter(Boolean))] as string[];
    const warehouseIds = [...new Set(movements.map(m => m.warehouseId).filter(Boolean))] as string[];

    const [prods, whs] = await Promise.all([
      this.prisma.client.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, sku: true } }),
      this.prisma.client.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, name: true } }),
    ]);

    const prodMap = Object.fromEntries(prods.map(p => [p.id, p]));
    const whMap = Object.fromEntries(whs.map(w => [w.id, w]));

    return movements.map(m => ({
      ...m,
      product: m.productId ? prodMap[m.productId] : null,
      warehouse: m.warehouseId ? whMap[m.warehouseId] : null,
    }));
  }

  async exportInventoryExcel(businessId: string): Promise<Buffer> {
    return this.inventoryExcelDelegate.exportInventoryExcel(businessId);
  }

  async importInventoryExcel(businessId: string, buffer: Buffer) {
    return this.inventoryExcelDelegate.importInventoryExcel(businessId, buffer);
  }

  async getInventoryExcelTemplate(): Promise<Buffer> {
    const headers = ['SKU', 'Product Name', 'Warehouse', 'Quantity On Hand', 'Reserved', 'Reorder Level', 'Cost Per Unit', 'Currency'];
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Inventory Import Template');
    ws.columns = headers.map(header => ({ header, key: header }));
    ws.addRow({
      SKU: 'EXAMPLE-SKU-001',
      'Product Name': 'Example Product',
      Warehouse: 'Main Warehouse',
      'Quantity On Hand': 100,
      Reserved: 0,
      'Reorder Level': 10,
      'Cost Per Unit': 25.0,
      Currency: 'TTD',
    });
    const arrayBuffer = await wb.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer as ArrayBuffer);
  }

  private cellValueToPrimitive(value: ExcelJS.CellValue): unknown {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value;
    if (typeof value === 'object') {
      if ('result' in value && (value as { result?: unknown }).result !== undefined) {
        return this.cellValueToPrimitive((value as { result: ExcelJS.CellValue }).result);
      }
      if ('richText' in value && Array.isArray((value as { richText?: unknown }).richText)) {
        return (value as { richText: Array<{ text?: string }> }).richText
          .map((rt) => rt.text ?? '')
          .join('');
      }
      if ('text' in value && (value as { text?: unknown }).text !== undefined) {
        const text = (value as { text: unknown }).text;
        return typeof text === 'string' ? text : String(text);
      }
      if ('error' in value) return null;
      return String(value);
    }
    return value;
  }

  private sheetToObjects(sheet: ExcelJS.Worksheet): Array<Record<string, unknown>> {
    return this.inventoryExcelDelegate.sheetToObjects(sheet);
  }
}
