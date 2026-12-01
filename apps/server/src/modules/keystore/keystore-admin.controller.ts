// ─────────────────────────────────────────────────────────────────────────────
// KeyStore Service Marketplace — Admin Controller
// ─────────────────────────────────────────────────────────────────────────────

import {
  Body,
  Controller,
  ForbiddenException,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { GuardedBusinessId } from '../../core/auth/request-business-id';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { KeystoreService } from './keystore.service';
import {
  CreateListingDto,
  DeliverFilesDto,
  SendMessageDto,
  UpdateListingDto,
  UpdateOrderStatusDto,
} from './dto';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';

@HiddenModuleWrites('community', 'storefront')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
@Controller('keystore/admin')
export class KeystoreAdminController {
  constructor(private readonly keystoreService: KeystoreService) {}

  /**
   * V1-AR-ACCESS-1 (D-373): every handler serves the tenant BusinessGuard and
   * ModuleScopeGuard checked (@GuardedBusinessId(), the shared resolver:
   * params, then body, then query), and a request that names no tenant is
   * refused before the service runs.
   */
  private requireGuardedTenant(businessId: string | undefined): string {
    if (!businessId) throw new ForbiddenException('businessId is required');
    return businessId;
  }

  // ── Dashboard Stats ─────────────────────────────────────────────────────

  @RequireModuleScope('settings', 'admin')
  @Get('stats')
  async getStats(@GuardedBusinessId() guardedBusinessId: string | undefined) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getOrderStats(businessId);
  }

  // ── Order Management ────────────────────────────────────────────────────

  @RequireModuleScope('settings', 'admin')
  @Get('orders')
  async getAllOrders(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Query('status') status?: string,
    @Query('userId') userId?: string,
    @Query('listingId') listingId?: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getAllOrders(businessId, {
      status,
      userId,
      listingId,
    });
  }

  @RequireModuleScope('settings', 'admin')
  @Get('orders/:id')
  async getOrder(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getOrder(businessId, id);
  }

  @RequireModuleScope('settings', 'admin')
  @Patch('orders/:id/status')
  async updateOrderStatus(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.adminUpdateOrderStatus(
      businessId,
      id,
      dto,
      req.user.id,
    );
  }

  @RequireModuleScope('settings', 'admin')
  @Post('orders/:id/messages')
  async sendMessage(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.adminSendMessage(
      businessId,
      id,
      req.user.id,
      dto,
    );
  }

  @RequireModuleScope('settings', 'admin')
  @Post('orders/:id/deliver')
  async deliverFiles(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body() dto: DeliverFilesDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.deliverFiles(
      businessId,
      id,
      req.user.id,
      dto,
    );
  }

  // ── Listing Management ──────────────────────────────────────────────────

  @RequireModuleScope('settings', 'admin')
  @Post('listings')
  async createListing(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Body() dto: CreateListingDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.createListing(businessId, dto);
  }

  @RequireModuleScope('settings', 'admin')
  @Patch('listings/:id')
  async updateListing(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateListingDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.updateListing(businessId, id, dto);
  }

  @RequireModuleScope('settings', 'admin')
  @Delete('listings/:id/archive')
  async archiveListing(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.archiveListing(businessId, id);
  }

  @RequireModuleScope('settings', 'admin')
  @Post('listings/:id/pause')
  async pauseListing(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.pauseListing(businessId, id);
  }

  @RequireModuleScope('settings', 'admin')
  @Post('listings/:id/activate')
  async activateListing(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.activateListing(businessId, id);
  }
}
