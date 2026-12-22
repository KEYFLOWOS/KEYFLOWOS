import type { CashflowSeriesPoint } from "@/lib/api/finance";
import type { FlowSignal } from "@/lib/api/flow-signal";
import { moduleReadRefusal } from "@/lib/module-access";
import { listRuns, type PayrollRunListItem } from "@/lib/api/payroll";

/** FU-REMINDER-HONESTY (RH-2): how many invoice status reads the AR Clerk Queue runs at once. */
export const INVOICE_READ_CONCURRENCY = 6;

/**
 * FU-REMINDER-HONESTY: the invoice a queue item names, and the status the signal recorded for it. The overdue watcher
 * names payload.invoiceId only; invoice.sent / .overdue / .void / .paid carry payload.invoice with its status then.
 */
export function queueInvoiceOf(signal: FlowSignal): { invoiceId: string | null; recordedStatus: string | null } {
  const payload = signal.payload ?? {};
  const invoice = payload.invoice as { id?: unknown; status?: unknown } | undefined;
  const id = typeof payload.invoiceId === "string" ? payload.invoiceId : typeof invoice?.id === "string" ? invoice.id : null;
  const status = typeof invoice?.status === "string" ? invoice.status : null;
  return { invoiceId: id, recordedStatus: status };
}

export interface FinancialOverview {
  cashBalance: number;
  /** MONEY-OVERVIEW-OWED: what customers owe (the A/R aging's total), the Today Pulse's owedToYou. */
  outstandingInvoices: number;
  outstandingInvoiceCount?: number;
  overdueInvoices: number;
  /** MONEY-OVERVIEW-OWED: the unpaid bills, the Today Pulse's youOwe. */
  billsDue: number;
  billsDueCount?: number;
  taxReserved: number;
  netProfitThisMonth: number;
  currency: string;
}

export interface SafeToSpend {
  safeToSpend: number;
  cashBalance: number;
  taxReserved: number;
  billsDueNext30Days: number;
  payrollReserved?: number;
  debtPaymentsDue?: number;
  operatingBuffer: number;
  otherReserves?: number;
  currency: string;
  explanation?: string[];
}

/**
 * V1-65 (SWP-FIN-OVERVIEW-TRUTH; D-144): the runs safe-to-spend reserves are the DRAFT and APPROVED ones
 * (SafeToSpendService), never PAID or VOID. Read with operations read (GET payroll runs); a refusal is said as one.
 */
export type ReservingRuns = { runs: PayrollRunListItem[]; truncated: boolean } | { refusal: string } | { error: string };

export const RESERVING_STATUSES = ["DRAFT", "APPROVED"] as const;

/** The most runs one status read lists (review COR-FO-2): a full page means there may be more than are listed. */
export const RUNS_PAGE = 100;

/**
 * Review COR-FO-1: a read of its own, never joined to an identical GET already in flight. lib/api coalesces unsignalled
 * GETs, so a re-read made after a change could otherwise be answered by a read the server made before it. The signal
 * is never aborted; passing one is lib/api's opt-out of coalescing.
 */
export const freshRead = () => ({ signal: new AbortController().signal });

export async function readReservingRuns(businessId: string): Promise<ReservingRuns> {
  const answers = await Promise.all(
    RESERVING_STATUSES.map((status) => listRuns(businessId, { status, limit: RUNS_PAGE }, freshRead())),
  );
  for (const res of answers) {
    const refusal = moduleReadRefusal(res, "operations", "the payroll runs");
    if (refusal) return { refusal };
    if (res.error) return { error: res.error };
  }
  const runs = answers
    .flatMap((res) => (Array.isArray(res.data) ? res.data : []))
    .filter((run) => (RESERVING_STATUSES as readonly string[]).includes(run.status))
    .sort((a, b) => String(a.periodStart).localeCompare(String(b.periodStart)));
  const truncated = answers.some((res) => Array.isArray(res.data) && res.data.length >= RUNS_PAGE);
  return { runs, truncated };
}

/** A currency code as the server compares it (posting.service normalizeCurrency): trimmed, upper case. */
export const currencyCode = (code: string | null | undefined) => (typeof code === "string" ? code.trim().toUpperCase() : "");

/** A run's period as the server's discard record names it: the two ISO dates, never shifted by the viewer's zone. */
export const runPeriod = (run: PayrollRunListItem) => `${String(run.periodStart).slice(0, 10)} to ${String(run.periodEnd).slice(0, 10)}`;

export const runStatusLabel = (status: string) => (status === "DRAFT" ? "Draft" : status === "APPROVED" ? "Approved" : status);

/** "1 invoice", "2 bills": the count line under a tile, as the Today Pulse words it; none when the answer has no count. */
export const countLine = (count: number | undefined, noun: string) =>
  typeof count === "number" && Number.isFinite(count) ? `${count} ${noun}${count === 1 ? "" : "s"}` : undefined;

/** A forecast scenario's closing cash: its last day's (FU-WEB-MONEY-OVERVIEW-RECS-CRASH); none when it has no days. */
export const closingCash = (series: CashflowSeriesPoint[]) => {
  const last = series[series.length - 1];
  return last && Number.isFinite(last.cash) ? last.cash : null;
};

/** A forecast day (YYYY-MM-DD) as a local date: never shifted a day back by the viewer's zone. */
export const forecastDay = (day: string) => new Date(`${day.slice(0, 10)}T00:00:00`).toLocaleDateString();

