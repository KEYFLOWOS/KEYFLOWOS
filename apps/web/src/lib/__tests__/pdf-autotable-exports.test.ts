/**
 * P306 FU-PDF-AUTOTABLE-EXPORTS (launch-track, D-331). Every web PDF export but the invoice's loaded jspdf-autotable for
 * its side effect (`await import("jspdf-autotable")`) and then called `doc.autoTable(...)`. jspdf-autotable 5 no longer
 * patches jsPDF on import, so:
 *   - contacts' exportToPDF and exportInsightsReport("pdf") threw "doc.autoTable is not a function" (no PDF at all);
 *   - the reports export (exportReportPDF) and the revenue presets (exportRevenuePresetPDF) called it optionally
 *     (`autoTable?.bind`), so their PDFs downloaded without a single table: a false green in the product.
 * Every export now uses the named `autoTable(doc, options)` (as the invoice already did).
 *
 * What this spec runs: the real jspdf and jspdf-autotable under vitest, where jspdf resolves to its Node build. Three
 * things are wrapped, and nothing else is changed:
 *   - jsPDF's save(), which records the file name and the document's output instead of writing a file;
 *   - jsPDF's text(), which records each text written outside a table, with its page and y;
 *   - autoTable, which records each table's options (head, body, head fill colour) and where it started and ended
 *     (page and startY, page and finalY).
 *
 * What it pins, for each export (R2):
 *   - the file name;
 *   - each table's head and body, row by row, as exact arrays (a value in another row or column fails);
 *   - the same rows rendered, in order, in the PDF content stream, as `(cell) Tj` (WinAnsi: "—" is byte 151);
 *   - each table's head fill colour;
 *   - that each table starts below the one before it (by page, then by y), and that each heading lies above its table;
 *   - the reports' page break before a heading (y > 240), with the footer on every page of a long report.
 * It does not run a browser: the reviewers' checks in real Chromium are not reproducible from the repository.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/** Every PDF an export saves: its file name and its output. */
