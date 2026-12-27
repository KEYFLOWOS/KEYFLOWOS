import { z } from "zod";
import { getStoredBusinessId } from "../workspace";
import { NO_BUSINESS_SELECTED } from "../api/_defaults";
import { contactSchema, type Contact, eventSchema, noteSchema, taskSchema, invoiceSummarySchema, bookingSchema, contactMetaSchema, fallbackBookings, productSchema, type Product, fallbackInvoices, type Invoice, type ContactEvent, type ContactNote, type ContactTask, contactPlaybookSchema, type ContactPlaybook } from "./core-schemas";
import { selectedBusinessId, apiGet, type ApiResult, apiGetSimple, apiPost, apiPatch, apiDelete } from "./transport";

const contactListResponseSchema = z.object({
  contacts: z.array(contactSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});

export type ContactListResponse = z.infer<typeof contactListResponseSchema>;

export async function fetchContacts(
  businessId: string = selectedBusinessId(),
  opts?: {
    status?: string;
    search?: string;
    hasUnpaidInvoices?: boolean;
    hasUpcomingBookings?: boolean;
    hasOpenDeals?: boolean;
    dealStageIds?: string[];
    staleDays?: number;
    newThisWeek?: boolean;
    tags?: string[];
    ageGroups?: string[];
    relationshipTypes?: string[];
    priorities?: string[];
    relationshipHealth?: string[];
    pipelineStages?: string[];
    bestChannels?: string[];
    bestTimeNow?: boolean;
    favorite?: boolean;
    includeArchived?: boolean;
    skip?: number;
    take?: number;
    cursor?: string;
    includeStats?: boolean;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    ownedByMe?: boolean;
    minRevenue?: number;
    signal?: AbortSignal;
  },
): Promise<{ data: ContactListResponse | null; error: string | null }> {
  const params = new URLSearchParams();
  if (opts?.status) params.set("status", opts.status);
  if (opts?.search) params.set("search", opts.search);
  if (opts?.hasUnpaidInvoices) params.set("hasUnpaidInvoices", "true");
  if (opts?.hasUpcomingBookings) params.set("hasUpcomingBookings", "true");
  if (opts?.hasOpenDeals) params.set("hasOpenDeals", "true");
  if (opts?.dealStageIds?.length) opts.dealStageIds.forEach((g) => params.append("dealStageIds", g));
  if (opts?.staleDays) params.set("staleDays", String(opts.staleDays));
  if (opts?.newThisWeek) params.set("newThisWeek", "true");
  if (opts?.tags?.length) opts.tags.forEach((t) => params.append("tags", t));
  if (opts?.ageGroups?.length) opts.ageGroups.forEach((g) => params.append("ageGroups", g));
  if (opts?.relationshipTypes?.length) opts.relationshipTypes.forEach((g) => params.append("relationshipTypes", g));
  if (opts?.priorities?.length) opts.priorities.forEach((g) => params.append("priorities", g));
  if (opts?.relationshipHealth?.length) opts.relationshipHealth.forEach((g) => params.append("relationshipHealth", g));
  if (opts?.pipelineStages?.length) opts.pipelineStages.forEach((g) => params.append("pipelineStages", g));
  if (opts?.bestChannels?.length) opts.bestChannels.forEach((g) => params.append("bestChannels", g));
  if (opts?.bestTimeNow) params.set("bestTimeNow", "true");
  if (opts?.favorite !== undefined) params.set("favorite", String(opts.favorite));
  if (opts?.includeArchived) params.set("includeArchived", "true");
  if (opts?.minRevenue) params.set("minRevenue", String(opts.minRevenue));
  if (opts?.skip !== undefined) params.set("skip", String(opts.skip));
  if (opts?.take !== undefined) params.set("take", String(opts.take));
  if (opts?.cursor) params.set("cursor", opts.cursor);
  if (opts?.includeStats) params.set("includeStats", "true");
  if (opts?.sortBy) params.set("sortBy", opts.sortBy);
  if (opts?.sortOrder) params.set("sortOrder", opts.sortOrder);
  if (opts?.ownedByMe) params.set("ownedByMe", "true");
  const result = await apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts${params.toString() ? `?${params.toString()}` : ""}`,
    contactListResponseSchema,
    { contacts: [], nextCursor: null, hasMore: false },
    { signal: opts?.signal },
  );
  if (result.data && Array.isArray(result.data)) {
    const arr = result.data as unknown as Contact[];
    return { data: { contacts: arr, nextCursor: null, hasMore: false }, error: result.error };
  }
  return result;
}

const contactsPollSchema = z.object({
  lastUpdatedAt: z.string().nullable(),
  totalCount: z.number(),
});

export async function fetchContactsPoll(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/poll`,
    contactsPollSchema,
    null,
  );
}

