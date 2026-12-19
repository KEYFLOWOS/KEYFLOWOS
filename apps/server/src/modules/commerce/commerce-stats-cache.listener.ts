import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CommerceStatsService, extractBusinessIdFromEvent } from './commerce-stats.service';

/**
 * FU-COMMERCE-STATS-CACHE-WRITERS (RND-SALES-KPI-STRIP-TRUTH section 8):
 * Pure in-memory cache-invalidation listener (zero DB/Prisma access, satisfies
 * EG-024 off-HTTP tenant context invariant cleanly) that clears the 60s
 * CommerceStatsService cache for the affected businessId whenever any invoice,
 * payment, credit-note, store-order, booking-invoice, quote, or product writer
 * emits a post-commit domain event — even outside CommerceService.
 */
@Injectable()
export class CommerceStatsCacheListener {
  constructor(
    @Inject(CommerceStatsService) private readonly stats: CommerceStatsService,
  ) {}

  private invalidateFromEvent(payload: unknown): void {
    const businessId = extractBusinessIdFromEvent(payload);
    if (businessId) this.stats.invalidateCache(businessId);
  }

  @OnEvent('invoice.*')
  onInvoiceEvent(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }

  @OnEvent('payment.*')
  onPaymentEvent(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }

  @OnEvent('credit_note.*')
  onCreditNoteEvent(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }

  @OnEvent('store_order.*')
  onStoreOrderEvent(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }

  @OnEvent('booking.invoice_created')
  onBookingInvoiceCreated(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }

  @OnEvent('quote.*')
  onQuoteEvent(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }

  @OnEvent('product.*')
  onProductEvent(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }

  @OnEvent('catalog.product.*')
  onCatalogProductEvent(payload: unknown): void {
    this.invalidateFromEvent(payload);
  }
}
