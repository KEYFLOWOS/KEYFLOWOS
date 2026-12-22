"use client";

import { type ComponentType } from "react";
import { FileText, Inbox, Webhook, Zap } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export type ConnectorType =
  | "google_forms"
  | "typeform"
  | "jotform"
  | "webhook_form";

export type Provider = "google" | "typeform" | "jotform" | "webhook_form";

export const TYPE_TO_PROVIDER: Record<ConnectorType, Provider> = {
  google_forms: "google",
  typeform: "typeform",
  jotform: "jotform",
  webhook_form: "webhook_form",
};

export const PROVIDER_TABS: Array<{
  id: Provider;
  label: string;
  icon: ComponentType<{ className?: string }>;
  blurb: string;
}> = [
  {
    id: "google",
    label: "Google Forms",
    icon: FileText,
    blurb: "Forms in your connected Google Drive.",
  },
  {
    id: "typeform",
    label: "Typeform",
    icon: Zap,
    blurb: "Submissions arriving from Typeform webhooks.",
  },
  {
    id: "jotform",
    label: "Jotform",
    icon: Inbox,
    blurb: "Submissions arriving from Jotform webhooks.",
  },
  {
    id: "webhook_form",
    label: "Webhook",
    icon: Webhook,
    blurb: "Generic landing-page / custom HTML form ingest.",
  },
];

export interface DashboardConnectionEntry {
  meta: { type: string; name?: string };
  health: { status: string };
}

export function formatDate(s?: string | null) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString();
  } catch {
    return s;
  }
}

export function formatDateTime(s?: string | null) {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString("en-TT", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return s;
  }
}

/* ------------------------------------------------------------------ */
// Google Drive forms list
/* ------------------------------------------------------------------ */

