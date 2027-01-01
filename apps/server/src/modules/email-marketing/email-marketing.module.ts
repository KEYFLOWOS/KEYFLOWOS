import { Global, Module } from '@nestjs/common';
import { EMAIL_MARKETING_PORT } from '../../core/ports/platform-ports';
import { EmailMarketingController } from './email-marketing.controller';
import { MarketingSyncController } from './marketing-sync.controller';
import { EmailMarketingService } from './email-marketing.service';
import { MarketingAiController } from './marketing-ai.controller';
import { MarketingAiService } from './marketing-ai.service';
import { MarketingStrategyService } from './marketing-strategy.service';
import { CampaignSchedulerService } from './campaign-scheduler.service';
import { CampaignIntelligenceService } from './campaign-intelligence.service';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { CommerceModule } from '../commerce/commerce.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Global()
@Module({
  imports: [SubscriptionsModule, CommerceModule, NotificationsModule],
  controllers: [EmailMarketingController, MarketingAiController, MarketingSyncController],
  providers: [
    EmailMarketingService,
    { provide: EMAIL_MARKETING_PORT, useExisting: EmailMarketingService },
    MarketingAiService,
    MarketingStrategyService,
    CampaignSchedulerService,
    CampaignIntelligenceService,
  ],
  exports: [EmailMarketingService, EMAIL_MARKETING_PORT],
})
export class EmailMarketingModule {}
