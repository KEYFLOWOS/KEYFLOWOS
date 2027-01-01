// @keyflow:dormant — UI surface gated by featureFlags (KEY-9 cleanup target).
import 'multer';
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query, Req, Res, Headers, UseGuards, Inject, UploadedFile, UseInterceptors, BadRequestException, ForbiddenException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { PlanLimitGuard, RequirePlanLimit } from '../subscriptions/plan-limit.guard';
import { MarketplaceService } from './marketplace.service';
import { CreateQuickSaleDto } from './dto/quick-sale.dto';
import {
  AdvancePurchaseOrderStatusDto,
  CreateBundleOrderProjectDto,
  FulfillMarketplaceOrderDto,
} from './dto/marketplace-actions.dto';
import {
  AdjustInventoryDto,
  CreateCustomsDeclarationDto,
  CreateMarketplaceListingDto,
  CreateMarketplaceOrderDto,
  CreatePreOrderDto,
  CreatePurchaseOrderDto,
  CreateShipmentDto,
  CreateShippingZoneDto,
  CreateWarehouseDto,
  TransferInventoryDto,
  UpdateCustomsDeclarationDto,
  UpdateFulfillmentRouteDto,
  UpdateMarketplaceListingDto,
  UpdateMarketplaceOrderStatusDto,
  UpdatePreOrderDto,
  UpdatePurchaseOrderDto,
  UpdateShipmentDto,
  UpdateShippingZoneDto,
  UpdateWarehouseDto,
} from './dto/marketplace-crud.dto';
import { CrmRateLimit, CrmRateLimitGuard } from '../../core/guards/crm-rate-limit.guard';
import { CommerceIntegrationService } from './commerce-integration.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { memberModuleLevel, type ModuleLevelActor } from '../../core/auth/member-module-level';
import { LEVEL_RANK, rankOf } from '../../core/authority/module-vocabulary';
import { redactOrderForFulfilment } from '../../core/domain/store-order-access';
import { assertContactVisible, contactVisibilityFilter, resolveCrmAccess } from '../crm/crm-permissions.helper';

type ActorRequest = { user?: { id?: string; role?: string } };

function requestActor(req: ActorRequest | undefined): ModuleLevelActor {
  const user = req?.user;
  return user?.id ? { id: user.id, role: user.role } : undefined;
}

/**
 * SWEEP-P0-SCOPES (browser sweep BUG-015): stock, warehouses and the store's configuration need
 * the storefront module's write scope. This controller ran AuthGuard, BusinessGuard and
 * CrmRateLimitGuard only, so a STAFF member on role defaults (storefront read) changed stock levels
 * and created warehouses while POST products refused them. ModuleScopeGuard now runs after
 * BusinessGuard (it admits a route whose handler names no module, so every other route is as it
 * was), and each warehouse, stock (set, adjust, transfer, Excel import), listing, shipping-zone and
 * delivery-config write names storefront write: the module KEY's member authority map already
 * gives inventory_*, store_*, marketplace_* and suppliers_* (GRAPH_ACTION_TOOL_MODULES).
 *
 * Not changed here, and recorded in docs/reconstruction/REST-SCOPE-CENSUS-2026-11-13.md: the
 * purchase-order routes (gated by pkt/PR195-JOURNAL-SCOPE under expenses), the order fulfilment
 * family (owner ruling D-112: fulfilment status changes stay open to every member; marking PAID
 * has its own revenue door), and the cross-module order actions.
 */
