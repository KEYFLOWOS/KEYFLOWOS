import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { assertBusinessOwnerMember, type OwnerActor } from '../../core/auth/business-owner';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { AuditAction, TeamAuditInterceptor } from '../../core/interceptors/team-audit.interceptor';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CadenceService } from './cadence.service';
import {
  CadenceQueueQueryDto,
  CompleteCadenceEnrollmentDto,
  CreateCadenceEnrollmentDto,
  CreateCadenceRuleDto,
  CreateServiceEquipmentDto,
  ListEnrollmentsQueryDto,
  ListEquipmentQueryDto,
  UpdateCadenceEnrollmentDto,
  UpdateCadenceRuleDto,
  UpdateServiceEquipmentDto,
} from './dto/cadence.dto';

/** Owner ruling for rule edits (Q5 = A): intervals stay with the owner, as the JSON store had them. */
export const CADENCE_RULES_OWNER_ONLY = {
  code: 'CADENCE_RULES_OWNER_ONLY',
  message: 'Only the business owner can change recall and maintenance rules.',
} as const;

/**
 * ATLAS-E2 (LC-D63d): recalls, preventive maintenance, calibration, warranty,
 * renewals and rebooking on real records (packet Claude-RSCH-20261217-E2-r2,
 * spec.serverEndpoints). Every route answers 404 CAPABILITY_NOT_ENABLED while
 * the capability is off for the business (CadenceService.assertEnabled).
 *
 * Access (Q5 = A): rule writes are owner-only; daily work (equipment,
 * enrollments, mark done) needs operations:write; reads need operations:read
 * and are filtered by the member's contact visibility.
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('businesses/:businessId/cadence')
export class CadenceController {
  constructor(
    @Inject(CadenceService) private readonly cadence: CadenceService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /** AC5 first (a business without the capability answers 404 to everyone), then the owner rule. */
  private async assertRulesOwner(businessId: string, actor: OwnerActor): Promise<void> {
    await this.cadence.assertEnabled(businessId);
    await assertBusinessOwnerMember(this.prisma, businessId, actor, CADENCE_RULES_OWNER_ONLY);
  }

  // ── Rules ─────────────────────────────────────────────────────────────────

  @Get('rules')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  listRules(@Param('businessId') businessId: string) {
    return this.cadence.listRules(businessId);
  }

  @Post('rules')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'cadence_rule_changed', 'cadence_rule')
  async createRule(
    @Param('businessId') businessId: string,
    @Body() dto: CreateCadenceRuleDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertRulesOwner(businessId, req?.user);
    return this.cadence.createRule(businessId, dto);
  }

  @Patch('rules/:ruleId')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'cadence_rule_changed', 'cadence_rule')
  async updateRule(
    @Param('businessId') businessId: string,
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdateCadenceRuleDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertRulesOwner(businessId, req?.user);
    return this.cadence.updateRule(businessId, ruleId, dto);
  }

  @Delete('rules/:ruleId')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'cadence_rule_changed', 'cadence_rule')
  async deleteRule(
    @Param('businessId') businessId: string,
    @Param('ruleId') ruleId: string,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertRulesOwner(businessId, req?.user);
    return this.cadence.deleteRule(businessId, ruleId);
  }

  // ── Equipment ─────────────────────────────────────────────────────────────

  @Get('equipment')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  listEquipment(
    @Param('businessId') businessId: string,
    @Query() query: ListEquipmentQueryDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.listEquipment(businessId, { contactId: query.contactId }, req?.user?.id);
  }

  @Post('equipment')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'equipment_changed', 'service_equipment')
  createEquipment(
    @Param('businessId') businessId: string,
    @Body() dto: CreateServiceEquipmentDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.createEquipment(businessId, dto, req?.user?.id);
  }

  @Patch('equipment/:equipmentId')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'equipment_changed', 'service_equipment')
  updateEquipment(
    @Param('businessId') businessId: string,
    @Param('equipmentId') equipmentId: string,
    @Body() dto: UpdateServiceEquipmentDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.updateEquipment(businessId, equipmentId, dto, req?.user?.id);
  }

  @Post('equipment/:equipmentId/retire')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'equipment_changed', 'service_equipment')
  retireEquipment(
    @Param('businessId') businessId: string,
    @Param('equipmentId') equipmentId: string,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.retireEquipment(businessId, equipmentId, req?.user?.id);
  }

  // ── Enrollments ───────────────────────────────────────────────────────────

  @Get('enrollments')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  listEnrollments(
    @Param('businessId') businessId: string,
    @Query() query: ListEnrollmentsQueryDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.listEnrollments(
      businessId,
      { contactId: query.contactId, equipmentId: query.equipmentId, ruleId: query.ruleId },
      req?.user?.id,
    );
  }

  @Post('enrollments')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'cadence_enrollment_changed', 'cadence_enrollment')
  createEnrollment(
    @Param('businessId') businessId: string,
    @Body() dto: CreateCadenceEnrollmentDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.createEnrollment(businessId, dto, req?.user?.id);
  }

  @Patch('enrollments/:enrollmentId')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'cadence_enrollment_changed', 'cadence_enrollment')
  updateEnrollment(
    @Param('businessId') businessId: string,
    @Param('enrollmentId') enrollmentId: string,
    @Body() dto: UpdateCadenceEnrollmentDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.updateEnrollment(businessId, enrollmentId, dto, req?.user?.id);
  }

  @Delete('enrollments/:enrollmentId')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'cadence_enrollment_changed', 'cadence_enrollment')
  deleteEnrollment(
    @Param('businessId') businessId: string,
    @Param('enrollmentId') enrollmentId: string,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.deleteEnrollment(businessId, enrollmentId, req?.user?.id);
  }

  @Post('enrollments/:enrollmentId/complete')
  @RequireModuleScope('operations', 'write')
  @RateLimit(60, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('operations', 'cadence_completion_recorded', 'cadence_enrollment')
  async completeEnrollment(
    @Param('businessId') businessId: string,
    @Param('enrollmentId') enrollmentId: string,
    @Body() dto: CompleteCadenceEnrollmentDto,
    @Req() req: { user?: { id?: string } },
  ) {
    const result = await this.cadence.completeEnrollment(
      businessId,
      enrollmentId,
      { completedAt: dto.completedAt, source: 'MANUAL' },
      req?.user?.id,
    );
    // The audit row names the enrollment (TeamAuditInterceptor reads a top-level id).
    return { id: result.enrollment.id, ...result };
  }

  // ── Queue ─────────────────────────────────────────────────────────────────

  @Get('queue')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  queue(
    @Param('businessId') businessId: string,
    @Query() query: CadenceQueueQueryDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.cadence.queue(
      businessId,
      { windowDays: query.windowDays, kind: query.kind, includeNoDate: query.includeNoDate, limit: query.limit },
      req?.user?.id,
    );
  }
}
