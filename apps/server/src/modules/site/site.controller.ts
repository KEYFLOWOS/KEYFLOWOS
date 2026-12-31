import { BadRequestException, Delete, ForbiddenException, NotFoundException, Optional, Controller, Get, Put, Post, Patch, Param, Body, Query, Inject, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { readVisitorIdFromRequest } from '../../core/utils/visitor-cookie';
import { SiteService } from './site.service';
import {
  ConnectCustomDomainDto,
  CreatePromoCodeDto,
  ImportExternalWebsiteDto,
  SiteAnalyticsDayDto,
  SiteCheckoutDto,
  SiteConsentDto,
  SiteCustomerEmailDto,
  SiteTrackEventDto,
  StartStorefrontCheckoutActionDto,
  SubmitProductReviewDto,
  SubmitQualificationAnswersDto,
  SubmitSiteIntakeDto,
  UpdateIntakeStatusDto,
  UpdateProductReviewModerationDto,
  UpdateStoreOrderStatusDto,
  ValidatePromoCodeDto,
} from './dto/site.dto';
import { CHECKOUT_IN_FLIGHT_RETRY_AFTER_S, CheckoutInFlightException, StoreOrderService } from './store-order.service';
import { PromoCodeService } from './promo-code.service';
import { IntakeService } from './intake.service';
import { QualificationService } from './qualification.service';
import { StorefrontConversionService } from './storefront-conversion.service';
import { CustomerReferralService } from './customer-referral.service';
import { CaseStudyService } from './case-study.service';
import {
  BrandSiteSetupService,
  type ConfigureWebsiteInput,
  type CreateBookableServiceInput,
  type GenerateLogoInput,
  type SetupBrandKitInput,
} from './brand-site-setup.service';
import { CustomDomainService } from './custom-domain.service';
import { ExternalWebsiteImporterService } from './external-website-importer.service';
import { PaymentsService } from '../payments/payments.service';
import {
  STOREFRONT_CHECKOUT_METHODS,
  isOfflineCheckoutMethod,
  normalizeStorefrontMethod,
  storefrontMethodUnsupported,
} from '../payments/storefront-checkout-methods';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { PlanLimitGuard, RequirePlanLimit } from '../subscriptions/plan-limit.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { PublicRateLimitGuard, PublicRateLimit } from '../../core/guards/public-rate-limit.guard';
import { HoneypotGuard, Honeypot } from '../../core/guards/honeypot.guard';
import { sanitize, sanitizeObject } from '../../core/utils/sanitize';
import { Public } from '../../core/auth/public.decorator';
import { LEAD_FORMS_PORT, type LeadFormsPort } from '../../core/ports/platform-ports';

/** The member a request acts for, as AuthMiddleware attaches it (read by the revenue-read checks below). */
function requestActor(req: Request): { id?: string; role?: string } | undefined {
  return (req as Request & { user?: { id?: string; role?: string } }).user;
}

@Controller('site')
export class SiteController {
  constructor(
    @Inject(SiteService) private readonly siteService: SiteService,
    @Inject(StoreOrderService) private readonly storeOrderService: StoreOrderService,
    @Inject(PromoCodeService) private readonly promoCodeService: PromoCodeService,
    @Inject(IntakeService) private readonly intakeService: IntakeService,
    @Inject(QualificationService) private readonly qualificationService: QualificationService,
    @Inject(CustomerReferralService) private readonly customerReferralService: CustomerReferralService,
    @Inject(CaseStudyService) private readonly caseStudyService: CaseStudyService,
    @Inject(PaymentsService) private readonly paymentsService: PaymentsService,
    @Inject(StorefrontConversionService) private readonly conversionService: StorefrontConversionService,
    @Optional() @Inject(BrandSiteSetupService) private readonly brandSiteSetup?: BrandSiteSetupService,
    @Optional() @Inject(CustomDomainService) private readonly customDomains?: CustomDomainService,
    @Optional() @Inject(ExternalWebsiteImporterService) private readonly websiteImporter?: ExternalWebsiteImporterService,
    @Optional() @Inject(LEAD_FORMS_PORT) private readonly leadFormsService?: LeadFormsPort,
  ) {}

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/brand/generate-logo')
  generateBrandLogo(
    @Param('businessId') businessId: string,
    @Body() body: GenerateLogoInput,
  ) {
    if (!this.brandSiteSetup) throw new BadRequestException('BrandSiteSetupService unavailable');
    return this.brandSiteSetup.generateLogo(businessId, body ?? {});
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Put('businesses/:businessId/brand-kit')
  setupBrandKit(
    @Param('businessId') businessId: string,
    @Body() body: SetupBrandKitInput,
    @Req() req: Request,
  ) {
    if (!this.brandSiteSetup) throw new BadRequestException('BrandSiteSetupService unavailable');
    return this.brandSiteSetup.setupBrandKit(businessId, body ?? {}, requestActor(req));
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/website/setup')
  configureAndPublishWebsite(
    @Param('businessId') businessId: string,
    @Body() body: ConfigureWebsiteInput,
    @Req() req: Request,
  ) {
    if (!this.brandSiteSetup) throw new BadRequestException('BrandSiteSetupService unavailable');
    return this.brandSiteSetup.configureAndPublishWebsite(businessId, body ?? {}, requestActor(req));
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/website/services')
  createWebsiteBookableService(
    @Param('businessId') businessId: string,
    @Body() body: CreateBookableServiceInput,
  ) {
    if (!this.brandSiteSetup) throw new BadRequestException('BrandSiteSetupService unavailable');
    return this.brandSiteSetup.createBookableService(businessId, body);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'read')
  @Get('businesses/:businessId/domains')
  getCustomDomain(@Param('businessId') businessId: string) {
    if (!this.customDomains) throw new BadRequestException('CustomDomainService unavailable');
    return this.customDomains.getDomainStatus(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/domains')
  connectCustomDomain(
    @Param('businessId') businessId: string,
    @Body() body: ConnectCustomDomainDto,
  ) {
    if (!this.customDomains) throw new BadRequestException('CustomDomainService unavailable');
    return this.customDomains.connectDomain(businessId, body?.domain ?? '');
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/domains/verify')
  verifyCustomDomain(@Param('businessId') businessId: string) {
    if (!this.customDomains) throw new BadRequestException('CustomDomainService unavailable');
    return this.customDomains.verifyDomain(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Delete('businesses/:businessId/domains')
  removeCustomDomain(@Param('businessId') businessId: string) {
    if (!this.customDomains) throw new BadRequestException('CustomDomainService unavailable');
    return this.customDomains.removeDomain(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/website/import')
  importExternalWebsite(
    @Param('businessId') businessId: string,
    @Body() body: ImportExternalWebsiteDto,
  ) {
    if (!this.websiteImporter) throw new BadRequestException('ExternalWebsiteImporterService unavailable');
    return this.websiteImporter.importWebsite(businessId, body?.url ?? '', { persist: body?.persist });
  }

  // FU-SITE-ANALYTICS-REVENUE-SCOPE (D-100, D-234; security review M2): each
  // row's revenue and orders are withheld from a member without revenue read.
  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/conversion-funnel/daily')
  async getConversionFunnelDaily(
    @Param('businessId') businessId: string,
    @Req() req: Request,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('kind') kind?: 'overall' | 'product' | 'service',
    @Query('refId') refId?: string,
  ) {
    const readsRevenue = await this.siteService.readsRevenue(businessId, requestActor(req));
    return this.conversionService.getFunnelForReader(businessId, readsRevenue, {
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      kind,
      refId,
    });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/conversion-funnel/aggregate')
  async aggregateConversionFunnel(
    @Param('businessId') businessId: string,
    @Body() body: SiteAnalyticsDayDto,
  ) {
    const day = body?.day ? new Date(body.day) : new Date();
    const upserts = await this.conversionService.aggregateDay(businessId, day);
    return { ok: true, day: day.toISOString().slice(0, 10), upserts };
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/abandoned-carts/detect')
  async detectAbandonedCarts(@Param('businessId') businessId: string) {
    return this.conversionService.detectAbandonedCarts(businessId);
  }

  @Public('Public site module health probe endpoint')
  @Get('health')
  health() {
    return { status: 'ok', module: 'site' };
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/storefront')
  getStorefrontConfig(@Param('businessId') businessId: string) {
    return this.siteService.getStorefrontConfig(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, PlanLimitGuard)
  @RequireModuleScope('storefront', 'write')
  @RequirePlanLimit('online_store')
  @Put('businesses/:businessId/storefront')
  updateStorefrontConfig(
    @Param('businessId') businessId: string,
    @Body() config: Record<string, unknown>,
  ) {
    return this.siteService.updateStorefrontConfig(businessId, config);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(30, 60_000)
  @Public('Public storefront site configuration lookup by slug (plus verified custom-domain/TLS & active lead-form dispatch)')
  @Get('storefront/public/:slug')
  async getPublicStorefront(
    @Param('slug') slug: string,
    @Query('host') host?: string,
    @Query('domain') domain?: string,
    @Query('formId') formId?: string,
  ) {
    if (slug === '__domain__') {
      if (!host?.trim() || !this.customDomains) throw new BadRequestException('host query parameter is required');
      const resolved = await this.customDomains.resolveVerifiedHost(host);
      if (!resolved) throw new NotFoundException('Custom domain not verified');
      return resolved;
    }
    if (slug === '__tls__') {
      if (!domain?.trim() || !this.customDomains) throw new BadRequestException('domain query parameter is required');
      const resolved = await this.customDomains.resolveVerifiedHost(domain);
      if (!resolved) throw new NotFoundException('Domain not authorized for TLS');
      return { allowed: true, domain: resolved.domain };
    }
    if (slug === '__lead_form__') {
      if (!formId?.trim() || !this.leadFormsService) throw new NotFoundException('Lead form not found');
      return this.leadFormsService.getPublicForm(formId.trim());
    }
    return this.siteService.getPublicStorefront(slug);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(60, 60_000)
  @Public('Public storefront visitor analytics event ingestion')
  @Post('businesses/:businessId/analytics/event')
  trackEvent(
    @Param('businessId') businessId: string,
    @Body() body: SiteTrackEventDto,
  ) {
    return this.siteService.trackEvent(businessId, body.type, body.itemId);
  }

  // FU-SITE-ANALYTICS-REVENUE-SCOPE (D-100, D-234): every member reads the
  // storefront analytics; the revenue figure and the invoice counts are
  // withheld (absent) from a member without revenue read, by the member's level
  // in the business BusinessGuard admitted (SiteService.getAnalyticsForReader).
  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/analytics')
  getAnalytics(
    @Param('businessId') businessId: string,
    @Req() req: Request,
    @Query('days') days?: string,
  ) {
    return this.siteService.getAnalyticsForReader(businessId, requestActor(req), days ? parseInt(days, 10) : undefined);
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/conversion-funnel')
  getConversionFunnel(@Param('businessId') businessId: string) {
    return this.siteService.getConversionFunnel(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/product-health')
  getProductHealth(@Param('businessId') businessId: string) {
    return this.siteService.getProductHealthAudit(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/seo-health')
  getSeoHealth(@Param('businessId') businessId: string) {
    return this.siteService.getSeoHealthCheck(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/conversion-suggestions')
  getConversionSuggestions(@Param('businessId') businessId: string) {
    return this.siteService.getConversionSuggestions(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/conversion-advice')
  getAiConversionAdvice(@Param('businessId') businessId: string) {
    return this.siteService.getAiConversionAdvice(businessId);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(10, 60_000)
  @Public('Public customer storefront checkout endpoint')
  @Post('storefront/public/:slug/checkout')
  async publicCheckout(
    @Param('slug') slug: string,
    @Body() body: SiteCheckoutDto,
    @Req() req: Request,
  ) {
    // WEDGE-HIDE-STORE-SERVER (P233; D-263, D-300, D-304): refuse public store
    // checkout before any write (order, idempotency slot, promo use, stock,
    // contact, or payment session) unless the business is on the unfiltered
    // `store` legacy list. Closed/unknown slugs still 404 from getPublicStorefront.
    const storefront = await this.siteService.getPublicStorefront(slug);
    SiteController.assertStoreCheckoutOffered(storefront);

    // W11-STORE-CHECKOUT-METHOD-GATE (F-21; D-106, D-18): the method, read
    // once, trimmed and upper-cased. Only no method, CASH, MANUAL, WIPAY,
    // PAYPAL or STRIPE is taken; anything else is refused here, before an
    // order is written (it was refused by createStorePayment after the order,
    // its retry slot and its promo use had committed). Whether this business
    // offers the provider is StoreOrderService.createOrder's check, also
    // before the write. The normalised value is what the order stores, the
    // retry key's request hash reads and the payment step is started with.
    const paymentMethod = normalizeStorefrontMethod(body.paymentMethod);
    if (paymentMethod !== null && !STOREFRONT_CHECKOUT_METHODS.includes(paymentMethod)) {
      throw new BadRequestException(storefrontMethodUnsupported(body.paymentMethod as string));
    }

    const businessId = storefront.business.id;
    const cookieVid = readVisitorIdFromRequest(req);
    const resolvedVid =
      (body.visitorId ? sanitize(body.visitorId, 100) ?? undefined : undefined) ??
      cookieVid ??
      undefined;

    const cleanCustomer = {
      ...body.customer,
      name: sanitize(body.customer.name) ?? '',
      email: sanitize(body.customer.email ?? null) ?? undefined,
      phone: sanitize(body.customer.phone ?? null) ?? undefined,
      country: sanitize(body.customer.country ?? null) ?? undefined,
    };

    const orderInput = {
      businessId,
      cartItems: body.items,
      customerInfo: cleanCustomer,
      promoCode: body.promoCode ? sanitize(body.promoCode) ?? undefined : undefined,
      shippingInfo: body.shipping,
      paymentMethod: paymentMethod ?? undefined,
      notes: sanitize(body.notes ?? null) ?? undefined,
      storefrontSlug: slug,
      visitorId: resolvedVid,
      referralCode: body.referralCode ? sanitize(body.referralCode, 100) ?? undefined : undefined,
    };

    // CASH, MANUAL, BANK_TRANSFER and no method start no provider session (D-18; CHECKOUT-GETTING-PAID adds
    // BANK_TRANSFER, whose order the business completes when the transfer arrives).
    const startPayment = paymentMethod && !isOfflineCheckoutMethod(paymentMethod)
      ? (order: { id: string; total: number | { toNumber(): number }; currency: string }) =>
          this.paymentsService.createStorePayment({
            orderId: order.id,
            amount: Number(order.total),
            currency: order.currency,
            method: paymentMethod,
            businessId,
            returnUrl: body.returnUrl,
          })
      : null;

    // V1-33 (M37, SSP-BP-03): a retried checkout carries the same
    // Idempotency-Key and is answered with the order (and payment session)
    // the first call created. Without the header nothing changes. A retry
    // while the first call is still starting the session, past the wait, is
    // 409 with Retry-After (V1-33 review, V33-CR-1).
    const idempotencyKey = SiteController.checkoutIdempotencyKey(req.headers['idempotency-key'] ?? body.idempotencyKey);
    if (idempotencyKey) {
      const result = await this.storeOrderService
        .createOrderOnce(orderInput, idempotencyKey, startPayment)
        .catch((err: unknown) => {
          if (err instanceof CheckoutInFlightException) req.res?.setHeader('Retry-After', String(CHECKOUT_IN_FLIGHT_RETRY_AFTER_S));
          throw err;
        });
      if (result.replayed) req.res?.setHeader('Idempotent-Replayed', 'true');
      return { order: result.order, payment: result.payment };
    }

    const order = await this.storeOrderService.createOrder(orderInput);
    const payment = startPayment ? await startPayment(order) : null;

    return {
      order,
      payment,
    };
  }

  /**
   * P233 / P253 (D-263, D-297, D-300, D-304): refuse public store-checkout
   * doors (checkout, gateways, validate-promo) whenever the business is not on
   * the unfiltered `store` legacy list.
   */
  private static assertStoreCheckoutOffered(storefront: { storeCheckout?: boolean }): void {
    if (storefront.storeCheckout !== true) {
      throw new ForbiddenException({
        code: 'STORE_CHECKOUT_NOT_OFFERED',
        message: 'Online store checkout is not available for this business',
      });
    }
  }

  /**
   * V1-33: the checkout's Idempotency-Key header, trimmed; absent or blank means none. At most 255 characters.
   *
   * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-4): or, when no header is sent, the body's `idempotencyKey`.
   * The storefront calls this API cross-origin and the CORS preflight allows no Idempotency-Key header
   * (app-bootstrap.ts allowedHeaders), so the storefront's one key per checkout travels in the body. The header,
   * when present, wins. The key is not part of the checkout's request hash (createOrderOnce).
   */
  private static checkoutIdempotencyKey(header: unknown): string | null {
    const raw = Array.isArray(header) ? header[0] : header;
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!key) return null;
    if (key.length > 255) throw new BadRequestException('Idempotency-Key must be at most 255 characters');
    return key;
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-4, RC1-1; D-69): the
   * gateways a storefront takes for an amount in `currency` (the cart's;
   * without one, the business currency): WiPay only for a business with a
   * WiPay merchant pair and a TTD amount. The storefront checkout offers WiPay
   * from this answer only; it listed WiPay, as the default, for every TTD cart.
   * Ids, names and currencies only: no key, account number or other setting.
   *
   * W11-STORE-OWN-PAYMENT-KEYS (owner ruling D-138): the storefront's own list
   * (PaymentsService.getStorefrontGateways), no longer the invoice pay page's:
   * PayPal and Stripe only with the business's own complete credentials, never
   * the platform's env, alone or mixed. The checkout gate reads the same.
   */
  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(30, 60_000)
  @Public('Public storefront payment gateways lookup')
  @Get('storefront/public/:slug/gateways')
  async getPublicGateways(@Param('slug') slug: string, @Query('currency') currency?: string) {
    const storefront = await this.siteService.getPublicStorefront(slug);
    SiteController.assertStoreCheckoutOffered(storefront);
    const payable = typeof currency === 'string' && currency.trim() ? sanitize(currency.trim(), 8) : null;
    const gateways = await this.paymentsService.getStorefrontGateways(storefront.business.id, payable);
    return gateways.map((g) => ({ id: g.id, name: g.name, currencies: g.currencies }));
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(15, 60_000)
  @Public('Public storefront promo code validation endpoint')
  @Post('storefront/public/:slug/validate-promo')
  async validatePromoCode(
    @Param('slug') slug: string,
    @Body() body: ValidatePromoCodeDto,
  ) {
    const storefront = await this.siteService.getPublicStorefront(slug);
    SiteController.assertStoreCheckoutOffered(storefront);
    const businessId = storefront.business.id;

    const cleanCode = sanitize(body.code ?? '', 100) ?? '';
    const totals = await this.storeOrderService.calculateOrderTotals(
      body.items,
      businessId,
      cleanCode,
    );

    return {
      valid: true,
      promo: totals.promo,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      total: totals.total,
    };
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(30, 60_000)
  @Public('Public storefront order confirmation lookup by order token')
  @Get('storefront/public/order/:orderId')
  getPublicOrder(
    @Param('orderId') orderId: string,
    @Query('email') email: string,
  ) {
    return this.storeOrderService.getPublicOrder(orderId, email);
  }

  // FU-STORE-ORDERS-MONEY-SCOPE (D-100, D-234): every member reads orders for
  // fulfilment; money columns, payment/discount fields, item prices, and
  // non-fulfilment metadata keys are withheld from a member without revenue
  // read. List count and pagination metadata are preserved.
  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/orders')
  async listOrders(
    @Param('businessId') businessId: string,
    @Req() req: Request,
    @Query('status') status?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const readsRevenue = await this.siteService.readsRevenue(businessId, requestActor(req));
    return this.storeOrderService.listOrdersForReader(businessId, readsRevenue, {
      status,
      dateFrom,
      dateTo,
      search,
      page: page ? parseInt(page, 10) : undefined,
      pageSize: pageSize ? parseInt(pageSize, 10) : undefined,
    });
  }

  // FU-SITE-ANALYTICS-REVENUE-SCOPE (D-100, D-234; security review M1):
  // totalRevenue, completedOrders and totalOrders are withheld from a member
  // without revenue read; the fulfilment queue counts stay.
  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/orders/summary')
  async getOrderSummary(@Param('businessId') businessId: string, @Req() req: Request) {
    const readsRevenue = await this.siteService.readsRevenue(businessId, requestActor(req));
    return this.storeOrderService.getOrderSummaryForReader(businessId, readsRevenue);
  }

  // FU-STORE-ORDERS-MONEY-SCOPE (D-100, D-234): withhold money, payment,
  // item prices, and financial metadata below revenue read.
  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/orders/:orderId')
  async getOrderDetail(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Req() req: Request,
  ) {
    const readsRevenue = await this.siteService.readsRevenue(businessId, requestActor(req));
    return this.storeOrderService.getOrderForReader(orderId, businessId, readsRevenue);
  }

  /**
   * W11-ORDER-PAID-VALUES (owner ruling D-117): the whole body goes to the service, which refuses (400) one that
   * carries paymentStatus, paymentMethod or paymentRef. Only body.status was passed, so a payment field was answered
   * 200 and silently dropped. A status-only body is unchanged.
   * W11-SHIPPING-EXPENSE-ONCE (owner ruling D-126): the authenticated member is the actor, never a body field; a
   * SHIPPED by a member with revenue write books the order's shipping fee once per order.
   * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): the response omits money, payment, item-price, and
   * financial metadata fields when the caller is below revenue read.
   */
  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Patch('businesses/:businessId/orders/:orderId/status')
  updateOrderStatus(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Body() body: UpdateStoreOrderStatusDto,
    @Req() req: { user?: { id?: string; role?: string } },
  ) {
    return this.storeOrderService.updateOrderStatusForReader(
      orderId,
      body.status,
      businessId,
      body as unknown as Record<string, unknown>,
      req?.user,
    );
  }

  /**
   * V1-33 (M37): the operator records the cash a customer paid for a CASH
   * (or MANUAL) storefront order. Revenue write, like recording any payment;
   * the recorder is the authenticated user, never a body field.
   */
  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('revenue', 'write')
  @Post('businesses/:businessId/orders/:orderId/complete-offline')
  completeOfflineOrder(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.storeOrderService.completeOfflineOrder(orderId, businessId, req?.user?.id ?? null);
  }

  /**
   * Trial-N recheck (G6PUB-RC1-3): a refund moves money state, so it takes
   * revenue write, like recording a payment, and the refunder is the
   * authenticated member (D-46: a SUPER_ADMIN who is not one is refused).
   * StoreOrderService.refundOrder records it through the D-14 refund door.
   */
  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('revenue', 'write')
  @Post('businesses/:businessId/orders/:orderId/refund')
  refundOrder(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.storeOrderService.refundOrder(orderId, businessId, req?.user?.id ?? null);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/promo-codes')
  createPromoCode(
    @Param('businessId') businessId: string,
    @Body() body: CreatePromoCodeDto,
  ) {
    return this.promoCodeService.create({ ...body, businessId });
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/promo-codes')
  listPromoCodes(@Param('businessId') businessId: string) {
    return this.promoCodeService.list(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Patch('businesses/:businessId/promo-codes/:promoId')
  updatePromoCode(
    @Param('businessId') businessId: string,
    @Param('promoId') promoId: string,
    @Body() body: Parameters<PromoCodeService['update']>[2],
  ) {
    return this.promoCodeService.update(businessId, promoId, body);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/promo-codes/:promoId/delete')
  deletePromoCode(
    @Param('businessId') businessId: string,
    @Param('promoId') promoId: string,
  ) {
    return this.promoCodeService.delete(businessId, promoId);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(5, 60_000)
  @Public('Public storefront customer review submission')
  @Post('storefront/public/:slug/reviews')
  submitReview(
    @Param('slug') slug: string,
    @Body() body: SubmitProductReviewDto,
  ) {
    const cleanBody = {
      ...body,
      customerName: sanitize(body.customerName) ?? body.customerName,
      customerEmail: sanitize(body.customerEmail ?? null) ?? undefined,
      reviewText: sanitize(body.reviewText ?? null) ?? undefined,
      orderReference: sanitize(body.orderReference ?? null) ?? undefined,
    };
    return this.siteService.submitReview(slug, cleanBody);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(30, 60_000)
  @Public('Public storefront product reviews listing')
  @Get('storefront/public/:slug/products/:productId/reviews')
  getProductReviews(
    @Param('slug') slug: string,
    @Param('productId') productId: string,
  ) {
    return this.siteService.getProductReviews(slug, productId);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(30, 60_000)
  @Public('Public storefront product review aggregates lookup')
  @Get('storefront/public/:slug/review-aggregates')
  getReviewAggregates(@Param('slug') slug: string) {
    return this.siteService.getReviewAggregates(slug);
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/reviews')
  listBusinessReviews(
    @Param('businessId') businessId: string,
    @Query('status') status?: string,
    @Query('rating') rating?: string,
  ) {
    return this.siteService.listBusinessReviews(businessId, {
      status,
      rating: rating ? parseInt(rating, 10) : undefined,
    });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Patch('businesses/:businessId/reviews/:reviewId')
  moderateReview(
    @Param('businessId') businessId: string,
    @Param('reviewId') reviewId: string,
    @Body() body: UpdateProductReviewModerationDto,
  ) {
    return this.siteService.moderateReview(businessId, reviewId, body);
  }

  @UseGuards(PublicRateLimitGuard, HoneypotGuard)
  @PublicRateLimit(5, 60_000)
  @Honeypot('_hp', 'website_url', 'company_url')
  @Public('Public storefront customer intake submission')
  @Post('storefront/public/:slug/intake')
  submitIntake(
    @Param('slug') slug: string,
    @Body() body: SubmitSiteIntakeDto,
    @Req() req: Request,
  ) {
    const allowedUrgency = new Set(['low', 'normal', 'high', 'urgent']);
    const cookieVid = readVisitorIdFromRequest(req);
    const resolvedVid =
      (body.visitorId ? sanitize(body.visitorId, 100) ?? undefined : undefined) ??
      cookieVid ??
      undefined;
    return this.intakeService.submitIntake(slug, {
      name: sanitize(body.name ?? '', 200) ?? '',
      email: sanitize(body.email ?? '', 320) ?? '',
      phone: body.phone ? (sanitize(body.phone, 50) ?? undefined) : undefined,
      category: sanitize(body.category ?? '', 100) ?? '',
      description: sanitize(body.description ?? '', 5000) ?? '',
      budget: body.budget ? (sanitize(body.budget, 100) ?? undefined) : undefined,
      urgency: body.urgency && allowedUrgency.has(body.urgency) ? body.urgency : 'normal',
      visitorId: resolvedVid,
      referralCode: body.referralCode ? sanitize(body.referralCode, 100) ?? undefined : undefined,
    });
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/intake')
  listIntakeSubmissions(
    @Param('businessId') businessId: string,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.intakeService.listForBusiness(businessId, {
      status,
      category,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Patch('businesses/:businessId/intake/:id')
  updateIntakeStatus(
    @Param('businessId') businessId: string,
    @Param('id') id: string,
    @Body() body: UpdateIntakeStatusDto,
  ) {
    return this.intakeService.updateStatus(id, businessId, body.status, body.notes);
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/qualification-config')
  getQualificationConfig(@Param('businessId') businessId: string) {
    return this.qualificationService.getQualificationConfig(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'write')
  @Put('businesses/:businessId/qualification-config')
  updateQualificationConfig(
    @Param('businessId') businessId: string,
    @Body() config: Record<string, unknown>,
  ) {
    return this.qualificationService.updateQualificationConfig(businessId, config);
  }

  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/qualification-analytics')
  getQualificationAnalytics(@Param('businessId') businessId: string) {
    return this.qualificationService.getJourneyAnalytics(businessId);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(30, 60_000)
  @Public('Public storefront qualification flow lookup')
  @Get('storefront/public/:slug/qualification-flow')
  getPublicQualificationFlow(@Param('slug') slug: string) {
    return this.qualificationService.getPublicQualificationFlow(slug);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(10, 60_000)
  @Public('Public storefront qualification recommendation endpoint')
  @Post('storefront/public/:slug/qualification-recommend')
  qualificationRecommend(
    @Param('slug') slug: string,
    @Body() body: SubmitQualificationAnswersDto,
  ) {
    const cleanAnswers = (body.answers ?? []).slice(0, 50).map((a) => ({
      questionId: sanitize(a.questionId ?? '', 100) ?? '',
      answer: sanitize(a.answer ?? '', 1000) ?? '',
      tags: Array.isArray(a.tags)
        ? a.tags.slice(0, 20).map((t) => sanitize(t, 100) ?? '').filter(Boolean)
        : undefined,
    }));
    return this.qualificationService.scoreAndRecommend(slug, cleanAnswers);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(10, 60_000)
  @Public('Public storefront qualification journey selection endpoint')
  @Post('storefront/public/qualification/:journeyId/select')
  qualificationSelect(
    @Param('journeyId') journeyId: string,
    @Body() body: StartStorefrontCheckoutActionDto,
  ) {
    const cleanProductId = sanitize(body.productId ?? '', 100) ?? '';
    const cleanExec = body.executionModel ? sanitize(body.executionModel, 100) ?? undefined : undefined;
    const cleanCustomer = body.customer
      ? {
          name: body.customer.name ? sanitize(body.customer.name, 200) ?? undefined : undefined,
          email: body.customer.email ? sanitize(body.customer.email, 320) ?? undefined : undefined,
          visitorId: body.customer.visitorId ? sanitize(body.customer.visitorId, 100) ?? undefined : undefined,
          referralCode: body.customer.referralCode ? sanitize(body.customer.referralCode, 100) ?? undefined : undefined,
        }
      : undefined;
    return this.qualificationService.selectPackage(journeyId, cleanProductId, cleanExec, cleanCustomer);
  }

  @UseGuards(PublicRateLimitGuard, HoneypotGuard)
  @PublicRateLimit(5, 60_000)
  @Honeypot('_hp', 'website_url', 'company_url')
  @Public('Public storefront qualification journey intake endpoint')
  @Post('storefront/public/qualification/:journeyId/intake')
  qualificationIntake(
    @Param('journeyId') journeyId: string,
    @Body() body: Record<string, unknown>,
  ) {
    const rest: Record<string, unknown> = { ...(body ?? {}) };
    delete rest._hp;
    delete rest._t;
    delete rest.website_url;
    delete rest.company_url;
    const cleanBody = sanitizeObject(rest, 5000);
    return this.qualificationService.submitAssetIntake(journeyId, cleanBody);
  }

  // -------------------------------------------------------------------------
  // S5 — Customer referral surface (`/me/refer`).
  // A customer with a confirmed booking or paid order can mint a personal
  // referral link, scoped to a single storefront.
  // -------------------------------------------------------------------------
  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(10, 60_000)
  @Public('Public storefront customer referral submission')
  @Post('storefront/public/:slug/customer-referral')
  customerReferral(
    @Param('slug') slug: string,
    @Body() body: SiteCustomerEmailDto,
  ) {
    const cleanEmail = sanitize(body?.email ?? '', 320) ?? '';
    return this.customerReferralService.getReferralForCustomer(slug, cleanEmail);
  }

  // -------------------------------------------------------------------------
  // S5 — Consent-gated case studies. Drafts are generated from real
  // platform data; publication requires explicit owner consent.
  // FU-CASE-STUDY-REVENUE (P139, D-100): revenue and paid-order metrics are
  // withheld below revenue:read on list, generate, publish, and unpublish.
  // -------------------------------------------------------------------------
  @UseGuards(AuthGuard, BusinessGuard)
  @Get('businesses/:businessId/case-studies')
  listCaseStudies(@Param('businessId') businessId: string, @Req() req: Request) {
    return this.caseStudyService.list(businessId, requestActor(req));
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('content', 'write')
  @Post('businesses/:businessId/case-studies/generate')
  generateCaseStudy(@Param('businessId') businessId: string, @Req() req: Request) {
    return this.caseStudyService.generateDraft(businessId, requestActor(req));
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('content', 'write')
  @Post('businesses/:businessId/case-studies/:caseStudyId/publish')
  publishCaseStudy(
    @Param('businessId') businessId: string,
    @Param('caseStudyId') caseStudyId: string,
    @Body() body: SiteConsentDto,
    @Req() req: Request,
  ) {
    return this.caseStudyService.publishForReader(businessId, caseStudyId, {
      consent: !!body?.consent,
      actor: requestActor(req),
    });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('content', 'write')
  @Post('businesses/:businessId/case-studies/:caseStudyId/unpublish')
  unpublishCaseStudy(
    @Param('businessId') businessId: string,
    @Param('caseStudyId') caseStudyId: string,
    @Req() req: Request,
  ) {
    return this.caseStudyService.unpublish(businessId, caseStudyId, requestActor(req));
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('storefront', 'read')
  @Get('businesses/:businessId/growth-audit')
  getGrowthPresenceAudit(@Param('businessId') businessId: string) {
    if (!this.brandSiteSetup) throw new BadRequestException('BrandSiteSetupService unavailable');
    return this.brandSiteSetup.runGrowthPresenceAudit(businessId);
  }

  @UseGuards(PublicRateLimitGuard)
  @PublicRateLimit(60, 60_000)
  @Public('Public storefront published case studies listing')
  @Get('storefront/public/:slug/case-studies')
  publicCaseStudies(@Param('slug') slug: string) {
    return this.caseStudyService.listPublic(slug);
  }
}
