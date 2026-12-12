import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnModuleInit, OnModuleDestroy, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { InvoiceWorkflowService } from './invoice-workflow.service';
import { allocateDocumentNumber, retryDocumentNumber } from './document-number';
import { schedulersDisabled } from '../../core/config/env';
import { D13_CURRENCIES, normalizeCurrency } from '../finance/posting.service';
import { resolveCrmAccess, visibilityClause } from '../crm/crm-permissions.helper';
import { isSystemActor } from '../../core/auth/system-actor';
import { isStockTracked, ownStockRows } from '../../core/inventory/inventory-mode';
import {
  assertValidLineQuantity,
  MAX_DOCUMENT_AMOUNT,
  STOCK_TRACKED_WHOLE_UNITS_MESSAGE,
} from './dto/document-line-item.dto';
import { computeDocumentAmounts, lineAmount, roundMoney, type DocumentAmounts } from './money';

/** lastError of a schedule whose contact belongs to another business (V1-12 review ST-12-3). */
const CONTACT_OUTSIDE_BUSINESS = "the schedule's contact does not belong to its business; not billed";

/** A schedule line after validation (P108, D-166). */
interface ScheduleLine {
  description: string;
  quantity: number;
  unitPrice: number;
  productId: string | null;
}

/**
 * RECURRING-SCHEDULE-CONTRACT (FU-L-079): what a schedule's `metadata` bills, validated. Each generated invoice is
 * priced from it with the invoice rule (computeDocumentAmounts: tax on the subtotal before the discount, D-164).
 */
interface SchedulePricing {
  items: ScheduleLine[];
  taxRate: number | null;
  discountType: 'PERCENT' | 'FIXED' | null;
  discountValue: number | null;
  amounts: DocumentAmounts;
}

/** Why tax or a discount was sent with no lines to apply it to. */
const PRICING_WITHOUT_ITEMS = 'metadata.taxRate and the discount apply to metadata.items: send the items, or leave them out';

/**
 * A schedule's tax or discount the invoice rules refuse (RECURRING-SCHEDULE-CONTRACT review A3). A 400 on a write;
 * at run time the schedule is paused with the reason (pauseRefusedSchedule), as a D-13 currency refusal is, so it is
 * not retried and refused every run.
 */
class SchedulePricingRefusal extends BadRequestException {}

/** An optional finite number of `metadata`, or a refusal naming the field. */
function optionalMetadataNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new SchedulePricingRefusal(`${field} must be a number`);
  }
  return value;
}

/** True when `metadata` holds no lines (absent, null or empty `items`): the schedule bills its `amount` (D10). */
function hasNoItems(fields: Record<string, unknown>): boolean {
  const items = fields.items;
  return items === undefined || items === null || (Array.isArray(items) && items.length === 0);
}

/** What a schedule stores as `metadata`: the validated lines and pricing, nothing else (null when there are none). */
function storedMetadata(pricing: SchedulePricing | null): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (!pricing) return Prisma.DbNull;
  return {
    items: pricing.items.map((it) => ({
      description: it.description,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      ...(it.productId ? { productId: it.productId } : {}),
    })),
    ...(pricing.taxRate !== null ? { taxRate: pricing.taxRate } : {}),
    ...(pricing.discountType !== null ? { discountType: pricing.discountType } : {}),
    ...(pricing.discountValue !== null ? { discountValue: pricing.discountValue } : {}),
  };
}

/**
 * V1-37d-LEGACY-CURRENCY-PAYMENTS (D-13: one currency per business, documents
 * default to it; TTD and USD supported). A schedule is a document generator, so
 * it is held to the rule CommerceService.documentCurrency applies to invoices
 * and quotes: a currency is postable on a business when it is the business
 * currency or a D-13 currency. `null` when it is not.
 */
function d13DocumentCurrency(currency: string | null | undefined, businessCurrency: string | null | undefined): string | null {
  const home = normalizeCurrency(businessCurrency) || 'TTD';
  const code = normalizeCurrency(currency) || home;
  return code === home || D13_CURRENCIES.includes(code) ? code : null;
}

/** Why `currency` is refused on a business that keeps `businessCurrency` (CommerceService's wording). */
function unsupportedCurrency(currency: string | null | undefined, businessCurrency: string | null | undefined): string {
  const home = normalizeCurrency(businessCurrency) || 'TTD';
  return `Unsupported currency ${normalizeCurrency(currency)}: use the business currency ${home} or one of ${D13_CURRENCIES.join(', ')}`;
}

/**
 * The schedule as an event hands it to listeners. A contact of another
 * business is never handed on: listeners write that contact's timeline and
 * notify the customer from it (V1-12 review ST-12-3).
 */
