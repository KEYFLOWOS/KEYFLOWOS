/**
 * P306 FU-PDF-AUTOTABLE-EXPORTS (launch-track, D-331). Every web PDF export but the invoice's loaded jspdf-autotable for
 * its side effect (`await import("jspdf-autotable")`) and then called `doc.autoTable(...)`. jspdf-autotable 5 no longer
 * patches jsPDF on import, so:
 *   - contacts' exportToPDF and exportInsightsReport("pdf") threw "doc.autoTable is not a function" (no PDF at all);
 *   - the reports export (exportReportPDF) and the revenue presets (exportRevenuePresetPDF) called it optionally
 *     (`autoTable?.bind`), so their PDFs downloaded without a single table: a false green in the product.
 * Every export now uses the named `autoTable(doc, options)` (as the invoice already did).
 *
 * What this spec proves, and with what (R1-6): it runs the real jspdf and jspdf-autotable under vitest, where jspdf
 * resolves to its Node build; jsPDF is wrapped only so that save() records the file name and the document's output
 * instead of writing a file, and autoTable only so that each call's start and end (page and y) are recorded. The PDF
 * text is read in its content-stream form, `(cell) Tj`. So it pins, for each export: the file name, every head label,
 * every row label and every value cell (R1-1, R1-3, R1-5: every revenue preset), and that each table starts below the
 * one before it, by page and then by y (R1-2), with the reports footer on every page of a long report. It does not run
 * a browser: the reviewers' checks in real Chromium (on main the exports throw or have no tables) are not reproducible
 * from the repository.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/** Every PDF an export saves: its file name and its output. */
const saved = vi.hoisted(() => [] as Array<{ name: string; text: string }>);
/** R1-2: every text written outside a table (doc.text): what, on which page, at which y. */
const written = vi.hoisted(() => [] as Array<{ text: string; page: number; y: number }>);
vi.mock("jspdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jspdf")>();
  const Real = actual.default;
  class Recording extends Real {
    constructor(...args: ConstructorParameters<typeof Real>) {
      super(...args);
      (this as unknown as { save: (name?: string) => unknown }).save = (name?: string) => {
        saved.push({ name: name ?? "", text: this.output() });
        return this;
      };
      const text = this.text.bind(this);
      (this as unknown as { text: (...a: unknown[]) => unknown }).text = (...a: unknown[]) => {
        const [what, , y] = a as [string | string[], number, number];
        written.push({ text: Array.isArray(what) ? what.join(" ") : what, page: this.getCurrentPageInfo().pageNumber, y });
        return (text as (...b: unknown[]) => unknown)(...a);
      };
    }
  }
  return { ...actual, default: Recording, jsPDF: Recording };
});
/** R1-2: each table drawn, with the page and y it started at and the page and y it ended at. */
type Drawn = { head: string[]; startPage: number; startY: number; endPage: number; finalY: number };
const tables = vi.hoisted(() => [] as Array<{ head: string[]; startPage: number; startY: number; endPage: number; finalY: number }>);
vi.mock("jspdf-autotable", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jspdf-autotable")>();
  type Doc = Parameters<typeof actual.autoTable>[0] & { lastAutoTable?: { finalY: number }; getCurrentPageInfo(): { pageNumber: number } };
  const autoTable: typeof actual.autoTable = (doc, options) => {
    const d = doc as Doc;
    const startPage = d.getCurrentPageInfo().pageNumber;
    const result = actual.autoTable(doc, options);
    tables.push({
      head: ((options.head?.[0] ?? []) as unknown[]).map(String),
      startPage,
      startY: Number(options.startY),
      endPage: d.getCurrentPageInfo().pageNumber,
      finalY: d.lastAutoTable?.finalY ?? Number.NaN,
    });
    return result;
  };
  return { ...actual, autoTable };
});
const NOW = new Date("2026-11-28T12:00:00.000Z");
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); saved.length = 0; tables.length = 0; written.length = 0; });

/** The one PDF saved, and that it was the only one. */
const onlyPdf = () => {
  expect(saved.map((x) => x.name), "not exactly one PDF was saved").toHaveLength(1);
  return saved[0];
};
/** A text the PDF writes, in its content-stream form (each cell is one string). */
const tj = (s: string) => `(${s.replace(/[\\()]/g, (c) => `\\${c}`)}) Tj`;
const expectCells = (text: string, cells: string[], what: string) => {
  for (const c of cells) expect(text, `${what}: no cell ${JSON.stringify(c)}`).toContain(tj(c));
};
/** R1-2: every table starts below the one before it (a later page, or the same page lower than its end). */
const expectInOrder = (count: number) => {
  expect(tables, "not every table was drawn").toHaveLength(count);
  for (let i = 1; i < tables.length; i++) {
    const [a, b] = [tables[i - 1], tables[i]] as [Drawn, Drawn];
    expect(Number.isFinite(b.startY), `table ${i} has no start`).toBe(true);
    const below = b.startPage > a.endPage || (b.startPage === a.endPage && b.startY > a.finalY);
    expect(below, `table ${i} (${b.head.join(", ")}) starts at page ${b.startPage} y ${b.startY}, over table ${i - 1}, which ends at page ${a.endPage} y ${a.finalY}`).toBe(true);
  }
};
/** The pages the document has. */
const pageCount = (text: string) => (text.match(/\/Type \/Page\b(?!s)/g) ?? []).length;

