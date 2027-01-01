import { BadRequestException, NotFoundException, Inject, Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Booking, BookingStatus, Prisma } from '@prisma/client';
import { BookingConfirmedPayload, BookingCreatedPayload, BookingRescheduledPayload } from '../../core/event-bus/events.types';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CrmService } from '../crm/crm.service';
import { contactWhereWithId } from '../crm/crm.helpers';
import { resolveCrmAccess, visibilityClause } from '../crm/crm-permissions.helper';
import { CommerceService } from '../commerce/commerce.service';
import { RevenueAttributionService } from '../commerce/revenue-attribution.service';
import { normalizeCurrency } from '../finance/posting.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { TransactionalEmailService } from '../notifications/transactional-email.service';
import { PublicEventsService } from '../public-events/public-events.service';
import { TimelineService } from '../timeline/timeline.service';
import { BookingWaitlistService } from './booking-waitlist.service';
import { DispatchSchemaService } from './dispatch-schema.service';
import { assertBookingReschedulable, assertBookingStatusTransition } from './booking-lifecycle-machine';
import { schedulersDisabled } from '../../core/config/env';
import { getTenantContext } from '../../core/tenant/tenant-context';
import { CancelInitiator } from './dto/update-booking-status.dto';
import { DEFAULT_BUSINESS_CLOSE_MIN, DEFAULT_BUSINESS_OPEN_MIN, PUBLIC_SLOT_INTERVAL_MINS, isOnSlotGrid, readBusinessDateWindows } from './business-hours.util';
import { type BusinessHoursMap, REMINDER_CHECK_INTERVAL_MS, type RebookableBooking, type BookingWithRelations, type PrismaTx, type SlotParams, MINUTES_PER_DAY, SLOT_LOCK_NAMESPACE, SLOT_CLAIM_TX_OPTIONS, SLOT_RELEASING_STATUSES, holdsSlot, type StatusWriteTarget, AWAITING_CONFIRMATION, type FinalInvoiceOutcome, type CompletionInvoicing, type DepositForfeit, wallClockFormat, wallClock, zonedInstant } from './delegates/bookings-service.helpers';
import { BookingsLifecycleInvoicingDelegate } from './delegates/bookings-lifecycle-invoicing.delegate';
import { BookingsPublicCheckoutDelegate } from './delegates/bookings-public-checkout.delegate';