export interface DriveForm {
  id: string;
  name: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

/* ------------------------------------------------------------------ */
// Google Form detail + mapping editor (inlined from /connect/forms/[formId])
/* ------------------------------------------------------------------ */

export interface FormItem {
  itemId: string;
  title?: string;
  description?: string;
  questionItem?: {
    question?: {
      questionId?: string;
      required?: boolean;
      choiceQuestion?: {
        type?: string;
        options?: Array<{ value?: string }>;
      };
      textQuestion?: { paragraph?: boolean };
    };
  };
}

export interface FormDetail {
  formId: string;
  info?: {
    title?: string;
    description?: string;
    documentTitle?: string;
  };
  responderUri?: string;
  items?: FormItem[];
}

export interface ResponseAnswer {
  questionId: string;
  textAnswers?: { answers?: Array<{ value?: string }> };
  fileUploadAnswers?: {
    answers?: Array<{ fileName?: string; fileId?: string }>;
  };
}

export interface FormResponse {
  responseId: string;
  createTime?: string;
  lastSubmittedTime?: string;
  respondentEmail?: string;
  answers?: Record<string, ResponseAnswer>;
}

export interface ResponsesPayload {
  responses?: FormResponse[];
  nextPageToken?: string;
}

export type CrmField =
  | "ignore"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "companyName"
  | "jobTitle"
  | "addressLine1"
  | "city"
  | "state"
  | "postalCode"
  | "country"
  | "notesInternal"
  | "tag"
  | "opportunity.title"
  | "opportunity.description"
  | "opportunity.budget"
  | "opportunity.notes";

export interface FieldMappingEntry {
  questionId: string;
  questionTitle?: string;
  crmField: CrmField;
}

export interface OpportunityDefaults {
  enabled: boolean;
  titleTemplate?: string;
  defaultBudget?: number;
  defaultCurrency?: string;
  defaultStatus?: string;
}

export interface MappingPayload {
  id?: string;
  fieldMappings?: FieldMappingEntry[];
  opportunityDefaults?: OpportunityDefaults | null;
  autoCreate?: boolean;
  responsesProcessed?: number;
  contactsCreated?: number;
  opportunitiesCreated?: number;
  lastBackfillAt?: string | null;
  lastSeenResponseTime?: string | null;
}

export const CRM_FIELD_OPTIONS: Array<{ value: CrmField; label: string; group: string }> =
  [
    { value: "ignore", label: "— Don't map —", group: "" },
    { value: "firstName", label: "First name", group: "Contact" },
    { value: "lastName", label: "Last name", group: "Contact" },
    { value: "email", label: "Email", group: "Contact" },
    { value: "phone", label: "Phone", group: "Contact" },
    { value: "companyName", label: "Company", group: "Contact" },
    { value: "jobTitle", label: "Job title", group: "Contact" },
    { value: "addressLine1", label: "Address", group: "Contact" },
    { value: "city", label: "City", group: "Contact" },
    { value: "state", label: "State / Region", group: "Contact" },
    { value: "postalCode", label: "Postal code", group: "Contact" },
    { value: "country", label: "Country", group: "Contact" },
    { value: "notesInternal", label: "Internal note", group: "Contact" },
    { value: "tag", label: "Add as tag", group: "Contact" },
    { value: "opportunity.title", label: "Title", group: "Opportunity" },
    { value: "opportunity.description", label: "Description", group: "Opportunity" },
    { value: "opportunity.budget", label: "Budget", group: "Opportunity" },
    { value: "opportunity.notes", label: "Notes", group: "Opportunity" },
  ];

export function answerText(a?: ResponseAnswer): string {
  if (!a) return "—";
  const text = a.textAnswers?.answers
    ?.map((x) => x.value)
    .filter(Boolean)
    .join(", ");
  if (text) return text;
  const files = a.fileUploadAnswers?.answers
    ?.map((x) => x.fileName)
    .filter(Boolean)
    .join(", ");
  return files || "—";
}

export function guessCrmField(title?: string): CrmField {
  const t = (title ?? "").toLowerCase();
  if (!t) return "ignore";
  if (t.includes("first") && t.includes("name")) return "firstName";
  if (t.includes("last") && t.includes("name")) return "lastName";
  if (t === "name" || t.includes("full name")) return "firstName";
  if (t.includes("email")) return "email";
  if (
    t.includes("phone") ||
    t.includes("mobile") ||
    t.includes("whatsapp")
  )
    return "phone";
  if (
    t.includes("company") ||
    t.includes("business") ||
    t.includes("organisation")
  )
    return "companyName";
  if (t.includes("title") || t.includes("role") || t.includes("position"))
    return "jobTitle";
  if (t.includes("address")) return "addressLine1";
  if (t.includes("city")) return "city";
  if (t.includes("state") || t.includes("region")) return "state";
  if (t.includes("zip") || t.includes("postal")) return "postalCode";
  if (t.includes("country")) return "country";
  if (t.includes("budget") || t.includes("price")) return "opportunity.budget";
  if (
    t.includes("service") ||
    t.includes("project") ||
    t.includes("interested")
  )
    return "opportunity.title";
  if (
    t.includes("message") ||
    t.includes("note") ||
    t.includes("describe")
  )
    return "opportunity.description";
  return "ignore";
}

/* ------------------------------------------------------------------ */
// Connector forms (Typeform / Jotform / Webhook)
/* ------------------------------------------------------------------ */

export interface ConnectorForm {
  leadFormId: string;
  externalFormId: string;
  name: string;
  submissionCount: number;
  processedCount: number;
  pendingCount: number;
  hasMapping: boolean;
  autoCreate: boolean;
  lastBackfillAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Submission {
  id: string;
  data: Record<string, unknown> | null;
  contactId: string | null;
  createdAt: string;
  source: string;
}

export interface ConnectorMappingState {
  formTitle?: string | null;
  fieldMappings: Array<{
    questionId: string;
    questionTitle?: string;
    crmField: string;
  }>;
  defaultTags?: string[];
  defaultStatus?: string | null;
  autoCreate?: boolean;
}

export const CONNECTOR_CRM_FIELDS = [
  "ignore",
  "firstName",
  "lastName",
  "email",
  "phone",
  "companyName",
  "jobTitle",
  "addressLine1",
  "city",
  "state",
  "postalCode",
  "country",
  "notesInternal",
  "tag",
];

export function ProviderDisconnected({
  label,
  onConnect,
}: {
  label: string;
  onConnect: () => void;
}) {
  return (
    <EmptyState
      icon={Webhook}
      title={`${label} isn't connected yet`}
      description={`Connect ${label} from KeyFlow Connect to start ingesting submissions and mapping them to CRM contacts.`}
      actionLabel={`Connect ${label}`}
      onAction={onConnect}
    />
  );
}
