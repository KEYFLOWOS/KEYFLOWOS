import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Optional,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { SovereignRailAdapterKey } from '@keyflow/shared';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { BusinessGuard } from '../../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../../core/auth/module-scope.guard';
import { GuardedBusinessId } from '../../../core/auth/request-business-id';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { ValidateSovereignRailConfigDto } from '../dto';
import { SovereignRailAdapterRegistry } from './sovereign-rail-adapter.registry';

const CONNECTOR_WRITER_ROLES: ReadonlySet<string> = new Set(['OWNER', 'ADMIN']);

const SOVEREIGN_RAIL_PORTS = [
  {
    port: 'identity_calendar_comms',
    label: 'Identity, Calendar & Comms',
    description:
      'Delta-cursor sync for mail, calendars, and contacts across Microsoft 365 Graph and Apple iCloud CalDAV/CardDAV.',
  },
  {
    port: 'tabular_sheets',
    label: 'Tabular Spreadsheets (2-Way)',
    description:
      'Live 2-way Google Sheets row sync with _keyflow_id provenance and OWASP formula-injection neutralization.',
  },
  {
    port: 'commerce_pos',
    label: 'Commerce & POS',
    description:
      'Exact integer-cent order, payment, and receipt ingestion for WooCommerce, Square POS, and Loyverse POS.',
  },
  {
    port: 'treasury_payout',
    label: 'Treasury & Caribbean Card Acquiring',
    description:
      'Multi-currency treasury and settlement reconciliation for Wise Business and First Atlantic Commerce PowerTranz 3DS2.',
  },
] as const;

/**
 * UH-08 — Sovereign Rail Canonical Ports Controller.
 *
 * Mounted at `/key-connector/sovereign-rails` behind AuthGuard + BusinessGuard + ModuleScopeGuard.
 * Every handler binds `@GuardedBusinessId()` and enforces `requireGuardedTenant`;
 * config validation requires OWNER/ADMIN authority + `settings:admin` scope and never echoes secrets.
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
@Controller('key-connector/sovereign-rails')
export class SovereignRailsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(SovereignRailAdapterRegistry)
    private readonly sovereignRails: SovereignRailAdapterRegistry = new SovereignRailAdapterRegistry(),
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
        'Only the business owner or an admin can validate or manage sovereign rail connections',
      );
    }
  }

  @Get()
  @RequireModuleScope('settings', 'read')
  async getSovereignRails(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Query('port') port?: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    const allAdapters = this.sovereignRails.listAdapters();
    const adapters = port
      ? allAdapters.filter((adapter) => adapter.port === port)
      : allAdapters;
    return {
      success: true,
      data: {
        businessId,
        ports: SOVEREIGN_RAIL_PORTS,
        adapters,
      },
    };
  }

  @Post(':adapterKey/validate-config')
  @RequireModuleScope('settings', 'admin')
  @HttpCode(HttpStatus.OK)
  async validateSovereignRailConfig(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('adapterKey') adapterKey: string,
    @Body() dto: ValidateSovereignRailConfigDto,
    @Req() req: Request & { user?: { id?: string; role?: string } },
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    await this.requireConnectorWriter(businessId, req.user);
    const result = this.sovereignRails.validateConfig(
      adapterKey as SovereignRailAdapterKey,
      dto.authData ?? {},
      dto.settings,
    );
    return {
      success: result.ok,
      data: {
        adapterKey,
        ok: result.ok,
        missingFields: result.missingFields,
        error: result.error,
      },
    };
  }
}