const saved = vi.hoisted(() => [] as Array<{ name: string; text: string }>);
/** Every text written outside a table (doc.text): what, on which page, at which y. */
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
/** Each table drawn: its head and body as given, its head fill, and where it started and ended. */
type Drawn = {
  head: string[];
  body: string[][];
  headStyles: unknown;
  startPage: number;
  startY: number;
  endPage: number;
  finalY: number;
};
const tables = vi.hoisted(() => [] as Array<{ head: string[]; body: string[][]; headStyles: unknown; startPage: number; startY: number; endPage: number; finalY: number }>);
vi.mock("jspdf-autotable", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jspdf-autotable")>();
  type Doc = Parameters<typeof actual.autoTable>[0] & { lastAutoTable?: { finalY: number }; getCurrentPageInfo(): { pageNumber: number } };
  const autoTable: typeof actual.autoTable = (doc, options) => {
    const d = doc as Doc;
    const startPage = d.getCurrentPageInfo().pageNumber;
    const result = actual.autoTable(doc, options);
    tables.push({
      head: ((options.head?.[0] ?? []) as unknown[]).map(String),
      body: ((options.body ?? []) as unknown[][]).map((row) => row.map(String)),
      headStyles: options.headStyles,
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
afterEach(() => { vi.useRealTimers(); saved.length = 0; tables.length = 0; written.length = 0; cursor.at = 0; });

/** The one PDF saved, and that it was the only one. */
const onlyPdf = () => {
  expect(saved.map((x) => x.name), "not exactly one PDF was saved").toHaveLength(1);
  return saved[0];
};
/** A string as jsPDF writes it in the stream: WinAnsi ("—" is byte 151). */
const winAnsi = (s: string) => s.replace(/—/g, "\x97");
/** A text the PDF writes, in its content-stream form. */
const tj = (s: string) => `(${winAnsi(s).replace(/[\\()]/g, (c) => `\\${c}`)}) Tj`;
/** Every string the stream writes, in order (escapes undone). */
const streamTexts = (text: string) =>
  [...text.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
/**
 * R3-7: each string the stream writes with where it is placed: jsPDF writes "x y Td" (PDF points, y up the page) on
 * the line before each "(...) Tj".
 */
const streamCells = (text: string) => {
  const lines = text.split("\n");
  const out: Array<{ s: string; x: number; y: number }> = [];
  lines.forEach((line, i) => {
    const m = line.match(/^\(((?:\\.|[^\\)])*)\) Tj$/);
    if (!m) return;
    const td = lines[i - 1]?.match(/^(-?[\d.]+) (-?[\d.]+) Td$/);
    out.push({ s: m[1].replace(/\\(.)/g, "$1"), x: td ? Number(td[1]) : Number.NaN, y: td ? Number(td[2]) : Number.NaN });
  });
  return out;
};
/** R3-8: where in the stream the last table's run ended (each table's run is looked for after it). */
const cursor = { at: 0 };
/**
 * R2-1: the table as given (head and every row, exact), with its head styles (R3-4: fill, text colour and weight), and
 * the same cells rendered in that order in the stream: the head, then each row left to right, one after another (an
 * empty cell writes an empty string). R3-8: the run is looked for after the previous table's run, so two tables never
 * share one match. R3-7: with `grid`, the cells' placement is read too (the stream's Td): each column at one x, the
 * columns left to right, each row at one y, and each row below the one before (the table is on one page).
 */
function expectTable(i: number, text: string, head: string[], body: string[][], headStyles: Record<string, unknown>, what: string, grid = false) {
  const t = tables[i];
  expect(t, `${what}: no table ${i}`).toBeTruthy();
  expect(t.head, `${what}: the head`).toEqual(head);
  expect(t.body, `${what}: the rows`).toEqual(body);
  expect(t.headStyles, `${what}: the head styles`).toEqual(headStyles);
  const cells = [...head, ...body.flat()].map(winAnsi);
  const stream = streamCells(text);
  let at = -1;
  for (let k = cursor.at; k + cells.length <= stream.length; k++) {
    if (cells.every((c, j) => stream[k + j].s === c)) { at = k; break; }
  }
  expect(at, `${what}: after the previous table, the stream does not write the head and the rows in order (${cells.slice(0, 6).join(" | ")} …)`).toBeGreaterThanOrEqual(0);
  cursor.at = at + cells.length;
  if (!grid) return;
  const rows = [head, ...body].map((row, r) => row.map((_, c) => stream[at + r * head.length + c]));
  for (const [r, row] of rows.entries()) {
    for (const cell of row) expect(cell.y, `${what}: row ${r}'s cells are not on one line`).toBeCloseTo(row[0].y, 3);
    for (let c = 1; c < row.length; c++) expect(row[c].x, `${what}: column ${c} is not right of column ${c - 1}`).toBeGreaterThan(row[c - 1].x);
    if (r > 0) {
      expect(row[0].y, `${what}: row ${r} is not below row ${r - 1}`).toBeLessThan(rows[r - 1][0].y);
      for (const [c, cell] of row.entries()) expect(cell.x, `${what}: row ${r}'s column ${c} is not under the head's`).toBeCloseTo(rows[0][c].x, 3);
    }
  }
}
/** Every table starts below the one before it (a later page, or the same page lower than its end). */
const expectInOrder = (count: number) => {
  expect(tables, "not every table was drawn").toHaveLength(count);
  for (let i = 1; i < tables.length; i++) {
    const [a, b] = [tables[i - 1], tables[i]] as [Drawn, Drawn];
    expect(Number.isFinite(b.startY), `table ${i} has no start`).toBe(true);
    const below = b.startPage > a.endPage || (b.startPage === a.endPage && b.startY > a.finalY);
    expect(below, `table ${i} (${b.head.join(", ")}) starts at page ${b.startPage} y ${b.startY}, over table ${i - 1}, which ends at page ${a.endPage} y ${a.finalY}`).toBe(true);
  }
};
/** R2-5: a heading, written on the page its table starts on, below the table before it and above its own table. */
function expectHeadingOver(heading: string, i: number) {
  const h = written.find((w) => w.text === heading);
  expect(h, `"${heading}" was not written`).toBeTruthy();
  const t = tables[i];
  expect(h!.page, `"${heading}" is on page ${h!.page}, its table starts on page ${t.startPage}`).toBe(t.startPage);
  expect(h!.y, `"${heading}" (y ${h!.y}) is not above its table (starts y ${t.startY})`).toBeLessThan(t.startY);
  if (i > 0) {
    const prev = tables[i - 1];
    const below = h!.page > prev.endPage || h!.y > prev.finalY;
    expect(below, `"${heading}" (page ${h!.page} y ${h!.y}) is over the table before it (ends page ${prev.endPage} y ${prev.finalY})`).toBe(true);
  }
}
/** The pages the document has. */
const pageCount = (text: string) => (text.match(/\/Type \/Page\b(?!s)/g) ?? []).length;

const ORANGE = { fillColor: [249, 115, 22], textColor: 255, fontStyle: "bold" };
const AMBER = { fillColor: [255, 165, 0], textColor: [0, 0, 0], fontStyle: "bold" };
const GREEN = { fillColor: [16, 185, 129], textColor: 255, fontStyle: "bold" };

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
const CONTACT_HEAD = ["Name", "Email", "Phone", "Status", "Company", "City", "Source", "Tags"];

describe("P306 R2: contacts' exportToPDF", () => {
  it("the file is the name given; the table's head and each row, exact and in order", async () => {
    const { exportToPDF } = await import("../contacts-export");
    await exportToPDF([contact(1), { id: "c2", firstName: "Bo", lastName: "Lead", email: "bo@example.test", phone: "+18685550102", status: "LEAD", companyName: "Bo Co", city: "Sando", source: "Walk-in", tags: ["new", "cold"] }] as never, "p306.pdf");
    const { name, text } = onlyPdf();
    expect(name).toBe("p306.pdf");
    expect(text).toContain(tj("Contact Database"));
    expectTable(0, text, CONTACT_HEAD, [
      ["Ada1 Customer", "ada1@example.test", "+18685550001", "CLIENT", "Co1", "Arima", "Referral", "vip"],
      ["Bo Lead", "bo@example.test", "+18685550102", "LEAD", "Bo Co", "Sando", "Walk-in", "new, cold"],
    ], ORANGE, "contacts", true);
    expectInOrder(1);
  });
  it("a contact with no phone, company, city or source: those cells are the placeholder", async () => {
    const { exportToPDF } = await import("../contacts-export");
    await exportToPDF([{ id: "c3", firstName: "Cy", lastName: "", email: "cy@example.test", phone: null, status: "LEAD", tags: [] }] as never, "p306.pdf");
    const { text } = onlyPdf();
    expectTable(0, text, CONTACT_HEAD, [["Cy", "cy@example.test", "—", "LEAD", "—", "—", "—", ""]], ORANGE, "contacts");
  });
  it('with no name given the file is "contacts.pdf"', async () => {
    const { exportToPDF } = await import("../contacts-export");
    await exportToPDF([contact(1)] as never);
    expect(onlyPdf().name).toBe("contacts.pdf");
  });
  it("150 contacts: every one, in order, across pages", async () => {
    const { exportToPDF } = await import("../contacts-export");
    await exportToPDF(Array.from({ length: 150 }, (_, i) => contact(i + 1)) as never, "many.pdf");
    const { text } = onlyPdf();
    expect(tables[0].body.map((r) => r[1])).toEqual(Array.from({ length: 150 }, (_, i) => `ada${i + 1}@example.test`));
    const stream = streamTexts(text);
    const order = Array.from({ length: 150 }, (_, i) => stream.indexOf(`ada${i + 1}@example.test`));
    expect(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), "a contact is missing or out of order in the stream").toBe(true);
    expect(pageCount(text), "150 contacts fit on one page").toBeGreaterThan(1);
  });
});

const insights = (clients: number) => ({
  totalContacts: 42, leads: 10, prospects: 12, clients: 20, conversionRate: "47.6%", pipelineValue: 98765, newThisWeek: 3, period: "Last 30 days",
  // given lowest first, so the export's own sort is what puts them in order
  contacts: Array.from({ length: clients }, (_, i) => ({ firstName: `Zed${clients - i}`, lastName: "Revenue", email: `zed${clients - i}@example.test`, status: "CLIENT", meta: { totalRevenue: 5000 - (clients - i) + 1 } })),
});
const SUMMARY = [
  ["Total Contacts", "42"], ["Leads", "10"], ["Prospects", "12"], ["Clients", "20"],
  ["Conversion Rate", "47.6%"], ["Pipeline Value", "TTD 98,765"], ["New This Week", "3"],
];

describe("P306 R2: exportInsightsReport(pdf)", () => {
  it("the file is insights_report_<date>.pdf; the summary and the top clients, exact and in order; the heading over its table", async () => {
    const { exportInsightsReport } = await import("../contacts-export");
    await exportInsightsReport(insights(1), "pdf");
    const { name, text } = onlyPdf();
    expect(name).toBe("insights_report_2026-11-28.pdf");
    expect(text).toContain(tj("CRM Insights Report"));
    expectTable(0, text, ["Metric", "Value"], SUMMARY, ORANGE, "the summary", true);
    expectTable(1, text, ["#", "Client", "Revenue"], [["1", "Zed1 Revenue", "TTD 5,000"]], GREEN, "the top revenue clients", true);
    expectInOrder(2);
    expectHeadingOver("Top Revenue Clients", 1);
  });
  it("12 revenue clients: the ten highest, highest first, each with its rank", async () => {
    const { exportInsightsReport } = await import("../contacts-export");
    await exportInsightsReport(insights(12), "pdf");
    const { text } = onlyPdf();
    const top = Array.from({ length: 10 }, (_, i) => [String(i + 1), `Zed${i + 1} Revenue`, `TTD ${(5000 - i).toLocaleString("en-TT")}`]);
    expectTable(1, text, ["#", "Client", "Revenue"], top, GREEN, "the top revenue clients");
    expect(text, "an 11th client was listed").not.toContain(tj("Zed11 Revenue"));
    expectInOrder(2);
  });
});

const reportMetrics = (topClients: number, categories = 2) => ({
  period: { start: "2026-11-01", end: "2026-11-28" },
  currency: "TTD",
  revenue: { total: 12000, invoiceCount: 4, averageInvoice: 3000, byStatus: {}, outstanding: 500, outstandingCount: 1, overdueCount: 2, topClients: Array.from({ length: topClients }, (_, i) => ({ name: `Client P306 ${i + 1}`, total: 7000 - i })) },
  expenses: {
    total: 3000, count: 5, averageExpense: 600,
    byCategory: Array.from({ length: categories }, (_, i) => (i === 0 ? { category: "Fuel P306", total: 900, count: 6 } : i === 1 ? { category: "Rent P306", total: 2100, count: 3 } : { category: `Cat P306 ${i + 1}`, total: 100 * (i + 1), count: i + 1 })),
    topVendors: [{ vendor: "Vendor P306", total: 400 }],
  },
  profitability: { netProfit: 9000, profitMargin: 75, revenueToExpenseRatio: 4 },
  clients: { totalContacts: 41, byStatus: [] },
  bookings: { total: 7, confirmed: 3, completed: 3, cancelled: 1, pending: 0, completionRate: 43 },
  products: { total: 2 },
  business: { name: "Shop P306", industry: null, archetype: null, revenueModel: null },
});
const METRICS = [
  ["Total Revenue", "TTD 12,000.00"], ["Total Expenses", "TTD 3,000.00"], ["Net Profit", "TTD 9,000.00"], ["Profit Margin", "75%"],
  ["Outstanding Receivables", "TTD 500.00"], ["Overdue Invoices", "2"], ["Total Contacts", "41"], ["Bookings (Period)", "7"],
];

describe("P306 R2: exportReportPDF", () => {
  it("the file is <business>_<title>_<date>.pdf; the metrics, categories and top clients, exact and in order; each heading over its table", async () => {
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "", metrics: reportMetrics(1) } as never);
    const { name, text } = onlyPdf();
    expect(name).toBe("Shop_P306_Executive_Summary_2026-11-28.pdf");
    expectTable(0, text, ["Metric", "Value"], METRICS, AMBER, "the key metrics", true);
    expectTable(1, text, ["Category", "Amount", "Count"], [["Fuel P306", "TTD 900.00", "6"], ["Rent P306", "TTD 2,100.00", "3"]], AMBER, "the expense categories");
    expectTable(2, text, ["Client", "Revenue"], [["Client P306 1", "TTD 7,000.00"]], AMBER, "the top clients");
    expectInOrder(3);
    expectHeadingOver("Key Financial Metrics", 0);
    expectHeadingOver("Expense Breakdown by Category", 1);
    expectHeadingOver("Top Revenue Clients", 2);
  });
  // R3-1 / R4-1: the break before the top clients (export-pdf: `if (y > 240)`), on each side of 240. The next y after
  // the categories is 193.51 + 9.65 a + 3.65 b (a body rows, b extra lines from wrapped names; one plain row gives
  // 203.16), so names that wrap land
  // it on either side of 240 by about 1 (WEDGE's measured pair; each fixture's y is checked first). R3's claim that a
  // wrapping name jumps the next y from 232.1 to 246.7 was wrong: that name wrapped onto four more lines.
  const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
  it("R4-1: a next y just above 240 (240.72: two names of 30 words and one short one): the clients heading starts page 2 at its top margin", async () => {
    const m = reportMetrics(1, 3);
    m.expenses.byCategory = [
      { category: words(30), total: 100, count: 1 },
      { category: words(30), total: 200, count: 2 },
      { category: "Cat 3", total: 300, count: 3 },
    ];
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "", metrics: m } as never);
    onlyPdf();
    const yAfter = tables[1].finalY + 10;
    expect(tables[1].endPage, "the categories did not end on page 1").toBe(1);
    expect(yAfter, "the fixture's next y is not 240.72").toBeCloseTo(240.72, 1);
    const heading = written.find((w) => w.text === "Top Revenue Clients")!;
    expect([heading.page, heading.y], "the heading was not moved to the top of page 2").toEqual([2, 15]);
    expectHeadingOver("Top Revenue Clients", 2);
  });
  it("R4-1: a next y just below 240 (239.68: one name of 120 words): the clients heading stays on page 1 at that y", async () => {
    const m = reportMetrics(1, 1);
    m.expenses.byCategory = [{ category: words(120), total: 100, count: 1 }];
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "", metrics: m } as never);
    onlyPdf();
    const yAfter = tables[1].finalY + 10;
    expect(tables[1].endPage, "the categories did not end on page 1").toBe(1);
    expect(yAfter, "the fixture's next y is not 239.68").toBeCloseTo(239.68, 1);
    const heading = written.find((w) => w.text === "Top Revenue Clients")!;
    expect(heading.page, "the heading moved to a new page though it starts above y 240").toBe(1);
    expect(heading.y).toBeCloseTo(yAfter, 5);
    expectHeadingOver("Top Revenue Clients", 2);
  });
  // R3-3 / R4-2 / R5-1: the break before the AI analysis (`if (y > 200)`), on each side of 200, on page 1 and page 2.
  // Page 1: the key metrics table always has its 8 rows, so with no table after it the next y is 166.86, and one
  // plain row in the table after it gives 203.16. Page 2 is not bounded that way: the categories are uncapped
  // (reports.service.ts:163-164) and the top clients are capped at 10, so with ordinary data the next y on page 2
  // steps by 9.65 (12 categories and 10 clients: 176.23; 14 and 10: 195.53; 15 and 10: 205.18), and a wrapped name
  // moves it by smaller steps. No threshold is equivalent in general. The fixtures below pin it from both sides: page
  // 1 at 166.86 / 203.16, page 2 at 195.53 / 205.18 (ordinary data) and at 199.69 / 200.48 (a wrapped category name).
  // So a threshold below 199.69, or at 200.48 or above, fails a test. Each fixture checks its own page and y first.
  it("R3-3: a next y above 200 (one client): the AI analysis starts page 2, at its top margin", async () => {
    const metrics = { ...reportMetrics(1), expenses: { ...reportMetrics(1).expenses, byCategory: [] } };
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "Revenue grew.", metrics } as never);
    onlyPdf();
    const yAfter = tables[1].finalY + 10;
    expect(tables[1].endPage === 1 && yAfter > 200 && yAfter < 205, `the fixture's next y is not just above 200 (${yAfter})`).toBe(true);
    const heading = written.find((w) => w.text === "AI-Powered Analysis")!;
    expect([heading.page, heading.y], "the AI analysis was not moved to the top of page 2").toEqual([2, 15]);
  });
  it("R3-3: a next y below 200 (the metrics table alone): the AI analysis stays on page 1, below it", async () => {
    const metrics = { ...reportMetrics(0), expenses: { ...reportMetrics(0).expenses, byCategory: [] } };
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "Revenue grew.", metrics } as never);
    onlyPdf();
    expectInOrder(1);
    const yAfter = tables[0].finalY + 10;
    expect(yAfter < 200, `the fixture's next y is not below 200 (${yAfter})`).toBe(true);
    const heading = written.find((w) => w.text === "AI-Powered Analysis")!;
    expect(heading.page, "the AI analysis moved to a new page though it starts above y 200").toBe(1);
    expect(heading.y).toBeCloseTo(yAfter, 5);
  });
  const pageTwo = async (categories: number, clients: number, wrapWords = 0) => {
    const m = reportMetrics(clients, categories);
    if (wrapWords) m.expenses.byCategory[categories - 1] = { category: words(wrapWords), total: 900, count: 6 };
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "executive", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "Revenue grew.", metrics: m } as never);
    onlyPdf();
    expectInOrder(3);
    const last = tables[2];
    return { last, yAfter: last.finalY + 10, heading: written.find((w) => w.text === "AI-Powered Analysis")! };
  };
  it.each([
    ["14 categories and 10 clients", 14, 10, 0, 195.53],
    ["12 categories (the last a name of 150 words) and 3 clients", 12, 3, 150, 199.69],
  ])("R5-1: page 2, a next y below 200 (%s): the AI analysis stays on page 2 at that y", async (_what, categories, clients, wrapWords, y) => {
    const { last, yAfter, heading } = await pageTwo(categories, clients, wrapWords);
    expect([last.startPage, last.endPage], "the top clients table is not on page 2").toEqual([2, 2]);
    expect(yAfter, `the fixture's next y is not ${y}`).toBeCloseTo(y, 1);
    expect(heading.page, "the AI analysis moved to a new page though it starts above y 200").toBe(2);
    expect(heading.y).toBeCloseTo(yAfter, 5);
  });
  it.each([
    ["15 categories and 10 clients", 15, 10, 0, 205.18],
    ["10 categories (the last a name of 30 words) and 10 clients", 10, 10, 30, 200.48],
  ])("R5-1: page 2, a next y above 200 (%s): the AI analysis starts page 3 at its top margin", async (_what, categories, clients, wrapWords, y) => {
    const { last, yAfter, heading } = await pageTwo(categories, clients, wrapWords);
    expect([last.startPage, last.endPage], "the top clients table is not on page 2").toEqual([2, 2]);
    expect(yAfter, `the fixture's next y is not ${y}`).toBeCloseTo(y, 1);
    expect([heading.page, heading.y], "the AI analysis was not moved to the top of page 3").toEqual([3, 15]);
  });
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
  it("60 top clients: every one, in order, the tables in order across pages, and every page has its footer", async () => {
    const { exportReportPDF } = await import("@/app/app/reports/components/export-pdf");
    await exportReportPDF({ type: "pnl", generatedAt: "2026-11-28T12:00:00.000Z", aiNarrative: "", metrics: reportMetrics(60) } as never);
    const { name, text } = onlyPdf();
    expect(name).toBe("Shop_P306_Profit_&_Loss_Statement_2026-11-28.pdf");
    expect(tables[2].body).toEqual(Array.from({ length: 60 }, (_, i) => [`Client P306 ${i + 1}`, `TTD ${(7000 - i).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`]));
    const stream = streamTexts(text);
    const order = Array.from({ length: 60 }, (_, i) => stream.indexOf(`Client P306 ${i + 1}`));
    expect(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), "a client is missing or out of order in the stream").toBe(true);
    expectInOrder(3);
    const pages = pageCount(text);
    expect(pages, "60 clients fit on one page").toBeGreaterThan(1);
    for (let i = 1; i <= pages; i++) {
      expect(written.some((w) => w.page === i && w.text === `Page ${i} of ${pages}`), `page ${i} has no "Page ${i} of ${pages}" footer`).toBe(true);
      expect(written.some((w) => w.page === i && w.text === "KEYFLOWOS | Shop P306 | Confidential"), `page ${i} has no footer name`).toBe(true);
    }
  });
});

