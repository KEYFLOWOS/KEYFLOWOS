import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Prisma, SocialPost } from '@keyflow/db';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { runForTenant } from '../../../core/tenant/tenant-context';
import { CrmService } from '../../crm/crm.service';
import { ExpensesService } from '../../expenses/expenses.service';
import { TransactionalEmailService } from '../../notifications/transactional-email.service';
import { StoreOrderShippedPayload, StoreOrderDeliveredPayload, StoreOrderCancelledPayload, StoreOrderRefundedPayload, InventoryLowPayload, InventoryOutPayload, PurchaseOrderReceivedPayload, PreorderDelayedPayload } from '../../../core/event-bus/events.types';

export interface LifecycleOrderItem {
  productId?: string | null;
  name?: string | null;
  product?: { name?: string | null; category?: string | null } | null;
}

export interface LifecycleOrderLike {
  id: string;
  orderNumber?: string | null;
  customerEmail?: string | null;
  customerName?: string | null;
  currency?: string | null;
  total?: Prisma.Decimal | number | string | null;
  status?: string;
  trackingNumber?: string | null;
  carrier?: string | null;
  items?: LifecycleOrderItem[];
}

export interface PostPurchaseEmailPayload {
  contactId?: string | null;
  orderId: string;
  orderNumber?: string | null;
  customerEmail?: string | null;
  customerName?: string | null;
  currency?: string | null;
  total?: number;
  deliveredAt?: string | Date;
  productNames?: string[];
}

type OrderWithItems = Prisma.MarketplaceOrderGetPayload<{
  include: { items: { include: { product: true } } };
}>;

export interface CommerceIntegrationLifecycleHost {
  resolveContactId(businessId: string, order: LifecycleOrderLike): Promise<string | null>;
  readonly crm: CrmService;
  createNotification(input: {
    businessId: string;
    type: string;
    title: string;
    body?: string;
    data?: Record<string, unknown>;
  }): Promise<unknown>;
  readonly logger: Logger;
  scheduleReviewRequest(businessId: string, order: LifecycleOrderLike, contactId: string | null): Promise<unknown>;
  scheduleReorderPrompt(businessId: string, order: LifecycleOrderLike, contactId: string | null): Promise<unknown>;
  readonly prisma: PrismaService;
  readonly expenses: ExpensesService;
  sendPreorderDelayNotice(payload: PreorderDelayedPayload): Promise<unknown>;
  readonly emailService: TransactionalEmailService;
  linkProjectToOrder(businessId: string, orderId: string, projectId: string): Promise<void>;
  sendReviewRequestEmail(businessId: string, p: PostPurchaseEmailPayload): Promise<unknown>;
  addCrmTaskIfAbsent(businessId: string, contactId: string, _dedupeKey: string, title: string): Promise<unknown>;
  sendReorderPromptEmail(businessId: string, p: PostPurchaseEmailPayload): Promise<unknown>;
}

export class CommerceIntegrationLifecycleDelegate {
  constructor(private readonly host: CommerceIntegrationLifecycleHost) {}

  @OnEvent('store_order.shipped')
  async handleOrderShipped(payload: StoreOrderShippedPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      const order = payload.order;
      const contactId = await this.host.resolveContactId(payload.businessId, order);

      if (contactId) {
        await this.host.crm.logContactEvent({
          businessId: payload.businessId,
          contactId,
          type: 'store_order.shipped',
          data: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            trackingNumber: order.trackingNumber,
            carrier: order.carrier,
          },
          actorType: 'SYSTEM',
          source: 'commerce',
        });
      }