@Controller('marketplace')
@UseGuards(AuthGuard, BusinessGuard, CrmRateLimitGuard, ModuleScopeGuard)
export class MarketplaceController {
  constructor(
    @Inject(MarketplaceService) private readonly marketplaceService: MarketplaceService,
    @Inject(CommerceIntegrationService) private readonly commerceIntegration: CommerceIntegrationService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /**
   * FU-L-068 (FU-MONEY-SIGHT-MARKETPLACE-ORDERS, D-100, D-234): whether the
   * caller holds `revenue: read` (same authority check as SiteService.readsRevenue).
   */
  private async readsRevenue(businessId: string, req: ActorRequest | undefined): Promise<boolean> {
    return rankOf(await memberModuleLevel(this.prisma, businessId, requestActor(req), 'revenue')) >= LEVEL_RANK.read;
  }

  @Get('businesses/:businessId/dashboard')
  async getDashboard(
    @Param('businessId') businessId: string,
    @Req() req: ActorRequest,
  ) {
    const [dashboard, canReadRevenue] = await Promise.all([
      this.marketplaceService.getDashboard(businessId),
      this.readsRevenue(businessId, req),
    ]);
    if (canReadRevenue) return dashboard;
    const operational: Omit<typeof dashboard, 'revenue'> & { revenue?: unknown } = { ...dashboard };
    delete operational.revenue;
    return operational;
  }

  @Get('businesses/:businessId/listings')
  getListings(
    @Param('businessId') businessId: string,
    @Query('marketReach') marketReach?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.marketplaceService.getListings(businessId, { marketReach }, page ? parseInt(page, 10) : 1, pageSize ? parseInt(pageSize, 10) : 50);
  }

  @UseGuards(PlanLimitGuard)
  @RequirePlanLimit('marketplace_listings')
  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/listings')
  createListing(@Param('businessId') businessId: string, @Body() body: CreateMarketplaceListingDto) {
    return this.marketplaceService.createListing(businessId, body);
  }

  @RequireModuleScope('storefront', 'write')
  @Patch('businesses/:businessId/listings/:listingId')
  updateListing(
    @Param('businessId') businessId: string,
    @Param('listingId') listingId: string,
    @Body() body: UpdateMarketplaceListingDto,
  ) {
    return this.marketplaceService.updateListing(businessId, listingId, body);
  }

  @RequireModuleScope('storefront', 'write')
  @Delete('businesses/:businessId/listings/:listingId')
  deleteListing(
    @Param('businessId') businessId: string,
    @Param('listingId') listingId: string,
  ) {
    return this.marketplaceService.deleteListing(businessId, listingId);
  }

  @Get('businesses/:businessId/shipping-zones')
  getShippingZones(@Param('businessId') businessId: string) {
    return this.marketplaceService.getShippingZones(businessId);
  }

  @CrmRateLimit(10, 60_000)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/shipping-zones')
  createShippingZone(@Param('businessId') businessId: string, @Body() body: CreateShippingZoneDto) {
    return this.marketplaceService.createShippingZone(businessId, body);
  }

  @RequireModuleScope('storefront', 'write')
  @Patch('businesses/:businessId/shipping-zones/:zoneId')
  updateShippingZone(
    @Param('businessId') businessId: string,
    @Param('zoneId') zoneId: string,
    @Body() body: UpdateShippingZoneDto,
  ) {
    return this.marketplaceService.updateShippingZone(businessId, zoneId, body);
  }

  @RequireModuleScope('storefront', 'write')
  @Delete('businesses/:businessId/shipping-zones/:zoneId')
  deleteShippingZone(
    @Param('businessId') businessId: string,
    @Param('zoneId') zoneId: string,
  ) {
    return this.marketplaceService.deleteShippingZone(businessId, zoneId);
  }

  @Get('businesses/:businessId/warehouses')
  getWarehouses(@Param('businessId') businessId: string) {
    return this.marketplaceService.getWarehouses(businessId);
  }

  @UseGuards(PlanLimitGuard)
  @RequirePlanLimit('warehouses')
  @CrmRateLimit(10, 60_000)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/warehouses')
  createWarehouse(@Param('businessId') businessId: string, @Body() body: CreateWarehouseDto) {
    return this.marketplaceService.createWarehouse(businessId, body);
  }

  @RequireModuleScope('storefront', 'write')
  @Patch('businesses/:businessId/warehouses/:warehouseId')
  updateWarehouse(
    @Param('businessId') businessId: string,
    @Param('warehouseId') warehouseId: string,
    @Body() body: UpdateWarehouseDto,
  ) {
    return this.marketplaceService.updateWarehouse(businessId, warehouseId, body);
  }

  @RequireModuleScope('storefront', 'write')
  @Delete('businesses/:businessId/warehouses/:warehouseId')
  deleteWarehouse(
    @Param('businessId') businessId: string,
    @Param('warehouseId') warehouseId: string,
  ) {
    return this.marketplaceService.deleteWarehouse(businessId, warehouseId);
  }

  @Get('businesses/:businessId/inventory')
  getInventory(
    @Param('businessId') businessId: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.marketplaceService.getInventory(businessId, warehouseId);
  }

  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/inventory')
  upsertInventory(@Param('businessId') businessId: string, @Body() body: Record<string, unknown>, @Req() req: { user: { id: string } }) {
    // W11-INV-SET-MOVEMENT (D-139): the set's stock movement names the acting member (AuthGuard's req.user), never the body.
    return this.marketplaceService.upsertInventory(businessId, body, req?.user?.id);
  }

  @Get('businesses/:businessId/orders')
  async getOrders(
    @Param('businessId') businessId: string,
    @Req() req: ActorRequest,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const [result, canReadRevenue] = await Promise.all([
      this.marketplaceService.getOrders(
        businessId,
        { status, type },
        page ? parseInt(page, 10) : 1,
        pageSize ? parseInt(pageSize, 10) : 50,
      ),
      this.readsRevenue(businessId, req),
    ]);
    if (canReadRevenue) return result;
    return {
      ...result,
      data: result.data.map((order) => redactOrderForFulfilment(order)),
    };
  }

  @Get('businesses/:businessId/orders/:orderId')
  async getOrder(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Req() req: ActorRequest,
  ) {
    const [order, canReadRevenue] = await Promise.all([
      this.marketplaceService.getOrder(businessId, orderId),
      this.readsRevenue(businessId, req),
    ]);
    if (canReadRevenue) return order;
    return redactOrderForFulfilment(order);
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS (D-77): an order created paid records its
   * payment through the paid door, with the authenticated member as the
   * recorder (revenue write, D-46); never a body field.
   */
  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/orders')
  createOrder(@Param('businessId') businessId: string, @Body() body: CreateMarketplaceOrderDto, @Req() req: { user?: { id?: string } }) {
    return this.marketplaceService.createOrder(businessId, body, req?.user?.id ?? null);
  }

  /**
   * V1-66 (QUICK-SALE-SERVER, P83, Journey L, D-155/D-160/D-164):
   * Owner-created counter sale (cash or bank_transfer, optional customer or
   * shared Walk-in customer contact, atomic order + PAID invoice + payment +
   * ledger + stock decrement + COGS + receipt token link).
   */
  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('revenue', 'write')
  @Post('businesses/:businessId/quick-sales')
  createQuickSale(
    @Param('businessId') businessId: string,
    @Body() body: CreateQuickSaleDto,
    @Req() req: { user?: { id?: string } },
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.marketplaceService.createQuickSale(businessId, body, req?.user?.id ?? null, idempotencyKey);
  }

  /**
   * W10-STORE-ORDER-PAID (D-112): marking an order PAID (paymentStatus PAID)
   * records its payment through the paid door, which takes a member with
   * revenue write (403 otherwise); the recorder is the authenticated member,
   * never a body field. A status change alone stays open to every member.
   */
  @Patch('businesses/:businessId/orders/:orderId/status')
  updateOrderStatus(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Body() body: UpdateMarketplaceOrderStatusDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.marketplaceService.updateOrderStatus(businessId, orderId, body.status as string, body, req?.user?.id ?? null);
  }

  @Get('businesses/:businessId/shipments')
  getShipments(
    @Param('businessId') businessId: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.marketplaceService.getShipments(businessId, { status }, page ? parseInt(page, 10) : 1, pageSize ? parseInt(pageSize, 10) : 50);
  }

  @CrmRateLimit(20, 60_000)
  @Post('businesses/:businessId/shipments')
  createShipment(@Param('businessId') businessId: string, @Body() body: CreateShipmentDto) {
    return this.marketplaceService.createShipment(businessId, body);
  }

  @Patch('businesses/:businessId/shipments/:shipmentId')
  updateShipment(
    @Param('businessId') businessId: string,
    @Param('shipmentId') shipmentId: string,
    @Body() body: UpdateShipmentDto,
  ) {
    return this.marketplaceService.updateShipment(businessId, shipmentId, body);
  }

  @Get('businesses/:businessId/customs')
  getCustomsDeclarations(
    @Param('businessId') businessId: string,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.marketplaceService.getCustomsDeclarations(businessId, { status, type }, page ? parseInt(page, 10) : 1, pageSize ? parseInt(pageSize, 10) : 50);
  }

  @CrmRateLimit(10, 60_000)
  @Post('businesses/:businessId/customs')
  createCustomsDeclaration(@Param('businessId') businessId: string, @Body() body: CreateCustomsDeclarationDto) {
    return this.marketplaceService.createCustomsDeclaration(businessId, body);
  }

  @Patch('businesses/:businessId/customs/:declId')
  updateCustomsDeclaration(
    @Param('businessId') businessId: string,
    @Param('declId') declId: string,
    @Body() body: UpdateCustomsDeclarationDto,
  ) {
    return this.marketplaceService.updateCustomsDeclaration(businessId, declId, body);
  }

  @Get('businesses/:businessId/pre-orders')
  getPreOrders(
    @Param('businessId') businessId: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.marketplaceService.getPreOrders(businessId, { status }, page ? parseInt(page, 10) : 1, pageSize ? parseInt(pageSize, 10) : 50);
  }

  @CrmRateLimit(10, 60_000)
  @Post('businesses/:businessId/pre-orders')
  createPreOrder(@Param('businessId') businessId: string, @Body() body: CreatePreOrderDto) {
    return this.marketplaceService.createPreOrder(businessId, body);
  }

  @Patch('businesses/:businessId/pre-orders/:preOrderId')
  updatePreOrder(
    @Param('businessId') businessId: string,
    @Param('preOrderId') preOrderId: string,
    @Body() body: UpdatePreOrderDto,
  ) {
    return this.marketplaceService.updatePreOrder(businessId, preOrderId, body);
  }

  /**
   * FU-L-042 (FU-PURCHASE-ORDER-SCOPE, D-146): purchase orders carry supplier
   * details, unit prices and totals and end in the books as inventory/expense
   * postings, matching updatePurchaseOrder and advancePurchaseOrderStatus.
   */
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/purchase-orders')
  getPurchaseOrders(
    @Param('businessId') businessId: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.marketplaceService.getPurchaseOrders(businessId, { status }, page ? parseInt(page, 10) : 1, pageSize ? parseInt(pageSize, 10) : 50);
  }

  @CrmRateLimit(10, 60_000)
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('expenses', 'write')
  @Post('businesses/:businessId/purchase-orders')
  async createPurchaseOrder(
    @Param('businessId') businessId: string,
    @Body() body: CreatePurchaseOrderDto,
    @Req() req: { user?: { id?: string } },
  ) {
    await this.assertPurchaseOrderMember(req, businessId);
    return this.marketplaceService.createPurchaseOrder(businessId, body);
  }

  /**
   * PR195-BOOKS-DOORS (review finding SEC-P195JS-1): a purchase order's lifecycle ends in the books. Its
   * receipt (status RECEIVED, through this PATCH's status or POST .../advance) posts the stock bought
   * (FulfillmentRoutingService -> ExpensePostingService.onPurchaseOrderReceived: DR inventory, CR payables,
   * or CR bank when the order is paid), a payment out that is an expense by nature, so moving or editing
   * one needs expenses write, the scope bills/:id/pay needs (ModuleScopeGuard, 403 before the handler).
   * The guard passes a platform SUPER_ADMIN, and one who is not a member posts none of the business's
   * money (D-46): assertPurchaseOrderMember refuses them, as FinanceController.ensureAccess does.
   */
  @CrmRateLimit(10, 60_000)
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('expenses', 'write')
  @Patch('businesses/:businessId/purchase-orders/:poId')
  async updatePurchaseOrder(
    @Param('businessId') businessId: string,
    @Param('poId') poId: string,
    @Body() body: UpdatePurchaseOrderDto,
    @Req() req: { user?: { id?: string } },
  ) {
    await this.assertPurchaseOrderMember(req, businessId);
    return this.marketplaceService.updatePurchaseOrder(businessId, poId, body);
  }

  /** PR195-BOOKS-DOORS (D-46): the caller holds a Membership of the business (the purchase-order doors post its money). */
  private async assertPurchaseOrderMember(req: { user?: { id?: string } } | undefined, businessId: string): Promise<void> {
    const userId = req?.user?.id;
    const member = userId
      ? await this.prisma.client.membership.findUnique({ where: { userId_businessId: { userId, businessId } }, select: { id: true } })
      : null;
    if (!member) throw new ForbiddenException('No access to this business');
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-1): the 'refund' of a
   * STOREFRONT order is the D-14 refund door (StoreOrderService.refundOrder),
   * which takes a member with revenue write; the refunder is the authenticated
   * member, never a body field. Review (SEC-R3-1): so is the refund of an
   * order created paid (D-77), and any other order's refund (an Expense) takes
   * revenue write too (MarketplaceService.fulfillOrder). W10-STORE-ORDER-PAID
   * (D-112): so does 'mark_paid', which records the payment through the paid
   * door with this member as the recorder; the other actions stay open.
   */
  @CrmRateLimit(10, 60_000)
  @Post('businesses/:businessId/orders/:orderId/fulfill')
  fulfillOrder(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Body() body: FulfillMarketplaceOrderDto,
    @Req() req: { user?: { id?: string } },
  ) {
    const { action, ...data } = body;
    return this.marketplaceService.fulfillOrder(businessId, orderId, action, data, req?.user?.id ?? null);
  }

  @CrmRateLimit(10, 60_000)
  @Post('businesses/:businessId/orders/:orderId/route')
  routeOrder(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
  ) {
    return this.marketplaceService.routeOrder(businessId, orderId);
  }

  @Get('businesses/:businessId/orders/:orderId/routes')
  getFulfillmentRoutes(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
  ) {
    return this.marketplaceService.getFulfillmentRoutes(businessId, orderId);
  }

  @Patch('businesses/:businessId/fulfillment-routes/:routeId')
  updateFulfillmentRoute(
    @Param('businessId') businessId: string,
    @Param('routeId') routeId: string,
    @Body() body: UpdateFulfillmentRouteDto,
  ) {
    return this.marketplaceService.updateFulfillmentRoute(businessId, routeId, body);
  }

  @Get('businesses/:businessId/inventory/alerts')
  getInventoryAlerts(@Param('businessId') businessId: string) {
    return this.marketplaceService.getInventoryAlerts(businessId);
  }

  /** PR195-BOOKS-DOORS (SEC-P195JS-1): expenses write, as PATCH purchase-orders/:poId (see updatePurchaseOrder). */
  @CrmRateLimit(10, 60_000)
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('expenses', 'write')
  @Post('businesses/:businessId/purchase-orders/:poId/advance')
  async advancePurchaseOrderStatus(
    @Param('businessId') businessId: string,
    @Param('poId') poId: string,
    @Body() body: AdvancePurchaseOrderStatusDto,
    @Req() req: { user?: { id?: string } },
  ) {
    await this.assertPurchaseOrderMember(req, businessId);
    return this.marketplaceService.advancePurchaseOrderStatus(businessId, poId, body);
  }

  @CrmRateLimit(10, 60_000)
  @Post('businesses/:businessId/fulfillment-routes/:routeId/activate-preorder')
  activatePreorderRoute(
    @Param('businessId') businessId: string,
    @Param('routeId') routeId: string,
  ) {
    return this.marketplaceService.activatePreorderRoute(businessId, routeId);
  }

  @Get('businesses/:businessId/orders/:orderId/token')
  async getOrderToken(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
  ) {
    const token = await this.marketplaceService.getOrderToken(businessId, orderId);
    return { token };
  }

  @Get('businesses/:businessId/delivery-config')
  getDeliveryConfig(@Param('businessId') businessId: string) {
    return this.marketplaceService.getDeliveryConfig(businessId);
  }

  @RequireModuleScope('storefront', 'write')
  @Put('businesses/:businessId/delivery-config')
  updateDeliveryConfig(@Param('businessId') businessId: string, @Body() body: Record<string, unknown>) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Delivery config must be a JSON object');
    }
    return this.marketplaceService.updateDeliveryConfig(businessId, body);
  }

