import { OPEN_RECEIVABLE_STATUS_LIST } from '../../commerce/commerce-stats.service';
import { Prisma, type Contact } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { CrmTimelineService } from '../crm-timeline.service';
import { CrmCacheService } from '../crm-cache.service';
import { contactWhereBase } from '../crm.helpers';
import { resolveCrmAccess, visibilityClause } from '../crm-permissions.helper';
import { withoutInvoiceTerms, HIGHLIGHTS_TIMELINE_ENTRIES, NO_CONTACT, viewerContactWhere, type ContactMeta, type ContactWithStats, type ContactHighlight, type ServiceAffinity, type SegmentInsight, type TimelineEntry, type NextAction, type FlowHighlightsPayload } from '../crm-stats.service';

export interface CrmStatsAnalyticsHost {
  viewerContactVisibility(businessId: string, viewerUserId?: string): Promise<Prisma.ContactWhereInput | null>;
  readonly cache: CrmCacheService;
  readonly prisma: PrismaService;
  buildHighlights(businessId: string, readsRevenue: boolean, scope: Prisma.ContactWhereInput | null): Promise<FlowHighlightsPayload>;
  attachContactStats(businessId: string, contacts: Contact[]): Promise<ContactWithStats[]>;
  buildSegmentInsights(businessId: string, scope?: Prisma.ContactWhereInput | null, readsRevenue?: boolean): Promise<SegmentInsight[]>;
  buildServiceAffinity(businessId: string, visibleContact?: Prisma.ContactWhereInput | null): Promise<ServiceAffinity[]>;
  readonly timeline: CrmTimelineService;
  timelineWithoutMoney(businessId: string, contacts: Prisma.ContactWhereInput | null): Promise<TimelineEntry[]>;
  buildHighlightCards(contacts: ContactWithStats[], limit: number, metric: (meta: ContactMeta) => number, filter?: (contact: ContactWithStats) => boolean): ContactHighlight[];
  buildNextActions(contacts: ContactWithStats[]): NextAction[];
  contactToHighlight(contact: ContactWithStats): ContactHighlight;
  formatContactName(contact: {
    displayName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
  }): string;
}

export class CrmStatsAnalyticsDelegate {
  constructor(private readonly host: CrmStatsAnalyticsHost) {}

  /**
   * The contact stats (GET .../contact-stats): totalCount, countByStatus,
   * countBySource, recentGrowth (six weeks) and topTags. A viewer no
   * visibility rule hides a contact from (the OWNER, SUPER_ADMIN), or a call
   * that names no viewer, gets the business-wide stats, cached for it under
   * `${businessId}:getContactStats`, as before.
   *
   * W11-CRM-SEGMENTS-VISIBLE review repair SEC-W11SV-1 (owner ruling D-133:
   * CRM count widgets count only the contacts the member may open; the owner
   * sees business-wide figures): any other viewer gets every figure over the
   * contacts they may open, as GET .../segments counts them, so another
   * member's PRIVATE contact is neither counted nor named by its source or
   * tags. Not cached (neither read nor written): the visibility is that
   * viewer's and is read at each request.
   */
  async getContactStats(businessId: string, viewerUserId?: string) {
    const visibility = await this.host.viewerContactVisibility(businessId, viewerUserId);
    const cacheKey = `${businessId}:getContactStats`;
    if (!visibility) {
      const cached = await this.host.cache.get(cacheKey);
      if (cached) return cached;
    }

    // SEC-W11SV-1 (D-133): with a visibility clause every figure's where is the base AND the clause.
    const base = viewerContactWhere(businessId, visibility);

    const totalCount = await this.host.prisma.client.contact.count({
      where: base,
    });

    const statusGroups = await this.host.prisma.client.contact.groupBy({
      by: ['status'],
      where: base,
      _count: { id: true },
    });
    const countByStatus: Record<string, number> = { LEAD: 0, PROSPECT: 0, CLIENT: 0, LOST: 0 };
    for (const g of statusGroups) {
      countByStatus[g.status] = g._count.id;
    }

    const sourceGroups = await this.host.prisma.client.contact.groupBy({
      by: ['source'],
      where: base,
      _count: { id: true },
    });
    const countBySource = sourceGroups.map((g) => ({
      source: g.source ?? 'unknown',
      count: g._count.id,
    }));

    const recentGrowth: { week: string; count: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const weekStart = new Date(now);
      weekStart.setDate(weekStart.getDate() - i * 7);
      weekStart.setHours(0, 0, 0, 0);
      const day = weekStart.getDay();
      const diff = weekStart.getDate() - day + (day === 0 ? -6 : 1);
      weekStart.setDate(diff);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);
      const count = await this.host.prisma.client.contact.count({
        where: {
          ...base,
          createdAt: { gte: weekStart, lt: weekEnd },
        },
      });
      recentGrowth.push({ week: weekStart.toISOString(), count });
    }