describe("P306: the named autoTable, as the exports now use it", () => {
  it("autoTable(doc, options) writes the table's cells and records where it ended", async () => {
    const { default: JsPDF } = await import("jspdf");
    const { autoTable } = await import("jspdf-autotable");
    const doc = new JsPDF();
    autoTable(doc, { head: [["Metric", "Value"]], body: [["Revenue P306", "TTD 1,234.50"]] });
    expect((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY).toBeGreaterThan(0);
    const out = doc.output();
    expect(out).toContain("(Revenue P306) Tj");
    expect(out).toContain("(TTD 1,234.50) Tj");
  });
});

const contact = (i: number) => ({
  id: `c${i}`, firstName: `Ada${i}`, lastName: "Customer", email: `ada${i}@example.test`, phone: `+1868555${String(i).padStart(4, "0")}`,
  status: "CLIENT", companyName: `Co${i}`, city: "Arima", source: "Referral", tags: ["vip"],
});

describe("P306 R1: contacts' exportToPDF", () => {
  it("the file is the name given, and the table has its head and every cell of every contact", async () => {
    const { exportToPDF } = await import("../contacts-export");
    await exportToPDF([contact(1), { id: "c2", firstName: "Bo", lastName: "Lead", email: "bo@example.test", phone: "+18685550102", status: "LEAD", companyName: "Bo Co", city: "Sando", source: "Walk-in", tags: ["new", "cold"] }] as never, "p306.pdf");
    const { name, text } = onlyPdf();
    expect(name).toBe("p306.pdf");
    expectCells(text, ["Contact Database", "Name", "Email", "Phone", "Status", "Company", "City", "Source", "Tags"], "the head");
    expectCells(text, ["Ada1 Customer", "ada1@example.test", "+18685550001", "CLIENT", "Co1", "Arima", "Referral", "vip"], "Ada's row");
    expectCells(text, ["Bo Lead", "bo@example.test", "+18685550102", "LEAD", "Bo Co", "Sando", "Walk-in", "new, cold"], "Bo's row");
    expectInOrder(1);
  });
  it('with no name given the file is "contacts.pdf"', async () => {
    const { exportToPDF } = await import("../contacts-export");
    await exportToPDF([contact(1)] as never);
    expect(onlyPdf().name).toBe("contacts.pdf");
  });
  it("150 contacts: every one is written, across pages", async () => {
    const { exportToPDF } = await import("../contacts-export");
    await exportToPDF(Array.from({ length: 150 }, (_, i) => contact(i + 1)) as never, "many.pdf");
    const { text } = onlyPdf();
    for (let i = 1; i <= 150; i++) expect(text, `contact ${i} was not written`).toContain(tj(`ada${i}@example.test`));
    expect(pageCount(text), "150 contacts fit on one page").toBeGreaterThan(1);
  });
});

const insights = (clients: number) => ({
  totalContacts: 42, leads: 10, prospects: 12, clients: 20, conversionRate: "47.6%", pipelineValue: 98765, newThisWeek: 3, period: "Last 30 days",
  contacts: Array.from({ length: clients }, (_, i) => ({ firstName: `Zed${i + 1}`, lastName: "Revenue", email: `zed${i + 1}@example.test`, status: "CLIENT", meta: { totalRevenue: 5000 - i } })),
});

describe("P306 R1: exportInsightsReport(pdf)", () => {
  it("the file is insights_report_<date>.pdf; the summary has every row and value, and the top clients follow it", async () => {
    const { exportInsightsReport } = await import("../contacts-export");
    await exportInsightsReport(insights(1), "pdf");
    const { name, text } = onlyPdf();
    expect(name).toBe("insights_report_2026-11-28.pdf");
    expectCells(text, ["CRM Insights Report", "Metric", "Value"], "the summary head");
    expectCells(text, ["Total Contacts", "42", "Leads", "10", "Prospects", "12", "Clients", "20", "Conversion Rate", "47.6%", "Pipeline Value", "TTD 98,765", "New This Week", "3"], "the summary");
    expectCells(text, ["Top Revenue Clients", "#", "Client", "Revenue", "1", "Zed1 Revenue", "TTD 5,000"], "the top revenue clients");
    expectInOrder(2);
  });
  it("12 revenue clients: the ten highest, in order, below the summary", async () => {
    const { exportInsightsReport } = await import("../contacts-export");
    await exportInsightsReport(insights(12), "pdf");
    const { text } = onlyPdf();
    for (let i = 1; i <= 10; i++) expectCells(text, [`Zed${i} Revenue`, `TTD ${(5000 - i + 1).toLocaleString("en-TT")}`], `client ${i}`);
    expect(text, "an 11th client was listed").not.toContain(tj("Zed11 Revenue"));
    expectInOrder(2);
  });
});

const reportMetrics = (topClients: number) => ({
  period: { start: "2026-11-01", end: "2026-11-28" },
  currency: "TTD",
  revenue: { total: 12000, invoiceCount: 4, averageInvoice: 3000, byStatus: {}, outstanding: 500, outstandingCount: 1, overdueCount: 2, topClients: Array.from({ length: topClients }, (_, i) => ({ name: `Client P306 ${i + 1}`, total: 7000 - i })) },
  expenses: { total: 3000, count: 5, averageExpense: 600, byCategory: [{ category: "Fuel P306", total: 900, count: 2 }, { category: "Rent P306", total: 2100, count: 3 }], topVendors: [{ vendor: "Vendor P306", total: 400 }] },
  profitability: { netProfit: 9000, profitMargin: 75, revenueToExpenseRatio: 4 },
  clients: { totalContacts: 42, byStatus: [] },
  bookings: { total: 7, confirmed: 3, completed: 3, cancelled: 1, pending: 0, completionRate: 43 },
  products: { total: 2 },
  business: { name: "Shop P306", industry: null, archetype: null, revenueModel: null },
});

describe("P306 R1: exportReportPDF", () => {
  it("the AI analysis starts below the last table (its y follows that table's end)", async () => {
    // No expense categories and one client: the top clients table ends on page 1 above y 200, where the analysis would
    // otherwise start a new page (so only the table's end can place it below the table).
    const metrics = { ...reportMetrics(1), expenses: { ...reportMetrics(1).expenses, byCategory: [] } };
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "Revenue grew on repeat clients.", metrics } as never);
    onlyPdf();
    expectInOrder(2);
    const last = tables[1];
    expect(last.endPage === 1 && last.finalY < 200, `the setup no longer ends the clients table on page 1 above y 200 (page ${last.endPage} y ${last.finalY})`).toBe(true);
    const heading = written.find((w) => w.text === "AI-Powered Analysis");
    expect(heading, "the AI analysis was not written").toBeTruthy();
    const below = heading!.page > last.endPage || (heading!.page === last.endPage && heading!.y > last.finalY);
    expect(below, `the AI analysis (page ${heading!.page} y ${heading!.y}) is written over the top clients table (ends page ${last.endPage} y ${last.finalY})`).toBe(true);
    expect(written.some((w) => w.text.includes("Revenue grew on repeat clients."))).toBe(true);
  });
  it("the file is <business>_<title>_<date>.pdf; every metric row and value, the categories and the top clients, in order", async () => {
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "", metrics: reportMetrics(1) } as never);
    const { name, text } = onlyPdf();
    expect(name).toBe("Shop_P306_Executive_Summary_2026-11-28.pdf");
    expectCells(text, ["Metric", "Value"], "the key metrics head");
    expectCells(text, [
      "Total Revenue", "TTD 12,000.00", "Total Expenses", "TTD 3,000.00", "Net Profit", "TTD 9,000.00", "Profit Margin", "75%",
      "Outstanding Receivables", "TTD 500.00", "Overdue Invoices", "2", "Total Contacts", "42", "Bookings (Period)", "7",
    ], "the key metrics");
    expectCells(text, ["Expense Breakdown by Category", "Category", "Amount", "Count", "Fuel P306", "TTD 900.00", "Rent P306", "TTD 2,100.00", "3"], "the expense categories");
    expectCells(text, ["Top Revenue Clients", "Client", "Revenue", "Client P306 1", "TTD 7,000.00"], "the top clients");
    expectInOrder(3);
    expect(tables.map((t) => t.head[0])).toEqual(["Metric", "Category", "Client"]);
  });
  it("60 top clients: every one is written, the tables stay in order across pages, and every page has its footer", async () => {
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "pnl", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "", metrics: reportMetrics(60) } as never);
    const { name, text } = onlyPdf();
    expect(name).toBe("Shop_P306_Profit_&_Loss_Statement_2026-11-28.pdf");
    for (let i = 1; i <= 60; i++) expect(text, `client ${i} was not written`).toContain(tj(`Client P306 ${i}`));
    expectInOrder(3);
    const pages = pageCount(text);
    expect(pages, "60 clients fit on one page").toBeGreaterThan(1);
    for (let i = 1; i <= pages; i++) expect(text, `page ${i} has no footer`).toContain(tj(`Page ${i} of ${pages}`));
    for (let i = 1; i <= pages; i++) {
      expect(written.some((w) => w.page === i && w.text === `Page ${i} of ${pages}`), `page ${i}'s footer was written on another page`).toBe(true);
    }
    expect(text.split(tj("KEYFLOWOS | Shop P306 | Confidential")).length - 1, "a page without the footer's name").toBe(pages);
  });
});

