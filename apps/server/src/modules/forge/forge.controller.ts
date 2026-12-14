import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import type { OwnerActor } from '../../core/auth/business-owner';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { EvaluateForgeGatesDto, ForgeBlueprintPayloadDto } from './dto/forge.dto';
import { ForgeService } from './forge.service';

@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('businesses/:businessId/forge')
export class ForgeController {
  constructor(@Inject(ForgeService) private readonly forge: ForgeService) {}

  @Get('templates')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  listTemplates() {
    return { templates: this.forge.listTemplates() };
  }

  @Get('blueprints')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async listBlueprints(@Param('businessId') businessId: string) {
    const blueprints = await this.forge.listSavedBlueprints(businessId);
    return { businessId, count: blueprints.length, blueprints };
  }

  @Post('validate')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  validate(
    @Param('businessId') businessId: string,
    @Body() dto: ForgeBlueprintPayloadDto,
  ) {
    return this.forge.validate(businessId, dto.blueprint);
  }

  @Post('compile')
  @RequireModuleScope('operations', 'read')
  @RateLimit(30, 60_000)
  compile(
    @Param('businessId') businessId: string,
    @Body() dto: ForgeBlueprintPayloadDto,
  ) {
    return this.forge.compile(businessId, dto.blueprint);
  }

  @Post('evaluate-gates')
  @RequireModuleScope('operations', 'read')
  @RateLimit(30, 60_000)
  evaluateGates(
    @Param('businessId') businessId: string,
    @Body() dto: EvaluateForgeGatesDto,
  ) {
    return this.forge.evaluateGates(
      businessId,
      dto.blueprint,
      dto.gateResults,
      dto.negativeControlsExecuted,
      dto.spend,
      dto.commitSha,
    );
  }

  @Post('blueprints')
  @RequireModuleScope('settings', 'write')
  @RateLimit(20, 60_000)
  async saveBlueprint(
    @Param('businessId') businessId: string,
    @Body() dto: ForgeBlueprintPayloadDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.forge.assertForgeOwner(businessId, req?.user);
    return this.forge.saveBlueprint(businessId, dto.blueprint);
  }
}
