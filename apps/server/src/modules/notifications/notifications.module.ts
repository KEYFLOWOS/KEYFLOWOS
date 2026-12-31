import { Global, Module } from '@nestjs/common';
import { NOTIFICATIONS_PORT, TRANSACTIONAL_EMAIL_PORT } from '../../core/ports/platform-ports';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { TransactionalEmailService } from './transactional-email.service';
import { SystemEmailService } from './system-email.service';
import { NotificationsRevenueListener } from './notifications-revenue.listener';
import { OwnerAlertsListener } from './owner-alerts.listener';
import { PushNotificationModule } from '../push-notifications/push-notification.module';

@Global()
@Module({
  imports: [PushNotificationModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    { provide: NOTIFICATIONS_PORT, useExisting: NotificationsService },
    TransactionalEmailService,
    { provide: TRANSACTIONAL_EMAIL_PORT, useExisting: TransactionalEmailService },
    SystemEmailService,
    NotificationsRevenueListener,
    OwnerAlertsListener,
  ],
  exports: [NotificationsService, NOTIFICATIONS_PORT, TransactionalEmailService, TRANSACTIONAL_EMAIL_PORT, SystemEmailService],
})
export class NotificationsModule {}
