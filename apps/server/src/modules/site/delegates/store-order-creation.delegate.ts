import { BadRequestException, ConflictException, NotFoundException, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ownStockRows, resolveInventoryMode } from '../../../core/inventory/inventory-mode';
import { lockStockRowsInOrder } from '../../../core/inventory/stock-lock-order';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { StoreOrderService } from '../store-order.service';
import { PromoCodeService } from '../promo-code.service';
import { CrmService } from '../../crm/crm.service';
import { PublicEventsService } from '../../public-events/public-events.service';
import { lineAmount, percentOf, subtractMoney, sumMoney } from '../../commerce/money';
import { WIPAY_CURRENCY, WIPAY_KEY_REQUIRED, resolveWipayMerchant, wipayMerchantComplete, wipayTakesCurrency } from '../../../core/connectors/implementations/wipay-merchant';
import { paypalCurrencyRefusal, paypalTakesCurrency } from '../../payments/paypal-currency';
import { anyCheckoutMethodOffered, isOfflineCheckoutMethod, normalizeStorefrontMethod, nothingOfferedRefusal, offlineMethodRefusal, storePaypalCredentials, storeStripeCredentials, storefrontMethodNotOffered } from '../../payments/storefront-checkout-methods';
import { CHECKOUT_IN_FLIGHT_WAIT_MS, CHECKOUT_IN_FLIGHT_POLL_MS, CHECKOUT_PAYMENT_LEASE_MS, CheckoutInFlightException, isClosedStorefrontOrder, sleep, isUniqueViolation, canonicalJson, sha256, type CheckoutRetryRecord, type StoreOrderWithItems, type CheckoutStartPayment, type CheckoutAnswer } from '../store-order.service';

export interface StoreOrderCreationHost {
  readonly prisma: PrismaService;
  validateCart(items: { productId: string; quantity: number }[], businessId: string): ReturnType<StoreOrderCreationDelegate['validateCart']>;
  readonly promoCodeService: PromoCodeService;
  calculateOrderTotals(items: { productId: string; quantity: number }[], businessId: string, promoCode?: string, shippingZoneId?: string): ReturnType<StoreOrderCreationDelegate['calculateOrderTotals']>;
  serializeOrder<T extends Record<string, any>>(order: T): T;
  readonly events: EventEmitter2;
  readonly publicEvents: PublicEventsService;
  readonly crm: CrmService;
  readonly logger: Logger;
  checkoutReplay<P>(businessId: string, slot: string, requestHash: string, startPayment: CheckoutStartPayment<P> | null): Promise<CheckoutAnswer<P> | null>;
  createOrder(input: {
    businessId: string;
    cartItems: { productId: string; quantity: number }[];
    customerInfo: { name: string; email?: string; phone?: string; country?: string };
    promoCode?: string;
    shippingInfo?: {
      zoneId?: string;
      address?: Record<string, any>;
    };
    paymentMethod?: string;
    notes?: string;
    storefrontSlug?: string | null;
    visitorId?: string | null;
    referralCode?: string | null;
  }, retryClaim?: { slot: string; requestHash: string; claim: string | null }): Promise<any>;
  releaseCheckoutClaim(businessId: string, slot: string, claim: string): Promise<void>;
  startCheckoutPayment<P>(businessId: string, slot: string, claim: string, order: StoreOrderWithItems, startPayment: CheckoutStartPayment<P>): Promise<P | null>;
  claimCheckoutPayment(businessId: string, slot: string, row: { status: string; updatedAt: Date }, orderId: string): Promise<string | null>;
}

export class StoreOrderCreationDelegate {
  constructor(private readonly host: StoreOrderCreationHost) {}

