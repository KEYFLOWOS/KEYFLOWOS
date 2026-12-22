/**
 * UK-01 — Voice KEY Co-Founder Tool Suite.
 *
 * Upgrades KEY's live voice worker from a 1-tool human-handoff demo into a
 * tenant-scoped business co-founder with live operational read visibility and
 * governed proposal drafting (never executing unverified money or outbound
 * mutations directly from voice audio — every write drafts a PENDING
 * `KeyActionProposal` into the founder's 1-tap approval queue).
 *
 * Security & Constitutional invariants:
 *  - Every query and write MUST receive a non-empty `businessId` (fail-closed).
 *  - Every tool checks `keyDisabled()` before touching tenant data.
 *  - Memory recall excludes `SECRET_BEARING` / `RESTRICTED` records (D-254).
 *  - All outputs are bounded and plain-language formatted for concise voice speech.
 */
import { keyDisabled } from './key-switch';

export interface VoiceToolDbClient {
  contact: {
    findMany(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
  };
  invoice: {
    findMany(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
    count(args: Record<string, unknown>): Promise<number>;
  };
  booking: {
    findMany(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
    count(args: Record<string, unknown>): Promise<number>;
  };
  keyActionProposal: {
    count(args: Record<string, unknown>): Promise<number>;
    create(args: Record<string, unknown>): Promise<Record<string, unknown>>;
  };
  whatsAppContact?: {
    count(args: Record<string, unknown>): Promise<number>;
  };
  businessBlueprint?: {
    findUnique(args: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  };
  aiMemory?: {
    findMany(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
  };
  supportTicket: {
    create(args: Record<string, unknown>): Promise<Record<string, unknown>>;
  };
}

export interface VoiceToolContext {
  readonly businessId?: string | null;
  readonly userId?: string | null;
  readonly sessionId?: string | null;
  readonly env?: Record<string, string | undefined>;
}

export interface VoiceToolResult<T = Record<string, unknown>> {
  readonly ok: boolean;
  readonly spokenSummary: string;
  readonly data?: T;
  readonly errorCode?: string;
}

const OPEN_INVOICE_STATUSES = ['SENT', 'OVERDUE', 'PARTIALLY_PAID', 'PENDING'] as const;
const RESTRICTED_MEMORY_CLASSES = new Set(['SECRET_BEARING', 'RESTRICTED', 'PII_SENSITIVE']);

function requireTenant(ctx: VoiceToolContext): { ok: true; businessId: string } | { ok: false; result: VoiceToolResult<never> } {
  if (keyDisabled(ctx.env)) {
    return {
      ok: false,
      result: {
        ok: false,
        errorCode: 'KEY_DISABLED',
        spokenSummary: 'KEY is currently paused by the business administrator, so I cannot access business data right now.',
      },
    };
  }
  const businessId = typeof ctx.businessId === 'string' ? ctx.businessId.trim() : '';
  if (!businessId) {
    return {
      ok: false,
      result: {
        ok: false,
        errorCode: 'MISSING_TENANT_CONTEXT',
        spokenSummary: 'I do not have an active business workspace attached to this call, so I cannot look up private records.',
      },
    };
  }
  return { ok: true, businessId };
}

function formatMoney(amount: unknown, currency = 'TTD'): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n)) return `${currency} 0.00`;
  return `${currency} ${n.toFixed(2)}`;
}

function contactDisplayName(c: Record<string, unknown> | null | undefined): string {
  if (!c) return 'Unnamed contact';
  const full = [c.firstName, c.lastName].filter((v) => typeof v === 'string' && v.trim()).join(' ').trim();
  if (full) return full;
  if (typeof c.displayName === 'string' && c.displayName.trim()) return c.displayName.trim();
  if (typeof c.companyName === 'string' && c.companyName.trim()) return c.companyName.trim();
  if (typeof c.email === 'string' && c.email.trim()) return c.email.trim();
  return 'Unnamed contact';
}

export async function getDailyPulse(
  db: VoiceToolDbClient,
  ctx: VoiceToolContext,
  now: Date = new Date(),
): Promise<VoiceToolResult> {
  const guard = requireTenant(ctx);
  if (!guard.ok) return guard.result;
  const { businessId } = guard;

  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
  const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

  const [todayBookings, openInvoices, pendingApprovals, whatsappThreads] = await Promise.all([
    db.booking.findMany({
      where: {
        businessId,
        deletedAt: null,
        startTime: { gte: startOfDay, lt: endOfDay },
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
      },
      orderBy: { startTime: 'asc' },
      take: 5,
      select: { id: true, startTime: true, status: true, service: { select: { name: true } }, contact: { select: { firstName: true, lastName: true } } },
    }),
    db.invoice.findMany({
      where: {
        businessId,
        deletedAt: null,
        status: { in: [...OPEN_INVOICE_STATUSES] },
      },
      orderBy: { dueDate: 'asc' },
      take: 25,
      select: { id: true, invoiceNumber: true, total: true, currency: true, status: true, dueDate: true },
    }),
    db.keyActionProposal.count({
      where: { businessId, status: 'PENDING' },
    }),
    db.whatsAppContact
      ? db.whatsAppContact.count({ where: { businessId } })
      : Promise.resolve(0),
  ]);

  const unpaidTotal = openInvoices.reduce((acc, inv) => acc + (Number(inv.total ?? 0) || 0), 0);
  const overdueCount = openInvoices.filter((inv) => {
    if (inv.status === 'OVERDUE') return true;
    return inv.dueDate ? new Date(String(inv.dueDate)).getTime() < now.getTime() : false;
  }).length;
  const currency = typeof openInvoices[0]?.currency === 'string' ? openInvoices[0].currency : 'TTD';

  const parts: string[] = [
    `You have ${todayBookings.length} booking${todayBookings.length === 1 ? '' : 's'} scheduled today`,
    `${openInvoices.length} unpaid invoice${openInvoices.length === 1 ? '' : 's'} totaling ${formatMoney(unpaidTotal, currency)}${overdueCount > 0 ? ` (${overdueCount} overdue)` : ''}`,
    `${pendingApprovals} pending KEY approval${pendingApprovals === 1 ? '' : 's'}`,
  ];
  if (whatsappThreads > 0) {
    parts.push(`${whatsappThreads} active WhatsApp thread${whatsappThreads === 1 ? '' : 's'}`);
  }

  return {
    ok: true,
    spokenSummary: `${parts.join(', ')}.`,
    data: {
      todayBookingsCount: todayBookings.length,
      upcomingToday: todayBookings.map((b) => ({
        startTime: b.startTime,
        status: b.status,
        service: (b.service as Record<string, unknown> | null)?.name ?? 'Appointment',
        contact: contactDisplayName(b.contact as Record<string, unknown> | null),
      })),
      openInvoicesCount: openInvoices.length,
      overdueInvoicesCount: overdueCount,
      unpaidTotal: Math.round(unpaidTotal * 100) / 100,
      currency,
      pendingApprovals,
      whatsappThreads,
    },
  };
}

export async function lookupContact(
  db: VoiceToolDbClient,
  ctx: VoiceToolContext,
  query: string,
): Promise<VoiceToolResult> {
  const guard = requireTenant(ctx);
  if (!guard.ok) return guard.result;
  const { businessId } = guard;

  const trimmed = (query || '').trim();
  if (trimmed.length < 2) {
    return {
      ok: false,
      errorCode: 'INVALID_QUERY',
      spokenSummary: 'Give me at least a first name, phone number, or email so I can find the right contact.',
    };
  }

  const contacts = await db.contact.findMany({
    where: {
      businessId,
      deletedAt: null,
      OR: [
        { firstName: { contains: trimmed, mode: 'insensitive' } },
        { lastName: { contains: trimmed, mode: 'insensitive' } },
        { email: { contains: trimmed, mode: 'insensitive' } },
        { phone: { contains: trimmed, mode: 'insensitive' } },
        { companyName: { contains: trimmed, mode: 'insensitive' } },
      ],
    },
    take: 5,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      companyName: true,
      status: true,
    },
  });

  if (contacts.length === 0) {
    return {
      ok: true,
      spokenSummary: `I could not find any contact matching ${trimmed} in your workspace.`,
      data: { contacts: [] },
    };
  }

  const top = contacts[0];
  const topName = contactDisplayName(top);
  const [recentInvoices, upcomingBookings] = await Promise.all([
    db.invoice.findMany({
      where: { businessId, contactId: top.id, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { invoiceNumber: true, status: true, total: true, currency: true, dueDate: true },
    }),
    db.booking.findMany({
      where: { businessId, contactId: top.id, deletedAt: null, status: { notIn: ['CANCELLED'] } },
      orderBy: { startTime: 'desc' },
      take: 3,
      select: { startTime: true, status: true, service: { select: { name: true } } },
    }),
  ]);

  const unpaid = recentInvoices.filter((i) => OPEN_INVOICE_STATUSES.includes(String(i.status) as (typeof OPEN_INVOICE_STATUSES)[number]));
  const summaryBits = [
    `Found ${contacts.length === 1 ? topName : `${contacts.length} matches, starting with ${topName}`}`,
    top.status ? `status ${String(top.status)}` : null,
    unpaid.length > 0
      ? `${unpaid.length} open invoice${unpaid.length === 1 ? '' : 's'} (${formatMoney(unpaid[0].total, String(unpaid[0].currency ?? 'TTD'))})`
      : 'no open invoices',
    upcomingBookings.length > 0 ? `${upcomingBookings.length} recent or upcoming booking${upcomingBookings.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean);

  return {
    ok: true,
    spokenSummary: `${summaryBits.join(', ')}.`,
    data: {
      contacts: contacts.map((c) => ({
        id: c.id,
        name: contactDisplayName(c),
        email: c.email ?? null,
        phone: c.phone ?? null,
        companyName: c.companyName ?? null,
        status: c.status ?? null,
      })),
      topContactInvoices: recentInvoices,
      topContactBookings: upcomingBookings,
    },
  };
}

export async function checkInvoices(
  db: VoiceToolDbClient,
  ctx: VoiceToolContext,
  opts: { filter?: 'unpaid' | 'overdue' | 'recent'; limit?: number } = {},
  now: Date = new Date(),
): Promise<VoiceToolResult> {
  const guard = requireTenant(ctx);
  if (!guard.ok) return guard.result;
  const { businessId } = guard;

  const filter = opts.filter ?? 'unpaid';
  const take = Math.max(1, Math.min(10, Math.trunc(opts.limit ?? 5)));
  const where: Record<string, unknown> = { businessId, deletedAt: null };
  if (filter === 'unpaid') {
    where.status = { in: [...OPEN_INVOICE_STATUSES] };
  } else if (filter === 'overdue') {
    where.OR = [
      { status: 'OVERDUE' },
      { status: { in: ['SENT', 'PARTIALLY_PAID'] }, dueDate: { lt: now } },
    ];
  }

  const invoices = await db.invoice.findMany({
    where,
    orderBy: { dueDate: 'asc' },
    take,
    select: {
      id: true,
      invoiceNumber: true,
      status: true,
      total: true,
      currency: true,
      dueDate: true,
      contact: { select: { firstName: true, lastName: true, companyName: true } },
    },
  });

  if (invoices.length === 0) {
    return {
      ok: true,
      spokenSummary: `You have no ${filter} invoices right now.`,
      data: { invoices: [], totalAmount: 0 },
    };
  }

  const totalAmount = invoices.reduce((acc, i) => acc + (Number(i.total ?? 0) || 0), 0);
  const currency = typeof invoices[0]?.currency === 'string' ? invoices[0].currency : 'TTD';
  const first = invoices[0];
  const firstContact = contactDisplayName(first.contact as Record<string, unknown> | null);

  return {
    ok: true,
    spokenSummary: `You have ${invoices.length} ${filter} invoice${invoices.length === 1 ? '' : 's'} totaling ${formatMoney(totalAmount, currency)}. The most urgent is for ${firstContact} at ${formatMoney(first.total, String(first.currency ?? currency))}.`,
    data: {
      filter,
      totalAmount: Math.round(totalAmount * 100) / 100,
      currency,
      invoices: invoices.map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber ?? null,
        status: i.status,
        total: Number(i.total ?? 0),
        currency: i.currency ?? currency,
        dueDate: i.dueDate ?? null,
        contact: contactDisplayName(i.contact as Record<string, unknown> | null),
      })),
    },
  };
}

export async function checkBookings(
  db: VoiceToolDbClient,
  ctx: VoiceToolContext,
  opts: { daysAhead?: number; limit?: number } = {},
  now: Date = new Date(),
): Promise<VoiceToolResult> {
  const guard = requireTenant(ctx);
  if (!guard.ok) return guard.result;
  const { businessId } = guard;

  const daysAhead = Math.max(1, Math.min(30, Math.trunc(opts.daysAhead ?? 7)));
  const take = Math.max(1, Math.min(10, Math.trunc(opts.limit ?? 5)));
  const until = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const bookings = await db.booking.findMany({
    where: {
      businessId,
      deletedAt: null,
      startTime: { gte: now, lte: until },
      status: { notIn: ['CANCELLED', 'NO_SHOW'] },
    },
    orderBy: { startTime: 'asc' },
    take,
    select: {
      id: true,
      startTime: true,
      status: true,
      service: { select: { name: true } },
      contact: { select: { firstName: true, lastName: true } },
    },
  });

  if (bookings.length === 0) {
    return {
      ok: true,
      spokenSummary: `Your calendar is clear for the next ${daysAhead} day${daysAhead === 1 ? '' : 's'}.`,
      data: { bookings: [] },
    };
  }

  const next = bookings[0];
  const nextService = String((next.service as Record<string, unknown> | null)?.name ?? 'Appointment');
  const nextContact = contactDisplayName(next.contact as Record<string, unknown> | null);

  return {
    ok: true,
    spokenSummary: `You have ${bookings.length} upcoming booking${bookings.length === 1 ? '' : 's'} in the next ${daysAhead} days. Next up is ${nextService} with ${nextContact}.`,
    data: {
      daysAhead,
      bookings: bookings.map((b) => ({
        id: b.id,
        startTime: b.startTime,
        status: b.status,
        service: String((b.service as Record<string, unknown> | null)?.name ?? 'Appointment'),
        contact: contactDisplayName(b.contact as Record<string, unknown> | null),
      })),
    },
  };
}

export async function recallBusinessMemory(
  db: VoiceToolDbClient,
  ctx: VoiceToolContext,
  topic: string,
): Promise<VoiceToolResult> {
  const guard = requireTenant(ctx);
  if (!guard.ok) return guard.result;
  const { businessId } = guard;

  const q = (topic || '').trim().toLowerCase();
  const memories = db.aiMemory
    ? await db.aiMemory.findMany({
        where: {
          businessId,
          dataClass: { notIn: [...RESTRICTED_MEMORY_CLASSES] },
        },
        orderBy: { updatedAt: 'desc' },
        take: 25,
        select: { category: true, key: true, value: true, dataClass: true, updatedAt: true },
      })
    : [];

  // Fail-closed memory sight: never read SECRET_BEARING or RESTRICTED rows onto a voice call.
  const safeMemories = memories
    .filter((m) => !RESTRICTED_MEMORY_CLASSES.has(String(m.dataClass ?? '').toUpperCase()))
    .filter((m) => {
      if (!q) return true;
      const hay = `${String(m.category ?? '')} ${String(m.key ?? '')} ${String(m.value ?? '')}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 5);

  if (safeMemories.length === 0) {
    return {
      ok: true,
      spokenSummary: q
        ? `I do not have any saved business notes matching ${topic} yet.`
        : 'I do not have saved business memory notes yet.',
      data: { memories: [] },
    };
  }

  return {
    ok: true,
    spokenSummary: `I found ${safeMemories.length} saved business note${safeMemories.length === 1 ? '' : 's'} on ${topic || 'your workspace'}.`,
    data: {
      memories: safeMemories.map((m) => ({
        category: m.category,
        key: m.key,
        value: typeof m.value === 'string' ? m.value.slice(0, 300) : m.value,
      })),
    },
  };
}

export async function draftActionForApproval(
  db: VoiceToolDbClient,
  ctx: VoiceToolContext,
  input: {
    title: string;
    summary: string;
    actionType: string;
    toolName?: string;
    riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
    payload?: Record<string, unknown>;
  },
): Promise<VoiceToolResult> {
  const guard = requireTenant(ctx);
  if (!guard.ok) return guard.result;
  const { businessId } = guard;

  const title = (input.title || '').trim();
  const summary = (input.summary || '').trim();
  const actionType = (input.actionType || '').trim();
  if (!title || !summary || !actionType) {
    return {
      ok: false,
      errorCode: 'INVALID_PROPOSAL_INPUT',
      spokenSummary: 'I need a clear title and summary before I can queue that draft for your approval.',
    };
  }

  const riskLevel = input.riskLevel === 'HIGH' || input.riskLevel === 'MEDIUM' ? input.riskLevel : 'LOW';
  const created = await db.keyActionProposal.create({
    data: {
      businessId,
      userId: ctx.userId ?? null,
      sessionId: ctx.sessionId ?? null,
      sourceType: 'VOICE_CALL',
      sourceMode: 'livekit_full_duplex',
      title: title.slice(0, 160),
      summary: summary.slice(0, 500),
      description: summary.slice(0, 500),
      rationale: 'Drafted by KEY during a live voice call; queued for owner 1-tap approval.',
      actionType: actionType.slice(0, 80),
      toolName: input.toolName ? input.toolName.slice(0, 80) : null,
      payload: input.payload ?? {},
      inputPayload: input.payload ?? {},
      riskLevel,
      status: 'PENDING',
      requiresApproval: true,
    },
  });

  return {
    ok: true,
    spokenSummary: `Done — I queued "${title}" in your KEY approvals list so you can confirm it with one tap.`,
    data: {
      proposalId: created.id ?? null,
      status: 'PENDING',
      requiresApproval: true,
    },
  };
}

export async function transferToHuman(
  db: VoiceToolDbClient,
  ctx: VoiceToolContext,
  reason: string,
): Promise<VoiceToolResult> {
  const guard = requireTenant(ctx);
  if (!guard.ok) return guard.result;
  const { businessId } = guard;

  const cleanReason = (reason || 'Caller requested a human team member').trim().slice(0, 400);
  await db.supportTicket.create({
    data: {
      businessId,
      title: 'Voice call — human handoff requested',
      description: `KEY voice agent transferred a live voice call. Reason: ${cleanReason}`,
      status: 'OPEN',
      priority: 'HIGH',
      source: 'VOICE',
    },
  });

  return {
    ok: true,
    spokenSummary: 'A human team member has been notified and will follow up shortly.',
    data: { handedOff: true, reason: cleanReason },
  };
}
