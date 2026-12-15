import { Controller, Get, Post, Patch, Delete, Inject, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { MarketingCampaignService } from './marketing-campaign.service';
import { GrowthBanditService } from './growth-bandit.service';
import { TrendRadarService } from './trend-radar.service';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';
import { CreateMarketingCampaignDto, UpdateMarketingCampaignDto } from './dto/marketing-campaign.dto';
import { AttachCreativeDnaDto, EvaluateExternalTrendsDto, SelectBanditArmDto } from './dto/viral-growth.dto';

@HiddenModuleWrites('marketing', 'content')
@Controller('marketing/businesses/:businessId')
@UseGuards(AuthGuard, BusinessGuard)
export class MarketingController {
  constructor(
    @Inject(MarketingCampaignService) private readonly campaigns: MarketingCampaignService,
    @Inject(GrowthBanditService) private readonly bandit: GrowthBanditService,
    @Inject(TrendRadarService) private readonly trendRadar: TrendRadarService,
  ) {}

  @Get('campaigns')
  async listCampaigns(@Param('businessId') businessId: string) {
    return this.campaigns.list(businessId);
  }

  @Post('campaigns')
  async createCampaign(@Param('businessId') businessId: string, @Body() body: CreateMarketingCampaignDto) {
    return this.campaigns.create(businessId, body);
  }

  @Patch('campaigns/:id')
  async updateCampaign(@Param('businessId') businessId: string, @Param('id') id: string, @Body() body: UpdateMarketingCampaignDto) {
    return this.campaigns.update(businessId, id, body);
  }

  @Delete('campaigns/:id')
  async deleteCampaign(@Param('businessId') businessId: string, @Param('id') id: string) {
    return this.campaigns.delete(businessId, id);
  }

  // --- M-Wave 2: Creative DNA, Thompson Sampling Bandit & Remix Queue ---

  @Post('viral/posts/:postId/dna')
  async attachCreativeDna(
    @Param('businessId') businessId: string,
    @Param('postId') postId: string,
    @Body() body: AttachCreativeDnaDto,
  ) {
    return this.bandit.attachCreativeDna(businessId, postId, body);
  }

  @Get('viral/bandit/arms')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async listBanditArms(@Param('businessId') businessId: string) {
    return this.bandit.listBanditArms(businessId);
  }

  @Post('viral/bandit/select')
  async selectBanditArm(
    @Param('businessId') businessId: string,
    @Body() body: SelectBanditArmDto,
  ) {
    return this.bandit.selectNextCreativeArm(
      businessId,
      body.seed,
      body.explorationRate ?? 0.2,
    );
  }

  @Post('viral/feedback/sync')
  async syncBanditFeedback(@Param('businessId') businessId: string) {
    return this.bandit.syncClosedLoopFeedback(businessId);
  }

  @Get('viral/remix-queue')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async getRemixQueue(@Param('businessId') businessId: string) {
    return this.bandit.getRemixQueue(businessId);
  }

  // --- M-Wave 3: Trend & Demand Radar + Daily 3-Prompt Phone Generator ---

  @Get('viral/trends/radar')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async scanTrendRadar(@Param('businessId') businessId: string) {
    return this.trendRadar.scanTrendRadar(businessId);
  }

  @Post('viral/trends/evaluate')
  async evaluateExternalTrends(
    @Param('businessId') businessId: string,
    @Body() body: EvaluateExternalTrendsDto,
  ) {
    return this.trendRadar.scanTrendRadar(businessId, {
      externalSignals: Array.isArray(body?.externalSignals) ? body.externalSignals.slice(0, 100) : [],
    });
  }

  @Get('viral/prompts/daily')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async getDailyPhonePrompts(@Param('businessId') businessId: string) {
    return this.trendRadar.generateDailyPhonePrompts(businessId);
  }
}
