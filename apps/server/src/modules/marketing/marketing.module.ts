import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { SocialModule } from '../social/social.module';
import { GrowthIntelligenceModule } from '../growth-intelligence/growth-intelligence.module';
import { MarketingController } from './marketing.controller';
import { MarketingCampaignService } from './marketing-campaign.service';
import { GrowthBanditService } from './growth-bandit.service';
import { TrendRadarService } from './trend-radar.service';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    SocialModule,
    GrowthIntelligenceModule,
  ],
  controllers: [MarketingController],
  providers: [MarketingCampaignService, GrowthBanditService, TrendRadarService],
  exports: [MarketingCampaignService, GrowthBanditService, TrendRadarService],
})
export class MarketingModule {}
