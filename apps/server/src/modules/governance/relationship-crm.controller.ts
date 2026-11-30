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
  CaregiverLinkStatus,
  CreateInterEntityReferralInput,
  InterEntityReferralStatus,
  LinkCaregiverInput,
  UpsertB2bAccountProfileInput,
} from './relationship-crm.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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
  const proto = Object.getPrototypeOf(body);
  if (proto !== Object.prototype && proto !== null) {
    throw new BadRequestException(`${label} payload must be a plain JSON object`);
  }
  const rec = body as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new BadRequestException(`${label} payload contains a forbidden key`);
    }
  }
  return rec;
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
    @Query('status') statusRaw?: unknown,
  ) {
    let filterId: string | undefined;
    if (primaryContactId !== undefined) {
      if (typeof primaryContactId !== 'string' || primaryContactId.trim().length === 0) {
        throw new BadRequestException('primaryContactId must be a non-empty string');
      }
      filterId = primaryContactId.trim();
    }
    let filterStatus: CaregiverLinkStatus | undefined;
    if (statusRaw !== undefined) {
      if (typeof statusRaw !== 'string' || (statusRaw !== 'ACTIVE' && statusRaw !== 'REVOKED')) {
        throw new BadRequestException('status must be ACTIVE or REVOKED');
      }
      filterStatus = statusRaw;
    }
    const data = await this.service.listCaregiverLinks(
      businessId,
      filterId,
      filterStatus,
    );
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
    if (typeof payload.reason !== 'string') {
      throw new BadRequestException('reason must be a string');
    }
    const data = await this.service.revokeCaregiverRelationship(
      businessId,
      actorId,
      linkId,
      payload.reason,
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
    if (
      payload.notes !== undefined &&
      payload.notes !== null &&
      typeof payload.notes !== 'string'
    ) {
      throw new BadRequestException('notes must be a string');
    }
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
