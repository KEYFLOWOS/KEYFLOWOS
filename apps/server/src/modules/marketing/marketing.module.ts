import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { SocialModule } from '../social/social.module';
import { GrowthIntelligenceModule } from '../growth-intelligence/growth-intelligence.module';
import { MarketingController } from './marketing.controller';
import { MarketingCampaignService } from './marketing-campaign.service';
import { GrowthBanditService } from './growth-bandit.service';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    forwardRef(() => SocialModule),
    forwardRef(() => GrowthIntelligenceModule),
  ],
  controllers: [MarketingController],
  providers: [MarketingCampaignService, GrowthBanditService],
  exports: [MarketingCampaignService, GrowthBanditService],
})
export class MarketingModule {}
