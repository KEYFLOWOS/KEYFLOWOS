import type { Contact, Product } from "@/lib/client";
import { generateItemId, type InvoiceLineItem } from "../components/commerce-types";

export interface RecurringPanelProps {
  businessId: string | null;
  contacts: Contact[];
  products: Product[];
  triggerNew?: number;
  currency?: string;
}

/** One line of a schedule as the server stores it in `metadata.items` (RecurringScheduleMetadataDto). */
export type ScheduleLine = {
  description: string;
  quantity: number;
  unitPrice: number;
  productId?: string;
};

/** A schedule's `metadata` as the server's RecurringScheduleMetadataDto takes it. */
export type ScheduleMetadata = {
  items: ScheduleLine[];
  taxRate: number;
  discountType?: "PERCENT" | "FIXED";
  discountValue?: number;
};

/**
 * RECURRING-SCHEDULE-CONTRACT (FU-L-079): the body POST and PATCH recurring-invoices take (CreateRecurringInvoiceDto /
 * UpdateRecurringInvoiceDto). The panel used to send `lineItems`, `taxRate`, `discountType`, `discountValue` and
 * `notes`, none of which the server reads, and no `amount` or `startDate` (a 500 on create).
 */
export interface SchedulePayload {
  name: string;
  contactId: string;
  frequency: string;
  description: string | null;
  amount: number;
  startDate?: string;
  nextRunDate: string;
  endDate: string | null;
  metadata: ScheduleMetadata;
}

/** A finite number from a stored JSON value, or null. */
export function storedNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** The lines, tax and discount a saved schedule holds in `metadata` (FU-L-079: edit used to open with none). */
export function readScheduleMetadata(metadata: Record<string, unknown> | null | undefined): {
  items: ScheduleLine[];
  taxRate: number | null;
  discountType: "PERCENT" | "FIXED";
  discountValue: number | null;
} {
  const raw = Array.isArray(metadata?.items) ? (metadata!.items as unknown[]) : [];
  const items: ScheduleLine[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const line = entry as Record<string, unknown>;
    const quantity = storedNumber(line.quantity);
    const unitPrice = storedNumber(line.unitPrice);
    if (typeof line.description !== "string" || quantity === null || unitPrice === null) continue;
    items.push({
      description: line.description,
      quantity,
      unitPrice,
      ...(typeof line.productId === "string" && line.productId ? { productId: line.productId } : {}),
    });
  }
  return {
    items,
    taxRate: storedNumber(metadata?.taxRate),
    discountType: metadata?.discountType === "FIXED" ? "FIXED" : "PERCENT",
    discountValue: storedNumber(metadata?.discountValue),
  };
}

/** A blank schedule line. */
export function blankLine(): InvoiceLineItem {
  return { id: generateItemId(), productId: "", description: "", quantity: "1", unitPrice: "" };
}

export const FREQUENCIES = [
  { value: "WEEKLY", label: "Weekly" },
  { value: "BIWEEKLY", label: "Every 2 Weeks" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "QUARTERLY", label: "Quarterly" },
  { value: "YEARLY", label: "Yearly" },
];

