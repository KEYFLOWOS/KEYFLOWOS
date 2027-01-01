import { fenceUntrusted, withUntrustedContentRule } from '../../../../core/ai/untrusted-content';
import type { PresenceInsightsContract } from '../../../../core/ai/ai-output-contracts';
import { MIN_SAMPLES, InsightCategory, PresenceInsight, PresenceInsightCategoryBlock, PresenceInsightSnapshotPayload, RawAggregate, formatMoney, topByValue, sumMap, prettySource, topInquiryKeyword, safeJsonParse, type StorefrontIntelligenceHost } from './storefront-intelligence-helpers';

export class StorefrontIntelligenceBlocksDelegate {
  constructor(private readonly host: StorefrontIntelligenceHost) {}


  // ---------------------------------------------------------------------------
  // Insight generators — one block per leverage axis. Each generator is
  // expected to return only insights that pass the min-sample-size gate so
  // we never narrate unfounded claims.
  // ---------------------------------------------------------------------------

  buildCategories(a: RawAggregate): Record<InsightCategory, PresenceInsightCategoryBlock> {
    return {
      money: this.host.buildMoneyBlock(a),
      time: this.host.buildTimeBlock(a),
      people: this.host.buildPeopleBlock(a),
      services: this.host.buildServicesBlock(a),
      goods: this.host.buildGoodsBlock(a),
    };
  }



  buildMoneyBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    const insights: PresenceInsight[] = [];
    const cur = a.business.currency;

    if (a.ordersCount >= MIN_SAMPLES.orders) {
      insights.push({
        id: 'money.monthly_revenue',
        category: 'money',
        title: 'Storefront revenue',
        detail: `Your storefront brought in ${formatMoney(a.totalRevenue, cur)} from ${a.ordersCount} paid order${a.ordersCount === 1 ? '' : 's'} in the last ${a.windowDays} days.`,
        severity: 'success',
        actionable: false,
        metric: { label: 'last 30d', value: formatMoney(a.totalRevenue, cur) },
        sampleSize: a.ordersCount,
      });
    }

    // Top revenue product.
    const topProduct = topByValue(a.productRevenue);
    if (topProduct && (a.productOrderCounts.get(topProduct) ?? 0) >= MIN_SAMPLES.orders) {
      const p = a.productById.get(topProduct);
      if (p) {
        const rev = a.productRevenue.get(topProduct) ?? 0;
        insights.push({
          id: `money.top_revenue_product:${p.id}`,
          category: 'money',
          title: `${p.name} drives the most revenue`,
          detail: `${p.name} produced ${formatMoney(rev, cur)} across ${a.productOrderCounts.get(topProduct)} order${a.productOrderCounts.get(topProduct) === 1 ? '' : 's'}. Consider featuring it on the hero or in a bundle.`,
          severity: 'success',
          actionable: true,
          actionType: 'feature_top_product',
          cta: { label: 'Feature on hero', href: '/app/store' },
          metric: { label: 'revenue', value: formatMoney(rev, cur) },
          relatedType: 'product',
          relatedId: p.id,
          sampleSize: a.productOrderCounts.get(topProduct) ?? 0,
        });
      }
    }

    // Top service by bookings → revenue proxy.
    const topService = topByValue(a.serviceBookingCounts);
    if (topService && (a.serviceBookingCounts.get(topService) ?? 0) >= MIN_SAMPLES.bookings) {
      const s = a.serviceById.get(topService);
      if (s) {
        const bookings = a.serviceBookingCounts.get(topService) ?? 0;
        const rev = bookings * Number(s.price ?? 0);
        insights.push({
          id: `money.top_revenue_service:${s.id}`,
          category: 'money',
          title: `${s.name} is your top-booked service`,
          detail: `${s.name} accounted for ${bookings} booking${bookings === 1 ? '' : 's'} (≈ ${formatMoney(rev, cur)} at list price). Promote it on the storefront.`,
          severity: 'success',
          actionable: false,
          metric: { label: 'bookings', value: String(bookings) },
          relatedType: 'service',
          relatedId: s.id,
          sampleSize: bookings,
        });
      }
    }

