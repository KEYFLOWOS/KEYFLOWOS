import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionsController } from './subscriptions.controller';
import { PlanLimitGuard } from './plan-limit.guard';

@Module({
  imports: [PrismaModule],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, PlanLimitGuard],
  exports: [SubscriptionsService, PlanLimitGuard],
})
export class SubscriptionsModule {}
