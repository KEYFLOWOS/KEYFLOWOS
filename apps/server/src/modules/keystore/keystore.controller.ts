// ─────────────────────────────────────────────────────────────────────────────
// KeyStore Service Marketplace — Public & User Controller
// ─────────────────────────────────────────────────────────────────────────────

import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { GuardedBusinessId } from '../../core/auth/request-business-id';
import { KeystoreService } from './keystore.service';
import {
  CreateOrderDto,
  SendMessageDto,
  AcceptQuoteDto,
  RateOrderDto,
} from './dto';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';

@HiddenModuleWrites('community', 'storefront')
@UseGuards(AuthGuard, BusinessGuard)
@Controller('keystore')
export class KeystoreController {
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

  // ── Categories ──────────────────────────────────────────────────────────

  @Get('categories')
  async getCategories(@GuardedBusinessId() guardedBusinessId: string | undefined) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getCategories(businessId);
  }

  // ── Listings ────────────────────────────────────────────────────────────

  @Get('listings')
  async getListings(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Query('categoryId') categoryId?: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getListings(businessId, categoryId);
  }

  @Get('listings/:slug')
  async getListingBySlug(
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('slug') slug: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getListingBySlug(businessId, slug);
  }

  // ── Orders ──────────────────────────────────────────────────────────────

  @Post('orders')
  async createOrder(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Body() dto: CreateOrderDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.createOrder(businessId, req.user.id, dto);
  }

  @Get('orders')
  async getMyOrders(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getUserOrders(businessId, req.user.id);
  }

  @Get('orders/:id')
  async getOrder(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.getOrder(businessId, id, req.user.id);
  }

  @Post('orders/:id/messages')
  async sendMessage(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.sendMessage(
      businessId,
      id,
      req.user.id,
      dto,
    );
  }

  @Post('orders/:id/accept-quote')
  async acceptQuote(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body() dto: AcceptQuoteDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.acceptQuote(
      businessId,
      id,
      req.user.id,
      dto,
    );
  }

  @Post('orders/:id/cancel')
  async cancelOrder(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.cancelOrder(
      businessId,
      id,
      req.user.id,
      reason,
    );
  }

  @Post('orders/:id/rate')
  async rateOrder(
    @Request() req: { user: { id: string } },
    @GuardedBusinessId() guardedBusinessId: string | undefined,
    @Param('id') id: string,
    @Body() dto: RateOrderDto,
  ) {
    const businessId = this.requireGuardedTenant(guardedBusinessId);
    return this.keystoreService.rateOrder(
      businessId,
      id,
      req.user.id,
      dto,
    );
  }
}