    // High views, low conversion warning per product.
    for (const [pid, views] of a.productViews.entries()) {
      if (views < MIN_SAMPLES.views) continue;
      const orders = a.productOrderCounts.get(pid) ?? 0;
      const ratio = orders / Math.max(1, views);
      if (orders === 0 || ratio < 0.02) {
        const p = a.productById.get(pid);
        if (!p) continue;
        insights.push({
          id: `money.high_views_low_conv:${p.id}`,
          category: 'money',
          title: `${p.name} gets traffic but few sales`,
          detail: `${views} visitors viewed ${p.name} but only ${orders} bought. Sharper copy, photos or price often unlocks this.`,
          severity: 'warning',
          actionable: true,
          actionType: 'improve_product_listing',
          cta: { label: 'Edit product', href: `/app/store?productId=${encodeURIComponent(p.id)}` },
          metric: { label: 'views/orders', value: `${views}/${orders}` },
          relatedType: 'product',
          relatedId: p.id,
          sampleSize: views,
        });
      }
    }

    // Deposits-reduce-no-shows nudge for popular services without deposits.
    for (const [sid, count] of a.serviceBookingCounts.entries()) {
      if (count < MIN_SAMPLES.bookings) continue;
      const s = a.serviceById.get(sid);
      if (!s) continue;
      const hasDeposit = !!(s.depositRequired && s.depositValue && Number(s.depositValue) > 0);
      if (hasDeposit) continue;
      insights.push({
        id: `money.add_deposit:${s.id}`,
        category: 'money',
        title: `Add a deposit to ${s.name}`,
        detail: `${s.name} has ${count} recent booking${count === 1 ? '' : 's'} without a deposit. A small deposit reduces no-shows and protects revenue.`,
        severity: 'info',
        actionable: true,
        actionType: 'add_deposit',
        cta: { label: 'Add deposit', href: `/app/store?serviceId=${encodeURIComponent(s.id)}` },
        metric: { label: 'bookings', value: String(count) },
        relatedType: 'service',
        relatedId: s.id,
        sampleSize: count,
      });
    }

