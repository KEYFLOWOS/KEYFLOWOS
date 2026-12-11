// @keyflow:dormant — UI surface gated by featureFlags (KEY-9 cleanup target).
import { Controller, Get, Param, Inject, UseGuards } from '@nestjs/common';
import { MarketplaceService } from './marketplace.service';
import { PublicRateLimitGuard, PublicRateLimit } from '../../core/guards/public-rate-limit.guard';
import { Public } from '../../core/auth/public.decorator';

@Controller('marketplace')
export class MarketplacePublicController {
  constructor(@Inject(MarketplaceService) private readonly marketplaceService: MarketplaceService) {}

  // V1-AR-ACCESS-2 (AR-08, D-375): the anonymous tracking read carries the public
  // rate limit, like the other public routes; the token is the credential and the
  // answer is the customer projection (MarketplaceService.getOrderByToken).
  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(30, 60_000)
  @Public('Public order status lookup via cryptographic token')
  @Get('order-status/:token')
  getPublicOrderStatus(@Param('token') token: string) {
    return this.marketplaceService.getOrderByToken(token);
  }
}
