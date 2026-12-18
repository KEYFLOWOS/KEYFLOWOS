import { Body, Controller, Get, Inject, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import type { OwnerActor } from '../../core/auth/business-owner';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { BusinessCapabilityProfileService } from './business-capability-profile.service';
import {
  ActivateCapabilityPackDto,
  AdjustCapabilityDto,
  CapabilityHistoryQueryDto,
  PreviewCapabilityPackDto,
} from './dto/capability-profile.dto';

/**
 * ATLAS-E6 CAP-ARCHETYPE-PACKS (packet Claude-RSCH-20261217-E6-r2, spec.server.endpoints):
 * the per-business capability profile and its owner actions.
 *
 *   GET  capability-profile                 any member (draws their menu); no engine data
 *   POST capability-profile/preview         owner or SUPER_ADMIN (settings:write): diff + row counts
 *   POST reusable-capabilities/archetypes/activate   owner or SUPER_ADMIN (settings:write); path kept
 *   PUT  capability-profile/:capabilityId   owner or SUPER_ADMIN (settings:write): one adjustment (OQ3=B)
 *   GET  capability-profile/history         owner or SUPER_ADMIN (settings:read; E1 Q4=A)
 *
 * The owner checks run in BusinessCapabilityProfileService before anything is
 * read or written (D-11; core/config/d11-owner-writes.spec.ts).
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('businesses/:businessId')
export class BusinessCapabilityProfileController {
  constructor(
    @Inject(BusinessCapabilityProfileService) private readonly profiles: BusinessCapabilityProfileService,
  ) {}

  @Get('capability-profile')
  @RateLimit(120, 60_000)
  async getProfile(@Param('businessId') businessId: string) {
    return this.profiles.getPublicProfile(businessId);
  }

  @Post('capability-profile/preview')
  @RequireModuleScope('settings', 'write')
  @RateLimit(30, 60_000)
  async preview(
    @Param('businessId') businessId: string,
    @Body() dto: PreviewCapabilityPackDto,
    @Req() req: { user?: OwnerActor },
  ) {
    return this.profiles.preview(businessId, req?.user, dto);
  }

  @Post('reusable-capabilities/archetypes/activate')
  @RequireModuleScope('settings', 'write')
  @RateLimit(20, 60_000)
  async activate(
    @Param('businessId') businessId: string,
    @Body() dto: ActivateCapabilityPackDto,
    @Req() req: { user?: OwnerActor },
  ) {
    return this.profiles.activatePack(businessId, req?.user, dto);
  }

  @Get('capability-profile/history')
  @RequireModuleScope('settings', 'read')
  @RateLimit(30, 60_000)
  async history(
    @Param('businessId') businessId: string,
    @Query() query: CapabilityHistoryQueryDto,
    @Req() req: { user?: OwnerActor },
  ) {
    return this.profiles.history(businessId, req?.user, query?.page ?? 1);
  }

  @Put('capability-profile/:capabilityId')
  @RequireModuleScope('settings', 'write')
  @RateLimit(20, 60_000)
  async adjust(
    @Param('businessId') businessId: string,
    @Param('capabilityId') capabilityId: string,
    @Body() dto: AdjustCapabilityDto,
    @Req() req: { user?: OwnerActor },
  ) {
    return this.profiles.adjustCapability(businessId, req?.user, capabilityId, dto);
  }
}