const contactDetailSchema = z.object({
  contact: contactSchema.nullable(),
  events: z.array(eventSchema),
  notes: z.array(noteSchema),
  tasks: z.array(taskSchema),
  invoices: z.array(invoiceSummarySchema).optional(),
  bookings: z.array(bookingSchema).optional(),
  meta: contactMetaSchema.nullable().optional(),
  customFieldValues: z.array(z.object({
    id: z.string(),
    contactId: z.string(),
    definitionId: z.string(),
    value: z.unknown(),
    definition: z.object({
      id: z.string(),
      businessId: z.string(),
      name: z.string(),
      label: z.string(),
      type: z.string(),
      description: z.string().nullable(),
      placeholder: z.string().nullable(),
      options: z.record(z.string(), z.unknown()).nullable(),
      defaultValue: z.unknown().nullable(),
      required: z.boolean(),
      order: z.number(),
    }),
  })).optional(),
});

export type ContactDetail = z.infer<typeof contactDetailSchema>;

const highlightContactSchema = z.object({
  contactId: z.string(),
  name: z.string(),
  status: z.string(),
  leadScore: z.number().optional(),
  outstandingBalance: z.number().optional(),
  unpaidInvoices: z.number().optional(),
  lastInteractionAt: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
});

const serviceAffinitySchema = z.object({
  serviceId: z.string(),
  serviceName: z.string(),
  bookings: z.number(),
  revenue: z.number(),
  topContact: z
    .object({
      id: z.string(),
      name: z.string(),
      bookings: z.number(),
    })
    .optional(),
});

const segmentInsightSchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string(),
  count: z.number(),
  contacts: z.array(contactSchema),
});

