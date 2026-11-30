import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import type { ConsentScope, GovernedPrivacyFlow, PrivacyTier } from './healthcare-privacy.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id.trim();
}

@Controller('governance/businesses/:businessId/privacy')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
export class HealthcarePrivacyController {
  constructor(
    @Inject(HealthcarePrivacyService) private readonly privacy: HealthcarePrivacyService,
  ) {}

  @Get()
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async getPolicy(@Param('businessId') businessId: string) {
    return this.privacy.getPolicy(businessId);
  }

  @Put('tier')
  @RequireModuleScope('settings', 'admin')
  @RateLimit(20, 60_000)
  async updatePrivacyTier(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Privacy tier payload must be a JSON object');
    }
    const b = body as {
      privacyTier: PrivacyTier;
      stripPhiFromExecutiveAggregates?: boolean;
      blockAutonomousClinicalDiagnosis?: boolean;
      blockAutonomousPrescribing?: boolean;
      requireConsentForReferral?: boolean;
    };
    return this.privacy.updatePrivacyTier(businessId, actorOf(req), b);
  }

  @Post('consents')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async grantConsent(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Consent grant payload must be a JSON object');
    }
    const b = body as {
      subjectId: string;
      scope: ConsentScope;
      expiresAt?: string | null;
      witnessRef?: string | null;
    };
    return this.privacy.grantConsent(businessId, actorOf(req), b);
  }

  @Post('consents/:consentId/revoke')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async revokeConsent(
    @Param('businessId') businessId: string,
    @Param('consentId') consentId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const reason =
      body && typeof body === 'object' && !Array.isArray(body)
        ? String((body as { reason?: unknown }).reason ?? '')
        : '';
    return this.privacy.revokeConsent(businessId, actorOf(req), consentId, reason);
  }

  @Post('kill-switch/activate')
  @RequireModuleScope('settings', 'admin')
  @RateLimit(10, 60_000)
  async activateKillSwitch(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Kill-switch payload must be a JSON object');
    }
    const b = body as { reason?: unknown; flows?: GovernedPrivacyFlow[] };
    return this.privacy.activateKillSwitch(
      businessId,
      actorOf(req),
      typeof b.reason === 'string' ? b.reason : '',
      b.flows,
    );
  }

  @Post('kill-switch/deactivate')
  @RequireModuleScope('settings', 'admin')
  @RateLimit(10, 60_000)
  async deactivateKillSwitch(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const reason =
      body && typeof body === 'object' && !Array.isArray(body) && typeof (body as { reason?: unknown }).reason === 'string'
        ? (body as { reason: string }).reason
        : '';
    return this.privacy.deactivateKillSwitch(businessId, actorOf(req), reason);
  }

  @Post('evaluate-safety')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async evaluateSafety(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    actorOf(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Safety evaluation payload must be a JSON object');
    }
    const b = body as { prompt?: unknown; flow?: GovernedPrivacyFlow };
    return this.privacy.evaluateClinicalAiSafety(businessId, {
      prompt: typeof b.prompt === 'string' ? b.prompt : '',
      flow: b.flow,
    });
  }
}
