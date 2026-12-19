import { Module } from '@nestjs/common';
import { AutomationController } from './automation.controller';
import { AutomationService } from './automation.service';
import { CrmModule } from '../crm/crm.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { PlanLimitGuard } from '../subscriptions/plan-limit.guard';
import { ActivityService } from '../flow/activity.service';
import { FlowModule } from '../flow/flow.module';

@Module({
  imports: [CrmModule, SubscriptionsModule, FlowModule],
  controllers: [AutomationController],
  providers: [AutomationService, PlanLimitGuard, ActivityService],
  exports: [AutomationService],
})
export class AutomationModule {}