const timelineEntrySchema = z.object({
  id: z.string(),
  type: z.string(),
  contactId: z.string(),
  contactName: z.string().optional(),
  contactEmail: z.string().nullable().optional(),
  title: z.string(),
  description: z.string().optional(),
  timestamp: z.string(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

const nextActionSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  contactName: z.string().optional(),
  title: z.string(),
  detail: z.string(),
  severity: z.enum(["high", "medium", "info"]),
  trigger: z.string(),
});

export const aiNextActionSchema = z.object({
  type: z.enum(["follow_up", "send_quote", "payment_reminder", "add_note", "review_request", "referral_request", "thank_you", "re_engage"]),
  contactId: z.string(),
  contactName: z.string(),
  reason: z.string(),
  priority: z.enum(["high", "medium", "low"]),
});

export type AiNextAction = z.infer<typeof aiNextActionSchema>;

export const flowHighlightsSchema = z.object({
  highlights: z.object({
    highPotential: z.array(highlightContactSchema),
    overdueReminders: z.array(highlightContactSchema),
    serviceAffinity: z.array(serviceAffinitySchema),
  }),
  segments: z.array(segmentInsightSchema),
  timeline: z.array(timelineEntrySchema),
  nextActions: z.array(nextActionSchema),
  aiNextActions: z.array(aiNextActionSchema),
});

export type FlowHighlights = z.infer<typeof flowHighlightsSchema>;

/**
 * With no businessId the read is bound to the member's stored business, never
 * silently to the demo tenant: BusinessGuard refuses a real member there, and
 * the contact screen reports that refusal as "You do not have access to this
 * contact" (CONTACTS-v1 section 5). No business means no request (R0-15d: not
 * even in demo mode).
 */
export async function fetchContactDetail(contactId: string, businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<ContactDetail | null>> {
  const tenant = businessId ?? getStoredBusinessId();
  if (!tenant) return { data: null, error: NO_BUSINESS_SELECTED };
  return apiGet(
    `/crm/businesses/${encodeURIComponent(tenant)}/contacts/${encodeURIComponent(contactId)}`,
    contactDetailSchema,
    null,
    { signal: opts?.signal },
  );
}

export async function fetchBookings(businessId: string = selectedBusinessId(), orgUnitId?: string) {
  const qs = orgUnitId ? `?orgUnitId=${encodeURIComponent(orgUnitId)}` : '';
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(businessId)}${qs}`,
    z.array(bookingSchema),
    process.env.NODE_ENV === "development" ? fallbackBookings : undefined,
  );
}

export async function fetchProducts(businessId: string = selectedBusinessId()) {
  const envelopeSchema = z.object({
    data: z.array(productSchema),
    total: z.number(),
    page: z.number(),
    pageSize: z.number(),
    totalPages: z.number(),
  });
  const res = await apiGet(
    `/commerce/businesses/${encodeURIComponent(businessId)}/products`,
    envelopeSchema,
  );
  return { data: res.data?.data ?? null, error: res.error };
}

/**
 * CATALOG-1 (COR-CAT-5): every product of the business, read page by page (the list route answers at most 100 a
 * page, 50 when none is asked). fetchProducts reads only the first page. Any page failing fails the read.
 */
export async function fetchAllProducts(businessId: string = selectedBusinessId()) {
  const envelopeSchema = z.object({
    data: z.array(productSchema),
    total: z.number(),
    page: z.number(),
    pageSize: z.number(),
    totalPages: z.number(),
  });
  const all: Product[] = [];
  const MAX_PAGES = 100;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await apiGet(
      `/commerce/businesses/${encodeURIComponent(businessId)}/products?page=${page}&pageSize=100`,
      envelopeSchema,
    );
    if (res.error || !res.data) return { data: null, error: res.error ?? "Failed to load products" };
    all.push(...(res.data.data as unknown as Product[]));
    if (page >= res.data.totalPages || res.data.data.length === 0) break;
  }
  return { data: all, error: null as string | null };
}

export async function fetchInvoices(businessId: string = selectedBusinessId()) {
  const invoiceItemSchema = z.object({
    id: z.string(),
    description: z.string(),
    quantity: z.number(),
    unitPrice: z.number(),
    total: z.number(),
    productId: z.string().nullable().optional(),
  });
  const invoiceSchema = z.object({
    id: z.string(),
    invoiceNumber: z.string().nullable().optional(),
    status: z.string(),
    total: z.union([z.number(), z.string()]),
    currency: z.string(),
    issueDate: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
    paidAt: z.string().nullable().optional(),
    // FU-WA-CONTACT-PHONE: the customer's id, kept from the server's row. The WhatsApp share reads
    // the customer by it (the saved WhatsApp number, or the phone for the confirm step); without it
    // every list share went to WhatsApp's chooser.
    contactId: z.string().nullable().optional(),
    // SWP-INV-LIST (BUG-050, search): the row's tax, discount and notes, kept from the server's row (they were
    // dropped here, so Duplicate lost them and the list could not search the notes). The columns are Float (subtotal
    // not null) and the form knows two discount types; any other stored type reads as none rather than refusing the
    // whole list.
    subtotal: z.number().optional(),
    taxRate: z.number().nullable().optional(),
    taxAmount: z.number().nullable().optional(),
    // Tolerant at run time (a legacy value reads as none), typed as the Invoice type's field: apiGet infers a row's
    // type from the schema's input side, which a transform would leave as string.
    discountType: z
      .string()
      .nullable()
      .optional()
      .transform((v) => (v === "PERCENT" || v === "FIXED" ? v : null)) as unknown as z.ZodType<"PERCENT" | "FIXED" | null | undefined>,
    discountValue: z.number().nullable().optional(),
    discountAmount: z.number().nullable().optional(),
    notes: z.string().nullable().optional(),
    contact: z
      .object({
        firstName: z.string().nullable().optional(),
        lastName: z.string().nullable().optional(),
        email: z.string().nullable().optional(),
        companyName: z.string().nullable().optional(),
      })
      .nullable()
      .optional(),
    items: z.array(invoiceItemSchema).optional(),
    payments: z.array(z.object({
      id: z.string(),
      amount: z.number(),
      currency: z.string(),
      status: z.string(),
      provider: z.string(),
      providerPaymentId: z.string(),
      createdAt: z.string(),
      businessId: z.string(),
      invoiceId: z.string(),
    })).optional(),
  });
  const envelopeSchema = z.object({
    data: z.array(invoiceSchema),
    total: z.number(),
    page: z.number(),
    pageSize: z.number(),
    totalPages: z.number(),
  });
  const res = await apiGet(
    `/commerce/businesses/${encodeURIComponent(businessId)}/invoices`,
    envelopeSchema,
  );
  return { data: res.data?.data ?? (process.env.NODE_ENV === "development" ? fallbackInvoices : []), error: res.error };
}

/**
 * R0-QI-01: the operator detail and edit pages read the tenant-bound route
 * (AuthGuard + BusinessGuard + ModuleScopeGuard revenue:read), never the
 * public bare-id route, whose shareable gate hides DRAFT and VOID and whose
 * shape depends on who is asking. The public pay page keeps the bare route.
 */
export async function getInvoice(businessId: string, invoiceId: string): Promise<ApiResult<Invoice>> {
  return apiGetSimple<Invoice>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}`,
  );
}

