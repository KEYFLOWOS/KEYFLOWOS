import { z } from "zod";
import { DEMO_MODE_ENABLED } from "../api/_defaults";

export const contactMetaSchema = z.object({
  outstandingBalance: z.number().optional(),
  unpaidInvoices: z.number().optional(),
  paidInvoices: z.number().optional(),
  oldestUnpaidInvoiceDueAt: z.string().nullable().optional(),
  lastInteractionAt: z.string().optional(),
  nextDueTaskAt: z.string().nullable().optional(),
  overdueTasks: z.number().optional(),
  overdueBookings: z.number().optional(),
  bookingsRecent: z.number().optional(),
  leadScore: z.number().optional(),
  predictedNextBookingAt: z.string().nullable().optional(),
  totalRevenue: z.number().optional(),
  invoiceCount: z.number().optional(),
  bookingCount: z.number().optional(),
  openDealsCount: z.number().optional(),
  openDealsValue: z.number().optional(),
  topOpenDeal: z.object({
    id: z.string(),
    title: z.string(),
    value: z.number().nullable(),
    currency: z.string(),
    stage: z.object({ id: z.string(), name: z.string(), slug: z.string() }),
  }).nullable().optional(),
});

export const contactSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  emailNormalized: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  phoneNormalized: z.string().nullable().optional(),
  status: z.string().optional(),
  source: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  custom: z.record(z.string(), z.unknown()).nullable().optional(),
  displayName: z.string().nullable().optional(),
  secondaryEmail: z.string().nullable().optional(),
  secondaryPhone: z.string().nullable().optional(),
  whatsappNumber: z.string().nullable().optional(),
  preferredChannel: z.string().nullable().optional(),
  bestChannel: z.string().nullable().optional(),
  bestChannelConfidence: z.number().nullable().optional(),
  bestTimeWindow: z
    .object({
      dayOfWeek: z.number(),
      hourStart: z.number(),
      hourEnd: z.number(),
      tz: z.string(),
      label: z.string(),
      sampleCount: z.number(),
    })
    .nullable()
    .optional(),
  bestTimeWindowJson: z
    .object({
      dayOfWeek: z.number(),
      hourStart: z.number(),
      hourEnd: z.number(),
      tz: z.string(),
      label: z.string(),
      sampleCount: z.number(),
    })
    .nullable()
    .optional(),
  bestSignalUpdatedAt: z.string().nullable().optional(),
  addressLine1: z.string().nullable().optional(),
  addressLine2: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  postalCode: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
  companyName: z.string().nullable().optional(),
  jobTitle: z.string().nullable().optional(),
  department: z.string().nullable().optional(),
  industry: z.string().nullable().optional(),
  ownerId: z.string().nullable().optional(),
  lifecycleStage: z.string().nullable().optional(),
  sourceDetail: z.string().nullable().optional(),
  segment: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  marketingOptIn: z.boolean().nullable().optional(),
  doNotContact: z.boolean().nullable().optional(),
  notesInternal: z.string().nullable().optional(),
  ageGroup: z.string().nullable().optional(),
  relationshipType: z.string().nullable().optional(),
  pipelineStage: z.string().nullable().optional(),
  relationshipHealth: z.string().nullable().optional(),
  lastContactedAt: z.string().nullable().optional(),
  nextActionAt: z.string().nullable().optional(),
  nextActionType: z.string().nullable().optional(),
  priority: z.string().nullable().optional(),
  favorite: z.boolean().nullable().optional(),
  archivedAt: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
  meta: contactMetaSchema.optional(),
  leadScore: z.number().nullable().optional(),
  lifetimeValue: z.number().nullable().optional(),
  averageSpend: z.number().nullable().optional(),
  paymentReliability: z.number().nullable().optional(),
  bookingFrequency: z.number().nullable().optional(),
  cancellationRate: z.number().nullable().optional(),
  conversionProbability: z.number().nullable().optional(),
  followUpPriority: z.string().nullable().optional(),
  nextBestAction: z.string().nullable().optional(),
  responsivenessScore: z.number().nullable().optional(),
  sentimentScore: z.number().nullable().optional(),
  referralLikelihood: z.number().nullable().optional(),
});

export const eventSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  type: z.string(),
  data: z.unknown(),
  actorType: z.string().nullable().optional(),
  actorId: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  createdAt: z.string(),
});

export const noteSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  body: z.string(),
  createdAt: z.string(),
  source: z.string().nullable().optional(),
});

export const taskSchema = z.object({
  id: z.string(),
  contactId: z.string(),
  title: z.string(),
  status: z.string().optional(),
  priority: z.string().optional(),
  assigneeId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  remindAt: z.string().nullable().optional(),
  completedAt: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  createdAt: z.string(),
  contact: contactSchema.optional(),
});

export const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  price: z.coerce.number(),
  currency: z.string().default("TTD"),
  category: z.string().default("SERVICE"),
  duration: z.coerce.number().nullable().optional(),
  imageUrl: z.string().nullable().optional(),
  sku: z.string().nullable().optional(),
  isActive: z.preprocess((v) => v === undefined ? true : v, z.boolean().default(true)),
}).passthrough();

