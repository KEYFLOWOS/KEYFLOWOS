import { Module, Global } from '@nestjs/common';
import { BUSINESS_EVENT_PORT } from '../../core/ports/platform-ports';
import { BusinessEventService } from './business-event.service';
import { BusinessEventInterceptor } from './business-event.interceptor';
import { BusinessEventQueueService } from './business-event.queue';
import { ResilientEmitterService } from './resilient-emitter.service';
import { BusinessEventAnomalyService } from './business-event-anomaly.service';

@Global()
@Module({
  providers: [
    BusinessEventService,
    { provide: BUSINESS_EVENT_PORT, useExisting: BusinessEventService },
    BusinessEventInterceptor,
    BusinessEventQueueService,
    ResilientEmitterService,
    BusinessEventAnomalyService,
  ],
  exports: [
    BusinessEventService,
    BUSINESS_EVENT_PORT,
    BusinessEventInterceptor,
    BusinessEventQueueService,
    ResilientEmitterService,
    BusinessEventAnomalyService,
  ],
})
export class BusinessEventModule {}