export async function createContact(input: {
  businessId?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  status?: string;
  source?: string;
  tags?: string[];

  custom?: Record<string, unknown>;
  customFieldValues?: Record<string, unknown>;
  displayName?: string;
  companyName?: string;
  jobTitle?: string;
  lifecycleStage?: string;
  segment?: string;
  notesInternal?: string;
  preferredChannel?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  department?: string;
  industry?: string;
  secondaryEmail?: string;
  secondaryPhone?: string;
  whatsappNumber?: string;
  language?: string;
  timezone?: string;
  marketingOptIn?: boolean;
  doNotContact?: boolean;
  ageGroup?: string | null;
  relationshipType?: string | null;
  pipelineStage?: string | null;
  relationshipHealth?: string | null;
  nextActionAt?: string | null;
  nextActionType?: string | null;
  priority?: string | null;
  favorite?: boolean;
  archivedAt?: string | null;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  const body = {
    firstName: input.firstName ?? "Guest",
    // SWP-CONTACT-QUICKADD (BUG-035): no invented last name; the server stores none when none is sent.
    lastName: input.lastName,
    email: input.email?.trim() || undefined,
    phone: input.phone?.trim() || undefined,
    status: input.status ?? "LEAD",
    source: input.source ?? "",
    tags: input.tags ?? [],
    custom: input.custom ?? {},
    customFieldValues: input.customFieldValues,
    displayName: input.displayName,
    companyName: input.companyName,
    jobTitle: input.jobTitle,
    lifecycleStage: input.lifecycleStage,
    segment: input.segment,
    notesInternal: input.notesInternal,
    preferredChannel: input.preferredChannel,
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2,
    city: input.city,
    state: input.state,
    postalCode: input.postalCode,
    country: input.country,
    department: input.department,
    industry: input.industry,
    secondaryEmail: input.secondaryEmail,
    secondaryPhone: input.secondaryPhone,
    whatsappNumber: input.whatsappNumber,
    language: input.language,
    timezone: input.timezone,
    marketingOptIn: input.marketingOptIn,
    doNotContact: input.doNotContact,
    ageGroup: input.ageGroup,
    relationshipType: input.relationshipType,
    pipelineStage: input.pipelineStage,
    relationshipHealth: input.relationshipHealth,
    nextActionAt: input.nextActionAt,
    nextActionType: input.nextActionType,
    priority: input.priority,
    favorite: input.favorite,
    archivedAt: input.archivedAt,
  };

  const res = await apiPost<Contact>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts`,
    body,
  });

  if (res.data) return res;
  return { data: null, error: res.error ?? "Failed to create contact" };
}

export async function fetchContactEvents(
  contactId: string,
  businessId: string = selectedBusinessId(),
): Promise<ApiResult<ContactEvent[]>> {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/events`,
    z.array(eventSchema),
    [],
  );
}