  // V1-84 review (FOLLOW3-D5 ST-4) + FU-L-068 (FU-MONEY-SIGHT-MARKETPLACE-ORDERS,
  // D-100/D-234): the order's linked contact (id, name, email, phone) is shown
  // only to a member who may open it (V1-08 rule, contactVisibilityFilter);
  // otherwise `contact` is null. Below `revenue: read`, money fields
  // (`order.total`, `order.currency`, `revenue`, `expenses`, `margin`) are
  // omitted. OWNER and revenue readers get the full answer.
  @Get('businesses/:businessId/orders/:orderId/cross-links')
  async getOrderCrossLinks(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Req() req: { user: { id: string; role?: string } },
  ) {
    const [access, links, canReadRevenue] = await Promise.all([
      resolveCrmAccess(this.prisma, businessId, req.user.id),
      this.commerceIntegration.getOrderCrossLinks(businessId, orderId),
      this.readsRevenue(businessId, req),
    ]);
    let visibleContact = links.contact;
    if (visibleContact) {
      const canOpen = await contactVisibilityFilter(this.prisma, businessId, access, req.user.id, [visibleContact.id]);
      if (canOpen && !canOpen(visibleContact.id)) visibleContact = null;
    }
    if (canReadRevenue) {
      return visibleContact === links.contact ? links : { ...links, contact: null };
    }
    return {
      order: {
        id: links.order.id,
        orderNumber: links.order.orderNumber,
        status: links.order.status,
      },
      contact: visibleContact,
      project: links.project,
    };
  }