    return {
      summary: insights.length
        ? `Tracking ${formatMoney(a.totalRevenue, cur)} in storefront revenue across ${a.ordersCount} order${a.ordersCount === 1 ? '' : 's'}.`
        : 'Not enough paid orders yet to derive money insights.',
      insights,
    };
  }



  buildTimeBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    const insights: PresenceInsight[] = [];
    if (a.adminMinutesSavedEstimate > 0 && (a.selfServeBookings + a.selfServeOrders) >= MIN_SAMPLES.conversions) {
      insights.push({
        id: 'time.admin_minutes_saved',
        category: 'time',
        title: 'Time saved by self-service',
        detail: `Self-service bookings and orders saved you about ${a.adminMinutesSavedEstimate} minute${a.adminMinutesSavedEstimate === 1 ? '' : 's'} of back-and-forth in the last ${a.windowDays} days.`,
        severity: 'success',
        actionable: false,
        metric: { label: 'admin saved', value: `${a.adminMinutesSavedEstimate} mins` },
        sampleSize: a.selfServeBookings + a.selfServeOrders,
      });
    }

    if (a.totalInquiries >= MIN_SAMPLES.inquiries && a.inquiriesWithoutBudget > 0) {
      insights.push({
        id: 'time.budget_field_gap',
        category: 'time',
        title: 'Quote requests are missing a budget field',
        detail: `${a.inquiriesWithoutBudget} of ${a.totalInquiries} recent inquiries came in without a budget — a quick form change saves a follow-up email each.`,
        severity: 'warning',
        actionable: true,
        actionType: 'add_budget_field',
        cta: { label: 'Edit lead forms', href: '/app/store' },
        metric: { label: 'gap', value: `${a.inquiriesWithoutBudget}/${a.totalInquiries}` },
        sampleSize: a.totalInquiries,
      });
    }

    // FAQ-gap: extract the most repeated short keyword from inquiry text.
    if (a.inquiriesText.length >= MIN_SAMPLES.inquiries) {
      const top = topInquiryKeyword(a.inquiriesText);
      if (top) {
        insights.push({
          id: `time.faq_gap:${top.term}`,
          category: 'time',
          title: `Customers keep asking about "${top.term}"`,
          detail: `"${top.term}" came up in ${top.count} inquiries. Adding it to your FAQ can deflect repeat questions.`,
          severity: 'info',
          actionable: true,
          actionType: 'add_faq',
          cta: { label: 'Edit FAQ', href: '/app/store' },
          metric: { label: 'mentions', value: String(top.count) },
          sampleSize: top.count,
        });
      }
    }

    return {
      summary: insights.length
        ? `Self-service is freeing up your inbox.`
        : 'Not enough storefront activity yet to estimate time savings.',
      insights,
    };
  }



  buildPeopleBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    const insights: PresenceInsight[] = [];
    const totalShareSources = sumMap(a.sourceCounts);

    if (totalShareSources >= MIN_SAMPLES.shareSources) {
      const top = topByValue(a.sourceCounts);
      if (top) {
        const count = a.sourceCounts.get(top) ?? 0;
        const share = Math.round((count / totalShareSources) * 100);
        insights.push({
          id: `people.top_source:${top}`,
          category: 'people',
          title: `${prettySource(top)} drives most of your traffic`,
          detail: `${share}% of recent visits came via ${prettySource(top)} (${count} of ${totalShareSources}). Consider doubling down — share more there.`,
          severity: 'success',
          actionable: a.business.slug ? true : false,
          actionType: 'share_via_top_source',
          cta: a.business.slug
            ? { label: `Share via ${prettySource(top)}`, href: `/app/whatsapp?presenceShare=${encodeURIComponent(a.business.slug)}` }
            : undefined,
          metric: { label: 'share', value: `${share}%` },
          sampleSize: totalShareSources,
        });
      }

      const leaderboard = Array.from(a.sourceCounts.entries())
        .sort((x, y) => y[1] - x[1])
        .slice(0, 5);
      if (leaderboard.length >= 2) {
        insights.push({
          id: 'people.referrer_leaderboard',
          category: 'people',
          title: 'Referrer leaderboard',
          detail: leaderboard.map(([src, n]) => `${prettySource(src)}: ${n}`).join(' · '),
          severity: 'info',
          actionable: false,
          metric: { label: 'sources', value: String(leaderboard.length) },
          sampleSize: totalShareSources,
        });
      }
    }

    // Partner-link / UTM campaign performance — surfaces tagged links so the
    // owner can see which influencer / partner / campaign actually delivers.
    const taggedCampaigns = Array.from(a.partnerCampaigns.entries())
      .filter(([, v]) => v.clicks >= MIN_SAMPLES.shareSources)
      .sort((x, y) => y[1].clicks - x[1].clicks)
      .slice(0, 1);
    for (const [, v] of taggedCampaigns) {
      const label = `${prettySource(v.sourceLabel)} / ${v.mediumLabel}`;
      insights.push({
        id: `people.partner_link:${v.sourceLabel}-${v.mediumLabel}`,
        category: 'people',
        title: `Top partner link: ${label}`,
        detail: `${v.clicks} visit${v.clicks === 1 ? '' : 's'} arrived via the ${label} link. Thank the partner publicly and reuse the same UTM tag in the next push.`,
        severity: 'success',
        actionable: false,
        metric: { label: 'visits', value: String(v.clicks) },
        sampleSize: v.clicks,
      });
    }

    // WhatsApp share-click signal.
    if (a.whatsappClicks >= MIN_SAMPLES.shareSources) {
      insights.push({
        id: 'people.whatsapp_clicks',
        category: 'people',
        title: 'WhatsApp is the highest-intent channel',
        detail: `${a.whatsappClicks} visitors tapped WhatsApp. Make sure replies are quick — that's where conversions happen.`,
        severity: 'info',
        actionable: false,
        metric: { label: 'taps', value: String(a.whatsappClicks) },
        sampleSize: a.whatsappClicks,
      });
    }

    return {
      summary: insights.length
        ? 'Word-of-mouth and referrer signal is starting to show.'
        : 'Not enough referrer signal yet — share your link in a few channels and check back.',
      insights,
    };
  }



  buildServicesBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    const insights: PresenceInsight[] = [];

    // High views, low bookings.
    for (const [sid, views] of a.serviceViews.entries()) {
      if (views < MIN_SAMPLES.views) continue;
      const bookings = a.serviceBookingCounts.get(sid) ?? 0;
      if (bookings === 0 || bookings / views < 0.03) {
        const s = a.serviceById.get(sid);
        if (!s) continue;
        insights.push({
          id: `services.high_views_low_bookings:${s.id}`,
          category: 'services',
          title: `${s.name} draws clicks but not bookings`,
          detail: `${views} visitors viewed ${s.name} and only ${bookings} booked. Sharpen the description, price or duration.`,
          severity: 'warning',
          actionable: true,
          actionType: 'improve_service_listing',
          cta: { label: 'Edit service', href: `/app/store?serviceId=${encodeURIComponent(s.id)}` },
          metric: { label: 'views/bookings', value: `${views}/${bookings}` },
          relatedType: 'service',
          relatedId: s.id,
          sampleSize: views,
        });
      }
    }

    // Low time-on-page: visitors land on a service page but don't read.
    // Sharper copy / above-the-fold pricing usually lifts the dwell.
    for (const [sid, dwell] of a.serviceDwell.entries()) {
      if (dwell.samples < MIN_SAMPLES.views) continue;
      if (dwell.avgSeconds >= 12) continue;
      const s = a.serviceById.get(sid);
      if (!s) continue;
      insights.push({
        id: `services.low_time_on_page:${s.id}`,
        category: 'services',
        title: `${s.name}: visitors leave the page quickly`,
        detail: `Average dwell on the ${s.name} page is ${dwell.avgSeconds}s across ${dwell.samples} session${dwell.samples === 1 ? '' : 's'}. A clearer description, lead photo or upfront price often lifts engagement.`,
        severity: 'warning',
        actionable: true,
        actionType: 'improve_service_listing',
        cta: { label: 'Edit service', href: `/app/store?serviceId=${encodeURIComponent(s.id)}` },
        metric: { label: 'avg dwell', value: `${dwell.avgSeconds}s` },
        relatedType: 'service',
        relatedId: s.id,
        sampleSize: dwell.samples,
      });
    }

    // Top booked services list.
    const topServices = Array.from(a.serviceBookingCounts.entries())
      .filter(([, count]) => count >= MIN_SAMPLES.bookings)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3);
    for (const [sid, count] of topServices) {
      const s = a.serviceById.get(sid);
      if (!s) continue;
      insights.push({
        id: `services.top_booked:${s.id}`,
        category: 'services',
        title: `${s.name} is in demand`,
        detail: `${count} recent booking${count === 1 ? '' : 's'}. Make sure availability is generous and the listing photo shines.`,
        severity: 'success',
        actionable: false,
        metric: { label: 'bookings', value: String(count) },
        relatedType: 'service',
        relatedId: s.id,
        sampleSize: count,
      });
    }

    return {
      summary: insights.length ? 'Service-level signal is forming.' : 'Not enough service activity yet to derive insights.',
      insights,
    };
  }



  buildGoodsBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    const insights: PresenceInsight[] = [];

    for (const inv of a.inventoryRows) {
      const sold = a.productOrderCounts.get(inv.productId) ?? 0;
      const available = Math.max(0, inv.quantity - inv.reserved);
      if (sold >= MIN_SAMPLES.inventoryUnits && available <= Math.max(2, sold)) {
        insights.push({
          id: `goods.low_stock_selling_fast:${inv.productId}`,
          category: 'goods',
          title: `${inv.productName} is running low`,
          detail: `Sold ${sold} unit${sold === 1 ? '' : 's'} recently with only ${available} left in stock. Restock before you stock out.`,
          severity: 'warning',
          actionable: true,
          actionType: 'request_restock',
          cta: { label: 'Request restock', href: `/app/store?productId=${encodeURIComponent(inv.productId)}` },
          metric: { label: 'on hand', value: String(available) },
          relatedType: 'product',
          relatedId: inv.productId,
          sampleSize: sold,
        });
      }

      const views = a.productViews.get(inv.productId) ?? 0;
      if (views >= MIN_SAMPLES.views && sold === 0 && available > 0) {
        insights.push({
          id: `goods.high_views_low_checkout:${inv.productId}`,
          category: 'goods',
          title: `${inv.productName}: traffic without checkout`,
          detail: `${views} visitors viewed ${inv.productName} but no one checked out. Stock is fine — try a sharper offer or photo.`,
          severity: 'warning',
          actionable: true,
          actionType: 'improve_product_listing',
          cta: { label: 'Edit product', href: `/app/store?productId=${encodeURIComponent(inv.productId)}` },
          metric: { label: 'views', value: String(views) },
          relatedType: 'product',
          relatedId: inv.productId,
          sampleSize: views,
        });
      }

      if (
        sold === 0 &&
        inv.quantity >= MIN_SAMPLES.inventoryUnits &&
        inv.costPerUnit != null &&
        Number(inv.costPerUnit) > 0
      ) {
        const cashTied = inv.quantity * Number(inv.costPerUnit);
        insights.push({
          id: `goods.dead_stock:${inv.productId}`,
          category: 'goods',
          title: `${inv.productName} is dead stock`,
          detail: `${inv.quantity} unit${inv.quantity === 1 ? '' : 's'} sitting at ${formatMoney(cashTied, inv.currency)} of tied-up cash with no recent sales.`,
          severity: 'warning',
          actionable: true,
          actionType: 'discount_dead_stock',
          cta: { label: 'Edit product', href: `/app/store?productId=${encodeURIComponent(inv.productId)}` },
          metric: { label: 'tied up', value: formatMoney(cashTied, inv.currency) },
          relatedType: 'product',
          relatedId: inv.productId,
          sampleSize: inv.quantity,
        });
      }
    }

    return {
      summary: insights.length ? 'Inventory signal is live.' : 'Not enough inventory or sales data yet to derive goods insights.',
      insights,
    };
  }



  // ---------------------------------------------------------------------------
  // Narrative — AI gateway with strict typed contract + template fallback.
  // ---------------------------------------------------------------------------

  async generateNarrative(
    businessId: string,
    a: RawAggregate,
    categories: Record<InsightCategory, PresenceInsightCategoryBlock>,
  ): Promise<PresenceInsightSnapshotPayload['narrative']> {
    const fallback = this.host.buildTemplateNarrative(a, categories);
    if (process.env.AI_DISABLED === '1' || process.env.PRESENCE_INSIGHTS_AI === '0') {
      return fallback;
    }

    // Skip the AI call entirely when the snapshot is empty — no narrative to write.
    const allInsights = Object.values(categories).flatMap((c) => c.insights);
    if (allInsights.length === 0) return fallback;

    const compact = {
      windowDays: a.windowDays,
      currency: a.business.currency,
      totals: {
        revenue: a.totalRevenue,
        orders: a.ordersCount,
        bookings: sumMap(a.serviceBookingCounts),
        abandonedCheckouts: a.abandonedCheckouts,
        whatsappClicks: a.whatsappClicks,
        shareClicks: a.shareClicks,
      },
      insights: Object.fromEntries(
        Object.entries(categories).map(([k, v]) => [
          k,
          v.insights.slice(0, 6).map((i) => ({ title: i.title, detail: i.detail.slice(0, 240), severity: i.severity })),
        ]),
      ),
    };

    const systemPrompt = withUntrustedContentRule(`You are KEYFLOW's storefront intelligence narrator for Caribbean small-business owners.
Return STRICT JSON matching:
{
  "headline": "string (max 90 chars, plain English, NO emoji)",
  "narrative": "string (2-3 sentences, plain English, NO emoji)",
  "categories": {
    "money": "string (1 sentence)",
    "time": "string (1 sentence)",
    "people": "string (1 sentence)",
    "services": "string (1 sentence)",
    "goods": "string (1 sentence)"
  }
}
Rules:
- Use ONLY the metrics and insights provided — never invent products, services, numbers or dates.
- Currency is ${a.business.currency}. Tone is calm, specific and encouraging.
- If a category has no insights, write a single short sentence stating "Not enough signal yet."`);
    const fencedCompact = fenceUntrusted('storefront_signal', JSON.stringify(compact));
    const userPrompt = `Aggregates and insights:\n${fencedCompact}`;

    try {
      const response = await this.host.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'storefront_intel',
        {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.3,
          maxTokens: 600,
          expectedContract: 'presence_insights',
        },
      );
      const parsed = safeJsonParse(response.content ?? '');
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as PresenceInsightsContract;
        if (
          typeof obj.headline === 'string' &&
          typeof obj.narrative === 'string' &&
          obj.categories &&
          typeof obj.categories === 'object'
        ) {
          // Overwrite the per-category summaries with the AI versions when valid.
          for (const k of ['money', 'time', 'people', 'services', 'goods'] as InsightCategory[]) {
            const text = (obj.categories as Record<string, unknown>)[k];
            if (typeof text === 'string' && text.length > 0) categories[k].summary = text.slice(0, 280);
          }
          return {
            headline: obj.headline.slice(0, 140),
            body: obj.narrative.slice(0, 700),
            source: 'ai',
            modelUsed: response.model ?? null,
          };
        }
      }
    } catch (err: any) {
      this.host.logger.warn(
        `Presence insights AI narration failed for ${businessId}: ${(err as Error).message}`,
      );
    }
    return fallback;
  }



  buildTemplateNarrative(
    a: RawAggregate,
    categories: Record<InsightCategory, PresenceInsightCategoryBlock>,
  ): PresenceInsightSnapshotPayload['narrative'] {
    const cur = a.business.currency;
    const moneyCount = categories.money.insights.length;
    const goodsCount = categories.goods.insights.length;
    const headline =
      a.ordersCount > 0
        ? `${formatMoney(a.totalRevenue, cur)} in storefront revenue this period`
        : a.checkoutStarts > 0
          ? `Visitors are starting to convert`
          : `Your storefront is gathering signal`;
    const body = [
      a.ordersCount > 0
        ? `Your storefront produced ${formatMoney(a.totalRevenue, cur)} from ${a.ordersCount} paid order${a.ordersCount === 1 ? '' : 's'} in the last ${a.windowDays} days.`
        : `No paid orders in the last ${a.windowDays} days yet — keep sharing your link.`,
      moneyCount > 0
        ? `We surfaced ${moneyCount} money insight${moneyCount === 1 ? '' : 's'} you can act on.`
        : '',
      goodsCount > 0
        ? `Inventory has ${goodsCount} signal${goodsCount === 1 ? '' : 's'} worth a look.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    return { headline, body, source: 'template', modelUsed: null };
  }
}
