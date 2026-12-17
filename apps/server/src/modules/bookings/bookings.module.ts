import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller';
import { BookingsAiController } from './bookings-ai.controller';
import { BookingsService } from './bookings.service';
import { BookingsAiService } from './bookings-ai.service';
import { CalendarService } from './calendar.service';
import { BookingOptimizerService } from './booking-optimizer.service';
import { CrmModule } from '../crm/crm.module';
import { PublicEventsModule } from '../public-events/public-events.module';
import { CommerceModule } from '../commerce/commerce.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { AiModule } from '../ai/ai.module';
import { PlanLimitGuard } from '../subscriptions/plan-limit.guard';
import { NotificationsModule } from '../notifications/notifications.module';
import { TimelineModule } from '../timeline/timeline.module';
import { BookingNoShowListener } from './booking-no-show.listener';
import { BookingWaitlistService } from './booking-waitlist.service';
import { BookingWaitlistListener } from './booking-waitlist.listener';
import { BookingPaymentStatusListener } from './booking-payment-status.listener';
import { StaffCredentialsController } from './staff-credentials.controller';
import { StaffCredentialsService } from './staff-credentials.service';

@Module({
  imports: [CrmModule, PublicEventsModule, CommerceModule, SubscriptionsModule, AiModule, NotificationsModule, TimelineModule],
  controllers: [BookingsController, BookingsAiController, StaffCredentialsController],
  providers: [
    BookingsService,
    BookingsAiService,
    CalendarService,
    BookingOptimizerService,
    PlanLimitGuard,
    BookingNoShowListener,
    BookingWaitlistService,
    BookingWaitlistListener,
    // V1-28 (M42): Booking.paymentStatus follows invoice.paid.
    BookingPaymentStatusListener,
    // ATLAS-E3 (LC-D57d E3): staff credentials and service credential requirements.
    StaffCredentialsService,
  ],
  exports: [BookingsService, BookingsAiService, CalendarService, BookingOptimizerService, BookingWaitlistService],
})
export class BookingsModule {}