/** Every revenue preset: its title, and its head and rows, exact (numbers as the export writes them). */
const PRESET_CASES: Array<[string, unknown, string, string[], string[][]]> = [
  ["by-source", { rows: [{ source: "WhatsApp P306", channel: "direct", revenue: 4321, invoiceCount: 3 }, { source: "Walk-in P306", channel: "store", revenue: 150.5, invoiceCount: 1 }] },
    "Revenue by Source", ["Source", "Channel", "Revenue", "Invoices"], [["WhatsApp P306", "direct", "4,321", "3"], ["Walk-in P306", "store", "150.5", "1"]]],
  ["by-contact", { rows: [{ name: "Ada P306", revenue: 1234.5, invoiceCount: 2, avgInvoice: 617.25, lastPaymentAt: "2026-11-20" }] },
    "Revenue by Contact", ["Contact", "Revenue", "Invoices", "Avg Invoice", "Last Payment"], [["Ada P306", "1,234.5", "2", "617.25", "2026-11-20"]]],
  ["by-product", { rows: [{ name: "Haircut P306", category: "service", revenue: 900, unitsSold: 12, invoiceCount: 9 }] },
    "Revenue by Service / Product", ["Item", "Type", "Revenue", "Units", "Invoices"], [["Haircut P306", "service", "900", "12", "9"]]],
  ["quote-conversion", { funnel: [{ stage: "Sent", count: 10, pct: 100 }, { stage: "Accepted", count: 4, pct: 40 }] },
    "Quote Conversion Rate", ["Stage", "Count", "% of Sent"], [["Sent", "10", "100%"], ["Accepted", "4", "40%"]]],
  ["days-to-pay", { overallAvgDays: 12.5, paidCount: 8, perSegment: [{ segment: "Retail", avgDays: 9, count: 5 }], perContact: [{ name: "Ada P306", avgDays: 15, count: 3 }] },
    "Average Days to Pay", ["Label", "Value", "Count"], [
      ["Overall avg days", "12.5", "8"], ["", "", ""], ["By Segment", "Avg Days", "Invoices"], ["Retail", "9", "5"],
      ["", "", ""], ["By Contact", "Avg Days", "Invoices"], ["Ada P306", "15", "3"],
    ]],
  ["aging-buckets", { buckets: [{ label: "0-30", total: 1500, count: 2 }, { label: "90+", total: 250, count: 1 }] },
    "Outstanding Aging Buckets", ["Bucket", "Total", "Count"], [["0-30 days", "1,500", "2"], ["90+ days", "250", "1"]]],
  ["collected-vs-expected", { current: { expected: 10000, collected: 7500, pctCollected: 75 }, previous: { expected: 8000, collected: 6000, pctCollected: 75 } },
    "Collected vs Expected", ["Period", "Expected", "Collected", "% Collected"], [["Current", "10,000", "7,500", "75%"], ["Previous", "8,000", "6,000", "75%"]]],
  ["recurring-expected", { windows: [{ label: "30d", expected: 3000, runs: 6 }], rows: [{ name: "Retainer", contactName: "Ada", frequency: "monthly", total: 1000, runsInWindow: 3 }] },
    "Recurring Expected Revenue", ["Label", "Amount", "Runs"], [
      ["Window 30d", "3,000", "6"], ["", "", ""], ["Recurring", "Amount", "Runs (90d)"], ["Retainer — Ada (monthly)", "1,000", "3"],
    ]],
];

