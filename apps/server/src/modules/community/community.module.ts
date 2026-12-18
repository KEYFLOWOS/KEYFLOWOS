// @keyflow:dormant — UI surface gated by featureFlags (KEY-9 cleanup target).
import { Global, Module } from '@nestjs/common';
import { REPUTATION_PORT } from '../../core/ports/domain-ports';
import { CommunityController } from './community.controller';
import { CommunityService } from './community.service';
import { ReputationService } from './reputation.service';
import { OpportunityService } from './opportunity.service';
import { PartnerProgramService } from './partner-program.service';
import { ResourceMarketplaceService } from './resource-marketplace.service';
import { NetworkActivityService } from './network-activity.service';
import { NetworkAnalyticsService } from './network-analytics.service';
import { AiModule } from '../ai/ai.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';

@Global()
@Module({
  imports: [AiModule, NotificationsModule, SubscriptionsModule],
  controllers: [CommunityController],
  providers: [
    CommunityService,
    ReputationService,
    { provide: REPUTATION_PORT, useExisting: ReputationService },
    NetworkActivityService,
    OpportunityService,
    PartnerProgramService,
    ResourceMarketplaceService,
    NetworkAnalyticsService,
  ],
  exports: [
    CommunityService,
    ReputationService,
    REPUTATION_PORT,
    NetworkActivityService,
    OpportunityService,
    PartnerProgramService,
    ResourceMarketplaceService,
    NetworkAnalyticsService,
  ],
})
export class CommunityModule {}
