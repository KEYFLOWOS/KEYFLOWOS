import type { VoidShareAction } from "@/lib/key-void/quick-sale-share";

export type VoidDraftKind =
  | "invoice"
  | "quote"
  | "expense"
  | "contact"
  | "product"
  | "contact_note"
  | "mark_paid"
  | "whatsapp_reminder"
  | "website_plugin"
  | "campaign"
  | "outreach";

export type VoidLiveQueryKind =
  | "unpaid_invoices"
  | "money_summary"
  | "customers"
  | "bookings"
  | "products"
  | "business_overview"
  | "overdue_reminder_chain"
  | "mark_invoice_paid_lookup";

export interface VoidLiveQueryRequest {
  kind: VoidLiveQueryKind;
  search?: string;
  invoiceId?: string;
  amount?: number;
  method?: string;
}

export interface VoidPortalLink {
  label: string;
  href: string;
  tone?: "amber" | "teal";
}

export interface VoidDraftField {
  key: string;
  label: string;
  value: string;
  justUpdated?: boolean;
}

export interface VoidDraftCard {
  id: string;
  kind: VoidDraftKind;
  title: string;
  subtitle: string;
  status: "filling" | "ready" | "approved" | "cancelled";
  fields: VoidDraftField[];
  embedSnippet?: string;
  primaryActionLabel: string;
  portalLink?: VoidPortalLink;
  shareAction?: VoidShareAction;
  meta?: Record<string, string>;
}

export interface VoidEngineResult {
  handledBy: "tier-0-code" | "needs-ai";
  latencyMs: number;
  reply: string;
  portalLinks: VoidPortalLink[];
  nextDraft: VoidDraftCard | null;
  draftMutated: boolean;
  shouldPushUndo: boolean;
  shouldUndo: boolean;
  liveQuery?: VoidLiveQueryRequest;
}

export interface VoidDraftActionPayload {
  kind: VoidDraftKind;
  fields: Record<string, string>;
}

export interface VoidRouteRule {
  keywords: RegExp;
  label: string;
  href: string;
  reply: string;
  tone?: "amber" | "teal";
}