/** R1-5: every revenue preset, with its title, head, and every cell (numbers as the export writes them). */
const PRESET_CASES: Array<[string, unknown, string, string[], string[]]> = [
  ["by-source", { rows: [{ source: "WhatsApp P306", channel: "direct", revenue: 4321, invoiceCount: 3 }] },
    "Revenue by Source", ["Source", "Channel", "Revenue", "Invoices"], ["WhatsApp P306", "direct", "4,321", "3"]],
  ["by-contact", { rows: [{ name: "Ada P306", revenue: 1234.5, invoiceCount: 2, avgInvoice: 617.25, lastPaymentAt: "2026-11-20" }] },
    "Revenue by Contact", ["Contact", "Revenue", "Invoices", "Avg Invoice", "Last Payment"], ["Ada P306", "1,234.5", "2", "617.25", "2026-11-20"]],
  ["by-product", { rows: [{ name: "Haircut P306", category: "service", revenue: 900, unitsSold: 12, invoiceCount: 9 }] },
    "Revenue by Service / Product", ["Item", "Type", "Revenue", "Units", "Invoices"], ["Haircut P306", "service", "900", "12", "9"]],
  ["quote-conversion", { funnel: [{ stage: "Sent", count: 10, pct: 100 }, { stage: "Accepted", count: 4, pct: 40 }] },
    "Quote Conversion Rate", ["Stage", "Count", "% of Sent"], ["Sent", "10", "100%", "Accepted", "4", "40%"]],
  ["days-to-pay", { overallAvgDays: 12.5, paidCount: 8, perSegment: [{ segment: "Retail", avgDays: 9, count: 5 }], perContact: [{ name: "Ada P306", avgDays: 15, count: 3 }] },
    "Average Days to Pay", ["Label", "Value", "Count"], ["Overall avg days", "12.5", "8", "By Segment", "Avg Days", "Invoices", "Retail", "9", "5", "By Contact", "Ada P306", "15"]],
  ["aging-buckets", { buckets: [{ label: "0-30", total: 1500, count: 2 }, { label: "90+", total: 250, count: 1 }] },
    "Outstanding Aging Buckets", ["Bucket", "Total", "Count"], ["0-30 days", "1,500", "2", "90+ days", "250", "1"]],
  ["collected-vs-expected", { current: { expected: 10000, collected: 7500, pctCollected: 75 }, previous: { expected: 8000, collected: 8000, pctCollected: 100 } },
    "Collected vs Expected", ["Period", "Expected", "Collected", "% Collected"], ["Current", "10,000", "7,500", "75%", "Previous", "8,000", "100%"]],
  ["recurring-expected", { windows: [{ label: "30d", expected: 3000, runs: 6 }], rows: [{ name: "Retainer", contactName: "Ada", frequency: "monthly", total: 1000, runsInWindow: 3 }] },
    "Recurring Expected Revenue", ["Label", "Amount", "Runs"], ["Window 30d", "3,000", "6", "Recurring", "Runs (90d)", "1,000"]],
];

describe("P306 R1: exportRevenuePresetPDF, every preset", () => {
  it("the cases cover every preset the reports page offers", async () => {
    const { REVENUE_PRESETS } = await import("@/app/app/reports/components/revenue-reports-view");
    expect(PRESET_CASES.map(([id]) => id).sort()).toEqual(REVENUE_PRESETS.map((p) => p.id).sort());
  });
  it.each(PRESET_CASES)("%s: the file is Revenue_<preset>_<date>.pdf, with its title, head and every cell", async (preset, data, title, head, cells) => {
    const { exportRevenuePresetPDF } = await import("@/app/app/reports/components/revenue-reports-view");
    await exportRevenuePresetPDF(preset as never, data);
    const { name, text } = onlyPdf();
    expect(name).toBe(`Revenue_${preset}_2026-11-28.pdf`);
    expectCells(text, [title], "the title");
    expectCells(text, head, "the head");
    expectCells(text, cells, "the rows");
    expectInOrder(1);
  });
  it("control: no data, no PDF", async () => {
    const { exportRevenuePresetPDF } = await import("@/app/app/reports/components/revenue-reports-view");
    await exportRevenuePresetPDF("by-source", null);
    expect(saved).toHaveLength(0);
  });
});
