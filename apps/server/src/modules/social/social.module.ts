import { Module } from '@nestjs/common';
import { SocialController } from './social.controller';
import { SocialService } from './social.service';
import { SocialConnectionsService } from './social-connections.service';
import { SocialPublishingService } from './social-publishing.service';
import { SocialAnalyticsService } from './social-analytics.service';
import { SocialSchedulerService } from './social-scheduler.service';
import { SocialGapDetectorService } from './social-gap-detector.service';
import { SocialTokenRefreshService } from './social-token-refresh.service';
import { MetaSocialIngestionService } from './meta-social-ingestion.service';
import { EntityResolutionService } from '../../core/connectors/entity-resolution.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { PlanLimitGuard } from '../subscriptions/plan-limit.guard';

@Module({
  imports: [SubscriptionsModule],
  controllers: [SocialController],
  providers: [
    SocialService,
    SocialConnectionsService,
    SocialPublishingService,
    SocialAnalyticsService,
    SocialSchedulerService,
    SocialGapDetectorService,
    SocialTokenRefreshService,
    MetaSocialIngestionService,
    EntityResolutionService,
    PrismaService,
    PlanLimitGuard,
  ],
  exports: [
    SocialService,
    SocialConnectionsService,
    SocialPublishingService,
    SocialAnalyticsService,
    SocialSchedulerService,
    SocialGapDetectorService,
    SocialTokenRefreshService,
    MetaSocialIngestionService,
  ],
})
export class SocialModule {}
