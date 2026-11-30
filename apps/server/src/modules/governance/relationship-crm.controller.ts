import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import {
  ModuleScopeGuard,
  RequireModuleScope,
} from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { RelationshipCrmService } from './relationship-crm.service';
import type {
  CreateInterEntityReferralInput,
  InterEntityReferralStatus,
  LinkCaregiverInput,
  UpsertB2bAccountProfileInput,
} from './relationship-crm.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id.trim();
}

function assertPlainBody(body: unknown, label: string): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(`${label} payload must be a JSON object`);
  }
  return body as Record<string, unknown>;
}

/**
 * ── S2-E8 Relationship CRM Controller ──────────────────────────────────
 * Guarded REST surface for Household/Caregiver Co-Decision Links,
 * Wholesale/B2B Tier Profiles & Pricing, and Consent-Gated Inter-Entity
 * Referrals (Med Domain <-> Caribbean Hearing Solutions).
 * ───────────────────────────────────────────────────────────────────────
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('crm/businesses/:businessId/relationships')
export class RelationshipCrmController {
  constructor(
    @Inject(RelationshipCrmService)
    private readonly service: RelationshipCrmService,
  ) {}

  @Get('caregivers')
  @RequireModuleScope('crm', 'read')
  @RateLimit(60, 60_000)
  async listCaregiverLinks(
    @Param('businessId') businessId: string,
    @Query('primaryContactId') primaryContactId?: unknown,
  ) {
    let filterId: string | undefined;
    if (primaryContactId !== undefined) {
      if (typeof primaryContactId !== 'string' || primaryContactId.trim().length === 0) {
        throw new BadRequestException('primaryContactId must be a non-empty string');
      }
      filterId = primaryContactId.trim();
    }
    const data = await this.service.listCaregiverLinks(businessId, filterId);
    return { success: true, data };
  }

  @Post('caregivers')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  async linkCaregiver(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Caregiver link');
    const data = await this.service.linkCaregiverRelationship(
      businessId,
      actorId,
      payload as unknown as LinkCaregiverInput,
    );
    return { success: true, data };
  }

  @Post('caregivers/:linkId/revoke')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  async revokeCaregiver(
    @Param('businessId') businessId: string,
    @Param('linkId') linkId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Caregiver revocation');
    const reason = typeof payload.reason === 'string' ? payload.reason : '';
    const data = await this.service.revokeCaregiverRelationship(
      businessId,
      actorId,
      linkId,
      reason,
    );
    return { success: true, data };
  }

  @Put('b2b-profiles')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  async upsertB2bProfile(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'B2B account profile');
    const data = await this.service.upsertB2bAccountProfile(
      businessId,
      actorId,
      payload as unknown as UpsertB2bAccountProfileInput,
    );
    return { success: true, data };
  }

  @Get('b2b-profiles/:contactId/pricing')
  @RequireModuleScope('crm', 'read')
  @RateLimit(60, 60_000)
  async evaluateB2bPricing(
    @Param('businessId') businessId: string,
    @Param('contactId') contactId: string,
    @Query('subtotalCents') subtotalCentsRaw?: unknown,
  ) {
    if (
      typeof subtotalCentsRaw !== 'string' ||
      !/^\d+$/.test(subtotalCentsRaw.trim())
    ) {
      throw new BadRequestException('subtotalCents must be a non-negative integer');
    }
    const subtotalCents = Number.parseInt(subtotalCentsRaw.trim(), 10);
    const data = await this.service.evaluateB2bPricing(
      businessId,
      contactId,
      subtotalCents,
    );
    return { success: true, data };
  }

  @Get('referrals')
  @RequireModuleScope('crm', 'read')
  @RateLimit(60, 60_000)
  async listReferrals(@Param('businessId') businessId: string) {
    const data = await this.service.listReferrals(businessId);
    return { success: true, data };
  }

  @Post('referrals')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  async createReferral(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Inter-entity referral');
    const data = await this.service.createInterEntityReferral(
      businessId,
      actorId,
      payload as unknown as CreateInterEntityReferralInput,
    );
    return { success: true, data };
  }

  @Post('referrals/:referralId/status')
  @RequireModuleScope('crm', 'write')
  @RateLimit(30, 60_000)
  async updateReferralStatus(
    @Param('businessId') businessId: string,
    @Param('referralId') referralId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Referral status update');
    const nextStatus = payload.status as InterEntityReferralStatus;
    const notes = typeof payload.notes === 'string' ? payload.notes : undefined;
    const data = await this.service.updateReferralStatus(
      businessId,
      actorId,
      referralId,
      nextStatus,
      notes,
    );
    return { success: true, data };
  }
}