export const bookingSchema = z.object({
  id: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  status: z.string(),
  contactId: z.string().nullable().optional(),
  serviceId: z.string().nullable().optional(),
  staffId: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  locationPlaceId: z.string().nullable().optional(),
  locationLatLng: z.object({ lat: z.number(), lng: z.number() }).nullable().optional(),
  calendarEventId: z.string().nullable().optional(),
  contact: z.object({
    id: z.string(),
    firstName: z.string().nullable().optional(),
    lastName: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
  }).nullable().optional(),
  service: z.object({
    id: z.string(),
    name: z.string(),
    duration: z.number(),
    price: z.number(),
    bufferMins: z.number().nullable().optional(),
    leadTimeMins: z.number().nullable().optional(),
  }).nullable().optional(),
  orgUnitId: z.string().nullable().optional(),
  orgUnit: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
  staff: z.object({
    id: z.string(),
    name: z.string(),
  }).nullable().optional(),
  invoiceId: z.string().nullable().optional(),
  invoice: z.object({
    id: z.string(),
    invoiceNumber: z.string().optional(),
    status: z.string().optional(),
    total: z.number().nullable().optional(),
    currency: z.string().nullable().optional(),
    paidAt: z.string().nullable().optional(),
  }).nullable().optional(),
});

// Exported, like the other schemas callers may want to validate against. The 83
// module-private ones are all nested inside another schema, so they are used as
// values somewhere; this one is only ever fed to z.infer, which is what made it
// the single unused-variable warning that put the lint ratchet over its limit.
export const bookingWaitlistEntrySchema = z.object({
  id: z.string(),
  businessId: z.string(),
  contactId: z.string(),
  serviceId: z.string(),
  preferredStaffId: z.string().nullable().optional(),
  status: z.string(),
  preferredDateFrom: z.string().nullable().optional(),
  preferredDateTo: z.string().nullable().optional(),
  preferredTimeOfDay: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  offeredBookingId: z.string().nullable().optional(),
  offeredAt: z.string().nullable().optional(),
  convertedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable().optional(),
  contact: z.object({
    id: z.string(),
    firstName: z.string().nullable().optional(),
    lastName: z.string().nullable().optional(),
    displayName: z.string().nullable().optional(),
  }).nullable().optional(),
  service: z.object({
    id: z.string(),
    name: z.string(),
    duration: z.number(),
  }).nullable().optional(),
  preferredStaff: z.object({
    id: z.string(),
    name: z.string(),
  }).nullable().optional(),
  offeredBooking: z.object({
    id: z.string(),
    startTime: z.string(),
    endTime: z.string(),
    status: z.string(),
  }).nullable().optional(),
});

export const invoiceSummarySchema = z.object({
  id: z.string(),
  status: z.string(),
  total: z.number().nullable().optional(),
  currency: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  issueDate: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  paidAt: z.string().nullable().optional(),
});

export type Contact = z.infer<typeof contactSchema> & { tags?: string[] };

export const contactImportSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  sourceType: z.enum(["csv", "xlsx", "pdf", "image", "link", "vcf"]),
  sourceUrl: z.string().nullable().optional(),
  originalName: z.string().nullable().optional(),
  status: z.string(),
  totalRows: z.number().nullable().optional(),
  processedRows: z.number().nullable().optional(),
  error: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable().optional(),
});

export type ContactImportJob = z.infer<typeof contactImportSchema>;

export const contactPlaybookSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  contactId: z.string(),
  type: z.string(),
  schemaVersion: z.string(),
  data: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastUsedAt: z.string().nullable().optional(),
});

export type ContactPlaybook = z.infer<typeof contactPlaybookSchema>;

export type ContactMedia = {
  id: string;
  businessId: string;
  contactId?: string | null;
  type: string;
  url: string;
  ocrText?: string | null;
  createdAt: string;
};

export type ContactImportOcrResponse = {
  contact: Contact;
  media: ContactMedia;
};

export type ContactEvent = z.infer<typeof eventSchema>;

export type ContactNote = z.infer<typeof noteSchema>;

export type ContactTask = Omit<z.infer<typeof taskSchema>, "contact"> & { contact?: Contact | null };

export type Product = z.infer<typeof productSchema>;

export type Booking = z.infer<typeof bookingSchema>;

export type BookingWaitlistEntry = z.infer<typeof bookingWaitlistEntrySchema>;

export type InvoiceItem = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  productId?: string | null;
};

export type PaymentRecord = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  providerPaymentId: string;
  createdAt: string;
  businessId: string;
  invoiceId: string;
  evidenceUrl?: string | null;
  evidenceMimeType?: string | null;
  /** SWP-INV-REFUND-UI: the rows carry these (a refund row's reference is its original's providerPaymentId, D-14). */
  method?: string | null;
  reference?: string | null;
};

export type Invoice = {
  id: string;
  invoiceNumber?: string | null;
  status: string;
  subtotal?: number;
  taxRate?: number | null;
  taxAmount?: number | null;
  discountType?: "PERCENT" | "FIXED" | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  total: number | string;
  currency: string;
  notes?: string | null;
  issueDate?: string | null;
  dueDate?: string | null;
  paidAt?: string | null;
  contactId?: string | null;
  contact?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null;
  business?: { id?: string; name?: string | null; vatNumber?: string | null } | null;
  items?: InvoiceItem[];
  payments?: PaymentRecord[];
  /** Served by tenant-bound list & detail routes (FU-LIST-CREDIT-AWARE-REMAINING): credit-aware balance fields. */
  paidAmount?: number;
  creditedAmount?: number;
  remaining?: number;
};

export const fallbackBookings: Booking[] = DEMO_MODE_ENABLED
  ? [
      { id: "bk_1", startTime: new Date().toISOString(), endTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(), status: "CONFIRMED" },
      { id: "bk_2", startTime: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(), endTime: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(), status: "PENDING" },
    ]
  : [];

export const fallbackInvoices: Invoice[] = DEMO_MODE_ENABLED
  ? [
      { id: "inv_1", invoiceNumber: "INV-001", status: "PAID", total: 850, currency: "TTD", contact: { firstName: "Sarah", email: "sarah@example.com" } },
      { id: "inv_2", invoiceNumber: "INV-002", status: "SENT", total: 600, currency: "TTD", contact: { firstName: "John", email: "john@example.com" } },
    ]
  : [];
