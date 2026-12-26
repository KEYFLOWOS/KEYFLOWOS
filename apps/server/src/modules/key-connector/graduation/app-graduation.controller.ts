import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Optional,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { WebhookMappingTemplate } from '@keyflow/shared';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { BusinessGuard } from '../../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../../core/auth/module-scope.guard';
import { GuardedBusinessId } from '../../../core/auth/request-business-id';
import { assertMemberModuleLevel } from '../../../core/auth/member-module-level';
import { PrismaService } from '../../../core/prisma/prisma.service';
import {
  DecommissionAppDto,
  EvaluateGraduationDto,
  WebhookMapPreviewDto,
} from '../dto';
import { StandardWebhooksGraduationService } from './standard-webhooks-graduation.service';

const CONNECTOR_WRITER_ROLES: ReadonlySet<string> = new Set(['OWNER', 'ADMIN']);

/**
 * UH-09 — App Graduation Readiness & Standard Webhooks Preview Controller.
 *
 * Mounted at `/key-connector` behind AuthGuard + BusinessGuard + ModuleScopeGuard for the 4 UH-09
 * subpaths (`graduation/catalog`, `graduation/evaluate`, `graduation/decommission`,
 * `webhooks/map-preview`). Keeps KeyConnectorController's 10-handler pin intact.
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
@Controller('key-connector')
export class AppGraduationController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(StandardWebhooksGraduationService)
    private readonly graduationService: StandardWebhooksGraduationService = new StandardWebhooksGraduationService(),
  ) {}

  private requireGuardedTenant(businessId: string | undefined): string {
    if (!businessId) throw new ForbiddenException('businessId is required');
    return businessId;
  }

  private async requireConnectorWriter(
    businessId: string,
    user: { id?: string; role?: string } | undefined,
  ): Promise<void> {
    if (!user?.id) throw new ForbiddenException('Authentication required');
    if (user.role === 'SUPER_ADMIN') return;
    let allowed: boolean;
    try {
      const membership = await this.prisma.client.membership.findUnique({
        where: { userId_businessId: { userId: user.id, businessId } },
        select: { role: true },
      });
      allowed = !!membership && CONNECTOR_WRITER_ROLES.has(membership.role);
    } catch {
      throw new ForbiddenException('Unable to verify connector authority');
    }
    if (!allowed) {
      throw new ForbiddenException(
        'Only the business owner or an admin can evaluate app graduation or preview webhook mappings',
      );
    }
  }

  private async requireConnectorAdmin(
    businessId: string,
    user: { id?: string; role?: string } | undefined,
  ): Promise<void> {
    await this.requireConnectorWriter(businessId, user);
    await assertMemberModuleLevel(this.prisma, businessId, user, 'settings', 'admin');
  }

  @Get('graduation/catalog')
  @RequireModuleScope('settings', 'read')
  async getGraduationCatalog(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    const catalog = this.graduationService.getGraduationCatalog();
    return {
      success: true,
      data: {
        businessId,
        ...catalog,
      },
    };
  }

  @Post('graduation/evaluate')
  @RequireModuleScope('settings', 'write')
  @HttpCode(HttpStatus.OK)
  async evaluateGraduation(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Body() dto: EvaluateGraduationDto,
    @Req() req: Request & { user?: { id?: string; role?: string } },
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    await this.requireConnectorWriter(businessId, req.user);
    const result = this.graduationService.evaluatePortfolioGraduation(dto.apps);
    return {
      success: true,
      data: {
        businessId,
        ...result,
      },
    };
  }

  @Post('graduation/decommission')
  @RequireModuleScope('settings', 'admin')
  @HttpCode(HttpStatus.OK)
  async requestAppDecommission(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Body() dto: DecommissionAppDto,
    @Req() req: Request & { user?: { id?: string; role?: string } },
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    await this.requireConnectorAdmin(businessId, req.user);
    const plan = this.graduationService.requestDecommissionPlan(dto);
    return {
      success: true,
      data: {
        businessId,
        ...plan,
      },
    };
  }

  @Post('webhooks/map-preview')
  @RequireModuleScope('settings', 'write')
  @HttpCode(HttpStatus.OK)
  async previewWebhookMapping(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Body() dto: WebhookMapPreviewDto,
    @Req() req: Request & { user?: { id?: string; role?: string } },
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    await this.requireConnectorWriter(businessId, req.user);
    const result = this.graduationService.previewDeclarativeWebhookMapping({
      template: dto.template as unknown as WebhookMappingTemplate,
      payload: dto.payload,
    });
    return {
      success: result.mapping.ok,
      data: {
        businessId,
        ...result,
      },
    };
  }
}