    const allContacts = await this.host.prisma.client.contact.findMany({
      where: base,
      select: { tags: true },
    });
    const tagCounts = new Map<string, number>();
    for (const c of allContacts) {
      for (const tag of c.tags ?? []) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    const topTags = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const result = { totalCount, countByStatus, countBySource, recentGrowth, topTags };
    // SEC-W11SV-1 (D-133): a viewer's stats are never written to the business cache.
    if (!visibility) await this.host.cache.set(cacheKey, result);
    return result;
  }

  async findDuplicates(businessId: string) {
    const contacts = await this.host.prisma.client.contact.findMany({
      where: contactWhereBase(businessId),
      orderBy: { createdAt: 'desc' },
      take: 5000,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        emailNormalized: true,
        phone: true,
        phoneNormalized: true,
        status: true,
        companyName: true,
        source: true,
        createdAt: true,
      },
    });

    type DuplicateGroup = {
      field: 'email' | 'phone' | 'name';
      value: string;
      contacts: typeof contacts;
    };

    const groups: DuplicateGroup[] = [];
    const seenKeys = new Set<string>();

    const emailMap = new Map<string, typeof contacts>();
    const phoneMap = new Map<string, typeof contacts>();
    const nameMap = new Map<string, typeof contacts>();

    for (const contact of contacts) {
      if (contact.emailNormalized) {
        const key = contact.emailNormalized;
        if (!emailMap.has(key)) emailMap.set(key, []);
        emailMap.get(key)!.push(contact);
      }

      if (contact.phoneNormalized) {
        const key = contact.phoneNormalized;
        if (!phoneMap.has(key)) phoneMap.set(key, []);
        phoneMap.get(key)!.push(contact);
      }

      const firstName = (contact.firstName ?? '').trim().toLowerCase();
      const lastName = (contact.lastName ?? '').trim().toLowerCase();
      if (firstName && lastName) {
        const key = `${firstName}|${lastName}`;
        if (!nameMap.has(key)) nameMap.set(key, []);
        nameMap.get(key)!.push(contact);
      }
    }

