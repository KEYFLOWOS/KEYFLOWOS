import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Query,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { ProductAnalyticsService } from './product-analytics.service';
import { FrictionLedgerService } from './friction-ledger.service';
import { CompoundingIntelligenceService } from './compounding-intelligence.service';
import { CrossTenantPriorsService } from './cross-tenant-priors.service';
import {
  CaptureFrictionPacketDto,
  DecideCompoundingProposalDto,
  IngestAnalyticsEventDto,
  IngestAnalyticsEventsBatchDto,
  RecordQualitySignalDto,
  SubmitProductFeedbackDto,
  TransitionFrictionStatusDto,
} from './dto/product-analytics.dto';

@Controller('analytics/businesses/:businessId')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class ProductAnalyticsController {
  constructor(
    @Inject(ProductAnalyticsService) private readonly analytics: ProductAnalyticsService,
    @Inject(FrictionLedgerService) private readonly frictionLedger: FrictionLedgerService,
    @Inject(CompoundingIntelligenceService)
    private readonly compounding: CompoundingIntelligenceService,
    @Inject(CrossTenantPriorsService) private readonly crossTenantPriors: CrossTenantPriorsService,
  ) {}

  @Post('events')
  @RequireModuleScope('settings', 'read')
  async ingestEvent(
    @Param('businessId') businessId: string,
    @Body() body: IngestAnalyticsEventDto,
  ) {
    return this.analytics.ingestEvent({ ...body, businessId });
  }

  @Post('events/batch')
  @RequireModuleScope('settings', 'read')
  async ingestEventsBatch(
    @Param('businessId') businessId: string,
    @Body() body: IngestAnalyticsEventsBatchDto,
  ) {
    return this.analytics.ingestEventsBatch(body.events.map((e) => ({ ...e, businessId })));
  }

  @Post('feedback')
  @RequireModuleScope('settings', 'read')
  async createFeedback(
    @Param('businessId') businessId: string,
    @Body() body: SubmitProductFeedbackDto,
  ) {
    return this.analytics.createFeedback({ ...body, businessId });
  }

  @Get('feedback')
  @RequireModuleScope('settings', 'read')
  async listFeedback(
    @Param('businessId') businessId: string,
    @Query('module') module?: string,
    @Query('feedbackType') feedbackType?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.analytics.listFeedback({
      businessId,
      module,
      feedbackType,
      status,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Post('ai-quality')
  @RequireModuleScope('settings', 'read')
  async createAiQualitySignal(
    @Param('businessId') businessId: string,
    @Body() body: RecordQualitySignalDto,
  ) {
    return this.analytics.createAiQualitySignal({ ...body, businessId });
  }

  @Get('ai-quality')
  @RequireModuleScope('settings', 'read')
  async listAiQuality(
    @Param('businessId') businessId: string,
    @Query('module') module?: string,
    @Query('signalType') signalType?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.analytics.listAiQualitySignals({
      businessId,
      module,
      signalType,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Get('events')
  @RequireModuleScope('settings', 'read')
  async listEvents(
    @Param('businessId') businessId: string,
    @Query('module') module?: string,
    @Query('eventName') eventName?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.analytics.listEvents({
      businessId,
      module,
      eventName,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Get('activation-funnel')
  @RequireModuleScope('settings', 'read')
  async getActivationFunnel(
    @Param('businessId') businessId: string,
    @Query('days') days?: string,
  ) {
    return this.analytics.getActivationFunnel(businessId, days ? parseInt(days, 10) : 30);
  }

  @Post('friction-packets')
  @RequireModuleScope('settings', 'read')
  async captureFrictionPacket(
    @Param('businessId') businessId: string,
    @Body() body: CaptureFrictionPacketDto,
  ) {
    return this.frictionLedger.captureFrictionPacket({ ...body, businessId });
  }

  @Get('friction-ledger')
  @RequireModuleScope('settings', 'read')
  async getFrictionLedger(
    @Param('businessId') businessId: string,
    @Query('windowDays') windowDays?: string,
    @Query('limit') limit?: string,
    @Query('includeResolved') includeResolved?: string,
  ) {
    return this.frictionLedger.getFrictionLedger(businessId, {
      windowDays: windowDays ? parseInt(windowDays, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
      includeResolved: includeResolved === 'true',
    });
  }

  @Patch('friction-ledger/:id/status')
  @RequireModuleScope('settings', 'write')
  async updateFrictionStatus(
    @Param('businessId') businessId: string,
    @Param('id') id: string,
    @Body() body: TransitionFrictionStatusDto,
  ) {
    return this.frictionLedger.updateFrictionStatus(businessId, id, body.status, {
      resolvedCommitSha: body.resolvedCommitSha,
      notes: body.notes,
    });
  }

  @Get('compounding/proposals')
  @RequireModuleScope('settings', 'read')
  async listCompoundingProposals(
    @Param('businessId') businessId: string,
    @Query('windowDays') windowDays?: string,
  ) {
    return this.compounding.listProposals(
      businessId,
      windowDays ? parseInt(windowDays, 10) : undefined,
    );
  }

  @Post('compounding/proposals/:proposalId/approve')
  @RequireModuleScope('settings', 'write')
  async approveCompoundingProposal(
    @Param('businessId') businessId: string,
    @Param('proposalId') proposalId: string,
    @Body() body: DecideCompoundingProposalDto,
  ) {
    return this.compounding.approveProposal(businessId, decodeURIComponent(proposalId), {
      userId: body.userId,
      editedRule: body.editedRule,
    });
  }

  @Post('compounding/proposals/:proposalId/dismiss')
  @RequireModuleScope('settings', 'write')
  async dismissCompoundingProposal(
    @Param('businessId') businessId: string,
    @Param('proposalId') proposalId: string,
    @Body() body: DecideCompoundingProposalDto,
  ) {
    return this.compounding.dismissProposal(
      businessId,
      decodeURIComponent(proposalId),
      body.userId,
    );
  }

  @Get('compounding/priors')
  @RequireModuleScope('settings', 'read')
  async getCrossTenantPriors(@Query('windowDays') windowDays?: string) {
    return this.crossTenantPriors.computeStructuralPriors({
      windowDays: windowDays ? parseInt(windowDays, 10) : undefined,
    });
  }

  @Post('compounding/shadow-replay')
  @RequireModuleScope('settings', 'write')
  async triggerShadowReplay(@Param('businessId') businessId: string) {
    return this.compounding.requestShadowReplaySweep(businessId);
  }
}