describe("P306 R2: exportRevenuePresetPDF, every preset", () => {
  it("the cases cover every preset the reports page offers", async () => {
    const { REVENUE_PRESETS } = await import("@/app/app/reports/components/revenue-reports-view");
    expect(PRESET_CASES.map(([id]) => id).sort()).toEqual(REVENUE_PRESETS.map((p) => p.id).sort());
  });
  it.each(PRESET_CASES)("%s: the file is Revenue_<preset>_<date>.pdf; its title, and its head and rows, exact and in order", async (preset, data, title, head, body) => {
    const { exportRevenuePresetPDF } = await import("@/app/app/reports/components/revenue-reports-view");
    await exportRevenuePresetPDF(preset as never, data);
    const { name, text } = onlyPdf();
    expect(name).toBe(`Revenue_${preset}_2026-11-28.pdf`);
    expect(text).toContain(tj(title));
    expectTable(0, text, head, body, AMBER, preset, true);
    expectInOrder(1);
    const t = written.find((w) => w.text === title);
    expect(t && t.y < tables[0].startY, "the title is not above the table").toBe(true);
  });
  it("control: no data, no PDF", async () => {
    const { exportRevenuePresetPDF } = await import("@/app/app/reports/components/revenue-reports-view");
    await exportRevenuePresetPDF("by-source", null);
    expect(saved).toHaveLength(0);
  });
});