  // V1-84 (FOLLOW3-D5) + FU-L-068 (D-100/D-234): a contact-keyed route answers
  // only for a contact the caller may open by the GET crm contacts/:contactId
  // rule (V1-08 assertContactVisible): a hidden contact gets 404 before the
  // service runs. Below `revenue: read`, `orders` are projected through
  // `redactOrderForFulfilment` and `totalSpent` is omitted.
  @Get('businesses/:businessId/contacts/:contactId/order-history')
  async getContactOrderHistory(
    @Param('businessId') businessId: string,
    @Param('contactId') contactId: string,
    @Req() req: { user: { id: string; role?: string } },
  ) {
    await assertContactVisible(this.prisma, businessId, contactId, req.user.id);
    const [history, canReadRevenue] = await Promise.all([
      this.commerceIntegration.getContactOrderHistory(businessId, contactId),
      this.readsRevenue(businessId, req),
    ]);
    if (canReadRevenue) return history;
    return {
      contact: history.contact,
      orders: history.orders.map((order) => redactOrderForFulfilment(order)),
      orderCount: history.orderCount,
      productsBought: history.productsBought,
    };
  }

  @RequireModuleScope('content', 'write')
  @Post('businesses/:businessId/products/:productId/promote')
  promoteProductToContent(
    @Param('businessId') businessId: string,
    @Param('productId') productId: string,
  ) {
    return this.commerceIntegration.promoteProductToContent(businessId, productId);
  }

