import { Global, Module } from '@nestjs/common';
import { LEAD_FORMS_PORT } from '../../core/ports/platform-ports';
import { LeadFormsController } from './lead-forms.controller';
import { LeadFormsService } from './lead-forms.service';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';

@Global()
@Module({
  imports: [SubscriptionsModule],
  controllers: [LeadFormsController],
  providers: [
    LeadFormsService,
    { provide: LEAD_FORMS_PORT, useExisting: LeadFormsService },
  ],
  exports: [LeadFormsService, LEAD_FORMS_PORT],
})
export class LeadFormsModule {}
