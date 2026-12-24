import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PresenceInsight, RawAggregate, InventoryRow, severityToPriority, type StorefrontIntelligenceHost } from './storefront-intelligence-helpers';

export class StorefrontIntelligenceAggregateDelegate {
  constructor(private readonly host: StorefrontIntelligenceHost) {}


  // ---------------------------------------------------------------------------
  // Aggregation — pull real data from S4 stats + Catalog + Inventory + CRM.
  // ---------------------------------------------------------------------------

  async aggregate(businessId: string, windowDays: number): Promise<RawAggregate> {
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - windowDays);

    const [
      business,
      orders,
      products,
      services,
      bookings,
      contacts,
      inventoryStocks,
      dailyStats,
      leadSubmissions,
      forms,
    ] = await Promise.all([
      this.host.db.business.findFirst({
        where: { id: businessId, deletedAt: null },
        select: { id: true, slug: true, whatsapp: true, storeEnabled: true },
      }),
      this.host.db.marketplaceOrder.findMany({
        where: { businessId, createdAt: { gte: since } },
        select: {
          id: true, status: true, paymentStatus: true, total: true, currency: true,
          createdAt: true,
          items: { select: { productId: true, quantity: true, total: true } },
        },
        take: 2000,
      }),
      this.host.db.product.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, price: true, isActive: true },
        take: 1000,
      }),
      this.host.db.service.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, price: true, duration: true, depositRequired: true, depositValue: true },
        take: 1000,
      }),
      this.host.db.booking.findMany({
        where: { businessId, deletedAt: null, createdAt: { gte: since } },
        select: {
          id: true, status: true, paymentStatus: true, serviceId: true,
          createdAt: true,
          contact: { select: { source: true } },
        },
        take: 2000,
      }),
      this.host.db.contact.findMany({
        where: { businessId, deletedAt: null, source: 'storefront', createdAt: { gte: since } },
        select: { id: true, sourceDetail: true, createdAt: true },
        take: 2000,
      }),
      this.host.db.inventoryStock.findMany({
        where: { businessId },
        select: {
          quantity: true, reserved: true, reorderAt: true, costPerUnit: true, currency: true,
          product: { select: { id: true, name: true } },
        },
        take: 2000,
      }),
      this.host.db.presenceDailyStat.findMany({
        where: { businessId, day: { gte: since } },
        select: { metric: true, dimension: true, dimKey: true, count: true },
        take: 20000,
      }),
      this.host.db.leadFormSubmission.findMany({
        where: { businessId, createdAt: { gte: since } },
        select: { data: true, createdAt: true, formId: true },
        take: 2000,
      }),
      this.host.db.leadForm.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, fields: true },
        take: 200,
      }),
    ]);

    // Service dwell + UTM partner attribution come straight from raw
    // PublicEvent rows so we can compute real time deltas (PresenceDailyStat
    // rolls these up but loses the per-event timestamp signal).
    const publicEvents = await this.host.db.publicEvent.findMany({
      where: { businessId, ts: { gte: since } },
      select: {
        type: true, sessionId: true, visitorId: true, payload: true, ts: true,
        source: true, medium: true, campaign: true,
      },
      orderBy: { ts: 'asc' },
      take: 10000,
    });

    if (!business) throw new NotFoundException('Business not found');

    const productById = new Map(products.map((p) => [p.id, { ...p, price: Number(p.price) }]));
    const serviceById = new Map(
      services.map((s) => [
        s.id,
        {
          ...s,
          price: Number(s.price),
          depositValue: s.depositValue != null ? Number(s.depositValue) : null,
        },
      ]),
    );

    // Money: revenue + checkout funnel.
    let totalRevenue = 0;
    let ordersPaid = 0;
    let checkoutCompletes = 0;
    const productOrderCounts = new Map<string, number>();
    const productRevenue = new Map<string, number>();
    let currency = 'TTD';
    for (const o of orders) {
      if (o.currency) currency = o.currency;
      if (o.paymentStatus === 'PAID') {
        totalRevenue += Number(o.total ?? 0);
        ordersPaid++;
        checkoutCompletes++;
      }
      for (const it of o.items) {
        productOrderCounts.set(it.productId, (productOrderCounts.get(it.productId) ?? 0) + (it.quantity ?? 0));
        productRevenue.set(it.productId, (productRevenue.get(it.productId) ?? 0) + Number(it.total ?? 0));
      }
    }

    const sourceCounts = new Map<string, number>();
    const productViews = new Map<string, number>();
    const serviceViews = new Map<string, number>();
    // Per-service dwell time (seconds) — computed below from PublicEvent.
    const serviceDwell = new Map<string, { totalSeconds: number; samples: number }>();
    const partnerCampaigns = new Map<
      string,
      { clicks: number; sourceLabel: string; mediumLabel: string }
    >();
    let checkoutStarts = 0;

    for (const r of dailyStats) {
      if (r.dimension === 'all') {
        if (r.metric === 'checkout_start') checkoutStarts += r.count;
      }
      if (r.dimension === 'source' && r.metric === 'visit') {
        sourceCounts.set(r.dimKey, (sourceCounts.get(r.dimKey) ?? 0) + r.count);
      }
      if (r.dimension === 'product' && (r.metric === 'product_view' || r.metric === 'view')) {
        productViews.set(r.dimKey, (productViews.get(r.dimKey) ?? 0) + r.count);
      }
      if (r.dimension === 'service' && (r.metric === 'service_view' || r.metric === 'view')) {
        serviceViews.set(r.dimKey, (serviceViews.get(r.dimKey) ?? 0) + r.count);
      }
    }
    const abandonedCheckouts = Math.max(0, checkoutStarts - checkoutCompletes);

    // People: shares + WhatsApp + bookings/orders by source/referrer.
    let shareClicks = 0;
    let whatsappClicks = 0;
    for (const r of dailyStats) {
      if (r.dimension !== 'all') continue;
      if (r.metric === 'share_click') shareClicks += r.count;
      if (r.metric === 'whatsapp_click') whatsappClicks += r.count;
    }
    const referrerCounts = new Map<string, number>();
    for (const r of dailyStats) {
      if (r.dimension === 'referrer') {
        referrerCounts.set(r.dimKey, (referrerCounts.get(r.dimKey) ?? 0) + r.count);
      }
    }

    // Services: bookings.
    const serviceBookingCounts = new Map<string, number>();
    for (const b of bookings) {
      if (b.serviceId) serviceBookingCounts.set(b.serviceId, (serviceBookingCounts.get(b.serviceId) ?? 0) + 1);
    }

    // Inquiries: lead submissions text + budget detection.
    const formsWithBudget = new Set<string>();
    for (const f of forms) {
      const fields = (f.fields as unknown) as Array<{ name?: string; label?: string }> | null;
      if (Array.isArray(fields)) {
        const hasBudget = fields.some(
          (fd) => /budget|price|spend/i.test(`${fd?.name ?? ''} ${fd?.label ?? ''}`),
        );
        if (hasBudget) formsWithBudget.add(f.id);
      }
    }
    const inquiriesText: string[] = [];
    let inquiriesWithoutBudget = 0;
    for (const sub of leadSubmissions) {
      const data = sub.data as Record<string, unknown> | null;
      if (!data) continue;
      // Pull obvious message-like fields for FAQ-gap derivation.
      for (const [k, v] of Object.entries(data)) {
        if (typeof v !== 'string') continue;
        if (v.length < 6) continue;
        if (/^(name|email|phone|first|last)$/i.test(k)) continue;
        inquiriesText.push(v.slice(0, 300));
      }
      // Budget gap: form schema didn't include a budget field.
      if (!formsWithBudget.has(sub.formId)) inquiriesWithoutBudget++;
    }

    // Time savings — admin minutes ≈ 4 mins per self-serve booking + 3 mins per
    // self-serve order. Real conservative anchor; not invented data.
    const selfServeBookings = bookings.filter((b) => (b.contact?.source ?? null) === 'storefront').length;
    const selfServeOrders = orders.length;
    const adminMinutesSavedEstimate = selfServeBookings * 4 + selfServeOrders * 3;

    // ----- Dwell time per service from raw PublicEvent stream --------------
    // For each session that produced a service_view, find the next event in
    // that session and use the timestamp delta as the dwell on the service
    // page. We cap a single sample at 5 minutes so a long-idle tab doesn't
    // pull the average up.
    const eventsBySession = new Map<string, typeof publicEvents>();
    for (const e of publicEvents) {
      const key = e.sessionId ?? `v:${e.visitorId}`;
      const arr = eventsBySession.get(key) ?? [];
      arr.push(e);
      eventsBySession.set(key, arr);
    }
    for (const arr of eventsBySession.values()) {
      // arr is already in `ts` ASC because the parent query ordered globally.
      for (let i = 0; i < arr.length; i++) {
        const e = arr[i];
        if (e.type !== 'service_view' && e.type !== 'item_view' && e.type !== 'product_view') continue;
        const payload = (e.payload as Record<string, unknown> | null) ?? {};
        const itemId = typeof payload.serviceId === 'string'
          ? payload.serviceId
          : typeof payload.itemId === 'string'
            ? payload.itemId
            : null;
        if (!itemId || !serviceById.has(itemId)) continue;
        const next = arr[i + 1];
        if (!next) continue;
        const deltaMs = next.ts.getTime() - e.ts.getTime();
        if (deltaMs <= 0) continue;
        const seconds = Math.min(300, Math.round(deltaMs / 1000));
        const cur = serviceDwell.get(itemId) ?? { totalSeconds: 0, samples: 0 };
        cur.totalSeconds += seconds;
        cur.samples += 1;
        serviceDwell.set(itemId, cur);
      }
    }
    const serviceDwellAvg = new Map<string, { avgSeconds: number; samples: number }>();
    for (const [sid, v] of serviceDwell.entries()) {
      if (v.samples === 0) continue;
      serviceDwellAvg.set(sid, { avgSeconds: Math.round(v.totalSeconds / v.samples), samples: v.samples });
    }

    // ----- Partner / referrer campaign attribution from PublicEvent --------
    for (const e of publicEvents) {
      if (!e.source && !e.medium && !e.campaign) continue;
      const key = [e.source ?? '', e.medium ?? '', e.campaign ?? ''].join('|');
      const cur = partnerCampaigns.get(key) ?? {
        clicks: 0,
        sourceLabel: e.source ?? 'direct',
        mediumLabel: e.medium ?? 'unknown',
      };
      cur.clicks += 1;
      partnerCampaigns.set(key, cur);
    }

    // Goods inventory.
    const inventoryRows: InventoryRow[] = inventoryStocks
      .filter((s) => s.product)
      .map((s) => ({
        productId: s.product!.id,
        productName: s.product!.name,
        quantity: s.quantity ?? 0,
        reserved: s.reserved ?? 0,
        reorderAt: s.reorderAt ?? null,
        costPerUnit: s.costPerUnit != null ? Number(s.costPerUnit) : null,
        currency: s.currency ?? currency,
      }));

    return {
      business: {
        id: business.id,
        currency,
        storeEnabled: business.storeEnabled,
        whatsapp: business.whatsapp,
        slug: business.slug,
      },
      windowDays,
      totalRevenue,
      ordersCount: ordersPaid,
      abandonedCheckouts,
      checkoutStarts,
      checkoutCompletes,
      productById,
      serviceById,
      productOrderCounts,
      productRevenue,
      productViews,
      serviceBookingCounts,
      serviceViews,
      serviceDwell: serviceDwellAvg,
      partnerCampaigns,
      shareClicks,
      whatsappClicks,
      sourceCounts,
      referrerCounts,
      inquiriesText,
      inquiriesWithoutBudget,
      totalInquiries: leadSubmissions.length,
      selfServeBookings,
      selfServeOrders,
      adminMinutesSavedEstimate,
      inventoryRows,
    };
  }



  /**
   * Idempotent upsert that lifts a single actionable insight into a
   * `PRESENCE_RECOMMENDATION_*` RevenueAction. Used both by the on-demand
   * delegate route AND automatically from `regenerate` so actionable insights
   * land in the queue without an extra operator click.
   */
  async enqueueInsight(
    businessId: string,
    insight: PresenceInsight,
  ): Promise<{ created: boolean; revenueActionId: string }> {
    // Stable canonical type per task contract; per-insight identity lives in
    // (relatedType, relatedId) so the unique key still distinguishes rows.
    const type = 'presence_recommendation';
    const relatedType = insight.relatedType ?? 'presence_insight';
    const relatedId = insight.relatedId
      ? `${insight.id}:${insight.relatedId}`
      : insight.id;

    const recommendation: Prisma.InputJsonValue = {
      explanation: insight.detail,
      suggestedAction: insight.cta?.label ?? 'Open',
      ctaHref: insight.cta?.href ?? '/app/presence',
      source: 'template',
      kind: 'presence_recommendation',
      insightId: insight.id,
      category: insight.category,
      metric: insight.metric ?? null,
    };

    const existing = await this.host.db.revenueAction.findUnique({
      where: {
        businessId_type_relatedType_relatedId: {
          businessId,
          type,
          relatedType,
          relatedId,
        },
      },
    });
    if (existing) {
      if (existing.status === 'COMPLETED' || existing.status === 'DISMISSED') {
        await this.host.db.revenueAction.update({
          where: { id: existing.id },
          data: { status: 'PENDING', completedAt: null, resolvedBy: null, resolution: null, recommendation },
        });
      } else {
        await this.host.db.revenueAction.update({
          where: { id: existing.id },
          data: {
            title: insight.title,
            detail: insight.detail,
            priority: severityToPriority(insight.severity),
            recommendation,
          },
        });
      }
      return { created: false, revenueActionId: existing.id };
    }
    const created = await this.host.db.revenueAction.create({
      data: {
        businessId,
        type,
        title: insight.title,
        detail: insight.detail,
        priority: severityToPriority(insight.severity),
        relatedType,
        relatedId,
        recommendation,
      },
    });
    return { created: true, revenueActionId: created.id };
  }
}