      // W11-SHIPPING-EXPENSE-ONCE (owner ruling D-126; F-24): no Expense is booked here. store_order.shipped follows
      // every shipped marking by any member (PATCH .../status 'shipped' has no transition check), and booked the
      // payload's shippingFee as a PAID Expense, posted to the ledger, each time: a revenue:none STAFF member's three
      // PATCHes booked three. The order routes book it once per order, for a member with revenue write, after their
      // status write (bookShippingExpenseOnce).

      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'store_order.shipped',
        title: 'Order Shipped',
        body: `Order ${order.orderNumber ?? order.id} has been shipped.`,
        data: { orderId: order.id, orderNumber: order.orderNumber, contactId },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] store_order.shipped handler failed: ${(e as Error).message}`);
    }
    });
  }

  @OnEvent('store_order.delivered')
  async handleOrderDelivered(payload: StoreOrderDeliveredPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      const order = payload.order;
      const contactId = await this.host.resolveContactId(payload.businessId, order);

      if (contactId) {
        await this.host.crm.logContactEvent({
          businessId: payload.businessId,
          contactId,
          type: 'store_order.delivered',
          data: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            deliveredAt: new Date(),
          },
          actorType: 'SYSTEM',
          source: 'commerce',
        });
      }

      if (order.customerEmail || contactId) {
        await this.host.scheduleReviewRequest(payload.businessId, order, contactId);
        await this.host.scheduleReorderPrompt(payload.businessId, order, contactId);
      }

      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'store_order.delivered',
        title: 'Order Delivered',
        body: `Order ${order.orderNumber ?? order.id} has been delivered.`,
        data: { orderId: order.id, orderNumber: order.orderNumber, contactId },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] store_order.delivered handler failed: ${(e as Error).message}`);
    }
    });
  }

  async scheduleReorderPrompt(businessId: string, order: LifecycleOrderLike, contactId: string | null) {
    try {
      const reorderDelayMs = 30 * 24 * 60 * 60 * 1000;
      const deliveredAt = new Date();
      await this.host.prisma.client.scheduledAgentJob.upsert({
        where: {
          businessId_entityId_checkpoint: {
            businessId,
            entityId: order.id,
            checkpoint: 'reorder_prompt',
          },
        },
        update: {
          status: 'PENDING',
          scheduledFor: new Date(deliveredAt.getTime() + reorderDelayMs),
        },
        create: {
          businessId,
          jobType: 'post_purchase_reorder_prompt',
          entityId: order.id,
          checkpoint: 'reorder_prompt',
          scheduledFor: new Date(deliveredAt.getTime() + reorderDelayMs),
          payload: {
            contactId,
            orderNumber: order.orderNumber,
            orderId: order.id,
            customerEmail: order.customerEmail,
            customerName: order.customerName,
            currency: order.currency,
            total: Number(order.total),
            deliveredAt: deliveredAt.toISOString(),
            productNames: (order.items ?? []).map((i) => i.name ?? i.product?.name).filter((n): n is string => Boolean(n)),
          },
        },
      });
      this.host.logger.log(`[CommerceIntegration] Reorder prompt scheduled for order ${order.orderNumber ?? order.id}`);
    } catch (e) {
      this.host.logger.warn(`[CommerceIntegration] Failed to schedule reorder prompt: ${(e as Error).message}`);
    }
  }

  async scheduleReviewRequest(businessId: string, order: LifecycleOrderLike, contactId: string | null) {
    try {
      const reviewDelayMs = 3 * 24 * 60 * 60 * 1000;
      await this.host.prisma.client.scheduledAgentJob.upsert({
        where: {
          businessId_entityId_checkpoint: {
            businessId,
            entityId: order.id,
            checkpoint: 'review_request',
          },
        },
        update: {
          status: 'PENDING',
          scheduledFor: new Date(Date.now() + reviewDelayMs),
        },
        create: {
          businessId,
          jobType: 'post_purchase_review_request',
          entityId: order.id,
          checkpoint: 'review_request',
          scheduledFor: new Date(Date.now() + reviewDelayMs),
          payload: {
            contactId,
            orderNumber: order.orderNumber,
            orderId: order.id,
            customerEmail: order.customerEmail,
            customerName: order.customerName,
            currency: order.currency,
            total: Number(order.total),
            productNames: (order.items ?? []).map((i) => i.name ?? i.product?.name).filter((n): n is string => Boolean(n)),
          },
        },
      });
      this.host.logger.log(`[CommerceIntegration] Review request scheduled for order ${order.orderNumber ?? order.id}`);
    } catch (e) {
      this.host.logger.warn(`[CommerceIntegration] Failed to schedule review request: ${(e as Error).message}`);
    }
  }

  @OnEvent('store_order.cancelled')
  async handleOrderCancelled(payload: StoreOrderCancelledPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      const order = payload.order;
      const contactId = await this.host.resolveContactId(payload.businessId, order);

      if (contactId) {
        await this.host.crm.logContactEvent({
          businessId: payload.businessId,
          contactId,
          type: 'store_order.cancelled',
          data: { orderId: order.id, orderNumber: order.orderNumber },
          actorType: 'SYSTEM',
          source: 'commerce',
        });
      }

      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'store_order.cancelled',
        title: 'Order Cancelled',
        body: `Order ${order.orderNumber ?? order.id} has been cancelled.`,
        data: { orderId: order.id, orderNumber: order.orderNumber, contactId },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] store_order.cancelled handler failed: ${(e as Error).message}`);
    }
    });
  }

  @OnEvent('store_order.refunded')
  async handleOrderRefunded(payload: StoreOrderRefundedPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      const order = payload.order;
      const contactId = await this.host.resolveContactId(payload.businessId, order);

      if (contactId) {
        await this.host.crm.logContactEvent({
          businessId: payload.businessId,
          contactId,
          type: 'store_order.refunded',
          data: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            refundAmount: payload.refundAmount != null ? Number(payload.refundAmount) : Number(order.total),
          },
          actorType: 'SYSTEM',
          source: 'commerce',
        });
      }

      // Trial-N recheck (G6PUB-RC1-3, D-14): a refund recorded on the order's
      // invoice (payload.invoiceId: negative REFUNDED rows, the posting
      // reversed) is already in the books; an Expense beside it would take the
      // money out twice.
      if (payload.refundAmount && payload.refundAmount > 0 && !payload.invoiceId) {
        await this.host.expenses.createExpense({
          businessId: payload.businessId,
          description: `Refund for order ${order.orderNumber ?? order.id}`,
          amount: Number(payload.refundAmount),
          currency: order.currency ?? 'TTD',
          date: new Date(),
          vendor: order.customerName ?? 'Customer',
          tags: ['refund', 'order-expense'],
          notes: `order:${order.id}`,
        });
      }

      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'store_order.refunded',
        title: 'Order Refunded',
        body: `Order ${order.orderNumber ?? order.id} has been refunded (${order.currency} ${Number(payload.refundAmount ?? order.total ?? 0).toFixed(2)}).`,
        data: { orderId: order.id, orderNumber: order.orderNumber, refundAmount: payload.refundAmount, contactId },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] store_order.refunded handler failed: ${(e as Error).message}`);
    }
    });
  }

  @OnEvent('inventory.low')
  async handleInventoryLow(payload: InventoryLowPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'inventory.low',
        title: 'Low Stock Alert',
        body: `Product "${payload.productName}" is running low in ${payload.warehouseName}. Only ${payload.quantity} units available (reorder at ${payload.reorderAt}).`,
        data: {
          productId: payload.productId,
          productName: payload.productName,
          warehouseId: payload.warehouseId,
          quantity: payload.quantity,
          reorderAt: payload.reorderAt,
        },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] inventory.low handler failed: ${(e as Error).message}`);
    }
    });
  }

  @OnEvent('inventory.out')
  async handleInventoryOut(payload: InventoryOutPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'inventory.out',
        title: 'Out of Stock',
        body: `Product "${payload.productName}" is out of stock in ${payload.warehouseName}.`,
        data: {
          productId: payload.productId,
          productName: payload.productName,
          warehouseId: payload.warehouseId,
        },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] inventory.out handler failed: ${(e as Error).message}`);
    }
    });
  }

  @OnEvent('purchaseOrder.received')
  async handlePurchaseOrderReceived(payload: PurchaseOrderReceivedPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      if (payload.total > 0) {
        await this.host.expenses.createExpense({
          businessId: payload.businessId,
          description: `Purchase Order ${payload.poNumber} received — sourcing cost`,
          amount: payload.total,
          currency: payload.currency,
          date: new Date(),
          vendor: payload.supplierName ?? 'Supplier',
          tags: ['purchase-order', 'sourcing-cost'],
          notes: `purchaseOrder:${payload.purchaseOrderId}`,
        });
      }

      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'purchaseOrder.received',
        title: 'Purchase Order Received',
        body: `Purchase order ${payload.poNumber} from ${payload.supplierName ?? 'supplier'} has been received.`,
        data: {
          purchaseOrderId: payload.purchaseOrderId,
          poNumber: payload.poNumber,
          total: payload.total,
        },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] purchaseOrder.received handler failed: ${(e as Error).message}`);
    }
    });
  }

  @OnEvent('preorder.delayed')
  async handlePreorderDelayed(payload: PreorderDelayedPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      if (payload.customerEmail) {
        await this.host.sendPreorderDelayNotice(payload).catch((err) =>
          this.host.logger.error(`Failed to send preorder delay notice: ${(err as Error).message}`),
        );
      }

      await this.host.createNotification({
        businessId: payload.businessId,
        type: 'preorder.delayed',
        title: 'Pre-order Delayed',
        body: `Pre-order for "${payload.productName}" for ${payload.customerName ?? 'customer'} has been delayed.`,
        data: {
          preOrderId: payload.preOrderId,
          productId: payload.productId,
          productName: payload.productName,
          customerName: payload.customerName,
          newExpectedDate: payload.newExpectedDate,
        },
      });
    } catch (e) {
      this.host.logger.error(`[CommerceIntegration] preorder.delayed handler failed: ${(e as Error).message}`);
    }
    });
  }

  async sendPreorderDelayNotice(payload: PreorderDelayedPayload) {
    if (!payload.customerEmail) return;

    const newDateStr = payload.newExpectedDate
      ? new Date(payload.newExpectedDate).toLocaleDateString('en-TT', { year: 'numeric', month: 'long', day: 'numeric' })
      : 'a later date';

    const originalDateStr = payload.originalExpectedDate
      ? new Date(payload.originalExpectedDate).toLocaleDateString('en-TT', { year: 'numeric', month: 'long', day: 'numeric' })
      : undefined;

    await this.host.emailService.send({
      businessId: payload.businessId,
      type: 'preorder_delay_notice',
      recipientEmail: payload.customerEmail,
      recipientName: payload.customerName ?? 'Customer',
      templateData: {
        customerName: payload.customerName ?? 'Customer',
        productName: payload.productName,
        originalExpectedDate: originalDateStr,
        newExpectedDate: newDateStr,
        reason: payload.reason ?? undefined,
      },
      dedupeKey: `preorder-delay-${payload.preOrderId}`,
    });
  }

  async promoteProductToContent(businessId: string, productId: string): Promise<{ post: SocialPost; message: string }> {
    const product = await this.host.prisma.client.product.findFirst({
      where: { id: productId, businessId, deletedAt: null },
    });
    if (!product) throw new Error('Product not found');

    const content = [
      `🎉 Introducing ${product.name}!`,
      product.description ? `\n\n${product.description}` : '',
      `\n\nAvailable now for ${product.currency} ${Number(product.price).toFixed(2)}.`,
      `\n\n#${product.name.replace(/\s+/g, '')} #shop #new`,
    ].join('');

    const post = await this.host.prisma.client.socialPost.create({
      data: {
        businessId,
        content: content.trim(),
        mediaUrls: product.imageUrl ? [product.imageUrl] : [],
        status: 'DRAFT',
        channelIds: [],
      },
    });

    this.host.logger.log(`[CommerceIntegration] Created content campaign draft for product ${product.name}`);

    return {
      post,
      message: `Content campaign draft created for product "${product.name}". Review and publish from your Content section.`,
    };
  }

  async createProjectForBundleOrder(businessId: string, orderId: string, options?: { name?: string; description?: string; contactId?: string }) {
    const order = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      include: { items: { include: { product: true } } },
    });
    if (!order) throw new Error('Order not found');

    const serviceItems = order.items.filter((item) =>
      item.product?.category === 'SERVICE',
    );
    if (serviceItems.length === 0) {
      return { created: false, message: 'No service items found in order. Projects are only created for service+product bundle orders.' };
    }

    const orderMeta = (order.metadata as Record<string, unknown>) ?? {};
    const orderLinks = (orderMeta.links as Record<string, string | undefined>) ?? {};
    const linkedProjectId = orderLinks.projectId ?? null;
    const linkedContactId = orderLinks.contactId ?? null;

    if (linkedProjectId) {
      const existingProject = await this.host.prisma.client.project.findFirst({
        where: { id: linkedProjectId, businessId, deletedAt: null },
      });
      if (existingProject) {
        return { created: false, project: existingProject, message: 'Project already exists for this order.' };
      }
    }

    let resolvedContactId: string | null = options?.contactId ?? linkedContactId ?? null;

    if (resolvedContactId) {
      const contactCheck = await this.host.prisma.client.contact.findFirst({
        where: { id: resolvedContactId, businessId, deletedAt: null },
        select: { id: true },
      });
      if (!contactCheck) {
        this.host.logger.warn(`[CommerceIntegration] contactId ${resolvedContactId} does not belong to business ${businessId} — ignoring`);
        resolvedContactId = null;
      }
    }

    const contactId = resolvedContactId;
    const projectName = options?.name ?? `Order ${order.orderNumber ?? orderId} - Custom Work`;
    const description = options?.description ?? `Project for service work linked to order ${order.orderNumber ?? orderId}.\nService items: ${serviceItems.map((i) => i.name).join(', ')}`;

    const project = await this.host.prisma.client.project.create({
      data: {
        businessId,
        name: projectName,
        description,
        status: 'ACTIVE',
        priority: 'NORMAL',
        contactId: contactId ?? null,
        dueDate: null,
      },
      include: { tasks: true },
    });

    await this.host.linkProjectToOrder(businessId, orderId, project.id);

    this.host.logger.log(`[CommerceIntegration] Created project ${project.id} for bundle order ${orderId}`);

    return { created: true, project, message: `Project "${projectName}" created for custom service work.` };
  }

  async getOrderCrossLinks(businessId: string, orderId: string) {
    const order = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      include: {
        items: { include: { product: true } },
        shipments: true,
      },
    });
    if (!order) throw new Error('Order not found');

    const orderMeta = (order.metadata as Record<string, unknown>) ?? {};
    const orderLinks = (orderMeta.links as Record<string, string | undefined>) ?? {};
    const linkedContactId = orderLinks.contactId ?? null;
    const linkedProjectId = orderLinks.projectId ?? null;

    const [invoices, expenses, contact, project] = await Promise.all([
      // The order's revenue: the legacy listener invoice carries the notes
      // marker; completeCheckout's invoice (a storefront order's only one
      // since V1-18) is INV-<orderNumber> with no marker.
      this.host.prisma.client.invoice.findMany({
        where: {
          businessId,
          deletedAt: null,
          OR: [{ notes: { contains: `order:${orderId}` } }, { invoiceNumber: `INV-${order.orderNumber}` }],
        },
        select: { id: true, invoiceNumber: true, total: true, currency: true, status: true, paidAt: true },
      }),
      this.host.prisma.client.expense.findMany({
        where: {
          businessId,
          deletedAt: null,
          notes: { contains: `order:${orderId}` },
        },
        select: { id: true, description: true, amount: true, currency: true, date: true, vendor: true },
      }),
      linkedContactId
        ? this.host.prisma.client.contact.findFirst({
            where: { id: linkedContactId, businessId, deletedAt: null },
            select: { id: true, firstName: true, lastName: true, email: true, phone: true },
          })
        : Promise.resolve(null),
      linkedProjectId
        ? this.host.prisma.client.project.findFirst({
            where: { id: linkedProjectId, businessId, deletedAt: null },
            select: { id: true, name: true, status: true, priority: true },
          })
        : Promise.resolve(null),
    ]);

    const margin = invoices.reduce((s, i) => s + Number(i.total ?? 0), 0) -
      expenses.reduce((s, e) => s + Number(e.amount ?? 0), 0);

    return {
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        total: Number(order.total),
        currency: order.currency,
      },
      revenue: invoices,
      expenses: expenses.map((e) => ({ ...e, amount: Number(e.amount) })),
      contact,
      project,
      margin,
    };
  }

  async getContactOrderHistory(businessId: string, contactId: string) {
    const contact = await this.host.prisma.client.contact.findFirst({
      where: { id: contactId, businessId, deletedAt: null },
    });
    if (!contact) throw new Error('Contact not found');

    const ordersViaContactId: OrderWithItems[] = await this.host.prisma.client.marketplaceOrder.findMany({
      where: {
        businessId,
        metadata: { path: ['links', 'contactId'], equals: contactId },
      },
      include: { items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    }).catch((): OrderWithItems[] => []);

    const ordersViaEmail: OrderWithItems[] = contact.email
      ? await this.host.prisma.client.marketplaceOrder.findMany({
          where: { businessId, customerEmail: contact.email },
          include: { items: { include: { product: true } } },
          orderBy: { createdAt: 'desc' },
        }).catch((): OrderWithItems[] => [])
      : [];

    const allOrders: OrderWithItems[] = [...ordersViaContactId];
    const seenIds = new Set(ordersViaContactId.map((o) => o.id));
    for (const o of ordersViaEmail) {
      if (!seenIds.has(o.id)) allOrders.push(o);
    }

    const totalSpent = allOrders
      .filter((o) => ['paid', 'CONFIRMED', 'shipped', 'delivered', 'completed'].includes(o.status))
      .reduce((s, o) => s + Number(o.total ?? 0), 0);

    const productsBought = allOrders
      .flatMap((o) => o.items ?? [])
      .map((i) => ({ productId: i.productId, name: i.name ?? i.product?.name }));

    return {
      contact: {
        id: contact.id,
        name: [contact.firstName, contact.lastName].filter(Boolean).join(' '),
        email: contact.email,
      },
      orders: allOrders,
      orderCount: allOrders.length,
      totalSpent,
      productsBought,
    };
  }

  /**
   * V1-84 (FOLLOW3-D17-JOB-RUNNER-CLAIMS): the V1-35 claim, unchanged. These
   * job types are also run by the cross-module poller, and this runner is
   * reachable by any member (POST marketplace/businesses/:b/post-purchase/process),
   * so each job is claimed before any effect by a compare-and-set on the version
   * read (this business, PENDING, same updatedAt, still due; count === 1). A
   * failed execution marks the row FAILED only while it is still this claim's.
   * A claim that throws leaves the row PENDING and ends the call. `processed`
   * counts the jobs this call claimed.
   */
  async processPostPurchaseJobs(businessId: string) {
    const now = new Date();
    const dueJobs = await this.host.prisma.client.scheduledAgentJob.findMany({
      where: {
        businessId,
        jobType: { in: ['post_purchase_review_request', 'post_purchase_reorder_prompt'] },
        status: 'PENDING',
        scheduledFor: { lte: now },
      },
      take: 20,
    });

    let processed = 0;
    for (const job of dueJobs) {
      const claimedAt = new Date();
      const claim = await this.host.prisma.client.scheduledAgentJob.updateMany({
        where: { id: job.id, businessId, status: 'PENDING', updatedAt: job.updatedAt, scheduledFor: { lte: claimedAt } },
        data: { status: 'COMPLETED', executedAt: claimedAt },
      });
      if (claim.count !== 1) continue; // taken by another claimant, cancelled, or re-armed after the read
      processed += 1;
      try {
        const p = (job.payload ?? {}) as unknown as PostPurchaseEmailPayload;
        if (job.jobType === 'post_purchase_review_request') {
          if (p.customerEmail) {
            await this.host.sendReviewRequestEmail(businessId, p);
          }
          if (p.contactId) {
            await this.host.addCrmTaskIfAbsent(businessId, p.contactId, `review-${p.orderId}`,
              `Request product review for order ${p.orderNumber ?? p.orderId}`);
          }
        } else if (job.jobType === 'post_purchase_reorder_prompt') {
          if (p.customerEmail) {
            await this.host.sendReorderPromptEmail(businessId, p);
          }
          if (p.contactId) {
            await this.host.addCrmTaskIfAbsent(businessId, p.contactId, `reorder-${p.orderId}`,
              `Follow up for reorder — order ${p.orderNumber ?? p.orderId}`);
          }
        }
      } catch (e) {
        this.host.logger.error(`[CommerceIntegration] Failed to process post-purchase job ${job.id} (${job.jobType}): ${(e as Error).message}`);
        // Fenced to this claim: a row its writer re-armed during the execution keeps its new run.
        const failed = await this.host.prisma.client.scheduledAgentJob.updateMany({
          where: { id: job.id, businessId, status: 'COMPLETED', executedAt: claimedAt },
          data: { status: 'FAILED' },
        }).catch(() => null);
        if (failed && failed.count !== 1) {
          this.host.logger.warn(`[CommerceIntegration] Post-purchase job ${job.id} changed during its failed execution; left as its writer set it`);
        }
      }
    }

    return { processed };
  }

  async addCrmTaskIfAbsent(businessId: string, contactId: string, _dedupeKey: string, title: string) {
    try {
      const existing = await this.host.prisma.client.contactTask.findFirst({
        where: { businessId, contactId, title },
        select: { id: true },
      });
      if (existing) return;

      await this.host.crm.addTask({
        businessId,
        contactId,
        title,
        priority: 'NORMAL',
        dueDate: new Date().toISOString(),
        source: 'commerce-integration',
      });
    } catch (e) {
      this.host.logger.warn(`[CommerceIntegration] addCrmTaskIfAbsent failed: ${(e as Error).message}`);
    }
  }

  async sendReviewRequestEmail(businessId: string, p: PostPurchaseEmailPayload) {
    await this.host.emailService.send({
      businessId,
      type: 'review_request',
      recipientEmail: p.customerEmail ?? '',
      recipientName: p.customerName ?? 'Customer',
      templateData: {
        customerName: p.customerName ?? 'Customer',
        orderNumber: p.orderNumber ?? p.orderId,
        productNames: p.productNames ?? [],
      },
      dedupeKey: `review-request-${p.orderId}`,
    });
  }

  async sendReorderPromptEmail(businessId: string, p: PostPurchaseEmailPayload) {
    let daysSincePurchase: number | undefined;
    if (p.deliveredAt) {
      const delivered = new Date(p.deliveredAt);
      daysSincePurchase = Math.round((Date.now() - delivered.getTime()) / (1000 * 60 * 60 * 24));
    }

    await this.host.emailService.send({
      businessId,
      type: 'reorder_prompt',
      recipientEmail: p.customerEmail ?? '',
      recipientName: p.customerName ?? 'Customer',
      templateData: {
        customerName: p.customerName ?? 'Customer',
        orderNumber: p.orderNumber ?? p.orderId,
        productNames: p.productNames ?? [],
        daysSincePurchase,
      },
      dedupeKey: `reorder-prompt-${p.orderId}`,
    });
  }
}
