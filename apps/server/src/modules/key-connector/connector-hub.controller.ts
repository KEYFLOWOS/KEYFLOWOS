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
import {
  ModuleScopeGuard,
  RequireModuleScope,
} from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { ConnectorHubService } from './connector-hub.service';
import type {
  ConnectorExecutionMode,
  MediaBridgeValidationInput,
  UpdateBrandMediaGuardrailsInput,
} from './connector-hub.types';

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
 * ── S2-E10 Connector Hub Controller ────────────────────────────────────
 * Guarded REST surface for 1-click connector readiness, SANDBOX/LIVE mode
 * governance, proactive token refresh planning, and Drive->CDN creative
 * media bridge validation.
 * ───────────────────────────────────────────────────────────────────────
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('key-connector/hub')
export class ConnectorHubController {
  constructor(
    @Inject(ConnectorHubService) private readonly service: ConnectorHubService,
  ) {}

  @Get('businesses/:businessId/readiness')
  @RequireModuleScope('settings', 'read')
  @RateLimit(60, 60_000)
  async getReadiness(@Param('businessId') businessId: string) {
    const data = await this.service.getHubReadiness(businessId);
    return { success: true, data };
  }

  @Get('businesses/:businessId/refresh-plan')
  @RequireModuleScope('settings', 'read')
  @RateLimit(60, 60_000)
  async getRefreshPlan(@Param('businessId') businessId: string) {
    const data = await this.service.planProactiveTokenRefresh(businessId);
    return { success: true, data };
  }

  @Get('businesses/:businessId/policy')
  @RequireModuleScope('settings', 'read')
  @RateLimit(60, 60_000)
  async getPolicy(@Param('businessId') businessId: string) {
    const data = await this.service.getPolicy(businessId);
    return { success: true, data };
  }

  @Put('businesses/:businessId/providers/:providerKey/mode')
  @RequireModuleScope('settings', 'admin')
  @RateLimit(30, 60_000)
  async setProviderMode(
    @Param('businessId') businessId: string,
    @Param('providerKey') providerKey: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Provider mode');
    if (payload.mode !== 'SANDBOX' && payload.mode !== 'LIVE') {
      throw new BadRequestException('mode must be "SANDBOX" or "LIVE"');
    }
    const data = await this.service.setProviderMode(
      businessId,
      actorId,
      providerKey,
      payload.mode as ConnectorExecutionMode,
    );
    return { success: true, data };
  }

  @Put('businesses/:businessId/media-guardrails')
  @RequireModuleScope('settings', 'admin')
  @RateLimit(30, 60_000)
  async updateBrandMediaGuardrails(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Brand media guardrails');
    const data = await this.service.updateBrandMediaGuardrails(
      businessId,
      actorId,
      payload as UpdateBrandMediaGuardrailsInput,
    );
    return { success: true, data };
  }

  @Post('businesses/:businessId/media-bridge/validate')
  @RequireModuleScope('settings', 'write')
  @RateLimit(60, 60_000)
  async validateMediaBridgeAsset(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(body, 'Media bridge validation');
    const data = await this.service.validateMediaBridgeAsset(
      businessId,
      payload as unknown as MediaBridgeValidationInput,
    );
    return { success: true, data };
  }
}