export { INVOICE_NOT_CREATED, DEPOSIT_CURRENCY_MISMATCH, type FinalInvoiceOutcome, type CompletionInvoicing, type DepositForfeit } from './delegates/bookings-service.helpers';

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  public readonly logger = new Logger(BookingsService.name);

  private reminderInterval: ReturnType<typeof setInterval> | null = null;

  private emailWarnedBusinesses = new Set<string>();

  private warnedZones = new Set<string>();

  constructor(
    @Inject(PrismaService) public readonly prisma: PrismaService,
    @Inject(EventEmitter2) public readonly events: EventEmitter2,
    @Inject(CrmService) public readonly crm: CrmService,
    @Inject(CommerceService) public readonly commerce: CommerceService,
    @Inject(RevenueAttributionService) private readonly revenueAttribution: RevenueAttributionService,
    @Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService,
    @Inject(TransactionalEmailService) private readonly emailService: TransactionalEmailService,
    @Inject(PublicEventsService) private readonly publicEvents: PublicEventsService,
    @Inject(TimelineService) private readonly timeline: TimelineService,
    // PR196-WAITLIST-EXPIRY: the waitlist expiry this scheduler runs. Optional
    // only so suites that build BookingsService without it keep working;
    // BookingsModule provides it.
    @Optional() @Inject(BookingWaitlistService) private readonly waitlist?: BookingWaitlistService,
    // H1-E3-DISPATCH-SCHEMA (D-414 #4-#6): normalized dispatch & branch location profile service.
    // Optional only so unit suites constructing BookingsService without it keep working; BookingsModule provides it.
    @Optional() @Inject(DispatchSchemaService) private readonly dispatchSchema?: DispatchSchemaService,
  ) {}

  private _lifecycleInvoicingDelegate?: BookingsLifecycleInvoicingDelegate;
  private _publicCheckoutDelegate?: BookingsPublicCheckoutDelegate;

  getDispatchSchema(): DispatchSchemaService | undefined {
    return this.dispatchSchema;
  }

  onModuleInit() {
    if (schedulersDisabled()) {
      this.logger.log('Scheduler disabled (DISABLE_SCHEDULERS, KF_DISABLE_SCHEDULERS or NODE_ENV=test)');
      return;
    }
    this.reminderInterval = setInterval(() => {
      this.processBookingReminders().catch((e) =>
        this.logger.error(`Booking reminder check failed: ${(e as Error).message}`),
      );
      // PR196-WAITLIST-EXPIRY (D-86, F1-D3): offers past their 120-minute hold
      // expire on the same gated tick. Every replica may run it: each expiry
      // is a compare-and-set under the slot lock, so an offer expires once.
      Promise.resolve()
        .then(() => this.waitlist?.expireStaleOffers())
        .catch((e) => this.logger.error(`Waitlist offer expiry failed: ${(e as Error).message}`));
    }, REMINDER_CHECK_INTERVAL_MS);
    this.logger.log('Booking reminder and waitlist expiry scheduler started (5min interval)');
  }

  onModuleDestroy() {
    if (this.reminderInterval) clearInterval(this.reminderInterval);
  }

  private async processBookingReminders() {
    let businesses: Array<{
      id: string;
      bookingReminderMins: number | null;
      gmailEmail: string | null;
      gmailRefreshToken: string | null;
    }>;
    try {
      // READY-TO-SEND (D-82): customer messages leave only through the business's own Gmail;
      // scheduled booking email reminders run only for businesses with Gmail connected.
      businesses = await this.prisma.client.business.findMany({
        where: {
          bookingReminderMins: { gt: 0 },
          gmailEmail: { not: null },
          gmailRefreshToken: { not: null },
        },
        select: { id: true, bookingReminderMins: true, gmailEmail: true, gmailRefreshToken: true },
      });
    } catch (e) {
      this.logger.warn(`Booking reminder check skipped — DB unavailable: ${(e as Error).message}`);
      return;
    }

    if (businesses.length === 0) return;

    for (const biz of businesses) {
      if (!biz.gmailEmail?.trim() || !biz.gmailRefreshToken?.trim()) continue;
      const reminderMins = biz.bookingReminderMins ?? 60;
      const now = new Date();
      const windowStart = new Date(now.getTime() + (reminderMins - 5) * 60_000);
      const windowEnd = new Date(now.getTime() + (reminderMins + 5) * 60_000);

      let upcomingBookings: BookingWithRelations[];
      try {
        upcomingBookings = await this.prisma.client.booking.findMany({
          where: {
            businessId: biz.id,
            deletedAt: null,
            startTime: { gte: windowStart, lte: windowEnd },
            status: { in: ['CONFIRMED', 'PENDING'] },
            reminderSentAt: null,
          },
          include: {
            contact: true,
            service: true,
          },
        });
      } catch (e) {
        this.logger.warn(`Skipping reminders for business ${biz.id}: ${(e as Error).message}`);
        continue;
      }

      for (const booking of upcomingBookings) {
        if (!booking.contact?.email) continue;

        const endTime = new Date(
          new Date(booking.startTime).getTime() + (booking.service?.duration || 60) * 60_000,
        );

        let emailSent = false;
        try {
          await this.emailService.send({
            businessId: biz.id,
            type: 'booking_reminder',
            recipientEmail: booking.contact.email,
            recipientName: booking.contact.firstName || booking.contact.email,
            contactId: booking.contactId || undefined,
            templateData: {
              serviceName: booking.service?.name || 'Your appointment',
              startTime: booking.startTime.toISOString(),
              endTime: endTime.toISOString(),
              staffName: '',
              bookingId: booking.id,
              location: (booking as any).location ?? null,
              locationPlaceId: (booking as any).locationPlaceId ?? null,
              locationLatLng: (booking as any).locationLatLng ?? null,
            },
            dedupeKey: `booking-reminder-${booking.id}`,
          });
          emailSent = true;
          this.emailWarnedBusinesses.delete(biz.id);
        } catch (e) {
          const msg = (e as Error).message;
          if (!this.emailWarnedBusinesses.has(biz.id)) {
            this.emailWarnedBusinesses.add(biz.id);
            this.logger.warn(`Email transport unavailable for business ${biz.id}, suppressing further warnings until resolved: ${msg}`);
          }
        }

        if (emailSent) {
          try {
            await this.prisma.client.booking.update({
              where: { id: booking.id },
              data: { reminderSentAt: now },
            });
            this.logger.debug(`Sent booking reminder for booking ${booking.id}`);
          } catch (e) {
            this.logger.error(`Failed to mark reminder sent for booking ${booking.id}: ${(e as Error).message}`);
          }
        }
      }
    }
  }

  listBookings(businessId: string, orgUnitId?: string) {
    return this.prisma.client.booking.findMany({
      where: { businessId, deletedAt: null, ...(orgUnitId ? { orgUnitId } : {}) },
      orderBy: { startTime: 'desc' },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        service: { select: { id: true, name: true, duration: true, price: true, bufferMins: true, leadTimeMins: true } },
        staff: { select: { id: true, name: true } },
        invoice: { select: { id: true, invoiceNumber: true, status: true, total: true, currency: true } },
        orgUnit: { select: { id: true, name: true } },
      },
    });
  }

  raiseRebookObligation(businessId: string, booking: RebookableBooking): void {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.raiseRebookObligation(businessId, booking);
  }

  settleRebookObligation(businessId: string, contactId: string | null, bookingId: string): void {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.settleRebookObligation(businessId, contactId, bookingId);
  }

  async updateBookingStatus(businessId: string, bookingId: string, status: BookingStatus, cancelledBy: CancelInitiator = 'BUSINESS') {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.updateBookingStatus(businessId, bookingId, status, cancelledBy);
  }

  async forfeitPaidDeposit(businessId: string, booking: Pick<Booking, 'id' | 'contactId' | 'depositInvoiceId'>): Promise<DepositForfeit | null> {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.forfeitPaidDeposit(businessId, booking);
  }

  /**
   * The actor of a write made on a member's request: the authenticated user
   * TenantInterceptor bound for this business; with no request context, or
   * one for another business, SYSTEM (the crm-import convention).
   */
  public requestActor(businessId: string): { actorType: 'USER'; actorId: string } | { actorType: 'SYSTEM' } {
    const context = getTenantContext();
    const actorId = context?.businessId === businessId ? context.userId : undefined;
    return actorId ? { actorType: 'USER', actorId } : { actorType: 'SYSTEM' };
  }

  async createInvoiceFromBooking(businessId: string, bookingId: string) {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.createInvoiceFromBooking(businessId, bookingId);
  }

  async issueFinalInvoice(businessId: string, bookingId: string): Promise<FinalInvoiceOutcome> {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.issueFinalInvoice(businessId, bookingId);
  }

  async assertLinkedFinalKeepsDepositCurrency(tx: PrismaTx, businessId: string, deposit: { id: string; invoiceNumber: string | null; currency: string | null }, final: { id: string; invoiceNumber: string | null }): Promise<void> {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.assertLinkedFinalKeepsDepositCurrency(tx, businessId, deposit, final);
  }

  async updateBookingNotes(businessId: string, bookingId: string, notes: string) {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.updateBookingNotes(businessId, bookingId, notes);
  }

  async updateBookingLocation(businessId: string, bookingId: string, input: {
      location?: string | null;
      locationPlaceId?: string | null;
      locationLatLng?: { lat: number; lng: number } | null;
    }) {
    if (!this._lifecycleInvoicingDelegate) this._lifecycleInvoicingDelegate = new BookingsLifecycleInvoicingDelegate(this);
    return this._lifecycleInvoicingDelegate.updateBookingLocation(businessId, bookingId, input);
  }

  /**
   * The one overlap check, used by every path that puts a booking on a calendar.
   *
   * There were two copies of this and a third path with none. Both copies sat
   * inside `if (service.bufferMins > 0)`, and `bufferMins` is `Int?` with no
   * default, so for any service nobody had configured neither ran — reproduced
   * live: two public requests for the same slot, seconds apart, both 201.
   *
   * That is fixed, and this exists so the fix cannot rot back. Three entry
   * points create or move a booking:
   *
   *   publicCreateBooking   the customer-facing widget
   *   rescheduleBooking     moving an existing one
   *   createBooking         staff booking from inside the app
   *
   * The third had NO check of any kind — not overlap, not lead time, nothing.
   * Anyone with app access could double-book a slot the public widget would
   * have refused, which is the more embarrassing direction for it to fail.
   *
   * A zero buffer means "must not overlap". The buffer only widens the window.
   */
  /**
   * The times a customer can actually book.
   *
   * There was no such endpoint. The public booking widget asked people to
   * hand-type an ISO 8601 timestamp into a text box —
   * `<Input label="Start Time (ISO)" placeholder="2025-12-01T15:00:00Z" />` —
   * so the only way to discover a free time was to guess one and submit.
   *
   * That was survivable while the server accepted almost anything. It is not
   * survivable now that overlap is enforced on every path: a customer guesses,
   * gets "that time slot has already been booked", and has no way to find one
   * that is not. Closing the validation hole without this makes the widget
   * worse, not better, which is why it belongs in the same piece of work.
   *
   * THE RULES ARE NOT RE-IMPLEMENTED HERE. Every candidate is put through
   * `assertSlotFree` — the same guard publicCreateBooking, rescheduleBooking
   * and createBooking use. A picker that computes availability its own way is
   * how you get a slot shown as free and rejected on submit, which is the
   * defect class this codebase keeps producing: two sources of truth that
   * agree until they do not.
   *
   * Lead time, business hours and staff working hours are applied the same way
   * the validator applies them, on the same clock: Business.timezone (V1-16).
   */
  async getAvailableSlots(params: {
    businessId: string;
    serviceId: string;
    date: Date;
    staffId?: string;
    slotIntervalMins?: number;
  }): Promise<{ date: string; slots: string[] }> {
    const { businessId, serviceId, staffId } = params;
    const interval = params.slotIntervalMins ?? PUBLIC_SLOT_INTERVAL_MINS;

    const service = await this.prisma.client.service.findFirst({
      where: { id: serviceId, businessId, deletedAt: null, sourceProductId: null },
      select: { duration: true, bufferMins: true, leadTimeMins: true },
    });
    if (!service) throw new NotFoundException('Service not found');

    // V1-16: the route hands over the day asked for as a server-local midnight,
    // so its calendar date is read back on the server's clock; from there on,
    // the weekday, the hours and every slot are the business's own clock
    // (Business.timezone). The day was a server-local midnight moved with
    // setHours, which shifted the hours by the server's offset and, east of
    // UTC, reported the previous day.
    const year = params.date.getFullYear();
    const month = params.date.getMonth() + 1;
    const dayOfMonth = params.date.getDate();
    const date = `${year}-${String(month).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
    const weekday = new Date(Date.UTC(year, month - 1, dayOfMonth)).getUTCDay();
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { businessHours: true, timezone: true },
    });
    const zone = this.businessZone(business?.timezone);

    // Staff working hours win over business hours when the staff member has
    // any configured, exactly as the booking validator decides it.
    //
    // W10-BOOKING-BUFFER (CR-W9KAT-1): `bufferMins` is how much of the
    // service's buffer must also end by the window's close, as
    // assertWithinSchedule reads it for both create paths and rescheduleBooking
    // now does too: the whole buffer on the business's hours, none on a staff
    // member's own. The picker fitted the appointment alone, so it offered a
    // start whose buffer ran past closing that every write path then refused.
    let windows: Array<{ openMin: number; closeMin: number; gridAnchorMin: number; bufferMins: number }> = [];
    if (staffId) {
      const availability = await this.prisma.client.availability.findMany({
        where: { staffId, staff: { businessId, deletedAt: null } },
      });
      if (availability.length > 0) {
        windows = availability
          .filter((a) => a.dayOfWeek === weekday)
          .map((a) => {
            const [sh, sm] = a.startTime.split(':').map(Number);
            const [eh, em] = a.endTime.split(':').map(Number);
            const openMin = sh * 60 + sm;
            return { openMin, closeMin: eh * 60 + em, gridAnchorMin: openMin, bufferMins: 0 };
          });
        // Configured, but not for this day: the staff member does not work today.
        if (windows.length === 0) return { date, slots: [] };
      }
    }

    if (windows.length === 0) {
      const schedule = readBusinessDateWindows(business?.businessHours, weekday);
      if (schedule.status === 'closed') {
        return { date, slots: [] };
      }
      // A negative buffer counts as none, as assertSlotFree reads it (SEC-W10BB-1).
      const bufferMins = Math.max(0, service.bufferMins ?? 0);
      if (schedule.status === 'open') {
        windows = schedule.windows.map((w) => ({
          openMin: w.openMin,
          closeMin: w.closeMin,
          gridAnchorMin: w.gridAnchorMin,
          bufferMins,
        }));
      } else {
        windows = [
          ...schedule.windows.map((w) => ({
            openMin: w.openMin,
            closeMin: w.closeMin,
            gridAnchorMin: w.gridAnchorMin,
            bufferMins,
          })),
          {
            openMin: DEFAULT_BUSINESS_OPEN_MIN,
            closeMin: DEFAULT_BUSINESS_CLOSE_MIN,
            gridAnchorMin: DEFAULT_BUSINESS_OPEN_MIN,
            bufferMins,
          },
        ];
      }
    }

    const earliest = service.leadTimeMins && service.leadTimeMins > 0
      ? new Date(Date.now() + service.leadTimeMins * 60000)
      : new Date();

    const slots: string[] = [];
    const seen = new Set<string>();
    for (const w of windows) {
      // W10-BOOKING-BUFFER review repair (SEC-W10BB-1): the candidate starts are
      // this day's, 00:00 to 23:59, whatever the service row holds. With no
      // await before the DST check below, a negative duration (or, before the
      // buffer was floored at zero, a negative buffer) walked starts far past
      // midnight and blocked the event loop of the public slots route and KEY
      // get_availability; none of them is a time on this day, so none was offered.
      // P229 (D-311): align firstM to w.gridAnchorMin so overnight spillover
      // preserves offset shift grids across midnight (e.g. 18:15 -> 00:15, 00:45).
      const floorMin = Math.max(0, w.openMin);
      const offsetFromAnchor = (((w.gridAnchorMin - floorMin) % interval) + interval) % interval;
      const firstM = floorMin + offsetFromAnchor;
      for (
        let m = firstM;
        m < MINUTES_PER_DAY && m + service.duration + w.bufferMins <= w.closeMin;
        m += interval
      ) {
        const start = zonedInstant(year, month, dayOfMonth, m, zone);
        // A time the clocks skip that day (DST) is not a time anyone can book.
        if (wallClock(start, zone).minutes !== m) continue;
        const iso = start.toISOString();
        if (seen.has(iso)) continue;
        const end = new Date(start.getTime() + service.duration * 60000);
        if (start < earliest) continue;

        // The same guard the write paths use. Throws when taken; a throw here
        // means "not offerable", which is the whole question being asked.
        try {
          await this.assertSlotFree({
            businessId,
            serviceId,
            staffId,
            start,
            end,
            bufferMins: service.bufferMins,
          });
          seen.add(iso);
          slots.push(iso);
        } catch {
          // taken — omit it
        }
      }
    }

    slots.sort();
    return { date, slots };
  }

  /**
   * `db` is the claim's transaction when called from claimSlot (V1-16), so the
   * re-read sees every booking committed before the lock was granted.
   */
  private async assertSlotFree(params: SlotParams, db: Pick<PrismaTx, 'booking'> = this.prisma.client): Promise<void> {
    // W10-BOOKING-BUFFER review repair (SEC-W10BB-1): a buffer only widens the
    // window, so a negative one counts as none, here and on every path that
    // reads it (the picker, assertWithinSchedule, rescheduleBooking).
    // Service.bufferMins is unchecked on the deprecated PATCH
    // bookings/businesses/:id/services/:sid, KEY add_service and in the
    // database; read as stored, a negative buffer narrowed this check (an
    // overlapping booking was accepted), moved closing time later and ran the
    // picker's loop far past the end of the day.
    const bufferMins = Math.max(0, params.bufferMins ?? 0);
    const bufferMs = bufferMins * 60000;

    const excludedIds = [
      ...(params.excludeBookingId ? [params.excludeBookingId] : []),
      ...(params.excludeBookingIds ?? []),
    ];

    const clash = await db.booking.findFirst({
      where: {
        businessId: params.businessId,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        deletedAt: null,
        startTime: { lt: new Date(params.end.getTime() + bufferMs) },
        endTime: { gt: new Date(params.start.getTime() - bufferMs) },
        ...(excludedIds.length === 1
          ? { id: { not: excludedIds[0] } }
          : excludedIds.length > 1
            ? { id: { notIn: excludedIds } }
            : {}),
        // Without a staff member the service itself is the resource being
        // consumed; with one, that person is.
        ...(params.staffId ? { staffId: params.staffId } : { serviceId: params.serviceId }),
      },
      select: { id: true },
    });

    if (clash) {
      throw new BadRequestException(
        bufferMins > 0
          ? `This time slot is unavailable due to a ${bufferMins}-minute buffer between appointments.`
          : 'That time slot has already been booked. Please choose another.',
      );
    }
  }

  /**
   * V1-16 (M41): the write half of assertSlotFree, and the race it left open.
   *
   * Every path read the slot with assertSlotFree and wrote it several awaits
   * later, so concurrent requests all passed the read before any of them
   * wrote: ten simultaneous public requests for one slot wrote seven bookings
   * (booking-concurrency.integration.test.ts, at the V1-06 head). The callers
   * keep their early read, which refuses a taken slot before contacts,
   * invoices or events are touched; the write goes through here, which takes
   * the calendar's advisory lock, reads again with the same guard inside the
   * transaction and writes, so the second of two claims sees the first. No
   * migration and no constraint: the table already holds overlapping rows.
   */
  private claimSlot<T>(
    slot: SlotParams,
    write: (tx: PrismaTx) => Promise<T>,
    beforeCheck?: (tx: PrismaTx) => Promise<void>,
  ): Promise<T> {
    // Wave 3B (split-key race defense): lock BOTH service and staff calendars in deterministic
    // lexicographical order so an unassigned booking (staffId=null) and a staff-assigned booking
    // for the same service serialize cleanly with zero deadlock risk.
    const lockKeys = Array.from(
      new Set(
        [
          slot.serviceId ? `${SLOT_LOCK_NAMESPACE}${slot.businessId}:${slot.serviceId}` : null,
          slot.staffId ? `${SLOT_LOCK_NAMESPACE}${slot.businessId}:${slot.staffId}` : null,
        ].filter((k): k is string => Boolean(k)),
      ),
    ).sort();
    return this.prisma.client.$transaction(async (tx) => {
      for (const key of lockKeys) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      }
      if (beforeCheck) {
        await beforeCheck(tx);
      }
      await this.assertSlotFree(slot, tx);
      return write(tx);
    }, SLOT_CLAIM_TX_OPTIONS);
  }

  /**
   * V1-16 (SEC-V16-1): a booking's status write, which can take a slot too. A
   * CANCELLED or NO_SHOW booking gave its slot back, and assertSlotFree stops
   * counting it, so moving it to any other status holds the slot again. That is
   * a claim like a create: it goes through claimSlot and is refused with the
   * overlap message when the slot was booked after the cancellation. It was a
   * bare update, which put a second live booking on that slot.
   *
   * A move between two slot-holding statuses keeps the slot the booking already
   * holds: a plain update, no lock, and no overlap re-read, which legacy rows
   * that already overlap would fail. The update is conditional on the booking
   * still holding the slot, so a cancel that lands between the read and this
   * write turns it into a reinstatement, and that goes through the claim. A move
   * to CANCELLED or NO_SHOW gives the slot back and stays a plain update.
   */
  public async writeBookingStatus<T>(
    booking: StatusWriteTarget,
    status: BookingStatus,
    write: (db: Pick<PrismaTx, 'booking'>, where: Prisma.BookingWhereUniqueInput) => Promise<T>,
  ): Promise<T> {
    if (!holdsSlot(status)) return write(this.prisma.client, { id: booking.id });
    if (holdsSlot(booking.status)) {
      try {
        return await write(this.prisma.client, { id: booking.id, status: { notIn: SLOT_RELEASING_STATUSES } });
      } catch (err) {
        // P2025: the booking no longer holds its slot (cancelled meanwhile).
        if ((err as { code?: unknown } | null)?.code !== 'P2025') throw err;
      }
    }
    const service = await this.prisma.client.service.findUnique({
      where: { id: booking.serviceId },
      select: { bufferMins: true },
    });
    const slot: SlotParams = {
      businessId: booking.businessId,
      serviceId: booking.serviceId,
      staffId: booking.staffId,
      start: booking.startTime,
      end: booking.endTime,
      bufferMins: service?.bufferMins,
      excludeBookingId: booking.id,
    };
    return this.claimSlot(slot, (tx) => write(tx, { id: booking.id }));
  }

  /**
   * The zone a business keeps its hours in (V1-16). Business.timezone is an
   * IANA name with a default; a value this runtime cannot read is reported
   * once and the server's zone is used, as it was for every business before.
   */
  private businessZone(timezone: string | null | undefined): string | undefined {
    if (!timezone) return undefined;
    try {
      wallClockFormat(timezone);
      return timezone;
    } catch {
      if (!this.warnedZones.has(timezone)) {
        this.warnedZones.add(timezone);
        this.logger.warn(`Unknown business timezone "${timezone}"; reading business hours in the server's zone.`);
      }
      return undefined;
    }
  }

  /**
   * Invoices drawn up for a public booking whose write then failed, most often
   * because a concurrent claim took the slot (V1-16): DRAFTs nobody was sent,
   * for a booking that does not exist. Soft-deleted so they do not stand as
   * debts in the business's list. Best effort: the caller is already failing
   * with the reason that matters.
   */
  public async withdrawDraftInvoices(businessId: string, ids: Array<string | undefined>): Promise<void> {
    const drawn = ids.filter((id): id is string => !!id);
    if (drawn.length === 0) return;
    try {
      await this.prisma.client.invoice.updateMany({
        where: { id: { in: drawn }, businessId, status: 'DRAFT', deletedAt: null },
        data: { deletedAt: new Date() },
      });
    } catch (e) {
      this.logger.error(`Could not withdraw invoices ${drawn.join(', ')} of an unwritten booking: ${(e as Error).message}`);
    }
  }

  /**
   * The service's advance-notice rule, as the public widget has always applied
   * it. publicCreateBooking and createBooking both call this (V1-06), so the
   * in-app path refuses with the same message rather than not at all.
   */
  private assertLeadTime(leadTimeMins: number | null | undefined, start: Date): void {
    if (!leadTimeMins || leadTimeMins <= 0) return;
    const minStart = new Date(Date.now() + leadTimeMins * 60000);
    if (start < minStart) {
      throw new BadRequestException(
        `This service requires at least ${leadTimeMins} minutes advance notice.`,
      );
    }
  }

  /**
   * The optional ids a create writes onto the booking must be live rows of the
   * booking's business; anything else answers like an unknown id (404). Both
   * create paths call this (V1-06 review): the public widget wrote any staffId
   * or orgUnitId it was handed, so an anonymous caller could put another
   * business's staff member or org unit on this business's booking, and its
   * name then showed in this business's booking list and notifications.
   */
  private async assertOwnedRefs(params: {
    businessId: string;
    staffId?: string | null;
    orgUnitId?: string | null;
  }): Promise<void> {
    if (params.staffId) {
      const staff = await this.prisma.client.staffMember.findFirst({
        where: { id: params.staffId, businessId: params.businessId, deletedAt: null },
        select: { id: true },
      });
      if (!staff) throw new NotFoundException('Staff member not found');
    }
    if (params.orgUnitId) {
      const orgUnit = await this.prisma.client.orgUnit.findFirst({
        where: { id: params.orgUnitId, businessId: params.businessId },
        select: { id: true },
      });
      if (!orgUnit) throw new NotFoundException('Org unit not found');
    }
  }

  /**
   * Staff working hours, else business hours: the public path's rules and
   * messages, moved out of publicCreateBooking (V1-06) so createBooking applies
   * the same ones and the two cannot drift apart.
   *
   * A staff member with any availability rows is held to them and business
   * hours are not consulted. Otherwise the day must not be closed, and start
   * through end plus the buffer must fit inside the day's opening hours.
   *
   * Both checks measure the end as start-of-day minutes plus the booking's
   * length, so a booking that runs past midnight (in-app, the client chooses
   * the end) is outside every day's hours rather than judged by the end's time
   * of day alone. A day row without open/close times sets no hours, as in
   * rescheduleBooking. Read on the business's clock, `timeZone` (V1-16): it
   * was the server's, which put a UTC-4 business's afternoon outside its hours.
   */
  private async assertWithinSchedule(params: {
    businessId: string;
    staffId?: string | null;
    hours: BusinessHoursMap | null;
    start: Date;
    end: Date;
    bufferMins?: number | null;
    timeZone?: string;
    enforceSlotGrid?: boolean;
  }): Promise<void> {
    const { start, end } = params;
    const startClock = wallClock(start, params.timeZone);
    const startMinsOfDay = startClock.minutes;
    const durationMins = Math.round((end.getTime() - start.getTime()) / 60000);
    if (params.staffId) {
      const staffAvailabilities = await this.prisma.client.availability.findMany({
        where: {
          staffId: params.staffId,
          staff: { businessId: params.businessId, deletedAt: null },
        },
      });
      if (staffAvailabilities.length > 0) {
        const dayOfWeek = startClock.weekday;
        const slotAvail = staffAvailabilities.filter((a) => a.dayOfWeek === dayOfWeek);
        if (slotAvail.length === 0) {
          throw new BadRequestException('The selected staff member is not available on this day.');
        }
        // An end at midnight is 1440, as the end's time of day `|| 1440` was.
        const endMinsOfDay = startMinsOfDay + durationMins;
        const coveringWindows = slotAvail
          .map((a) => {
            const [sh, sm] = a.startTime.split(':').map(Number);
            const [eh, em] = a.endTime.split(':').map(Number);
            return { openMin: sh * 60 + sm, closeMin: eh * 60 + em };
          })
          .filter((w) => startMinsOfDay >= w.openMin && endMinsOfDay <= w.closeMin);
        if (coveringWindows.length === 0) {
          throw new BadRequestException('The selected time is outside this staff member\'s available hours.');
        }
        // V1-91 / P226 (FU-PUBLIC-BOOKING-GRID, SEC-SLOTS-M1): match getAvailableSlots's
        // 30-minute stepping from each availability window's opening minute with zero seconds/ms.
        if (params.enforceSlotGrid && !coveringWindows.some((w) => isOnSlotGrid(start, startMinsOfDay, w.openMin))) {
          throw new BadRequestException(
            `The selected time must align with an available ${PUBLIC_SLOT_INTERVAL_MINS}-minute booking slot.`,
          );
        }
        return;
      }
    }

    const schedule = readBusinessDateWindows(params.hours, startClock.weekday);
    // A negative buffer counts as none, as assertSlotFree reads it (SEC-W10BB-1).
    const endMins = startMinsOfDay + durationMins + Math.max(0, params.bufferMins ?? 0);
    if (schedule.status === 'unconfigured') {
      if (params.enforceSlotGrid) {
        const coveringSpillover = schedule.windows.filter(
          (w) => startMinsOfDay >= w.openMin && endMins <= w.closeMin,
        );
        const withinDefaultWindow =
          startMinsOfDay >= DEFAULT_BUSINESS_OPEN_MIN && endMins <= DEFAULT_BUSINESS_CLOSE_MIN;
        const onGrid =
          coveringSpillover.length > 0
            ? coveringSpillover.some((w) => isOnSlotGrid(start, startMinsOfDay, w.gridAnchorMin)) ||
              (withinDefaultWindow && isOnSlotGrid(start, startMinsOfDay, DEFAULT_BUSINESS_OPEN_MIN))
            : isOnSlotGrid(start, startMinsOfDay, DEFAULT_BUSINESS_OPEN_MIN);
        if (!onGrid) {
          throw new BadRequestException(
            `The selected time must align with an available ${PUBLIC_SLOT_INTERVAL_MINS}-minute booking slot.`,
          );
        }
      }
      return;
    }
    if (schedule.status === 'closed') {
      throw new BadRequestException('This business is closed on the selected day.');
    }
    const coveringWindows = schedule.windows.filter(
      (w) => startMinsOfDay >= w.openMin && endMins <= w.closeMin,
    );
    if (coveringWindows.length === 0) {
      throw new BadRequestException('The selected time is outside business hours.');
    }
    if (
      params.enforceSlotGrid &&
      !coveringWindows.some((w) => isOnSlotGrid(start, startMinsOfDay, w.gridAnchorMin))
    ) {
      throw new BadRequestException(
        `The selected time must align with an available ${PUBLIC_SLOT_INTERVAL_MINS}-minute booking slot.`,
      );
    }
  }

  async rescheduleBooking(businessId: string, bookingId: string, newStartTime: Date) {
    const booking = await this.prisma.client.booking.findFirst({
      where: { id: bookingId, businessId, deletedAt: null },
      include: {
        service: { select: { duration: true } },
      },
    });
    if (!booking) {
      throw new BadRequestException('Booking not found');
    }
    // U01 (Engine E01): enforce terminal/cancelled reschedule prohibition.
    assertBookingReschedulable(booking.status);

    const previousStartTime = booking.startTime;
    const previousEndTime = booking.endTime;
    const start = new Date(newStartTime);
    const duration = booking.service?.duration ?? 60;
    const end = new Date(start.getTime() + duration * 60000);

    const service = await this.prisma.client.service.findUnique({
      where: { id: booking.serviceId },
      select: { bufferMins: true, leadTimeMins: true },
    });

    if (service?.leadTimeMins && service.leadTimeMins > 0) {
      const minStart = new Date(Date.now() + service.leadTimeMins * 60000);
      if (start < minStart) {
        throw new BadRequestException(
          `This service requires at least ${service.leadTimeMins} minutes advance notice.`,
        );
      }
    }

    const slot: SlotParams = {
      businessId,
      serviceId: booking.serviceId,
      staffId: booking.staffId,
      start,
      end,
      bufferMins: service?.bufferMins,
      excludeBookingId: booking.id,
    };
    await this.assertSlotFree(slot);

    // Hours and weekdays on the business's clock, as the create paths read them (V1-16).
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { businessHours: true, timezone: true },
    });
    const zone = this.businessZone(business?.timezone);
    const startClock = wallClock(start, zone);
    // W10-BOOKING-BUFFER review repair (CR-W10BB-1): the appointment ends
    // `duration` elapsed minutes after its start on the start's day, as the
    // picker and both create paths (assertWithinSchedule) read it. The end's
    // own time of day read an appointment across a spring-forward 60 minutes
    // later, refusing a move onto a start the picker offers and both create
    // paths accept, and read one past midnight as early the same day.
    const startMinsOfDay = startClock.minutes;
    const endMinsOfDay = startMinsOfDay + duration;

    let hasStaffSchedule = false;
    if (booking.staffId) {
      const staffAvailabilities = await this.prisma.client.availability.findMany({
        where: {
          staffId: booking.staffId,
          staff: { businessId, deletedAt: null },
        },
      });
      if (staffAvailabilities.length > 0) {
        hasStaffSchedule = true;
        const dayOfWeek = startClock.weekday;
        const slotAvail = staffAvailabilities.filter((a) => a.dayOfWeek === dayOfWeek);
        if (slotAvail.length === 0) {
          throw new BadRequestException('The selected staff member is not available on this day.');
        }
        const withinAny = slotAvail.some((a) => {
          const [sh, sm] = a.startTime.split(':').map(Number);
          const [eh, em] = a.endTime.split(':').map(Number);
          return startMinsOfDay >= sh * 60 + sm && endMinsOfDay <= eh * 60 + em;
        });
        if (!withinAny) {
          throw new BadRequestException('The selected time is outside this staff member\'s available hours.');
        }
      }
    }

    if (!hasStaffSchedule) {
      const schedule = readBusinessDateWindows(business?.businessHours, startClock.weekday);
      if (schedule.status === 'closed') {
        throw new BadRequestException('The business is closed on this day.');
      }
      if (schedule.status === 'open') {
        // W10-BOOKING-BUFFER (CR-W9KAT-1): the buffer ends by closing too, as
        // both create paths (assertWithinSchedule) and the picker read it; a
        // staff member's own hours above are read without it, as there. A
        // negative buffer counts as none (SEC-W10BB-1).
        const bookingEndMin = endMinsOfDay + Math.max(0, service?.bufferMins ?? 0);
        const withinAny = schedule.windows.some(
          (w) => startMinsOfDay >= w.openMin && bookingEndMin <= w.closeMin,
        );
        if (!withinAny) {
          const summary = schedule.windows
            .map((w) => (w.spillover ? `00:00 – ${w.close}` : `${w.open} – ${w.close}`))
            .join(', ');
          throw new BadRequestException(
            `The selected time is outside business hours (${summary}).`,
          );
        }
      }
    }

    const updated = await this.claimSlot(slot, (tx) =>
      tx.booking.update({
        where: { id: bookingId },
        data: { startTime: start, endTime: end },
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          service: { select: { id: true, name: true, duration: true, price: true } },
          staff: { select: { id: true, name: true } },
        },
      }),
    );

    if (booking.contactId) {
      const payload: BookingRescheduledPayload = {
        booking: updated,
        contact: updated.contact ?? undefined,
        businessId,
        previousStartTime,
        previousEndTime,
      };
      this.events.emit('booking.rescheduled', payload);

      await this.crm.logContactEvent({
        businessId,
        contactId: booking.contactId,
        type: 'booking.rescheduled',
        data: {
          bookingId,
          previousStartTime,
          previousEndTime,
          newStartTime: start,
          newEndTime: end,
        },
        actorType: 'USER',
        source: 'bookings',
      });
    }

    return updated;
  }

  async getBookingStats(businessId: string, orgUnitId?: string) {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
    const startOfWeek = new Date(startOfDay);
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    const endOfWeek = new Date(startOfWeek.getTime() + 7 * 24 * 60 * 60 * 1000);

    const baseWhere = { businessId, deletedAt: null, ...(orgUnitId ? { orgUnitId } : {}) };

    const [todayCount, weekCount, pendingCount, totalBookings] = await Promise.all([
      this.prisma.client.booking.count({
        where: { ...baseWhere, startTime: { gte: startOfDay, lt: endOfDay } },
      }),
      this.prisma.client.booking.count({
        where: { ...baseWhere, startTime: { gte: startOfWeek, lt: endOfWeek } },
      }),
      this.prisma.client.booking.count({
        where: { ...baseWhere, status: 'PENDING' },
      }),
      this.prisma.client.booking.count({
        where: baseWhere,
      }),
    ]);

    return { todayCount, weekCount, pendingCount, totalBookings };
  }

  async createBooking(input: {
    businessId: string;
    contactId: string;
    serviceId: string;
    staffId?: string;
    startTime: Date;
    endTime: Date;
    notes?: string;
    location?: string;
    locationPlaceId?: string;
    locationLatLng?: { lat: number; lng: number };
    orgUnitId?: string;
    /** The member making the booking: their CRM view bounds which contact they may book. */
    actorUserId?: string;
  }) {
    // Staff booking from inside the app had NO check of any kind — not
    // overlap, not lead time, nothing. It went straight to booking.create, so
    // anyone with app access could double-book a slot the public widget would
    // have refused. The buffer is read from the service for the same reason
    // the other two paths read it: a configured buffer widens the window.
    //
    // V1-06: it also wrote whatever ids it was handed, so another business's
    // service, contact, staff member or org unit was booked into this one.
    // Each must be a live row of this business, and the contact one the actor's
    // CRM view shows (as GET contacts/:id decides it); anything else answers
    // like an unknown id. Without staffId the service is the resource
    // (assertSlotFree). The client chooses endTime, so it must follow startTime.
    const startMs = input.startTime.getTime();
    const endMs = input.endTime.getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      throw new BadRequestException('startTime and endTime must be valid dates.');
    }
    if (endMs <= startMs) throw new BadRequestException('The end time must be after the start time.');
    const bookedService = await this.prisma.client.service.findFirst({
      where: { id: input.serviceId, businessId: input.businessId, deletedAt: null },
      select: { bufferMins: true, leadTimeMins: true },
    });
    if (!bookedService) throw new NotFoundException('Service not found');
    const contactWhere: Prisma.ContactWhereInput = { ...contactWhereWithId(input.businessId, input.contactId) };
    if (input.actorUserId) {
      const access = await resolveCrmAccess(this.prisma, input.businessId, input.actorUserId);
      const visClause = visibilityClause(access, input.actorUserId);
      if (visClause) contactWhere.AND = [visClause as Prisma.ContactWhereInput];
    }
    const contact = await this.prisma.client.contact.findFirst({ where: contactWhere, select: { id: true } });
    if (!contact) throw new NotFoundException('Contact not found');
    await this.assertOwnedRefs(input);

    // The public path's rules, in its order and with its messages.
    this.assertLeadTime(bookedService.leadTimeMins, input.startTime);
    const slot: SlotParams = {
      businessId: input.businessId,
      serviceId: input.serviceId,
      staffId: input.staffId,
      start: input.startTime,
      end: input.endTime,
      bufferMins: bookedService.bufferMins,
    };
    await this.assertSlotFree(slot);
    const business = await this.prisma.client.business.findUnique({
      where: { id: input.businessId },
      select: { businessHours: true, timezone: true },
    });
    await this.assertWithinSchedule({
      businessId: input.businessId,
      staffId: input.staffId,
      hours: (business?.businessHours ?? null) as BusinessHoursMap | null,
      start: input.startTime,
      end: input.endTime,
      bufferMins: bookedService.bufferMins,
      timeZone: this.businessZone(business?.timezone),
    });

    const createData: Prisma.BookingUncheckedCreateInput = {
      businessId: input.businessId,
      contactId: input.contactId,
      serviceId: input.serviceId,
      startTime: input.startTime,
      endTime: input.endTime,
    };
    if (input.staffId) createData.staffId = input.staffId;
    if (input.notes) createData.notes = input.notes;
    if (input.location) createData.location = input.location;
    if (input.locationPlaceId) createData.locationPlaceId = input.locationPlaceId;
    if (input.locationLatLng) {
      createData.locationLatLng = input.locationLatLng as unknown as Prisma.InputJsonValue;
    }
    if (input.orgUnitId) createData.orgUnitId = input.orgUnitId;

    const booking = await this.claimSlot(slot, (tx) =>
      tx.booking.create({
        data: createData,
        include: { contact: true },
      }),
    );

    const bookingWithContact = booking as typeof booking & { contact?: { id: string; firstName: string; lastName: string; email: string | null } };

    const payload: BookingCreatedPayload = {
      booking,
      contact: bookingWithContact.contact ?? undefined,
      businessId: booking.businessId,
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      eventName: 'booking.created',
    };
    this.events.emit('booking.created', payload);
    // Closes the rebook loop: this booking settles the REBOOK we owed
    // this client. Settles BY PARTY, because a new booking knows who it
    // is for and not which completed appointment made a rebook owed.
    this.settleRebookObligation(booking.businessId, booking.contactId, booking.id);
    // Log contact event for CRM timeline
    if (booking.contactId) {
      await this.crm.logContactEvent({
        businessId: booking.businessId,
        contactId: booking.contactId,
        type: 'booking.created',
        data: {
          bookingId: booking.id,
          serviceId: booking.serviceId,
          startTime: booking.startTime,
          endTime: booking.endTime,
        },
        actorType: 'SYSTEM',
        source: 'bookings',
        // W4-FEED-COPY-COMPLETE (owner ruling D-90, on D-08; CR-V155b-1,
        // V55-12b): the booking's one feed row is ActivityEventListener's
        // 'New booking', from the booking.created emit above; this
        // ContactEvent stays on the contact's timeline with no Activity copy.
        feedCopy: false,
      });
    }
    return booking;
  }

  async confirmBooking(bookingId: string) {
    const write = (db: Pick<PrismaTx, 'booking'>, where: Prisma.BookingWhereUniqueInput) =>
      db.booking.update({ where, data: { status: 'CONFIRMED' }, include: { contact: true } });
    // V1-16: confirming a cancelled or no-show booking takes its slot again,
    // through the claim. A booking that is not there fails in the update, as before.
    const current = await this.prisma.client.booking.findUnique({ where: { id: bookingId } });
    if (current) {
      // U01 (Engine E01): prevent confirming an already COMPLETED terminal booking.
      assertBookingStatusTransition(current.status, 'CONFIRMED');
    }
    const booking = current
      ? await this.writeBookingStatus(current, 'CONFIRMED', write)
      : await write(this.prisma.client, { id: bookingId });
    await this.announceConfirmed(booking);
    return booking;
  }

  /**
   * V1-28 (M42): invoice.paid confirms the booking the invoice pays for: the
   * booking whose final invoice (Booking.invoiceId) or deposit invoice
   * (Booking.depositInvoiceId) it is, under the event's business, with that
   * invoice PAID in the table. Only a booking still waiting for confirmation
   * (PENDING, UNCONFIRMED) moves, by a conditional update, so a completed,
   * cancelled or no-show booking is never brought back by a payment and a
   * replay confirms nothing twice. Returns the confirmed booking, or null.
   */
  async confirmBookingForPaidInvoice(businessId: string, invoiceId: string) {
    if (!businessId || !invoiceId) return null;
    const target = await this.prisma.client.booking.findFirst({
      where: {
        businessId,
        deletedAt: null,
        status: { in: AWAITING_CONFIRMATION },
        OR: [
          { invoiceId, invoice: { is: { businessId, status: 'PAID' } } },
          { depositInvoiceId: invoiceId, depositInvoice: { is: { businessId, status: 'PAID' } } },
        ],
      },
      select: { id: true },
    });
    if (!target) return null;
    const moved = await this.prisma.client.booking.updateMany({
      where: { id: target.id, businessId, status: { in: AWAITING_CONFIRMATION } },
      data: { status: 'CONFIRMED' },
    });
    if (moved.count === 0) return null;
    const booking = await this.prisma.client.booking.findUnique({ where: { id: target.id }, include: { contact: true } });
    if (!booking) return null;
    await this.announceConfirmed(booking);
    return booking;
  }

  /** booking.confirmed on the bus and on the contact's timeline, for a booking just confirmed by the system. */
  private async announceConfirmed(booking: Booking & { contact?: BookingConfirmedPayload['contact'] | null }) {
    const payload: BookingConfirmedPayload = {
      booking,
      contact: booking.contact ?? undefined,
      businessId: booking.businessId,
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      eventName: 'booking.confirmed',
    };
    this.events.emit('booking.confirmed', payload);
    if (booking.contactId) {
      await this.crm.logContactEvent({
        businessId: booking.businessId,
        contactId: booking.contactId,
        type: 'booking.confirmed',
        data: {
          bookingId: booking.id,
          startTime: booking.startTime,
          endTime: booking.endTime,
          staffId: booking.staffId,
        },
        actorType: 'SYSTEM',
        source: 'bookings',
      });
    }
  }

  assertPublicPaymentMethodOffered(business: { metaData?: unknown; currency?: string | null; slug?: string | null }, rawMethod: unknown, storefrontSlug: string | null | undefined): void {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.assertPublicPaymentMethodOffered(business, rawMethod, storefrontSlug);
  }

  assertDepositPayable(business: { metaData?: unknown; currency?: string | null }, service: Parameters<CommerceService['computeServiceDeposit']>[0]): void {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.assertDepositPayable(business, service);
  }

  collectReleaseBookingIds(replaceBookingId?: string | null, releaseBookingIds?: string[] | null): string[] {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.collectReleaseBookingIds(replaceBookingId, releaseBookingIds);
  }

  isBookingUnpaidAndReleasable(row: {
    status: BookingStatus;
    paymentStatus: string | null;
    deletedAt: Date | null;
    invoice: { id: string; status: string; payments: Array<{ status: string }>; creditNotes: Array<{ amount: unknown }> } | null;
    depositInvoice: { id: string; status: string; payments: Array<{ status: string }>; creditNotes: Array<{ amount: unknown }> } | null;
  }): boolean {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.isBookingUnpaidAndReleasable(row);
  }

  contactMatchesRebookCaller(stored: { email?: string | null; phone?: string | null; phoneNormalized?: string | null } | null, caller: { email?: string | null; phone?: string | null }, businessCountry?: string | null): boolean {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.contactMatchesRebookCaller(stored, caller, businessCountry);
  }

  async findPreCheckReleasableBookingIds(businessId: string, candidateIds: string[], contactInput: { email?: string | null; phone?: string | null }, businessCountry?: string | null): Promise<string[]> {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.findPreCheckReleasableBookingIds(businessId, candidateIds, contactInput, businessCountry);
  }

  async releaseRebookHoldsInTx(tx: PrismaTx, params: {
      businessId: string;
      contactId: string;
      candidateIds: string[];
      callerContact: { email?: string | null; phone?: string | null };
      businessCountry?: string | null;
    }): Promise<void> {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.releaseRebookHoldsInTx(tx, params);
  }

  async publicCreateBooking(input: {
    businessId: string;
    serviceId: string;
    staffId?: string | null;
    startTime: Date;
    contact: { firstName?: string | null; lastName?: string | null; email?: string | null; phone?: string | null; companyName?: string | null };
    notes?: string | null;
    location?: string | null;
    locationPlaceId?: string | null;
    locationLatLng?: { lat: number; lng: number } | null;
    storefrontSlug?: string | null;
    visitorId?: string | null;
    referralCode?: string | null;
    orgUnitId?: string | null;
    /** V1-64: the method the customer chose, as sent or normalised; null / undefined is no method. Checked, not stored. */
    paymentMethod?: string | null;
    /**
     * V1-64 (review SEC2-BPG-1): the storefront slug exactly as sent, unsanitised, read only by the payment-method
     * gate; null is "none sent". A caller that leaves it undefined is compared on storefrontSlug.
     */
    storefrontSlugAsSent?: string | null;
    replaceBookingId?: string | null;
    releaseBookingIds?: string[] | null;
  }) {
    // V1-91 / P226 (FU-PUBLIC-BOOKING-GRID, SEC-SLOTS-M1): reject invalid or
    // non-Date startTime defensively with 400 before any DB read or write.
    if (!(input.startTime instanceof Date) || Number.isNaN(input.startTime.getTime())) {
      throw new BadRequestException('startTime must be a valid date.');
    }

    const business = await this.prisma.client.business.findFirstOrThrow({
      where: { id: input.businessId, deletedAt: null },
    });

    const businessConfig = business as typeof business & { storeEnabled?: boolean };
    if (businessConfig.storeEnabled === false) {
      throw new BadRequestException('This store is currently unavailable.');
    }

    // V1-64 (SWP-BOOKING-PAYMENT-GATE, BUG-037): before anything else is read
    // or written (no contact, storefront event, booking or invoice), and only
    // for an open store, so a closed store's answer says nothing of its
    // payment settings.
    this.assertPublicPaymentMethodOffered(
      business,
      input.paymentMethod,
      input.storefrontSlugAsSent !== undefined ? input.storefrontSlugAsSent : input.storefrontSlug,
    );

    let service;
    try {
      service = await this.prisma.client.service.findFirstOrThrow({
        where: { id: input.serviceId, businessId: input.businessId, deletedAt: null, sourceProductId: null },
      });
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === 'P2025') {
        throw new NotFoundException('Service not found');
      }
      throw err;
    }
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    this.assertDepositPayable(business, service); // CGP CR-2 (OQ-JRN-03): before anything is written
    await this.assertOwnedRefs(input);

    const start = new Date(input.startTime.getTime());
    const end = new Date(start.getTime() + service.duration * 60000);

    this.assertLeadTime(service.leadTimeMins, start);

    const candidateReleaseIds = this.collectReleaseBookingIds(input.replaceBookingId, input.releaseBookingIds);
    const preCheckExcludeIds = await this.findPreCheckReleasableBookingIds(
      input.businessId,
      candidateReleaseIds,
      input.contact,
      business.country,
    );

    const slot: SlotParams = {
      businessId: input.businessId,
      serviceId: service.id,
      staffId: input.staffId,
      start,
      end,
      bufferMins: service.bufferMins,
    };
    await this.assertSlotFree(preCheckExcludeIds.length > 0 ? { ...slot, excludeBookingIds: preCheckExcludeIds } : slot);

    await this.assertWithinSchedule({
      businessId: input.businessId,
      staffId: input.staffId,
      hours: business.businessHours as BusinessHoursMap | null,
      start,
      end,
      bufferMins: service.bufferMins,
      timeZone: this.businessZone(business.timezone),
      enforceSlotGrid: true,
    });

    const sourceDetail = input.storefrontSlug
      ? `storefront:${input.storefrontSlug}`
      : 'public-booking';
    const contact = await this.crm.findOrCreateContact(input.businessId, {
      ...input.contact,
      source: 'storefront',
      sourceDetail,
      ...(input.referralCode ? { custom: { referralCode: input.referralCode } } : {}),
    });
    if (!contact) {
      throw new Error('Failed to create or find contact');
    }
    if (input.visitorId) {
      await this.publicEvents
        .backstitchVisitor({
          businessId: input.businessId,
          visitorId: input.visitorId,
          contactId: contact.id,
          sourceDetail,
        })
        .catch(() => undefined);
    }
    await this.publicEvents.logStorefrontEvent({
      businessId: input.businessId,
      contactId: contact.id,
      type: 'booking.started',
      sourceDetail,
      data: {
        serviceId: service.id,
        startTime: start.toISOString(),
        referralCode: input.referralCode ?? null,
      },
    });

    // S2 invoice gating. Three modes per service:
    //   - depositRequired=true → create a DEPOSIT invoice up-front
    //     (booking.depositInvoiceId), full invoice waits for completion.
    //   - invoiceTiming === 'BOOKING' (and no deposit) → create FULL invoice now.
    //   - invoiceTiming === 'COMPLETION' (default) → no invoice now;
    //     bookings.completed flow generates it on completion.
    let invoice: { id: string; total: number; currency: string } | null = null;
    let depositInvoice: { id: string; total: number; currency: string } | null = null;
    if (Number(service.price) > 0) {
      const depositAmount = this.commerce.computeServiceDeposit(service);
      const invoiceTiming = service.invoiceTiming ?? 'COMPLETION';
      if (depositAmount > 0) {
        depositInvoice = await this.commerce.createInvoiceForService(
          input.businessId,
          contact.id,
          service,
          { kind: 'DEPOSIT', amountOverride: depositAmount },
        );
      } else if (invoiceTiming === 'BOOKING') {
        invoice = await this.commerce.createInvoiceForService(input.businessId, contact.id, service);
      }
    }

    const bookingData: Prisma.BookingUncheckedCreateInput = {
      businessId: input.businessId,
      contactId: contact.id,
      serviceId: service.id,
      startTime: start,
      endTime: end,
    };
    if (input.staffId) bookingData.staffId = input.staffId;
    if (invoice?.id) bookingData.invoiceId = invoice.id;
    if (depositInvoice?.id) bookingData.depositInvoiceId = depositInvoice.id;
    if (input.notes && input.notes.trim()) bookingData.notes = input.notes.trim();
    if (input.location && input.location.trim()) bookingData.location = input.location.trim();
    if (input.locationPlaceId && input.locationPlaceId.trim())
      bookingData.locationPlaceId = input.locationPlaceId.trim();
    if (
      input.locationLatLng &&
      typeof input.locationLatLng.lat === 'number' &&
      typeof input.locationLatLng.lng === 'number'
    ) {
      bookingData.locationLatLng = {
        lat: input.locationLatLng.lat,
        lng: input.locationLatLng.lng,
      };
    }
    if (input.orgUnitId) bookingData.orgUnitId = input.orgUnitId;

    // The early read above refused a taken slot before the contact and invoices
    // were touched; the claim settles the race with requests in flight. Losing
    // it leaves the invoices drawn up above for a booking that was not written.
    const booking = await this.claimSlot(
      slot,
      (tx) => tx.booking.create({ data: bookingData }),
      candidateReleaseIds.length > 0
        ? (tx) =>
            this.releaseRebookHoldsInTx(tx, {
              businessId: input.businessId,
              contactId: contact.id,
              candidateIds: candidateReleaseIds,
              callerContact: input.contact,
              businessCountry: business.country,
            })
        : undefined,
    ).catch(async (err: unknown) => {
      await this.withdrawDraftInvoices(input.businessId, [invoice?.id, depositInvoice?.id]);
      throw err;
    });

    const payload: BookingCreatedPayload = {
      booking,
      contact,
      businessId: booking.businessId,
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      eventName: 'booking.created',
    };
    this.logger.debug(`Emitting booking.created for booking=${booking.id} business=${booking.businessId}`);
    this.events.emit('booking.created', payload);
    // Closes the rebook loop: this booking settles the REBOOK we owed
    // this client. Settles BY PARTY, because a new booking knows who it
    // is for and not which completed appointment made a rebook owed.
    this.settleRebookObligation(booking.businessId, booking.contactId, booking.id);
    if (booking.contactId) {
      await this.publicEvents.logStorefrontEvent({
        businessId: booking.businessId,
        contactId: booking.contactId,
        type: 'booking.created',
        sourceDetail,
        data: {
          bookingId: booking.id,
          serviceId: booking.serviceId,
          startTime: booking.startTime,
          endTime: booking.endTime,
          invoiceId: invoice?.id,
          depositInvoiceId: depositInvoice?.id,
          depositAmount: depositInvoice?.total != null ? Number(depositInvoice.total) : null,
          referralCode: input.referralCode ?? null,
        },
      });
    }

    // Revenue attribution row for the booking itself (recognized at the
    // service price even if invoice/payment lands later — gives growth
    // dashboards an immediate view of pipeline value). Hard requirement
    // for storefront-originated revenue: failures propagate to the caller.
    // V1-88 (PR #196 F2c; D-13): in the business currency, as the booking's
    // invoices are (CommerceService.documentCurrency). It was the literal
    // 'TTD', so a USD business's storefront bookings were attributed in TTD.
    await this.revenueAttribution.record({
      businessId: input.businessId,
      source: 'storefront',
      sourceDetail,
      revenueType: 'BOOKING',
      revenueId: booking.id,
      amount: Number(service.price ?? 0),
      currency: normalizeCurrency(business.currency) || 'TTD',
      contactId: contact.id,
      referralCode: input.referralCode ?? null,
      visitorId: input.visitorId ?? null,
      occurredAt: booking.createdAt,
    });

    // V1-28 (D-07: token links only): the customer's own link to the invoice
    // this booking drew up, /public/invoice/<token>, where its payment state
    // and receipt are (V1-48, V1-49). The confirmation pages opened the
    // operator's authenticated receipt, which answers a customer 401.
    // BOOKING-DEPOSIT-ISSUED (D-402 (5)): the deposit is issued before its
    // link is handed out, so the link opens and takes the payment.
    if (depositInvoice) await this.issueDepositInvoice(input.businessId, booking.id, depositInvoice.id);
    const invoiceUrl = invoice ? await this.customerInvoiceUrl(input.businessId, invoice.id) : undefined;
    const depositInvoiceUrl = depositInvoice ? await this.customerInvoiceUrl(input.businessId, depositInvoice.id) : undefined;

    return {
      success: true,
      bookingId: booking.id,
      invoiceId: invoice?.id,
      depositInvoiceId: depositInvoice?.id,
      depositAmount: Number(depositInvoice?.total ?? 0),
      invoiceUrl,
      depositInvoiceUrl,
    };
  }

  async issueDepositInvoice(businessId: string, bookingId: string, invoiceId: string): Promise<void> {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.issueDepositInvoice(businessId, bookingId, invoiceId);
  }

  async customerInvoiceUrl(businessId: string, invoiceId: string): Promise<string | undefined> {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.customerInvoiceUrl(businessId, invoiceId);
  }

  async autoGenerateInvoiceForCompletedBooking(booking: { id: string }, businessId: string): Promise<CompletionInvoicing> {
    if (!this._publicCheckoutDelegate) this._publicCheckoutDelegate = new BookingsPublicCheckoutDelegate(this);
    return this._publicCheckoutDelegate.autoGenerateInvoiceForCompletedBooking(booking, businessId);
  }

  async getReminderSettings(businessId: string) {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { bookingReminderMins: true },
    });
    if (!business) throw new BadRequestException('Business not found');
    return { bookingReminderMins: business.bookingReminderMins };
  }

  async updateReminderSettings(businessId: string, bookingReminderMins: number) {
    const validOptions = [15, 30, 60, 120, 1440, 2880];
    if (!validOptions.includes(bookingReminderMins)) {
      throw new BadRequestException('Invalid reminder interval. Valid options: 15, 30, 60, 120, 1440, 2880 minutes.');
    }
    const updated = await this.prisma.client.business.update({
      where: { id: businessId },
      data: { bookingReminderMins },
      select: { bookingReminderMins: true },
    });
    return { bookingReminderMins: updated.bookingReminderMins };
  }
}
