import { Controller, Get, Post, Patch, Delete, Inject, Param, Body, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { MarketingCampaignService } from './marketing-campaign.service';
import { GrowthBanditService } from './growth-bandit.service';
import { TrendRadarService } from './trend-radar.service';
import {
  ViralMediaPipelineService,
  type StudioCaptureSubmission,
  type StudioMediaAssemblyRequest,
} from './viral-media-pipeline.service';
import {
  ViralConversionLoopService,
  type AttributedOrderPaidInput,
  type InboundSocialTriggerEvent,
} from './viral-conversion-loop.service';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';
import { CreateMarketingCampaignDto, UpdateMarketingCampaignDto } from './dto/marketing-campaign.dto';
import {
  AttachCreativeDnaDto,
  EvaluateExternalTrendsDto,
  SelectBanditArmDto,
  UpsertTriggerRuleDto,
  VerifyMarketingEnvelopeDto,
} from './dto/viral-growth.dto';
import {
  DraftGbpReplyDto,
  FetchGbpReviewsDto,
  PlanShortVideoRenderDto,
  RunResearchSurveillanceDto,
} from './dto/b08-operations.dto';
import { buildApprovalGatedGbpReply, fetchGbpLocationReviews } from './google-business-profile-ops';
import { buildBoundedShortVideoRenderJob } from './short-video-render-bridge';
import { runResearchSurveillanceMission } from './research-surveillance-mission';
import type { MarketingAutonomyEnvelopeSettings } from '@keyflow/shared';

@HiddenModuleWrites('marketing', 'content')
@Controller('marketing/businesses/:businessId')
@UseGuards(AuthGuard, BusinessGuard)
export class MarketingController {
  constructor(
    @Inject(MarketingCampaignService) private readonly campaigns: MarketingCampaignService,
    @Inject(GrowthBanditService) private readonly bandit: GrowthBanditService,
    @Inject(TrendRadarService) private readonly trendRadar: TrendRadarService,
    @Inject(ViralMediaPipelineService) private readonly mediaPipeline: ViralMediaPipelineService,
    @Inject(ViralConversionLoopService) private readonly conversionLoop: ViralConversionLoopService,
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

  // --- M-Wave 4: Phone-First Viral Studio, Media Assembly & D-360/D-380 Envelope ---

  @Post('viral/studio/prepare-media')
  async prepareStudioMedia(@Body() body: StudioMediaAssemblyRequest) {
    return this.mediaPipeline.prepareMediaAssemblyPlan(body);
  }

  @Post('viral/studio/submit')
  async submitStudioCapture(
    @Param('businessId') businessId: string,
    @Body() body: StudioCaptureSubmission,
  ) {
    return this.mediaPipeline.submitStudioCapture(businessId, body);
  }

  @Get('viral/envelope')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async getMarketingEnvelope(@Param('businessId') businessId: string) {
    return this.mediaPipeline.loadEnvelope(businessId);
  }

  @Post('viral/envelope/approve')
  async approveMarketingEnvelope(
    @Param('businessId') businessId: string,
    @Req() req: { user?: { id?: string } },
    @Body() body: MarketingAutonomyEnvelopeSettings,
  ) {
    const userId = req?.user?.id ?? 'owner';
    return this.mediaPipeline.saveEnvelopeApproval(businessId, userId, body);
  }

  @Post('viral/envelope/verify')
  async verifyMarketingEnvelope(
    @Param('businessId') businessId: string,
    @Body() body: VerifyMarketingEnvelopeDto,
  ) {
    return this.mediaPipeline.verifyDraftEnvelope(businessId, body);
  }

  @Get('viral/cadence/plan')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async getWeeklyCadencePlan(@Query('startDate') startDate?: string) {
    return this.mediaPipeline.buildWeeklyCadencePlan(startDate);
  }

  // --- M-Wave 5: Comment/DM -> WhatsApp -> Paid TTD Closed Loop & Telemetry ---

  @Get('viral/triggers/rules')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async listTriggerRules(@Param('businessId') businessId: string) {
    return this.conversionLoop.listTriggerRules(businessId);
  }

  @Post('viral/triggers/rules')
  async upsertTriggerRule(
    @Param('businessId') businessId: string,
    @Body() body: UpsertTriggerRuleDto,
  ) {
    return this.conversionLoop.upsertTriggerRule(businessId, body);
  }

  @Post('viral/triggers/process-comment')
  async processCommentTrigger(
    @Param('businessId') businessId: string,
    @Body() body: Omit<InboundSocialTriggerEvent, 'businessId'>,
  ) {
    return this.conversionLoop.handleSocialCommentTrigger({
      ...body,
      businessId,
    });
  }

  @Post('viral/attribution/order-paid')
  async recordAttributedOrderPaid(
    @Param('businessId') businessId: string,
    @Body() body: Omit<AttributedOrderPaidInput, 'businessId'>,
  ) {
    return this.conversionLoop.onAttributedOrderPaid({
      ...body,
      businessId,
    });
  }

  @Get('viral/telemetry/overview')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async getViralTelemetryOverview(@Param('businessId') businessId: string) {
    return this.conversionLoop.getViralTelemetryOverview(businessId);
  }

  // --- B08: Google Business Profile Ops, Bounded Short-Video Bridge & Research Surveillance ---

  @Post('gbp/reviews/fetch')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async fetchGbpReviews(
    @Param('businessId') _businessId: string,
    @Body() body: FetchGbpReviewsDto,
  ) {
    return fetchGbpLocationReviews({
      accessToken: body.accessToken,
      accountResource: body.accountResource,
      locationResource: body.locationResource,
    });
  }

  @Post('gbp/reviews/draft-reply')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'write')
  async draftGbpReviewReply(
    @Param('businessId') _businessId: string,
    @Body() body: DraftGbpReplyDto,
  ) {
    return buildApprovalGatedGbpReply({
      businessName: body.businessName,
      contactChannelHint: body.contactChannelHint,
      review: body.review,
      complianceMode: body.complianceMode ?? 'STANDARD',
    });
  }

  @Post('media/short-video/plan')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'write')
  async planShortVideoRender(
    @Param('businessId') businessId: string,
    @Body() body: PlanShortVideoRenderDto,
  ) {
    return buildBoundedShortVideoRenderJob({
      businessId,
      assetId: body.assetId,
      aspectRatio: body.aspectRatio,
      durationSec: body.durationSec,
      headlineOverlay: body.headlineOverlay,
      sourceMediaUrl: body.sourceMediaUrl,
      complianceMode: body.complianceMode ?? 'STANDARD',
    });
  }

  @Post('research/surveillance/run')
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  async runMarketSurveillance(
    @Param('businessId') businessId: string,
    @Body() body: RunResearchSurveillanceDto,
  ) {
    return runResearchSurveillanceMission({
      businessId,
      observations: body.observations,
    });
  }
}