/**
 * FU-TIMELINE-LOAD-OLDER (D-284): one page of a contact's events, newest first. GET .../contacts/:c/events with
 * paged=true and a limit (FU-TIMELINE-EVENTS-PAGING, crm.controller.ts contactEvents) answers
 * { events, nextCursor, hasMore }: `limit` events strictly older than `cursor` (opaque: the nextCursor of the page
 * before; none for the newest page). nextCursor is null on the last page. The server withholds money events from a
 * member without revenue read on every page (D-100).
 *
 * Review SEC-TLO-1 / COR-TLO-4: the answer is checked whole, and one that is not such a page (an array, {}, an event
 * missing a field or whose createdAt is no date) is a failed read, never a page: apiGet would hand an answer that
 * fails its schema through as data. Such a failure carries no server words (error ""), so it reads "Couldn't load
 * ...". The answer carries the HTTP status, so the page can tell a refused cursor (a 4xx) from a
 * failure worth retrying (apiGet's onStatus; this file's apiGet, not lib/api.ts's, which retries a 5xx three times).
 */
export const CONTACT_EVENTS_PAGE_SIZE = 20;

const pageEventSchema = eventSchema.extend({
  createdAt: z.string().refine((value) => !Number.isNaN(Date.parse(value)), "createdAt is not a date"),
});

const contactEventsPageSchema = z.object({
  events: z.array(pageEventSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});

export type ContactEventsPage = z.infer<typeof contactEventsPageSchema>;

export type ContactEventsPageResult = { data: ContactEventsPage | null; error: string | null; status?: number };

export async function fetchContactEventsPage(
  contactId: string,
  options: { cursor?: string | null; limit?: number } = {},
  businessId: string = selectedBusinessId(),
): Promise<ContactEventsPageResult> {
  const query = new URLSearchParams({ paged: "true", limit: String(options.limit ?? CONTACT_EVENTS_PAGE_SIZE) });
  if (options.cursor) query.set("cursor", options.cursor);
  let status: number | undefined;
  const res = await apiGet<unknown>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/events?${query.toString()}`,
    undefined,
    undefined,
    { onStatus: (s) => (status = s) },
  );
  if (res.error !== null && res.error !== undefined) return { data: null, error: res.error, status };
  const parsed = contactEventsPageSchema.safeParse(res.data);
  if (!parsed.success) {
    console.warn("[fetchContactEventsPage] the events read answered something that is not a page:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "));
    return { data: null, error: "", status };
  }
  return { data: parsed.data, error: null, status };
}

export async function fetchContactNotes(
  contactId: string,
  businessId: string = selectedBusinessId(),
): Promise<ApiResult<ContactNote[]>> {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/notes`,
    z.array(noteSchema),
    [],
  );
}

export async function fetchContactTasks(params: {
  businessId?: string;
  contactId?: string;
  status?: string;
  dueBefore?: string;
}): Promise<ApiResult<ContactTask[]>> {
  const businessId = params.businessId ?? selectedBusinessId();
  const query = new URLSearchParams();
  if (params.contactId) query.set('contactId', params.contactId);
  if (params.status) query.set('status', params.status);
  if (params.dueBefore) query.set('dueBefore', params.dueBefore);
  const path = `/crm/businesses/${encodeURIComponent(businessId)}/tasks${query.toString() ? `?${query.toString()}` : ''}`;
  return apiGet(
    path,
    z.array(taskSchema),
    [],
  );
}

