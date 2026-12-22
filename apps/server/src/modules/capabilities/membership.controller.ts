import {
  BadRequestException,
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
import type { MembershipStanding } from '@keyflow/shared';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { assertMemberModuleLevel, memberModuleLevel } from '../../core/auth/member-module-level';
import { LEVEL_RANK } from '../../core/authority/module-vocabulary';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { AuditAction, TeamAuditInterceptor } from '../../core/interceptors/team-audit.interceptor';
import { PrismaService } from '../../core/prisma/prisma.service';
import { MAX_MEMBER_PAGE, MembershipService, type MembershipActor } from './membership.service';
import {
  CreateAssociationMemberDto,
  CreateCommitteeDto,
  CreateCommitteeSeatDto,
  CreateMembershipPlanDto,
  SuspendAssociationMemberDto,
  UpdateAssociationMemberDto,
  UpdateCommitteeDto,
  UpdateCommitteeSeatDto,
  UpdateMembershipPlanDto,
} from './dto/membership.dto';

type ActorRequest = { user?: MembershipActor };

/**
 * AC-15 (PR 709 review): paid-through moves standing and voting and is what dues payments set, and
 * the plan decides the dues owed, so changing either needs revenue:write on top of the route's
 * crm:write (the same 403 ModuleScopeGuard answers).
 */
export async function assertDuesWriter(prisma: PrismaService, businessId: string, req: ActorRequest): Promise<void> {
  await assertMemberModuleLevel(prisma, businessId, req?.user, 'revenue', 'write');
}

const STANDINGS: readonly MembershipStanding[] = ['ACTIVE', 'GRACE_PERIOD', 'LAPSED', 'SUSPENDED'];

/**
 * ATLAS-E4 (LC-D57d E4 part B, CAP-SPLIT-PAYER-AND-DUES, packet Claude-RSCH-20261217-E4-r2
 * spec.api.partB): the association membership register.
 *
 * Access (spec.rolesAndAccess, canonical modules only): members, committees and seats are crm
 * (read crm:read, write crm:write); dues plans are read with crm:read but their amounts are
 * answered only with revenue:read, and plans are written with revenue:write (AC-15). No write is
 * owner-only. Every write leaves a team audit row (TeamAuditInterceptor). Free text is refused by
 * the Non-PHI guard in NON_PHI_PRACTICE workspaces (AC-13, in the service).
 *
 * Not here yet (remainder, see the PR body): the per-business part gate (E6 CapabilityGuard, 404
 * when the membership part is off), dues billing, CE activities/awards/certificates and part A.
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('businesses/:businessId/membership')
export class MembershipController {
  constructor(
    @Inject(MembershipService) private readonly membership: MembershipService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  // ----- plans ---------------------------------------------------------------

  @Get('plans')
  @RequireModuleScope('crm', 'read')
  @RateLimit(120, 60_000)
  async listPlans(@Param('businessId') businessId: string, @Req() req: ActorRequest) {
    const revenue = await memberModuleLevel(this.prisma, businessId, req?.user, 'revenue');
    return this.membership.listPlans(businessId, LEVEL_RANK[revenue] >= LEVEL_RANK.read);
  }

  @Post('plans')
  @RequireModuleScope('revenue', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('revenue', 'membership_plan_created', 'membership_plan')
  async createPlan(
    @Param('businessId') businessId: string,
    @Body() body: CreateMembershipPlanDto,
    @Req() req: ActorRequest,
  ) {
    await this.membership.assertSuperAdminIsMember(businessId, req?.user);
    return this.membership.createPlan(businessId, body);
  }

  @Patch('plans/:planId')
  @RequireModuleScope('revenue', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('revenue', 'membership_plan_updated', 'membership_plan')
  async updatePlan(
    @Param('businessId') businessId: string,
    @Param('planId') planId: string,
    @Body() body: UpdateMembershipPlanDto,
    @Req() req: ActorRequest,
  ) {
    await this.membership.assertSuperAdminIsMember(businessId, req?.user);
    return this.membership.updatePlan(businessId, planId, body);
  }

  // ----- members -------------------------------------------------------------

  @Get('members')
  @RequireModuleScope('crm', 'read')
  @RateLimit(120, 60_000)
  listMembers(
    @Param('businessId') businessId: string,
    @Query('standing') standing?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    let filter: MembershipStanding | undefined;
    if (standing !== undefined && standing !== '') {
      if (!(STANDINGS as readonly string[]).includes(standing)) {
        throw new BadRequestException('standing must be ACTIVE, GRACE_PERIOD, LAPSED or SUSPENDED');
      }
      filter = standing as MembershipStanding;
    }
    let take: number | undefined;
    if (limit !== undefined && limit !== '') {
      if (!/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > MAX_MEMBER_PAGE) {
        throw new BadRequestException(`limit must be a whole number from 1 to ${MAX_MEMBER_PAGE}`);
      }
      take = Number(limit);
    }
    if (cursor !== undefined && cursor !== '' && !/^[A-Za-z0-9_-]{1,64}$/.test(cursor)) {
      throw new BadRequestException('cursor is not a valid member list cursor');
    }
    return this.membership.listMembers(businessId, {
      standing: filter,
      limit: take,
      cursor: cursor || undefined,
    });
  }

  @Get('members/:memberId')
  @RequireModuleScope('crm', 'read')
  @RateLimit(120, 60_000)
  getMember(@Param('businessId') businessId: string, @Param('memberId') memberId: string) {
    return this.membership.getMember(businessId, memberId);
  }

  @Post('members')
  @RequireModuleScope('crm', 'write')
  @RateLimit(60, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'association_member_created', 'association_member')
  async createMember(
    @Param('businessId') businessId: string,
    @Body() body: CreateAssociationMemberDto,
    @Req() req: ActorRequest,
  ) {
    if (body.paidThrough !== undefined) await assertDuesWriter(this.prisma, businessId, req);
    return this.membership.createMember(businessId, body);
  }

  @Patch('members/:memberId')
  @RequireModuleScope('crm', 'write')
  @RateLimit(60, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'association_member_updated', 'association_member')
  async updateMember(
    @Param('businessId') businessId: string,
    @Param('memberId') memberId: string,
    @Body() body: UpdateAssociationMemberDto,
    @Req() req: ActorRequest,
  ) {
    if (body.paidThrough !== undefined || body.planId !== undefined) await assertDuesWriter(this.prisma, businessId, req);
    return this.membership.updateMember(businessId, memberId, body);
  }

  @Delete('members/:memberId')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'association_member_removed', 'association_member')
  removeMember(@Param('businessId') businessId: string, @Param('memberId') memberId: string) {
    return this.membership.removeMember(businessId, memberId);
  }

  @Post('members/:memberId/suspend')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'association_member_suspended', 'association_member')
  suspendMember(
    @Param('businessId') businessId: string,
    @Param('memberId') memberId: string,
    @Body() body: SuspendAssociationMemberDto,
  ) {
    return this.membership.suspendMember(businessId, memberId, body.reason);
  }

  @Post('members/:memberId/reinstate')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'association_member_reinstated', 'association_member')
  reinstateMember(@Param('businessId') businessId: string, @Param('memberId') memberId: string) {
    return this.membership.reinstateMember(businessId, memberId);
  }

  // ----- committees and seats -----------------------------------------------

  @Get('committees')
  @RequireModuleScope('crm', 'read')
  @RateLimit(120, 60_000)
  listCommittees(@Param('businessId') businessId: string) {
    return this.membership.listCommittees(businessId);
  }

  @Post('committees')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'committee_created', 'committee')
  createCommittee(@Param('businessId') businessId: string, @Body() body: CreateCommitteeDto) {
    return this.membership.createCommittee(businessId, body);
  }

  @Patch('committees/:committeeId')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'committee_updated', 'committee')
  updateCommittee(
    @Param('businessId') businessId: string,
    @Param('committeeId') committeeId: string,
    @Body() body: UpdateCommitteeDto,
  ) {
    return this.membership.updateCommittee(businessId, committeeId, body);
  }

  @Get('committees/:committeeId/seats')
  @RequireModuleScope('crm', 'read')
  @RateLimit(120, 60_000)
  listSeats(@Param('businessId') businessId: string, @Param('committeeId') committeeId: string) {
    return this.membership.listSeats(businessId, committeeId);
  }

  @Post('committees/:committeeId/seats')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'committee_seat_created', 'committee_seat')
  addSeat(
    @Param('businessId') businessId: string,
    @Param('committeeId') committeeId: string,
    @Body() body: CreateCommitteeSeatDto,
  ) {
    return this.membership.addSeat(businessId, committeeId, body);
  }

  @Patch('committees/:committeeId/seats/:seatId')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('crm', 'committee_seat_updated', 'committee_seat')
  updateSeat(
    @Param('businessId') businessId: string,
    @Param('committeeId') committeeId: string,
    @Param('seatId') seatId: string,
    @Body() body: UpdateCommitteeSeatDto,
  ) {
    return this.membership.updateSeat(businessId, committeeId, seatId, body);
  }
}
