import { Body, Controller, Get, Inject, Optional, Param, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { DeterministicRuntimeService } from '../../core/deterministic/phase-b-runtime.service';
import { GenesisCognitiveRouterService } from '../../core/deterministic/genesis-cognitive-router.service';
import { GenesisMissionOrchestratorService } from '../../core/deterministic/genesis-mission-orchestrator.service';
import {
  DeliveryQuoteDto,
  EvaluateMechanismDto,
  EvaluatePolicyDto,
  ForecastDemandEoqDto,
  ParseFinancialDocumentDto,
  SegmentCustomersRfmDto,
  SimulateCashflowRunwayDto,
  ValidateTransitionDto,
} from '../../core/deterministic/dto/deterministic.dto';

/**
 * Step 2 Runtime Wiring — Live Tenant-Isolated & Module-Scope Governed HTTP Surface
 * for CCA Deterministic Engines (E01–E08) and KEY GENESIS Mission / Mechanism Routing.
 * Zero LLM calls.
 * Lives under `modules/deterministic/` so Release 0 decorator-to-tool derivation
 * proves 1:1 parity between REST routes (`revenue:read`) and KEY tools.
 */
@Controller('deterministic')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class DeterministicController {
  constructor(
    @Inject(DeterministicRuntimeService)
    private readonly runtime: DeterministicRuntimeService,
    @Optional()
    @Inject(GenesisCognitiveRouterService)
    private readonly cognitiveRouter?: GenesisCognitiveRouterService,
    @Optional()
    @Inject(GenesisMissionOrchestratorService)
    private readonly missionOrchestrator?: GenesisMissionOrchestratorService,
  ) {}

  @Post('businesses/:businessId/simulate/cashflow-runway')
  @RequireModuleScope('revenue', 'read')
  simulateCashflow(
    @Param('businessId') businessId: string,
    @Body() dto: SimulateCashflowRunwayDto,
  ) {
    return {
      businessId,
      engine: 'E06a',
      zeroAi: true,
      result: this.runtime.simulateCashflowRunway({
        startingCash: dto.startingCash,
        monthlyRevenueMean: dto.monthlyRevenueMean,
        monthlyRevenueVolatility: dto.monthlyRevenueVolatility,
        monthlyExpenseMean: dto.monthlyExpenseMean,
        monthlyExpenseVolatility: dto.monthlyExpenseVolatility,
        horizonMonths: dto.horizonMonths,
        iterations: dto.iterations ?? 1000,
        seed: dto.seed ?? 202612,
      }),
    };
  }

  @Post('businesses/:businessId/forecast/demand-eoq')
  @RequireModuleScope('revenue', 'read')
  forecastDemandAndEoq(
    @Param('businessId') businessId: string,
    @Body() dto: ForecastDemandEoqDto,
  ) {
    const { forecast, eoq } = this.runtime.forecastDemandAndEoq({
      series: dto.series,
      seasonLength: dto.seasonLength,
      horizon: dto.horizon,
      orderingCost: dto.orderingCost,
      holdingCostPerUnitPerYear: dto.holdingCostPerUnitPerYear,
      leadTimeDays: dto.leadTimeDays,
    });
    return {
      businessId,
      engine: 'E05',
      zeroAi: true,
      forecast,
      eoq,
    };
  }

  @Post('businesses/:businessId/analytics/rfm-segments')
  @RequireModuleScope('revenue', 'read')
  segmentRfm(
    @Param('businessId') businessId: string,
    @Body() dto: SegmentCustomersRfmDto,
  ) {
    return {
      businessId,
      engine: 'E05',
      zeroAi: true,
      segments: this.runtime.segmentCustomersRfm(dto.customers),
    };
  }

  @Post('businesses/:businessId/documents/parse')
  @RequireModuleScope('revenue', 'read')
  parseDocument(
    @Param('businessId') businessId: string,
    @Body() dto: ParseFinancialDocumentDto,
  ) {
    return {
      businessId,
      engine: 'E08',
      zeroAi: true,
      documentType: dto.documentType,
      parsed: this.runtime.parseFinancialDocument(dto.documentType, dto.rawText),
    };
  }

  @Post('businesses/:businessId/spatial/delivery-quote')
  @RequireModuleScope('revenue', 'read')
  quoteDelivery(
    @Param('businessId') businessId: string,
    @Body() dto: DeliveryQuoteDto,
  ) {
    return {
      businessId,
      engine: 'E08',
      zeroAi: true,
      quote: this.runtime.quoteDelivery({
        origin: dto.origin,
        destination: dto.destination,
        zones: dto.zones,
        averageSpeedKmh: dto.averageSpeedKmh,
        prepMinutes: dto.prepMinutes,
      }),
    };
  }

  @Post('businesses/:businessId/governance/evaluate-policy')
  @RequireModuleScope('revenue', 'read')
  evaluateGovernancePolicy(
    @Param('businessId') businessId: string,
    @Body() dto: EvaluatePolicyDto,
  ) {
    const decision =
      dto.pack === 'discount_refund'
        ? this.runtime.evaluateCommercePolicy(dto.facts)
        : this.runtime.evaluateLlmEscalation(dto.facts);
    return {
      businessId,
      engine: 'E03',
      zeroAi: true,
      pack: dto.pack,
      decision,
    };
  }

  @Post('businesses/:businessId/lifecycle/validate-transition')
  @RequireModuleScope('revenue', 'read')
  validateLifecycleTransition(
    @Param('businessId') businessId: string,
    @Body() dto: ValidateTransitionDto,
  ) {
    let result;
    if (dto.machine === 'invoice') {
      result = this.runtime.evaluateInvoiceTransition(
        dto.from as Parameters<DeterministicRuntimeService['evaluateInvoiceTransition']>[0],
        dto.event as Parameters<DeterministicRuntimeService['evaluateInvoiceTransition']>[1],
        dto.context as unknown as Parameters<
          DeterministicRuntimeService['evaluateInvoiceTransition']
        >[2],
      );
    } else if (dto.machine === 'booking') {
      result = this.runtime.evaluateBookingTransition(
        dto.from as Parameters<DeterministicRuntimeService['evaluateBookingTransition']>[0],
        dto.event as Parameters<DeterministicRuntimeService['evaluateBookingTransition']>[1],
        dto.context as unknown as Parameters<
          DeterministicRuntimeService['evaluateBookingTransition']
        >[2],
      );
    } else {
      result = this.runtime.evaluateApprovalTransition(
        dto.from as Parameters<DeterministicRuntimeService['evaluateApprovalTransition']>[0],
        dto.event as Parameters<DeterministicRuntimeService['evaluateApprovalTransition']>[1],
        dto.context as unknown as Parameters<
          DeterministicRuntimeService['evaluateApprovalTransition']
        >[2],
      );
    }

    return {
      businessId,
      engine: 'E01',
      zeroAi: true,
      machine: dto.machine,
      result,
    };
  }

  @Get('businesses/:businessId/genesis/missions/:missionId')
  @RequireModuleScope('revenue', 'read')
  async getGenesisMission(
    @Param('businessId') businessId: string,
    @Param('missionId') missionId: string,
  ) {
    if (!this.missionOrchestrator) {
      throw new ServiceUnavailableException('Genesis mission orchestrator is not available');
    }
    const mission = await this.missionOrchestrator.getMission(businessId, missionId);
    return {
      businessId,
      engine: 'E01+E02',
      zeroAi: true,
      mission,
    };
  }

  @Post('businesses/:businessId/genesis/evaluate-mechanism')
  @RequireModuleScope('revenue', 'read')
  async evaluateGenesisMechanism(
    @Param('businessId') businessId: string,
    @Body() dto: EvaluateMechanismDto,
  ) {
    if (!this.cognitiveRouter) {
      throw new ServiceUnavailableException('Genesis cognitive router is not available');
    }
    const execution = await this.cognitiveRouter.execute({
      operationId: dto.operationId,
      deterministicSolve: async () => ({
        resolved: true,
        value: { operationId: dto.operationId, mode: 'deterministic_check' },
      }),
    });
    return {
      businessId,
      engine: 'E03',
      zeroAi: true,
      receipt: execution.receipt,
    };
  }
}