  /**
   * SWEEP-P0-SCOPES review repair (SEC-4): it creates a Project (CommerceIntegrationService
   * .createProjectForBundleOrder), so it needs projects write, as POST /projects/businesses/:id does
   * (BUG-014): a STAFF member on role defaults (projects read) created projects through it.
   */
  @RequireModuleScope('projects', 'write')
  @Post('businesses/:businessId/orders/:orderId/create-project')
  createProjectForBundleOrder(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Body() body: CreateBundleOrderProjectDto,
  ) {
    return this.commerceIntegration.createProjectForBundleOrder(businessId, orderId, body);
  }

  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/post-purchase/process')
  processPostPurchaseJobs(@Param('businessId') businessId: string) {
    return this.commerceIntegration.processPostPurchaseJobs(businessId);
  }

  @Get('businesses/:businessId/inventory/summary')
  getInventorySummary(@Param('businessId') businessId: string) {
    return this.marketplaceService.getInventorySummary(businessId);
  }

  @Get('businesses/:businessId/inventory/movements')
  getInventoryMovements(
    @Param('businessId') businessId: string,
    @Query('limit') limit?: string,
  ) {
    return this.marketplaceService.getInventoryMovements(businessId, limit ? parseInt(limit, 10) : 100);
  }

  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/inventory/adjust')
  adjustInventory(
    @Param('businessId') businessId: string,
    @Body() body: AdjustInventoryDto,
    @Req() req: { user?: { id?: string } },
  ) {
    if (!body.reasonCode) throw new BadRequestException('reasonCode is required for stock adjustments');
    if (body.reasonCode === 'MANUAL' && !body.note?.trim()) throw new BadRequestException('A note is required for manual adjustments');
    return this.marketplaceService.adjustInventory(businessId, { ...(body as any), userId: req.user?.id });
  }

  @CrmRateLimit(20, 60_000)
  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/inventory/transfer')
  transferInventory(
    @Param('businessId') businessId: string,
    @Body() body: TransferInventoryDto,
    @Req() req: { user?: { id?: string } },
  ) {
    return this.marketplaceService.transferInventory(businessId, { ...(body as any), userId: req.user?.id });
  }

  @Get('businesses/:businessId/inventory/export-excel')
  async exportInventoryExcel(
    @Param('businessId') businessId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.marketplaceService.exportInventoryExcel(businessId);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="inventory-${Date.now()}.xlsx"`);
    res.send(buffer);
  }

  @Get('businesses/:businessId/inventory/template-excel')
  async getInventoryTemplate(@Param('businessId') businessId: string, @Res() res: Response) {
    const buffer = await this.marketplaceService.getInventoryExcelTemplate();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="inventory-import-template.xlsx"');
    res.send(buffer);
  }

  @RequireModuleScope('storefront', 'write')
  @Post('businesses/:businessId/inventory/import-excel')
  @UseInterceptors(FileInterceptor('file'))
  importInventoryExcel(
    @Param('businessId') businessId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('No file uploaded');
    return this.marketplaceService.importInventoryExcel(businessId, file.buffer);
  }

}
