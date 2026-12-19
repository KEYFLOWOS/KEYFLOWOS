import { Body, Controller, Get, Inject, Param, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { AuditAction, TeamAuditInterceptor } from '../../core/interceptors/team-audit.interceptor';
import { CrmRateLimit, CrmRateLimitGuard } from '../crm/guards/rate-limit.guard';
import { InventoryLotsService } from './inventory-lots.service';
import {
  PreviewLotAllocationDto,
  SetProductUnitsDto,
  ChangeInventoryLotStatusDto,
  WriteOffInventoryLotDto,
} from './dto/inventory-lots.dto';

/**
 * ATLAS-E5 (CAP-LOT-EXPIRY-UOM; packet Claude-RSCH-20261217-E5-r2) lot routes, beside the existing
 * inventory routes of MarketplaceController and under the same scopes (packet rolesAndAccess):
 * reads, trace and the FEFO preview need storefront read; status changes and write-offs need
 * storefront write and are audited. The reusable-capabilities owner-only rule is not carried over.
 */
@Controller('marketplace')
@UseGuards(AuthGuard, BusinessGuard, CrmRateLimitGuard, ModuleScopeGuard)
export class InventoryLotsController {
  constructor(@Inject(InventoryLotsService) private readonly lots: InventoryLotsService) {}

  @RequireModuleScope('storefront', 'read')
  @Get('businesses/:businessId/inventory/lots')
  listLots(
    @Param('businessId') businessId: string,
    @Query('productId') productId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
    @Query('lotNumber') lotNumber?: string,
    @Query('expiringWithinDays') expiringWithinDays?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.lots.listLots(businessId, { productId, warehouseId, status, lotNumber, expiringWithinDays, page, pageSize });
  }

  @CrmRateLimit(60, 60_000)
  @RequireModuleScope('storefront', 'read')
  @Post('businesses/:businessId/inventory/lots/preview-allocation')
  previewAllocation(@Param('businessId') businessId: string, @Body() body: PreviewLotAllocationDto) {
    return this.lots.previewAllocation(businessId, body);
  }

  @RequireModuleScope('storefront', 'read')
  @Get('businesses/:businessId/inventory/lots/:lotId/trace')
  traceLot(@Param('businessId') businessId: string, @Param('lotId') lotId: string) {
    return this.lots.traceLot(businessId, lotId);
  }

  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('storefront', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('storefront', 'inventory_lot_status_changed', 'inventory_lot')
  // A dedicated action route, not a generic PATCH: the status machine (RECALLED one-way) lives in
  // InventoryLotsService.updateLotStatus, and no update DTO of a lot accepts a status.
  @Post('businesses/:businessId/inventory/lots/:lotId/status')
  updateLotStatus(
    @Param('businessId') businessId: string,
    @Param('lotId') lotId: string,
    @Body() body: ChangeInventoryLotStatusDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.lots.updateLotStatus(businessId, lotId, body, req?.user?.id);
  }

  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('storefront', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('storefront', 'inventory_lot_written_off', 'inventory_lot')
  @Post('businesses/:businessId/inventory/lots/:lotId/write-off')
  writeOffLot(
    @Param('businessId') businessId: string,
    @Param('lotId') lotId: string,
    @Body() body: WriteOffInventoryLotDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.lots.writeOffLot(businessId, lotId, body, req?.user?.id);
  }
}

/**
 * ATLAS-E5 product units (Q1 = A: available to every business), beside the product routes of
 * CommerceController and under the product scopes: revenue read to read, revenue write to change
 * (audited).
 */
@Controller('commerce')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class ProductUnitsController {
  constructor(@Inject(InventoryLotsService) private readonly lots: InventoryLotsService) {}

  @RequireModuleScope('revenue', 'read')
  @Get('businesses/:businessId/products/:productId/units')
  getProductUnits(@Param('businessId') businessId: string, @Param('productId') productId: string) {
    return this.lots.getProductUnits(businessId, productId);
  }

  @RequireModuleScope('revenue', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('revenue', 'product_units_updated', 'product')
  @Put('businesses/:businessId/products/:productId/units')
  setProductUnits(
    @Param('businessId') businessId: string,
    @Param('productId') productId: string,
    @Body() body: SetProductUnitsDto,
  ) {
    return this.lots.setProductUnits(businessId, productId, body);
  }
}