  async validateCart(items: { productId: string; quantity: number }[], businessId: string) {
    if (!items || items.length === 0) {
      throw new BadRequestException('Cart is empty');
    }

    const productIds = items.map((i) => i.productId);
    const [products, listings] = await Promise.all([
      this.host.prisma.client.product.findMany({
        where: {
          id: { in: productIds },
          businessId,
          deletedAt: null,
          isActive: true,
        },
      }),
      this.host.prisma.client.service.findMany({
        where: {
          businessId,
          deletedAt: null,
          sourceProductId: { in: productIds },
        },
        select: { sourceProductId: true },
      }),
    ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const listedProductIds = new Set(
      listings
        .map((l) => l.sourceProductId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    );
    const errors: string[] = [];
    const unlistedProducts = new Map<string, string>();

    for (const item of items) {
      const product = productMap.get(item.productId);
      if (!product) {
        errors.push(`Product ${item.productId} not found or unavailable`);
        continue;
      }
      if (!listedProductIds.has(product.id)) {
        if (!unlistedProducts.has(product.id)) {
          unlistedProducts.set(product.id, product.name);
        }
        continue;
      }
      if (item.quantity < 1) {
        errors.push(`Invalid quantity for ${product.name}`);
      }
    }

    // SWP-STORE-LISTING-SERVER (BUG-055, ruling storelisting): refuse checkout
    // of any active product that is not listed in this business's store before
    // any order, retry slot, or promo usage is written.
    if (unlistedProducts.size > 0) {
      throw new BadRequestException({
        code: 'PRODUCT_NOT_IN_STORE',
        message: [...unlistedProducts.values()].map((name) => `Product ${name} is not listed in this store`).join('; '),
        productIds: [...unlistedProducts.keys()],
      });
    }

    if (errors.length > 0) {
      throw new BadRequestException(errors.join('; '));
    }

    return {
      valid: true,
      products: items.map((item) => {
        const product = productMap.get(item.productId)!;
        const unitPrice = Number(product.price);
        return {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          unitPrice,
          quantity: item.quantity,
          total: lineAmount(item.quantity, unitPrice),
          currency: product.currency,
        };
      }),
    };
  }

  async calculateOrderTotals(
    items: { productId: string; quantity: number }[],
    businessId: string,
    promoCode?: string,
    shippingZoneId?: string,
  ) {
    const validated = await this.host.validateCart(items, businessId);
    const subtotal = sumMoney(validated.products.map((p) => p.total));
    const currency = validated.products[0]?.currency ?? 'TTD';

    const business = await this.host.prisma.client.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { defaultTaxRate: true, currency: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    let discountAmount = 0;
    let freeShipping = false;
    let promoDetails: any = null;

    if (promoCode) {
      const promo = await this.host.promoCodeService.validate(businessId, promoCode, subtotal);
      const promoValue = Number(promo.value);
      const result = this.host.promoCodeService.apply({ type: promo.type, value: promoValue }, subtotal);
      discountAmount = result.discount;
      freeShipping = result.freeShipping;
      promoDetails = {
        id: promo.id,
        code: promo.code,
        type: promo.type,
        value: promoValue,
        discount: discountAmount,
        freeShipping,
      };
    }

    let shippingFee = 0;
    let shippingDetails: any = null;
    if (shippingZoneId && !freeShipping) {
      const zone = await this.host.prisma.client.shippingZone.findFirst({
        where: { id: shippingZoneId, businessId, isActive: true },
      });
      if (zone) {
        shippingFee = Number(zone.baseFee);
        if (zone.freeAbove !== null && subtotal >= zone.freeAbove) {
          shippingFee = 0;
        }
        shippingDetails = {
          zoneId: zone.id,
          zoneName: zone.name,
          fee: shippingFee,
          estimatedDays: zone.estimatedDays,
          carrier: zone.carrier,
        };
      }
    }

    const taxRate = business.defaultTaxRate ?? 0;
    const taxableAmount = Math.max(0, subtractMoney(subtotal, discountAmount));
    const taxAmount = percentOf(taxableAmount, taxRate);
    const total = sumMoney([taxableAmount, taxAmount, shippingFee]);

    return {
      items: validated.products,
      subtotal,
      discountAmount,
      taxRate,
      taxAmount,
      shippingFee,
      total,
      currency,
      promo: promoDetails,
      shipping: shippingDetails,
    };
  }

  async createOrder(input: {
    businessId: string;
    cartItems: { productId: string; quantity: number }[];
    customerInfo: { name: string; email?: string; phone?: string; country?: string };
    promoCode?: string;
    shippingInfo?: {
      zoneId?: string;
      address?: Record<string, any>;
    };
    paymentMethod?: string;
    notes?: string;
    storefrontSlug?: string | null;
    visitorId?: string | null;
    referralCode?: string | null;
  }, retryClaim?: { slot: string; requestHash: string; claim: string | null }) {
    const totals = await this.host.calculateOrderTotals(
      input.cartItems,
      input.businessId,
      input.promoCode,
      input.shippingInfo?.zoneId,
    );

    // W11-STORE-CHECKOUT-METHOD-GATE (F-21): the method compared trimmed and
    // upper-cased (normalizeStorefrontMethod): ' PAYPAL' on a TTD cart passed
    // the checks below untrimmed and was refused by createStorePayment only
    // after the order, its retry slot and its promo use had committed. Unknown
    // methods are not refused here: only the public checkout (SiteController.
    // publicCheckout) starts a provider session and refuses them, and direct
    // callers place orders under their own method names.
    const method = normalizeStorefrontMethod(input.paymentMethod);

    // D-69 (trial-N recheck G6PUB-RC1-1): WiPay takes TTD only. A WiPay
    // checkout of an order in another currency is refused here, before the
    // order is written and its promo use counted. createStorePayment refuses
    // it too, but only after the order had committed, so every such checkout
    // left an UNPAID order behind.
    if (method === 'WIPAY' && !wipayTakesCurrency(totals.currency)) {
      throw new BadRequestException(
        `WiPay takes ${WIPAY_CURRENCY} only: this order is in ${(totals.currency ?? '').toUpperCase() || 'no currency'}`,
      );
    }

    // W10-PAYPAL-CURRENCY review (SEC-W10PPC-1; owner ruling D-106): a PayPal
    // checkout of an order in a currency PayPal does not support (TTD, JMD,
    // BBD, GYD, XCD, ...) is refused here, before the order is written and its
    // promo use counted, as WiPay's above. createStorePayment refuses it too,
    // but only after the order had committed, so every attempt (and every
    // retry) left another UNPAID order and used up a limited promo code. Same
    // 400 body as createStorePayment's (paypalCurrencyRefusal).
    if (method === 'PAYPAL' && !paypalTakesCurrency(totals.currency)) {
      throw new BadRequestException(paypalCurrencyRefusal(totals.currency, 'order'));
    }

    // CHECKOUT-GETTING-PAID (FU-L-061, RND-D section 3.1; D-18, D-388): CASH and MANUAL only where Settings >
    // Getting paid offers cash, BANK_TRANSFER only where it offers bank transfer (offlineMethodRefusal, the shared
    // reading the storefront gateway list lists them by). They were taken from anyone, whatever the owner set.
    // Refused here, before the order, its retry slot or its promo use is written. A business that never saved
    // Getting paid is offered cash (owner question OQ-JRN-03, recommended default).
    if (isOfflineCheckoutMethod(method)) {
      const business = await this.host.prisma.client.business.findUnique({
        where: { id: input.businessId },
        select: { metaData: true },
      });
      const refused = offlineMethodRefusal(business?.metaData, method);
      if (refused) throw new BadRequestException(refused);
    }

    // CHECKOUT-GETTING-PAID review repair (CGP CR-2; owner question OQ-JRN-03, recommended default): every method
    // off, an order cannot be placed. A checkout naming no method for a business offering nothing for this order's
    // currency (anyCheckoutMethodOffered: the storefront gateway list's reading) is refused here, before the order,
    // its retry slot or its promo use is written. The web never sends it (checkout-flow.tsx); a direct POST did, and
    // its order could not be paid. A named method is checked by its own rule (above and below).
    if (method === null) {
      const business = await this.host.prisma.client.business.findUnique({
        where: { id: input.businessId },
        select: { metaData: true },
      });
      if (!anyCheckoutMethodOffered(business?.metaData, totals.currency)) {
        throw new BadRequestException(nothingOfferedRefusal('order'));
      }
    }

    if (method === 'WIPAY' || method === 'PAYPAL' || method === 'STRIPE') {
      // The business settings, read once for the provider the checkout names.
      const business = await this.host.prisma.client.business.findUnique({
        where: { id: input.businessId },
        select: { metaData: true },
      });
      const meta = business?.metaData;
      if (method === 'WIPAY') {
        // G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-4): nor for a business
        // with no WiPay merchant pair (the one rule the gateway list and the
        // checkouts read, resolveWipayMerchant). createStorePayment refused it
        // too, but only after the order and its promo use had committed, so every
        // attempt (and every retry) left another UNPAID order.
        // W10-WIPAY-KEY (D-105): the pair is the business's own; a store with no
        // WiPay key of its own (it used to check out into the platform's account)
        // is refused with code WIPAY_KEY_REQUIRED, before anything is written.
        const merchant = resolveWipayMerchant(meta);
        if (!wipayMerchantComplete(merchant)) {
          const message = 'WiPay is not configured for this business: choose another payment method';
          throw new BadRequestException(merchant.apiKey ? message : { code: WIPAY_KEY_REQUIRED, message });
        }
      }
      // W11-STORE-CHECKOUT-METHOD-GATE (F-21; D-106: the payer sees which
      // methods can pay it): PayPal and Stripe only where the storefront's
      // gateway list offers them (getStorefrontGateways reads the same
      // storePaypalCredentials / storeStripeCredentials). A store with no PayPal
      // was a 500 from createStorePayment, and one with no Stripe a 400, both
      // after the order and its promo use had committed.
      // W11-STORE-OWN-PAYMENT-KEYS (owner ruling D-138): the store's own
      // complete set only (PayPal: client id and secret; Stripe: publishable
      // key, secret key and webhook secret, in its settings). The platform's
      // PayPal / Stripe env never stands in for a store, and a store's key is
      // never completed by a platform key: refused here before anything is
      // written, as createStorePayment refuses it.
      if (method === 'PAYPAL' && !storePaypalCredentials(meta)) {
        throw new BadRequestException(storefrontMethodNotOffered('PAYPAL'));
      }
      if (method === 'STRIPE' && !storeStripeCredentials(meta)) {
        throw new BadRequestException(storefrontMethodNotOffered('STRIPE'));
      }
    }

    const orderNumber = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    const orderData = {
      businessId: input.businessId,
      orderNumber,
      status: 'PENDING',
      type: 'STOREFRONT',
      customerName: input.customerInfo.name,
      customerEmail: input.customerInfo.email ?? null,
      customerPhone: input.customerInfo.phone ?? null,
      customerCountry: input.customerInfo.country ?? null,
      shippingAddress: input.shippingInfo?.address ?? undefined,
      subtotal: totals.subtotal,
      shippingFee: totals.shippingFee,
      taxAmount: totals.taxAmount,
      discountAmount: totals.discountAmount,
      total: totals.total,
      currency: totals.currency,
      paymentMethod: input.paymentMethod ?? null,
      paymentStatus: input.paymentMethod === 'CASH' ? 'PENDING' : 'UNPAID',
      promoCodeId: totals.promo?.id ?? null,
      notes: input.notes ?? null,
      metadata: {
        taxRate: totals.taxRate,
        promoCode: totals.promo?.code ?? null,
        shipping: totals.shipping,
        referralCode: input.referralCode ?? null,
        visitorId: input.visitorId ?? null,
        storefrontSlug: input.storefrontSlug ?? null,
      },
      items: {
        create: totals.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          sku: item.sku ?? null,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
          currency: item.currency,
        })),
      },
    };

    // SWP-STORE-OVERSELL (BUG-017): aggregate requested quantities per product
    // across cart lines and identify tracked non-backorder products so oversell
    // is refused BEFORE any order, idempotency slot, promo increment, or event
    // is written. Uses ownStockRows(businessId) + active own warehouses only.
    const requestedByProduct = new Map<string, { qty: number; name: string }>();
    for (const item of totals.items) {
      const existing = requestedByProduct.get(item.productId);
      if (existing) {
        existing.qty += item.quantity;
      } else {
        requestedByProduct.set(item.productId, { qty: item.quantity, name: item.name });
      }
    }
    const cartProductIds = [...requestedByProduct.keys()];
    const cartProducts = cartProductIds.length > 0
      ? await this.host.prisma.client.product.findMany({
          where: { id: { in: cartProductIds }, businessId: input.businessId },
          select: {
            id: true,
            name: true,
            inventoryMode: true,
            outOfStockBehavior: true,
            _count: { select: { inventoryStocks: { where: ownStockRows(input.businessId) } } },
          },
        })
      : [];
    const productNameById = new Map(cartProducts.map((p) => [p.id, p.name]));
    const trackedCheckedIds = cartProducts
      .filter(
        (p) =>
          resolveInventoryMode(p.inventoryMode, p._count.inventoryStocks > 0) === 'tracked' &&
          (p.outOfStockBehavior ?? 'hide') !== 'allow_backorder',
      )
      .map((p) => p.id);

    // V1-33: with a retry slot, the order and its idempotency_keys row commit
    // together. A concurrent checkout holding the same slot blocks on the
    // unique index and then fails with P2002, rolling its order back; the
    // caller (createOrderOnce) answers it with the order that won. Nothing
    // below (promo usage, events, CRM) runs for the loser. A checkout that
    // needs a payment session commits its row 'pending' under this call's
    // claim (the payment step is this call's); one that needs none commits it
    // 'completed' with no session (V1-33 review, V33-CR-1).
    const order =
      retryClaim || trackedCheckedIds.length > 0 || Boolean(totals.promo?.id)
        ? await this.host.prisma.client.$transaction(async (tx) => {
            if (trackedCheckedIds.length > 0) {
              await lockStockRowsInOrder(tx, input.businessId, trackedCheckedIds);
              const stockRows = await tx.inventoryStock.findMany({
                where: {
                  businessId: input.businessId,
                  productId: { in: trackedCheckedIds },
                  warehouse: { businessId: input.businessId, isActive: true },
                },
                select: { productId: true, quantity: true, reserved: true },
              });
              const availableByProduct = new Map<string, number>();
              for (const row of stockRows) {
                const avail = Math.max(0, row.quantity - row.reserved);
                availableByProduct.set(row.productId, (availableByProduct.get(row.productId) ?? 0) + avail);
              }
              for (const productId of trackedCheckedIds) {
                const available = availableByProduct.get(productId) ?? 0;
                const reqEntry = requestedByProduct.get(productId)!;
                if (available < reqEntry.qty) {
                  const productName = productNameById.get(productId) || reqEntry.name || 'Product';
                  throw new ConflictException({
                    code: 'INSUFFICIENT_STOCK',
                    message: `Cannot place order: insufficient stock for product "${productName}" (only ${available} available, requested ${reqEntry.qty}).`,
                    available,
                    requested: reqEntry.qty,
                  });
                }
              }
            }
            if (totals.promo?.id) {
              await this.host.promoCodeService.incrementUsage(totals.promo.id, input.businessId, tx);
            }
            const created = await tx.marketplaceOrder.create({ data: orderData, include: { items: true } });
            if (retryClaim) {
              const record: CheckoutRetryRecord = retryClaim.claim
                ? { orderId: created.id, claim: retryClaim.claim }
                : { orderId: created.id, payment: null };
              await tx.idempotencyKey.create({
                data: {
                  businessId: input.businessId,
                  idempotencyKey: retryClaim.slot,
                  status: retryClaim.claim ? 'pending' : 'completed',
                  requestHash: retryClaim.requestHash,
                  response: record as Prisma.InputJsonValue,
                },
              });
            }
            return created;
          })
        : await this.host.prisma.client.marketplaceOrder.create({ data: orderData, include: { items: true } });

    const serializedOrder = this.host.serializeOrder(order);

    this.host.events.emit('store_order.created', { order: serializedOrder, businessId: input.businessId });

    try {
      const sourceDetail = input.storefrontSlug
        ? `storefront:${input.storefrontSlug}`
        : `order:${order.orderNumber}`;
      const nameParts = (input.customerInfo.name ?? '').trim().split(/\s+/);
      // When we have a visitorId, route through upsertStorefrontContact so
      // first-touch attribution (firstSource / utmMedium / utmCampaign /
      // firstReferrer / firstLandingPath) is enriched onto the Contact.
      const contact = input.visitorId
        ? await this.host.publicEvents.upsertStorefrontContact({
            businessId: input.businessId,
            sourceDetail,
            referralCode: input.referralCode ?? null,
            visitorId: input.visitorId,
            identity: {
              firstName: nameParts[0] ?? null,
              lastName: nameParts.length > 1 ? nameParts.slice(1).join(' ') : null,
              email: input.customerInfo.email ?? null,
              phone: input.customerInfo.phone ?? null,
            },
          })
        : await this.host.crm.findOrCreateContact(input.businessId, {
            firstName: nameParts[0] ?? null,
            lastName: nameParts.length > 1 ? nameParts.slice(1).join(' ') : null,
            email: input.customerInfo.email ?? null,
            phone: input.customerInfo.phone ?? null,
            source: 'storefront',
            sourceDetail,
            ...(input.referralCode ? { custom: { referralCode: input.referralCode } } : {}),
          });
      if (contact?.id) {
        if (input.visitorId) {
          await this.host.publicEvents.backstitchVisitor({
            businessId: input.businessId,
            visitorId: input.visitorId,
            contactId: contact.id,
            sourceDetail,
          }).catch(() => undefined);
        }
        const baseData = {
          orderId: order.id,
          orderNumber: order.orderNumber,
          total: Number(order.total),
          currency: order.currency,
          itemCount: order.items.length,
          referralCode: input.referralCode ?? null,
        };
        await this.host.publicEvents.logStorefrontEvent({
          businessId: input.businessId,
          contactId: contact.id,
          type: 'checkout.started',
          sourceDetail,
          data: baseData,
        });
        await this.host.publicEvents.logStorefrontEvent({
          businessId: input.businessId,
          contactId: contact.id,
          type: 'store_order.created',
          sourceDetail,
          data: baseData,
        });
        if (order.paymentStatus === 'PAID') {
          await this.host.publicEvents.logStorefrontEvent({
            businessId: input.businessId,
            contactId: contact.id,
            type: 'payment.completed',
            sourceDetail,
            data: baseData,
          });
        }
      }
    } catch (err: any) {
      this.host.logger.warn(`[store-order] CRM hook failed: ${(err as Error).message}`);
    }

    return serializedOrder;
  }

  /**
   * V1-33 (M37, SSP-BP-03): a storefront checkout that carries an
   * Idempotency-Key. The first call creates the order (createOrder, its
   * idempotency_keys row committed with it) and starts the payment session;
   * every later call with the same key on the same storefront is answered
   * with that order and that session, and writes nothing. The key is scoped
   * to the business and the slug, so the same key on another storefront is
   * another order. The same key for a different checkout (cart, customer,
   * promo, shipping, payment method or notes) is a conflict, not a replay.
   *
   * The slot is the existing idempotency_keys table (unique on business and
   * key; no migration). The client's key is stored hashed, so its length is
   * bounded whatever the client sends.
   *
   * A replay never calls the payment provider again, except when no session
   * was handed out: the first call's payment step threw, the call failed after
   * its order committed, or it died holding the step past its lease. Then the
   * one retry that claims the step starts the session (V1-33 review).
   *
   * `startPayment` is null when the checkout's method needs no session (CASH,
   * MANUAL, none): its slot is final as soon as the order commits. Otherwise a
   * retry that finds the first call still starting the session waits for it
   * and is answered with it; past CHECKOUT_IN_FLIGHT_WAIT_MS it is answered
   * CheckoutInFlightException (409), never with an order and no session as if
   * that were final (V33-CR-1, SEC-V33-3).
   */
  async createOrderOnce<P>(
    input: Parameters<StoreOrderService['createOrder']>[0],
    idempotencyKey: string,
    startPayment: CheckoutStartPayment<P> | null,
  ): Promise<CheckoutAnswer<P>> {
    const slot = `storefront_checkout:${input.storefrontSlug ?? ''}:${sha256(idempotencyKey)}`;
    const requestHash = sha256(
      canonicalJson({
        items: input.cartItems,
        customer: input.customerInfo,
        promoCode: input.promoCode ?? null,
        shipping: input.shippingInfo ?? null,
        paymentMethod: input.paymentMethod ?? null,
        notes: input.notes ?? null,
      }),
    );

    const prior = await this.host.checkoutReplay(input.businessId, slot, requestHash, startPayment);
    if (prior) return prior;

    // This call's claim on the payment step, committed with the order (none
    // when the method needs no session).
    const claim = startPayment ? randomUUID() : null;
    let order: StoreOrderWithItems;
    try {
      order = await this.host.createOrder(input, { slot, requestHash, claim });
    } catch (err) {
      // V1-33 review (V33-CR-1): the order may have committed before the
      // failure (promo usage, a throwing store_order.created listener). Give
      // the payment step up, so the next retry starts it now rather than after
      // the lease. A no-op when nothing committed or the row is another call's.
      if (claim) await this.host.releaseCheckoutClaim(input.businessId, slot, claim);
      // A concurrent checkout with the same key committed first: answer with its order.
      if (!isUniqueViolation(err)) throw err;
      const winner = await this.host.checkoutReplay(input.businessId, slot, requestHash, startPayment);
      if (winner) return winner;
      throw err;
    }
    const payment = startPayment && claim
      ? await this.host.startCheckoutPayment(input.businessId, slot, claim, order, startPayment)
      : null;
    return { order, payment, replayed: false };
  }

  /**
   * V1-33: the order (and payment session) a used checkout key answers with,
   * or null when the key is new. While another call holds the payment step,
   * this waits for its session (V1-33 review, V33-CR-1); when no session was
   * handed out, this call claims the step and starts it, and of concurrent
   * retries only the one whose claim lands does (V33-CR-2).
   */
  async checkoutReplay<P>(
    businessId: string,
    slot: string,
    requestHash: string,
    startPayment: CheckoutStartPayment<P> | null,
  ): Promise<CheckoutAnswer<P> | null> {
    const deadline = Date.now() + CHECKOUT_IN_FLIGHT_WAIT_MS;
    for (;;) {
      const row = await this.host.prisma.client.idempotencyKey.findUnique({
        where: { businessId_idempotencyKey: { businessId, idempotencyKey: slot } },
      });
      if (!row) return null;
      if (row.requestHash !== requestHash) {
        throw new ConflictException('This Idempotency-Key was already used for a different checkout; use a new key for a new order');
      }
      const record = (row.response ?? null) as unknown as CheckoutRetryRecord | null;
      const inFlight = row.status === 'pending' && Date.now() - row.updatedAt.getTime() < CHECKOUT_PAYMENT_LEASE_MS;
      if (!inFlight) {
        const rawOrder = record?.orderId
          ? await this.host.prisma.client.marketplaceOrder.findFirst({ where: { id: record.orderId, businessId }, include: { items: true } })
          : null;
        if (!rawOrder) {
          throw new ConflictException('This Idempotency-Key was already used and its order no longer exists; use a new key');
        }
        const order = this.host.serializeOrder(rawOrder);
        if (row.status === 'completed') {
          return { order, payment: (record?.payment ?? null) as P | null, replayed: true };
        }
        // No session was handed out: the step threw (failed), or the call that
        // held it died after its order committed (pending, lease expired).
        const settled = order.paymentStatus === 'PAID' || isClosedStorefrontOrder(order);
        if (settled || !startPayment) return { order, payment: null, replayed: true };
        const claim = await this.host.claimCheckoutPayment(businessId, slot, row, order.id);
        if (claim) {
          const payment = await this.host.startCheckoutPayment(businessId, slot, claim, order, startPayment);
          return { order, payment, replayed: true };
        }
        // Another retry claimed the step first: wait for its session below.
      }

      // Another call is starting the payment session. Answer with it once it
      // exists; never with the order alone, as if no session were coming.
      if (Date.now() >= deadline) throw new CheckoutInFlightException();
      await sleep(CHECKOUT_IN_FLIGHT_POLL_MS);
    }
  }
}