    for (const [value, dupes] of emailMap) {
      if (dupes.length > 1) {
        const key = `email:${value}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          groups.push({ field: 'email', value, contacts: dupes });
        }
      }
    }

    for (const [value, dupes] of phoneMap) {
      if (dupes.length > 1) {
        const key = `phone:${value}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          groups.push({ field: 'phone', value, contacts: dupes });
        }
      }
    }

    for (const [value, dupes] of nameMap) {
      if (dupes.length > 1) {
        const contactIds = new Set(dupes.map((c) => c.id));
        const alreadyCovered = groups.some(
          (g) => g.contacts.length === dupes.length && g.contacts.every((c) => contactIds.has(c.id)),
        );
        if (!alreadyCovered) {
          const key = `name:${value}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            groups.push({ field: 'name', value, contacts: dupes });
          }
        }
      }
    }

    return { groups: groups.slice(0, 20) };
  }

  /**
   * The CRM segment counts. A viewer no visibility rule hides a contact from
   * (the OWNER, SUPER_ADMIN), or a call that names no viewer, gets the counts
   * of the whole business, cached for it under `${businessId}:segmentSummary`,
   * as before.
   *
   * W11-CRM-SEGMENTS-VISIBLE (F-10; owner rulings D-63, the contact rule, and
   * D-100): any other viewer gets every count over the contacts they may open
   * (resolveCrmAccess + visibilityClause, as flowHighlights and GET
   * contacts/:contactId apply it), so another member's PRIVATE contact is not
   * counted, for a member with revenue read too; the invoice and booking terms
   * are unchanged. Not cached (neither read nor written): the visibility is
   * that viewer's and is read at each request. resolveCrmAccess refuses a
   * non-member (ForbiddenException). The controller still serves unpaid 0 to a
   * member without revenue read (D-100, SEC-W8MS-3).
   */
  async segmentSummary(input: { businessId: string; viewerUserId?: string }) {
    const visibility = await this.host.viewerContactVisibility(input.businessId, input.viewerUserId);
    const cacheKey = `${input.businessId}:segmentSummary`;
    if (!visibility) {
      const cached = await this.host.cache.get(cacheKey);
      if (cached) return cached;
    }

    // W11-CRM-SEGMENTS-VISIBLE (F-10; D-63): with a visibility clause every count's where is the base AND the clause.
    const base = viewerContactWhere(input.businessId, visibility);
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const day = start.getDay();
    const diff = start.getDate() - day + (day === 0 ? -6 : 1);
    start.setDate(diff);
    const staleCutoff = new Date();
    staleCutoff.setDate(staleCutoff.getDate() - 30);

    const [lead, prospect, client, lost, unpaid, stale, newThisWeek, atRisk, dormant] = await Promise.all([
      this.host.prisma.client.contact.count({ where: { ...base, status: 'LEAD' } }),
      this.host.prisma.client.contact.count({ where: { ...base, status: 'PROSPECT' } }),
      this.host.prisma.client.contact.count({ where: { ...base, status: 'CLIENT' } }),
      this.host.prisma.client.contact.count({ where: { ...base, status: 'LOST' } }),
      this.host.prisma.client.contact.count({
        where: { ...base, invoices: { some: { status: { in: OPEN_RECEIVABLE_STATUS_LIST }, deletedAt: null } } },
      }),
      this.host.prisma.client.contact.count({
        where: {
          ...base,
          createdAt: { lte: staleCutoff },
          bookings: { none: { startTime: { gte: staleCutoff }, deletedAt: null } },
        },
      }),
      this.host.prisma.client.contact.count({ where: { ...base, createdAt: { gte: start } } }),
      this.host.prisma.client.contact.count({ where: { ...base, relationshipHealth: 'AT_RISK' } }),
      this.host.prisma.client.contact.count({ where: { ...base, relationshipHealth: 'DORMANT' } }),
    ]);
    const segResult = { lead, prospect, client, lost, unpaid, stale, newThisWeek, atRisk, dormant };
    // W11-CRM-SEGMENTS-VISIBLE (F-10; D-63): a viewer's counts are never written to the business cache.
    if (!visibility) await this.host.cache.set(cacheKey, segResult);
    return segResult;
  }

  /**
   * The CRM highlights. A viewer no visibility rule hides a contact from (the
   * OWNER, SUPER_ADMIN) with revenue read, or a call that names no viewer
   * with `readsRevenue` absent or true, gets the payload of the whole
   * business, cached for it, as before.
   *
   * W10-MONEY-SIGNALS-REST (owner rulings D-63 and D-100; review residuals
   * SEC-W9MR-1 and SEC-W9MR-2 remainder): any other viewer gets every part
   * worked out from the contacts they may open (buildHighlights), a member
   * with revenue read included, so another member's PRIVATE contact is never
   * named or counted there; W9-MONEY-RANKING (D-100): with `readsRevenue`
   * false (a member without revenue read) no money signal chooses, places or
   * crowds out an entry, and a call naming no viewer reads no contact (fails
   * closed). Not cached: the visibility is that viewer's and is read at each
   * request.
   */
  async flowHighlights(input: { businessId: string; readsRevenue?: boolean; viewerUserId?: string }): Promise<FlowHighlightsPayload> {
    const readsRevenue = input.readsRevenue !== false;
    const visibility = input.viewerUserId
      ? (visibilityClause(await resolveCrmAccess(this.host.prisma, input.businessId, input.viewerUserId), input.viewerUserId) as Prisma.ContactWhereInput | null)
      : null;
    if (!readsRevenue || visibility) {
      // W10-MONEY-SIGNALS-REST (D-63, D-100): worked out for this viewer, not cached; no viewer reads no contact (fails closed).
      return this.host.buildHighlights(input.businessId, readsRevenue, input.viewerUserId ? visibility : NO_CONTACT);
    }
    const cacheKey = `${input.businessId}:flowHighlights`;
    const cached = await this.host.cache.get<FlowHighlightsPayload>(cacheKey);
    if (cached) return cached;

    const flowResult = await this.host.buildHighlights(input.businessId, true, null);
    await this.host.cache.set(cacheKey, flowResult);
    return flowResult;
  }

  /**
   * The highlights of the contacts matching `scope` (null: every contact of
   * the business, the owner's payload as before).
   *
   * W10-MONEY-SIGNALS-REST (owner ruling D-63, the contact rule; review
   * residual SEC-W9MR-1): every part is read from the contacts `scope` admits,
   * the viewer's visibility clause (resolveCrmAccess + visibilityClause, the
   * rule GET contacts/:contactId applies), so another member's PRIVATE contact
   * is never a card, an overdue reminder, a next action, a segment contact or
   * count, a timeline entry or a service-affinity booking or top contact, for
   * a member with revenue read too:
   * - the 200 newest such contacts, with their stats, give highPotential,
   *   overdueReminders and nextActions;
   * - the segments count and list only such contacts (buildSegmentInsights);
   * - service affinity counts their bookings only (buildServiceAffinity);
   * - the timeline reads their rows only (CrmTimelineService.buildTimeline).
   *
   * With `readsRevenue` false (a member without revenue read; W9-MONEY-RANKING,
   * owner ruling D-100, review repairs SEC-W9MR-1 / SEC-W9MR-2) no money signal
   * chooses, places or crowds out an entry: each contact's stats are taken
   * without the invoice terms (withoutInvoiceTerms: the lead score without +10
   * a paid / -5 an unpaid invoice, the score that member's list and segment
   * rows carry; balance, unpaid count and due date 0 or null), so the
   * high-potential cards are ranked by the money-free score and no invoice
   * follow-up takes an action's place before the cap of 6; there are no
   * overdue reminders and no 'cold-with-unpaid' segment; the timeline is read
   * without money (timelineWithoutMoney). The controller then projects what
   * is left for that member (crm.controller.ts withoutHighlightsMoney).
   */
  async buildHighlights(businessId: string, readsRevenue: boolean, scope: Prisma.ContactWhereInput | null): Promise<FlowHighlightsPayload> {
    // A related row's contact, as the viewer may open it (live and within the clause).
    const visibleContact: Prisma.ContactWhereInput | null = scope ? { deletedAt: null, AND: [scope] } : null;
    const rawContacts = await this.host.prisma.client.contact.findMany({
      where: scope ? { ...contactWhereBase(businessId), AND: [scope] } : contactWhereBase(businessId),
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const withStats = rawContacts.length > 0
      ? await this.host.attachContactStats(businessId, rawContacts)
      : [];
    const contacts = readsRevenue ? withStats : withStats.map(withoutInvoiceTerms);
    const [segments, serviceAffinity, timeline] = await Promise.all([
      this.host.buildSegmentInsights(businessId, scope, readsRevenue),
      this.host.buildServiceAffinity(businessId, visibleContact),
      readsRevenue
        ? this.host.timeline.buildTimeline(businessId, HIGHLIGHTS_TIMELINE_ENTRIES, { contacts: visibleContact })
        : this.host.timelineWithoutMoney(businessId, visibleContact),
    ]);
    return {
      highlights: {
        highPotential: this.host.buildHighlightCards(contacts, 4, (meta) => meta.leadScore),
        overdueReminders: readsRevenue
          ? this.host.buildHighlightCards(
              contacts,
              4,
              (meta) => meta.outstandingBalance,
              (contact) => (contact.meta?.outstandingBalance ?? 0) > 0,
            )
          : [],
        serviceAffinity,
      },
      segments,
      timeline,
      nextActions: this.host.buildNextActions(contacts),
      aiNextActions: [],
    };
  }

  buildHighlightCards(
    contacts: ContactWithStats[],
    limit: number,
    metric: (meta: ContactMeta) => number,
    filter: (contact: ContactWithStats) => boolean = () => true,
  ): ContactHighlight[] {
    const filtered = contacts.filter((contact) => contact.meta && filter(contact));
    return filtered
      .sort((a, b) => metric(b.meta!) - metric(a.meta!))
      .slice(0, limit)
      .map((contact) => this.host.contactToHighlight(contact));
  }

  contactToHighlight(contact: ContactWithStats): ContactHighlight {
    const meta = contact.meta;
    return {
      contactId: contact.id,
      name: this.host.formatContactName(contact),
      status: contact.status,
      leadScore: meta?.leadScore ?? 50,
      outstandingBalance: meta?.outstandingBalance ?? 0,
      unpaidInvoices: meta?.unpaidInvoices ?? 0,
      lastInteractionAt: meta?.lastInteractionAt ?? null,
      tags: contact.tags ?? [],
    };
  }

  /**
   * The highlights' segments. W10-MONEY-SIGNALS-REST (owner ruling D-63;
   * SEC-W9MR-1 residual): with a `scope` (the viewer's visibility clause) each
   * segment counts and lists only the contacts it admits; null, every contact
   * of the business, as before. Without revenue read (D-100) the
   * 'cold-with-unpaid' segment, whose members are the contacts with an unpaid
   * invoice, is not read (the controller leaves it out for that member too).
   */
  async buildSegmentInsights(businessId: string, scope: Prisma.ContactWhereInput | null = null, readsRevenue = true): Promise<SegmentInsight[]> {
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setHours(0, 0, 0, 0);
    const day = startOfWeek.getDay();
    const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1);
    startOfWeek.setDate(diff);
    const staleCutoff = new Date();
    staleCutoff.setDate(staleCutoff.getDate() - 21);

    const definitions: Array<{
      key: string;
      label: string;
      description: string;
      take?: number;
      countWhere: Prisma.ContactWhereInput;
    }> = [
      {
        key: 'new-this-week',
        label: 'New this week',
        description: 'Fresh leads created since the start of the week',
        take: 6,
        countWhere: { ...contactWhereBase(businessId), createdAt: { gte: startOfWeek } },
      },
      {
        key: 'cold-with-unpaid',
        label: 'Cold leads with unpaid invoices',
        description: 'No recent activity plus outstanding invoices',
        countWhere: {
          ...contactWhereBase(businessId),
          invoices: {
            some: {
              status: { in: OPEN_RECEIVABLE_STATUS_LIST },
              deletedAt: null,
            },
          },
          bookings: { none: { startTime: { gte: staleCutoff }, deletedAt: null } },
        },
      },
      {
        key: 'top-clients',
        label: 'Top clients',
        description: 'Clients who book and pay frequently',
        countWhere: { ...contactWhereBase(businessId), status: 'CLIENT' },
      },
    ];

    const insights: SegmentInsight[] = [];
    for (const def of definitions) {
      if (!readsRevenue && def.key === 'cold-with-unpaid') continue;
      const take = def.take ?? 6;
      const where: Prisma.ContactWhereInput = scope ? { ...def.countWhere, AND: [scope] } : def.countWhere;
      const [rawContacts, count] = await Promise.all([
        this.host.prisma.client.contact.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take,
        }),
        this.host.prisma.client.contact.count({ where }),
      ]);
      const contactsWithStats = rawContacts.length > 0
        ? await this.host.attachContactStats(businessId, rawContacts)
        : [];
      insights.push({
        key: def.key,
        label: def.label,
        description: def.description,
        count,
        contacts: contactsWithStats.slice(0, 6),
      });
    }
    return insights;
  }

  /**
   * The highlights' service affinity. W10-MONEY-SIGNALS-REST (owner ruling
   * D-63; SEC-W9MR-1 residual): with `visibleContact` (the contacts the
   * viewer may open) only their bookings are counted and only one of them is a
   * service's top contact; null, every booking of the business, as before.
   */
  async buildServiceAffinity(businessId: string, visibleContact: Prisma.ContactWhereInput | null = null): Promise<ServiceAffinity[]> {
    const bookingWhere: Prisma.BookingWhereInput = { businessId, deletedAt: null, ...(visibleContact ? { contact: visibleContact } : {}) };
    const serviceStats = await this.host.prisma.client.booking.groupBy({
      by: ['serviceId'],
      where: bookingWhere,
      _count: { serviceId: true },
      orderBy: { _count: { serviceId: 'desc' } },
      take: 5,
    });
    if (serviceStats.length === 0) return [];
    const serviceIds = serviceStats.map((stat) => stat.serviceId);
    const services = await this.host.prisma.client.service.findMany({
      where: { id: { in: serviceIds } },
    });
    const serviceMap = new Map(services.map((service) => [service.id, service]));
    const contactStats = await this.host.prisma.client.booking.groupBy({
      by: ['serviceId', 'contactId'],
      where: { ...bookingWhere, serviceId: { in: serviceIds } },
      _count: { contactId: true },
    });
    const contactIds = Array.from(new Set(contactStats.map((stat) => stat.contactId)));
    const contacts = await this.host.prisma.client.contact.findMany({
      where: { id: { in: contactIds } },
      select: { id: true, firstName: true, lastName: true },
    });
    const contactMap = new Map(contacts.map((contact) => [contact.id, contact]));

    const affinity = serviceStats.map((stat) => {
      const service = serviceMap.get(stat.serviceId);
      if (!service) return null;
      const bestContact = contactStats
        .filter((entry) => entry.serviceId === stat.serviceId)
        .sort((a, b) => b._count.contactId - a._count.contactId)[0];
      const topContact = bestContact ? contactMap.get(bestContact.contactId) : undefined;
      const entry: ServiceAffinity = {
        serviceId: service.id,
        serviceName: service.name,
        bookings: stat._count.serviceId,
        revenue: stat._count.serviceId * Number(service.price),
      };
      if (topContact) {
        entry.topContact = {
          id: topContact.id,
          name: this.host.formatContactName(topContact),
          bookings: bestContact?._count.contactId ?? 0,
        };
      }
      return entry;
    });
    return affinity.filter((entry): entry is ServiceAffinity => entry !== null);
  }

  buildNextActions(contacts: ContactWithStats[]): NextAction[] {
    const actions: NextAction[] = [];
    const staleCutoff = new Date();
    staleCutoff.setDate(staleCutoff.getDate() - 7);
    const soon = new Date();
    soon.setDate(soon.getDate() + 2);
    const now = new Date();
    const pushAction = (action: NextAction) => {
      if (actions.length >= 6) return;
      actions.push(action);
    };

    for (const contact of contacts) {
      if (!contact.meta) continue;
      const {
        outstandingBalance,
        lastInteractionAt,
        nextDueTaskAt,
        overdueTasks,
        overdueBookings,
        oldestUnpaidInvoiceDueAt,
      } = contact.meta;
      const contactName = this.host.formatContactName(contact);
      if (outstandingBalance > 0) {
        const overdue = oldestUnpaidInvoiceDueAt ? oldestUnpaidInvoiceDueAt < now : false;
        const dueLabel = oldestUnpaidInvoiceDueAt
          ? `Oldest due ${oldestUnpaidInvoiceDueAt.toLocaleDateString()}`
          : `Outstanding balance of ${outstandingBalance.toFixed(2)}`;
        pushAction({
          id: `${contact.id}-invoice`,
          contactId: contact.id,
          contactName,
          title: overdue ? 'Overdue invoice follow-up' : 'Invoice payment follow-up',
          detail: dueLabel,
          severity: overdue ? 'high' : 'medium',
          trigger: 'invoice-unpaid',
        });
      }
      if (overdueBookings > 0) {
        pushAction({
          id: `${contact.id}-booking`,
          contactId: contact.id,
          contactName,
          title: 'Confirm overdue booking',
          detail: `${overdueBookings} booking${overdueBookings > 1 ? 's' : ''} awaiting confirmation`,
          severity: 'high',
          trigger: 'booking-overdue',
        });
      }
      if (overdueTasks > 0) {
        pushAction({
          id: `${contact.id}-task-overdue`,
          contactId: contact.id,
          contactName,
          title: 'Overdue tasks',
          detail: `${overdueTasks} task${overdueTasks > 1 ? 's' : ''} overdue`,
          severity: 'medium',
          trigger: 'task-overdue',
        });
      }
      if (lastInteractionAt <= staleCutoff) {
        pushAction({
          id: `${contact.id}-stale`,
          contactId: contact.id,
          contactName,
          title: 'Re-engage stale contact',
          detail: `No interaction since ${lastInteractionAt.toLocaleDateString()}`,
          severity: 'medium',
          trigger: 'stale-contact',
        });
      }
      if (nextDueTaskAt && nextDueTaskAt <= soon) {
        pushAction({
          id: `${contact.id}-task`,
          contactId: contact.id,
          contactName,
          title: 'Task due soon',
          detail: `Next task due ${nextDueTaskAt.toLocaleDateString()}`,
          severity: 'medium',
          trigger: 'upcoming-task',
        });
      }
      if (actions.length >= 6) break;
    }

    return actions;
  }
}