export const bestChannelExplainSchema = z.object({
  bestChannel: z.string().nullable(),
  bestChannelConfidence: z.number().nullable(),
  bestTimeWindow: z
    .object({
      dayOfWeek: z.number(),
      hourStart: z.number(),
      hourEnd: z.number(),
      tz: z.string(),
      label: z.string(),
      sampleCount: z.number(),
    })
    .nullable(),
  updatedAt: z.string().nullable(),
  channelStats: z.array(
    z.object({
      channel: z.string(),
      sampleCount: z.number(),
      responseRate: z.number(),
      openRate: z.number(),
      score: z.number(),
      lastEventAt: z.string().nullable(),
    }),
  ),
  reasoning: z.string(),
});

export type BestChannelExplain = z.infer<typeof bestChannelExplainSchema>;

export async function fetchBestChannelExplain(
  contactId: string,
  businessId: string = selectedBusinessId(),
  opts?: { signal?: AbortSignal },
) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/best-channel`,
    bestChannelExplainSchema,
    null,
    { signal: opts?.signal },
  );
}

export async function fetchContactPlaybook(contactId: string, businessId: string = selectedBusinessId()) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/playbook`,
    contactPlaybookSchema,
    null,
  );
}

export async function updateContactPlaybook(params: {
  contactId: string;

  data: Record<string, unknown>;
  type?: string;
  businessId?: string;
}) {
  const businessId = params.businessId ?? selectedBusinessId();
  return apiPost<ContactPlaybook>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(params.contactId)}/playbook`,
    body: { data: params.data, type: params.type },
  });
}

export async function logContactEvent(
  contactId: string,

  event: { type: string; description?: string; data?: Record<string, unknown> },
  businessId: string = selectedBusinessId(),
) {
  return apiPost<ContactEvent>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/events`,
    body: event,
  });
}

export async function logCommunication(
  contactId: string,
  input: {
    channelType: string;
    outcome: string;
    duration?: number;
    notes?: string;
  },
  businessId: string = selectedBusinessId(),
) {
  return apiPost<{ event: ContactEvent; note: ContactNote | null }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/log-communication`,
    body: input,
  });
}

export async function addContactNote(contactId: string, body: string, businessId: string = selectedBusinessId(), source?: string) {
  return apiPost<ContactNote>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/notes`,
    body: { body, ...(source ? { source } : {}) },
  });
}

export async function addContactTask(
  contactId: string,
  title: string,
  options?: { dueDate?: string; priority?: "NORMAL" | "HIGH" | "LOW"; assigneeId?: string; remindAt?: string },
  businessId: string = selectedBusinessId(),
) {
  return apiPost<ContactTask>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/tasks`,
    body: {
      title,
      dueDate: options?.dueDate,
      priority: options?.priority,
      assigneeId: options?.assigneeId,
      remindAt: options?.remindAt,
    },
  });
}

export async function updateContactNote(noteId: string, data: { body?: string; source?: string }, businessId: string = selectedBusinessId()) {
  return apiPatch(
    `/crm/businesses/${encodeURIComponent(businessId)}/notes/${encodeURIComponent(noteId)}`,
    data,
  );
}

export async function deleteContactNote(noteId: string, businessId: string = selectedBusinessId()) {
  return apiDelete(`/crm/businesses/${encodeURIComponent(businessId)}/notes/${encodeURIComponent(noteId)}`);
}

export async function updateContactTask(taskId: string, data: { title?: string; dueDate?: string; priority?: string; remindAt?: string }, businessId: string = selectedBusinessId()) {
  return apiPatch(
    `/crm/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskId)}`,
    data,
  );
}

export async function deleteContactTask(taskId: string, businessId: string = selectedBusinessId()) {
  return apiDelete(`/crm/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskId)}`);
}

export async function toggleFavorite(contactId: string, businessId: string = selectedBusinessId()) {
  return apiPost<{ isFavorite: boolean; contact: Contact }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/favorite`,
    body: {},
  });
}

export async function fetchFavorites(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/favorites`,
    z.array(contactSchema),
    [],
  );
}