function scheduleForEvent<T extends { businessId: string; contact?: { businessId: string } | null }>(schedule: T) {
  return schedule.contact && schedule.contact.businessId === schedule.businessId
    ? schedule
    : { ...schedule, contactId: null, contact: null };
}

@Injectable()
export class RecurringInvoiceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RecurringInvoiceService.name);
  private intervalRef: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(forwardRef(() => InvoiceWorkflowService))
    private readonly invoiceWorkflow: InvoiceWorkflowService,
  ) {}

  onModuleInit() {
    if (schedulersDisabled()) {
      this.logger.log('Scheduler disabled (DISABLE_SCHEDULERS, KF_DISABLE_SCHEDULERS or NODE_ENV=test)');
      return;
    }
    this.intervalRef = setInterval(() => {
      this.processRecurringInvoices().catch((err) => {
        this.logger.error('Error processing recurring invoices', err);
      });
    }, 60 * 60 * 1000);
    this.logger.log('Recurring invoice scheduler started (hourly interval)');
  }

  onModuleDestroy() {
    if (this.intervalRef) {
      clearInterval(this.intervalRef);
      this.intervalRef = null;
    }
  }

  async createRecurringInvoice(input: {
    businessId: string;
    contactId: string;
    name: string;
    description?: string | null;
    frequency: string;
    amount: number;
    currency?: string;
    startDate: Date | string;
    endDate?: Date | string | null;
    nextRunDate: Date | string;
    /** RECURRING-SCHEDULE-CONTRACT: RecurringScheduleMetadataDto over HTTP; validated by validateScheduleMetadata. */
    metadata?: object | null;
    /**
     * W3-D46-CREATE-AND-RECURRING (owner ruling D-64; FOLLOW3-D6 review
     * SEC-D6-2): the member the HTTP route acts for. The contact must be one
     * they may open (memberContactClause); a hidden one answers the 404 of an
     * unknown id and nothing is written. None (no member): the tenant's check.
     */
    actorUserId?: string;
  }) {
    const memberClause = await this.memberContactClause(input.businessId, input.actorUserId);
    const contactId = await this.assertContactInBusiness(input.contactId, input.businessId, memberClause);
    // V1-37d (D-13): the business currency unless one is named (it was the
    // literal 'TTD'); a named one is upper-cased and held to D-13.
    const currency = await this.scheduleCurrency(input.businessId, input.currency);
    // P108 (D-166): validate metadata.items quantities, in-tenant products, and stock-tracked whole units;
    // RECURRING-SCHEDULE-CONTRACT (FU-L-079): and metadata's tax and discount, by the invoice rules.
    const pricing = await this.validateScheduleMetadata(input.businessId, input.metadata, { write: true });
    const recurringInvoice = await this.prisma.client.recurringInvoice.create({
      data: {
        businessId: input.businessId,
        contactId,
        name: input.name,
        description: input.description ?? null,
        frequency: input.frequency,
        // RECURRING-SCHEDULE-CONTRACT (D-13): the amount a schedule without items bills is stored in cents. With
        // items it is the total they bill (review A1): the figure the list shows cannot drift from the bill.
        amount: pricing ? pricing.amounts.total : roundMoney(input.amount),
        currency,
        startDate: new Date(input.startDate),
        endDate: input.endDate ? new Date(input.endDate) : null,
        nextRunDate: new Date(input.nextRunDate),
        status: 'ACTIVE',
        metadata: storedMetadata(pricing),
      },
      include: { contact: true },
    });
    const serialized = { ...recurringInvoice, amount: Number(recurringInvoice.amount) };
    this.events.emit('recurring_invoice.created', {
      recurringInvoice: serialized,
      businessId: input.businessId,
    });
    return serialized;
  }

  /**
   * P108 (V1-64 / DECIMALS-SERVER, D-166): validate `metadata.items` if present
   * and non-empty. Enforces valid quantities (<= 2 decimals), non-negative
   * finite unitPrice, in-tenant productId (404), and whole units for
   * stock-tracked products via the canonical `isStockTracked` + `ownStockRows`.
   *
   * RECURRING-SCHEDULE-CONTRACT (FU-L-079): and `metadata.taxRate`,
   * `discountType` and `discountValue`, by the invoice rules
   * (CommerceService.validateTaxAndDiscount and assertInvoiceAmounts, private
   * there; restated here with the same messages), priced by
   * computeDocumentAmounts in the invoice order (tax on the subtotal before the
   * discount, D-164 unchanged). The run applies the result: it billed every
   * schedule with tax 0 and no discount, whatever its metadata said. Tax or a
   * discount with no items is refused on a write (`write: true`): without
   * items the schedule bills its `amount` as given (D10), so it would be
   * silently dropped. The run reads a stored row as before: no items, or a
   * metadata that is not an object (RecurringScheduleMetadataDto refuses one
   * over HTTP), bills `amount`.
   *
   * Returns null when the schedule has no items (it bills `amount`).
   */
  private async validateScheduleMetadata(
    businessId: string,
    metadata: unknown,
    options: { write: boolean; client?: Prisma.TransactionClient },
  ): Promise<SchedulePricing | null> {
    const client = options.client ?? (this.prisma.client as unknown as Prisma.TransactionClient);
    if (metadata === undefined || metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) {
      return null;
    }
    const fields = metadata as Record<string, unknown>;
    // Review A1: the run reads a stored row with no lines as main did, whatever its tax or discount holds: it bills
    // `amount`. Those fields are checked only on a write, or when there are lines they price.
    if (!options.write && hasNoItems(fields)) return null;
    const taxRate = optionalMetadataNumber(fields.taxRate, 'metadata.taxRate');
    const discountValue = optionalMetadataNumber(fields.discountValue, 'metadata.discountValue');
    const rawDiscountType = fields.discountType ?? null;
    if (rawDiscountType !== null && rawDiscountType !== 'PERCENT' && rawDiscountType !== 'FIXED') {
      throw new SchedulePricingRefusal('metadata.discountType must be one of the following values: PERCENT, FIXED');
    }
    const discountType: 'PERCENT' | 'FIXED' | null = rawDiscountType;
    // CommerceService.validateTaxAndDiscount's rule and wording (R0-D3).
    if (taxRate !== null && (taxRate < 0 || taxRate > 100)) {
      throw new SchedulePricingRefusal('Tax rate must be between 0 and 100');
    }
    if (discountValue !== null) {
      if (discountValue < 0) throw new SchedulePricingRefusal('Discount value must be non-negative');
      if (discountType === 'PERCENT' && discountValue > 100) {
        throw new SchedulePricingRefusal('Percentage discount cannot exceed 100%');
      }
    }

    const items = fields.items;
    if (hasNoItems(fields)) {
      if (taxRate || discountValue) throw new BadRequestException(PRICING_WITHOUT_ITEMS);
      return null;
    }
    if (!Array.isArray(items)) {
      throw new BadRequestException('metadata.items must be an array');
    }

    const normalized: ScheduleLine[] = [];
    for (let i = 0; i < items.length; i++) {
      const raw = items[i] as Record<string, unknown> | null | undefined;
      if (!raw || typeof raw !== 'object') {
        throw new BadRequestException(`metadata.items.${i} must be an object`);
      }
      if (typeof raw.description !== 'string' || raw.description.trim().length === 0) {
        throw new BadRequestException(`metadata.items.${i}.description should not be empty`);
      }
      const quantity = assertValidLineQuantity(raw.quantity, `metadata.items.${i}.quantity`);
      if (typeof raw.unitPrice !== 'number' || !Number.isFinite(raw.unitPrice) || raw.unitPrice < 0 || raw.unitPrice > MAX_DOCUMENT_AMOUNT) {
        throw new BadRequestException(`metadata.items.${i}.unitPrice must be a non-negative number`);
      }
      const productId = typeof raw.productId === 'string' && raw.productId.length > 0 ? raw.productId : null;
      normalized.push({ description: raw.description, quantity, unitPrice: raw.unitPrice, productId });
    }

    const productIds = [...new Set(normalized.map((it) => it.productId).filter((id): id is string => id !== null))];
    if (productIds.length > 0) {
      const products = await client.product.findMany({
        where: { id: { in: productIds }, businessId },
        select: {
          id: true,
          inventoryMode: true,
          _count: { select: { inventoryStocks: { where: ownStockRows(businessId) } } },
        },
      });
      if (products.length !== productIds.length) {
        throw new NotFoundException('Product not found');
      }
      const trackedIds = new Set(
        products
          .filter((p) => isStockTracked(p.inventoryMode, p._count.inventoryStocks > 0))
          .map((p) => p.id),
      );
      for (const item of normalized) {
        if (item.productId && trackedIds.has(item.productId) && !Number.isInteger(item.quantity)) {
          throw new BadRequestException(STOCK_TRACKED_WHOLE_UNITS_MESSAGE);
        }
      }
    }

    // R1-SEC-02: bound the computed subtotal/total against the numeric(18,4)
    // ledger limit (MAX_DOCUMENT_AMOUNT), and a FIXED discount by the
    // subtotal, matching CommerceService.assertInvoiceAmounts.
    const amounts = computeDocumentAmounts({
      lines: normalized.map((it) => lineAmount(it.quantity, it.unitPrice)),
      taxRate,
      discountType,
      discountValue,
    });
    for (const amount of [amounts.subtotal, amounts.total]) {
      if (!Number.isFinite(amount) || amount > MAX_DOCUMENT_AMOUNT) {
        throw new BadRequestException(`Invoice amount cannot exceed ${MAX_DOCUMENT_AMOUNT}`);
      }
    }
    if (discountType === 'FIXED' && discountValue !== null && discountValue > amounts.subtotal) {
      throw new SchedulePricingRefusal('Fixed discount cannot exceed the subtotal');
    }

    return { items: normalized, taxRate, discountType, discountValue, amounts };
  }

  /**
   * Resolve a contact id inside the caller's tenant before a schedule binds it.
   * A schedule is the third way a contact reaches an Invoice (after invoice
   * create and quote convert), and the row is returned with
   * `include: { contact: true }`, so a foreign id would both bind another
   * tenant's contact to every invoice the schedule issues and disclose its row.
   * Same rule and answers as CommerceService.assertContactInBusiness (private
   * there): a foreign, soft-deleted or unknown id is the same 404 and nothing
   * is written. V1-12 review ST-12-3 (ST-27-1).
   *
   * W3-D46-CREATE-AND-RECURRING (D-64): `memberClause` (memberContactClause)
   * narrows the lookup to the contacts the acting member may open, as
   * CommerceService.assertContactInBusiness does for the invoice and quote
   * binds; a hidden contact then answers exactly the 404 of an unknown one.
   */
  private async assertContactInBusiness(
    contactId: unknown,
    businessId: string,
    memberClause?: Prisma.ContactWhereInput,
  ): Promise<string> {
    if (typeof contactId !== 'string' || contactId.length === 0) {
      throw new BadRequestException('contactId must be a non-empty string');
    }
    const where: Prisma.ContactWhereInput = { id: contactId, businessId };
    if (memberClause) where.AND = [memberClause];
    const contact = await this.prisma.client.contact.findFirst({
      where,
      select: { id: true },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    return contactId;
  }

  /**
   * W3-D46-CREATE-AND-RECURRING (owner ruling D-64; FOLLOW3-D6 review
   * SEC-D6-2): the contacts the acting member may open, by the rule GET
   * contacts/:id applies (resolveCrmAccess + visibilityClause), the rule
   * CommerceService.memberContactClause applies to the invoice and quote
   * binds (private there; restated here). Undefined when there is no member
   * actor (a system actor included) or the member sees every contact (OWNER,
   * SUPER_ADMIN). resolveCrmAccess refuses a non-member 403 first.
   */
  private async memberContactClause(businessId: string, actorUserId?: string): Promise<Prisma.ContactWhereInput | undefined> {
    if (!actorUserId || isSystemActor(actorUserId)) return undefined;
    const access = await resolveCrmAccess(this.prisma, businessId, actorUserId);
    return (visibilityClause(access, actorUserId) as Prisma.ContactWhereInput | null) ?? undefined;
  }

  /**
   * V1-37d (D-13): the currency a schedule is written in. None named: the
   * business currency; named: upper-cased, and it must be the business
   * currency or a D-13 currency, else 400 before anything is written. The
   * invoices it generates carry it, so a JMD schedule on a TTD business would
   * write new JMD documents.
   */
  private async scheduleCurrency(businessId: string, requested?: string | null): Promise<string> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { currency: true },
    });
    const currency = d13DocumentCurrency(requested, business?.currency);
    if (!currency) throw new BadRequestException(unsupportedCurrency(requested, business?.currency));
    return currency;
  }

  async updateRecurringInvoice(input: {
    id: string;
    businessId: string;
    name?: string;
    description?: string | null;
    frequency?: string;
    amount?: number;
    currency?: string;
    startDate?: Date | string;
    endDate?: Date | string | null;
    nextRunDate?: Date | string;
    status?: string;
    /** RECURRING-SCHEDULE-CONTRACT: RecurringScheduleMetadataDto over HTTP; validated by validateScheduleMetadata. */
    metadata?: object | null;
  }) {
    const existing = await this.prisma.client.recurringInvoice.findFirst({
      where: { id: input.id, businessId: input.businessId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Recurring invoice not found');

    const data: any = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.frequency !== undefined) data.frequency = input.frequency;
    if (input.amount !== undefined) data.amount = roundMoney(input.amount);
    // V1-37d (D-13): a named currency is held to the create rule, before any write.
    if (input.currency !== undefined) data.currency = await this.scheduleCurrency(input.businessId, input.currency);
    if (input.startDate !== undefined) data.startDate = new Date(input.startDate);
    if (input.endDate !== undefined) data.endDate = input.endDate ? new Date(input.endDate) : null;
    if (input.nextRunDate !== undefined) data.nextRunDate = new Date(input.nextRunDate);
    if (input.status !== undefined) data.status = input.status;
    if (input.metadata !== undefined) {
      const pricing = await this.validateScheduleMetadata(input.businessId, input.metadata, { write: true });
      data.metadata = storedMetadata(pricing);
      // Review A1: a schedule with items stores the total they bill as its amount.
      if (pricing) data.amount = pricing.amounts.total;
    } else if (input.amount !== undefined) {
      // Review A1: an amount sent alone does not override what the stored items bill. A stored row the rules refuse
      // keeps the amount as sent (the run pauses it with the reason).
      const stored = await this.validateScheduleMetadata(input.businessId, existing.metadata, { write: false }).catch(
        (err: unknown) => {
          if (err instanceof BadRequestException || err instanceof NotFoundException) return null;
          throw err;
        },
      );
      if (stored) data.amount = stored.amounts.total;
    }

    const recurringInvoice = await this.prisma.client.recurringInvoice.update({
      where: { id: input.id },
      data,
      include: { contact: true },
    });
    const serialized = { ...recurringInvoice, amount: Number(recurringInvoice.amount) };
    this.events.emit('recurring_invoice.updated', {
      recurringInvoice: serialized,
      businessId: input.businessId,
    });
    return serialized;
  }

  async pauseRecurringInvoice(businessId: string, id: string) {
    const existing = await this.prisma.client.recurringInvoice.findFirst({
      where: { id, businessId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Recurring invoice not found');
    if (existing.status !== 'ACTIVE') {
      throw new Error('Only active recurring invoices can be paused');
    }
    const raw = await this.prisma.client.recurringInvoice.update({
      where: { id },
      data: { status: 'PAUSED' },
      include: { contact: true },
    });
    const recurringInvoice = { ...raw, amount: Number(raw.amount) };
    this.events.emit('recurring_invoice.paused', { recurringInvoice, businessId });
    return recurringInvoice;
  }

  async resumeRecurringInvoice(businessId: string, id: string) {
    const existing = await this.prisma.client.recurringInvoice.findFirst({
      where: { id, businessId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Recurring invoice not found');
    if (existing.status !== 'PAUSED') {
      throw new Error('Only paused recurring invoices can be resumed');
    }
    const raw = await this.prisma.client.recurringInvoice.update({
      where: { id },
      data: { status: 'ACTIVE' },
      include: { contact: true },
    });
    const recurringInvoice = { ...raw, amount: Number(raw.amount) };
    this.events.emit('recurring_invoice.resumed', { recurringInvoice, businessId });
    return recurringInvoice;
  }

  async cancelRecurringInvoice(businessId: string, id: string) {
    const existing = await this.prisma.client.recurringInvoice.findFirst({
      where: { id, businessId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Recurring invoice not found');
    const raw = await this.prisma.client.recurringInvoice.update({
      where: { id },
      data: { status: 'CANCELLED' },
      include: { contact: true },
    });
    const recurringInvoice = { ...raw, amount: Number(raw.amount) };
    this.events.emit('recurring_invoice.cancelled', { recurringInvoice, businessId });
    return recurringInvoice;
  }

  /**
   * Invoices this schedule has actually produced.
   *
   * The recurring panel has offered a "history" view since it was written and
   * called an endpoint that did not exist, so the drawer opened empty every
   * time. `getRecurringInvoice` already reads the same relation but caps at 10
   * and is only used for the detail view; history needs the full run.
   *
   * Ownership is checked on the SCHEDULE before the invoices are read. Filtering
   * the invoices by businessId alone would return an empty list for someone
   * else's schedule id rather than saying it is not theirs, which reads to the
   * caller as "this schedule has never run".
   */
  async listGenerationHistory(businessId: string, id: string) {
    const schedule = await this.prisma.client.recurringInvoice.findFirst({
      where: { id, businessId, deletedAt: null },
      select: { id: true },
    });
    if (!schedule) throw new NotFoundException('Recurring invoice not found');

    const invoices = await this.prisma.client.invoice.findMany({
      where: { businessId, recurringInvoiceId: id },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        total: true,
        currency: true,
        issueDate: true,
        dueDate: true,
        paidAt: true,
        createdAt: true,
      },
    });
    return invoices;
  }

  async listRecurringInvoices(businessId: string) {
    const rows = await this.prisma.client.recurringInvoice.findMany({
      where: { businessId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { contact: true },
    });
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  }

  async getRecurringInvoice(businessId: string, id: string) {
    const row = await this.prisma.client.recurringInvoice.findFirst({
      where: { id, businessId, deletedAt: null },
      include: { contact: true, generatedInvoices: { orderBy: { createdAt: 'desc' }, take: 10 } },
    });
    return row ? { ...row, amount: Number(row.amount) } : null;
  }

  /**
   * Bill every due schedule once for its current period.
   *
   * V1-12 (#174 REL-03 / PRS-M15): the overlap flag is released in `finally`.
   * It used to be reset only on the last line, so one rejected scan (a
   * transient DB error) left it set and every later run of this process
   * returned [] without reading a schedule.
   */
  async processRecurringInvoices() {
    if (this.running) return [];
    this.running = true;
    try {
      return await this.runDueSchedules();
    } finally {
      this.running = false;
    }
  }

  private async runDueSchedules() {
    const now = new Date();
    const dueInvoices = await this.prisma.client.recurringInvoice.findMany({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        nextRunDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gte: now } }],
      },
      include: { contact: true },
    });

    this.logger.log(`Processing ${dueInvoices.length} recurring invoices`);
    const results: Array<{ recurringId: string; invoiceId: string; invoiceNumber: string }> = [];

    for (const recurring of dueInvoices) {
      try {
        // Skip custom frequency — user must update nextRunDate manually
        if (recurring.frequency === 'CUSTOM') {
          this.logger.warn(`Skipping CUSTOM frequency recurring invoice ${recurring.id}`);
          continue;
        }

        // V1-12 review ST-12-3: a schedule bound to another business's contact
        // (a row written before create checked the tenant) is never billed,
        // and that contact is never handed to a listener: the `due` trigger
        // sends the customer the invoice. Recorded as a failure on the schedule.
        if (recurring.contact.businessId !== recurring.businessId) {
          throw new Error(CONTACT_OUTSIDE_BUSINESS);
        }

        // V1-37d review (ST-V37D-2 / CR-V37D-2): a schedule stored before D-13
        // in a currency its business may not write is refused here, before
        // `due` is emitted (as ST-12-3 checks the contact above): `due` reaches
        // automation (the KEY flow bridge, the 'Recurring Invoice Due -> Send
        // Invoice' trigger). It is paused with the reason, so the next runs
        // neither bill it nor report it again; its period stays due, and
        // editing its currency (held to D-13) then resuming it bills that period.
        const refusal = await this.d13Refusal(recurring);
        if (refusal) {
          await this.pauseRefusedSchedule(recurring, refusal, now);
          continue;
        }
        // RECURRING-SCHEDULE-CONTRACT review A3: a stored schedule whose lines carry a tax or discount the invoice
        // rules refuse is paused with the reason, the same way, compared on the metadata the scan read; editing
        // its metadata and resuming it bills the period that was due.
        const pricing = await this.pricingRefusal(recurring);
        if (pricing) {
          await this.pauseRefusedSchedule(recurring, pricing, now, {
            metadata: { equals: recurring.metadata as Prisma.InputJsonValue },
          });
          continue;
        }

        this.events.emit('recurring_invoice.due', {
          recurringInvoice: recurring,
          businessId: recurring.businessId,
          nextRunDate: recurring.nextRunDate,
        });

        const nextRunDate = this.calculateNextRunDate(recurring.nextRunDate, recurring.frequency);

        // V1-12 (#174 REL-04 / PRS-M16): one transaction for the period. The
        // schedule advance, the invoice create and the SENT transition (with
        // its ACCRUAL posting) commit together or not at all, so a failure
        // anywhere leaves the period due and nothing billed, and the retry
        // bills it once. They used to run separately with the advance last:
        // a failure after SENT left a posted invoice behind a schedule still
        // due, and the next run billed the customer again.
        //
        // The advance runs first and is a compare-and-set on the nextRunDate
        // this run read: a second runner (another instance) that read the
        // same period waits on the row lock, then matches no row and skips.
        // Invoice events are buffered and emitted only after the commit.
        //
        // V1-12 review (ST-12-1 / ST-12-2): the claim re-applies the scan's
        // whole due predicate (status, deletedAt, endDate) and binds the
        // frequency the advance was computed from, so a schedule paused,
        // cancelled, deleted, ended or re-scheduled after the scan matches no
        // row and is not billed this run. The invoice is built from the row
        // read back after the claim (whose lock is held until commit), not
        // from the scan snapshot: an amount changed after the scan bills at
        // the amount the schedule holds. The contact's tenant is checked again
        // on that row.
        //
        // V1-43 (D-15): the invoice takes the business's next number inside
        // this transaction; a number collision rolls the whole period back
        // (claim, invoice, posting) and reruns it, so it is billed once. The
        // buffer is emptied by each attempt.
        const pendingEvents: Array<{ name: string; payload: unknown }> = [];
        const billed = await retryDocumentNumber('invoice', () => this.prisma.client.$transaction(async (tx) => {
          pendingEvents.length = 0;
          const claimed = await tx.recurringInvoice.updateMany({
            where: {
              id: recurring.id,
              nextRunDate: recurring.nextRunDate,
              frequency: recurring.frequency,
              status: 'ACTIVE',
              deletedAt: null,
              OR: [{ endDate: null }, { endDate: { gte: now } }],
            },
            data: {
              lastGeneratedAt: now,
              nextRunDate,
              generatedCount: { increment: 1 },
              failureCount: 0,
              lastError: null,
              lastFailureAt: null,
            },
          });
          if (claimed.count === 0) return null;

          const schedule = await tx.recurringInvoice.findUnique({
            where: { id: recurring.id },
            include: { contact: true },
          });
          if (!schedule || schedule.contact.businessId !== schedule.businessId) {
            throw new Error(CONTACT_OUTSIDE_BUSINESS);
          }
          // V1-37d (D-13): a schedule stored before D-13 in a currency its
          // business may not write (JMD on a TTD business) generates no new
          // document in it. Refused before `due` above (and paused); checked
          // again on the claimed row, under its lock, in case the business
          // currency changed since the scan. The claim rolls back with this
          // throw, the period stays due and the failure is recorded on the
          // schedule. On CASH no posting would have refused the invoice.
          const business = await tx.business.findUnique({
            where: { id: schedule.businessId },
            select: { currency: true },
          });
          const currency = d13DocumentCurrency(schedule.currency, business?.currency);
          if (!currency) {
            throw new Error(`${unsupportedCurrency(schedule.currency, business?.currency)}; not billed`);
          }

          // P108 (V1-64 / DECIMALS-SERVER, D-166): when schedule.metadata.items
          // is non-empty, validate each line under tx (including canonical
          // stock-tracked whole-unit refusal) and preserve fractional quantities,
          // unitPrices, productIds, and exact cent totals; otherwise keep the
          // existing 1-line fallback.
          // RECURRING-SCHEDULE-CONTRACT (FU-L-079): the invoice carries the
          // schedule's tax rate and discount, priced by the invoice rule (it
          // was always taxRate 0, no discount). Without items, `amount` is
          // billed as given (D10), with no tax or discount.
          const pricing = await this.validateScheduleMetadata(schedule.businessId, schedule.metadata, {
            write: false,
            client: tx as unknown as Prisma.TransactionClient,
          });
          const computed = pricing ? pricing.amounts : null;
          const scheduleAmount = Number(schedule.amount);
          const subtotal = computed ? computed.subtotal : scheduleAmount;
          const total = computed ? computed.total : scheduleAmount;
          const invoiceItemsCreate = pricing && computed
            ? pricing.items.map((it, idx) => ({
                description: it.description,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                total: computed.lineTotals[idx],
                productId: it.productId,
              }))
            : [
                {
                  description: schedule.description || schedule.name,
                  quantity: 1,
                  unitPrice: scheduleAmount,
                  total: scheduleAmount,
                },
              ];

          const invoice = await tx.invoice.create({
            data: {
              businessId: schedule.businessId,
              contactId: schedule.contactId,
              invoiceNumber: await allocateDocumentNumber(tx, schedule.businessId, 'invoice'),
              status: 'DRAFT',
              issueDate: new Date(),
              subtotal,
              taxRate: pricing?.taxRate ?? 0,
              taxAmount: computed ? computed.taxAmount : 0,
              discountType: pricing?.discountType ?? null,
              discountValue: pricing?.discountValue ?? null,
              discountAmount: computed ? computed.discountAmount : 0,
              total,
              currency,
              notes: schedule.description,
              recurringInvoiceId: schedule.id,
              items: {
                create: invoiceItemsCreate,
              },
            },
          });

          const sent = await this.invoiceWorkflow.transition(invoice.id, 'SENT', {
            sentAt: new Date(),
            tx: tx as unknown as Prisma.TransactionClient,
            eventBuffer: pendingEvents,
          });
          return { schedule, invoice: sent };
        }));

        if (!billed) {
          this.logger.log(
            `Recurring invoice ${recurring.id}: no longer due when claimed (billed by another run, or paused, cancelled, deleted, ended or re-scheduled since the scan); skipped`,
          );
          continue;
        }
        const { schedule, invoice: sentInvoice } = billed;

        for (const event of pendingEvents) this.events.emit(event.name, event.payload);
        this.events.emit('recurring_invoice.generated', {
          recurringInvoice: { ...schedule, amount: Number(schedule.amount) },
          invoice: sentInvoice,
          businessId: schedule.businessId,
        });
        this.events.emit('invoice.created', {
          invoice: sentInvoice,
          businessId: recurring.businessId,
        });

        this.logger.log(
          `Generated invoice ${sentInvoice.invoiceNumber} from recurring "${recurring.name}"`,
        );
        results.push({
          recurringId: recurring.id,
          invoiceId: sentInvoice.id,
          invoiceNumber: sentInvoice.invoiceNumber,
        });
      } catch (error: any) {
        this.logger.error(
          `Failed to process recurring invoice ${recurring.id}: ${error?.message}`,
          error?.stack,
        );
        try {
          await this.prisma.client.recurringInvoice.update({
            where: { id: recurring.id },
            data: {
              failureCount: { increment: 1 },
              lastFailureAt: now,
              lastError: String(error?.message ?? error).slice(0, 500),
            },
          });
        } catch (writeErr) {
          this.logger.error(
            `Failed to record failure for recurring ${recurring.id}`,
            writeErr as Error,
          );
        }
        this.events.emit('recurring_invoice.failed', {
          recurringInvoice: scheduleForEvent(recurring),
          businessId: recurring.businessId,
          error: String(error?.message ?? error),
        });
      }
    }

    return results;
  }

  /**
   * V1-37d review (ST-V37D-2): why the scanned schedule may not bill in its
   * currency (D-13), or null when it may. The business is read only for a
   * currency outside D-13: no currency, TTD and USD are always billable.
   */
  /**
   * RECURRING-SCHEDULE-CONTRACT review A3: why the scanned schedule's tax or discount may not price its lines
   * (SchedulePricingRefusal), or null. Any other refusal (a line, a product, whole units) is left to the run, which
   * records it as a failure as before (P108).
   */
  private async pricingRefusal(schedule: { businessId: string; metadata: Prisma.JsonValue | null }): Promise<string | null> {
    if (!schedule.metadata || typeof schedule.metadata !== 'object' || Array.isArray(schedule.metadata)) return null;
    try {
      await this.validateScheduleMetadata(schedule.businessId, schedule.metadata, { write: false });
      return null;
    } catch (err: unknown) {
      return err instanceof SchedulePricingRefusal ? `${err.message}; not billed` : null;
    }
  }

  private async d13Refusal(schedule: { businessId: string; currency: string | null }): Promise<string | null> {
    const code = normalizeCurrency(schedule.currency);
    if (!code || D13_CURRENCIES.includes(code)) return null;
    const business = await this.prisma.client.business.findUnique({
      where: { id: schedule.businessId },
      select: { currency: true },
    });
    if (d13DocumentCurrency(schedule.currency, business?.currency)) return null;
    return `${unsupportedCurrency(schedule.currency, business?.currency)}; not billed`;
  }

  /**
   * V1-37d review (ST-V37D-2): pause a schedule D-13 refuses, record why, and
   * report it once. A compare-and-set on the row the scan read (still ACTIVE,
   * still in that currency): a schedule edited or paused since is left alone.
   * nextRunDate is kept, so resuming it after its currency is edited bills the
   * period that was due.
   */
  private async pauseRefusedSchedule(
    recurring: { id: string; businessId: string; currency: string; contact?: { businessId: string } | null },
    reason: string,
    now: Date,
    alsoMatch: Prisma.RecurringInvoiceWhereInput = {},
  ): Promise<void> {
    this.logger.warn(`Recurring invoice ${recurring.id} paused: ${reason}`);
    const paused = await this.prisma.client.recurringInvoice.updateMany({
      where: { id: recurring.id, status: 'ACTIVE', deletedAt: null, currency: recurring.currency, ...alsoMatch },
      data: {
        status: 'PAUSED',
        failureCount: { increment: 1 },
        lastFailureAt: now,
        lastError: reason.slice(0, 500),
      },
    });
    if (paused.count === 0) return;
    this.events.emit('recurring_invoice.failed', {
      recurringInvoice: scheduleForEvent(recurring),
      businessId: recurring.businessId,
      error: reason,
    });
  }

  private calculateNextRunDate(currentDate: Date, frequency: string): Date {
    const next = new Date(currentDate);
    switch (frequency) {
      case 'WEEKLY':
        next.setDate(next.getDate() + 7);
        break;
      case 'BIWEEKLY':
        next.setDate(next.getDate() + 14);
        break;
      case 'MONTHLY':
        next.setMonth(next.getMonth() + 1);
        break;
      case 'QUARTERLY':
        next.setMonth(next.getMonth() + 3);
        break;
      case 'ANNUALLY':
      case 'YEARLY':
        next.setFullYear(next.getFullYear() + 1);
        break;
      default:
        next.setMonth(next.getMonth() + 1);
    }
    return next;
  }
}
