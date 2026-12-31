import { Global, Module } from '@nestjs/common';
import { CALENDAR_PORT } from '../../core/ports/platform-ports';
import { BookingsController } from './bookings.controller';
import { BookingsAiController } from './bookings-ai.controller';
import { BookingsComputeController } from './bookings-compute.controller';
import { ComputeSidecarService } from '../../core/deterministic/compute-sidecar.service';
import { BookingsService } from './bookings.service';
import { BookingsAiService } from './bookings-ai.service';
import { CalendarService } from './calendar.service';
import { BookingOptimizerService } from './booking-optimizer.service';
import { CrmModule } from '../crm/crm.module';
import { PublicEventsModule } from '../public-events/public-events.module';
import { CommerceModule } from '../commerce/commerce.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { PlanLimitGuard } from '../subscriptions/plan-limit.guard';
import { NotificationsModule } from '../notifications/notifications.module';
import { TimelineModule } from '../timeline/timeline.module';
import { BookingNoShowListener } from './booking-no-show.listener';
import { BookingWaitlistService } from './booking-waitlist.service';
import { BookingWaitlistListener } from './booking-waitlist.listener';
import { BookingPaymentStatusListener } from './booking-payment-status.listener';
import { DispatchSchemaService } from './dispatch-schema.service';

@Global()
@Module({
  imports: [CrmModule, PublicEventsModule, CommerceModule, SubscriptionsModule, NotificationsModule, TimelineModule],
  controllers: [BookingsController, BookingsAiController, BookingsComputeController],
  providers: [
    ComputeSidecarService,
    BookingsService,
    BookingsAiService,
    CalendarService,
    { provide: CALENDAR_PORT, useExisting: CalendarService },
    BookingOptimizerService,
    PlanLimitGuard,
    BookingNoShowListener,
    BookingWaitlistService,
    BookingWaitlistListener,
    // V1-28 (M42): Booking.paymentStatus follows invoice.paid.
    BookingPaymentStatusListener,
    DispatchSchemaService,
  ],
  exports: [BookingsService, BookingsAiService, CalendarService, CALENDAR_PORT, BookingOptimizerService, BookingWaitlistService, DispatchSchemaService],
})
export class BookingsModule {}
