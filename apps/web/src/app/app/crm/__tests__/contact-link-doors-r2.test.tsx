/**
 * FU-CONTACTS-OPEN-DOORS round 2 (board P347; review A of 2fe617ad): the links to a customer, with ids that need
 * encoding, and the doors outside the CRM that still pointed at routes that do not exist.
 *
 *   LD-08  pin         "Referred by" with an id that needs encoding opens /app/crm/contacts/<the id, encoded>
 *                      (removing the encoding survived: the round-1 ids needed none)
 *   LD-09  pin         the deals list links the joined contact (d.contact.id), encoded, not d.contactId
 *   LD-10  pin         the deals board links the joined contact (d.contact.id), encoded, not d.contactId
 *   LD-11  RED-BEFORE  (MEDIUM, a missed door) Reports > Revenue by Contact: a row opens /app/crm/contacts/<id>
 *                      (it set window.location to /app/contacts/<id>, a route that does not exist: a 404)
 *   LD-12  RED-BEFORE  (MEDIUM, a missed door) the booking drawer's "Open Client" names /app/crm/contacts/<id>
 *                      (it named /app/clients?contact=<id>, a route that does not exist: a 404)
 *   LD-13  RED-BEFORE  census: no source file under src/ links to /app/contacts/<id> or /app/clients?contact=
 *                      (control-tower's growth-intelligence-panel.tsx, mounted nowhere, did twice; it is deleted).
 *                      R3 (review A, item A): widened to any link to /app/clients or /app/contacts (neither exists)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { settle } from "@/test/settle";

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
  searchParams: new URLSearchParams(),
  params: {} as Record<string, string>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => "/app/crm",
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: () => {} }) }));
vi.mock("../../commerce/components/time-log-widget", () => ({ TimeLogWidget: () => null }));
const report = vi.hoisted(() => ({ fetchRevenueReport: vi.fn() }));
vi.mock("@/lib/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/client")>()), fetchRevenueReport: report.fetchRevenueReport }));

import { ContactDetailInfo } from "@/components/contacts/contact-detail-info";
import type { ContactDetailData } from "@/components/contacts/contact-detail";
import { DealsBoardView } from "../deals/deals-board-view";
import { DealsListView } from "../deals/deals-list-view";
import { RevenueReportsView } from "../../reports/components/revenue-reports-view";
import BookingDetailDrawer from "../../bookings/components/booking-detail-drawer";
import type { Deal, DealStage } from "@/lib/client";

const BIZ = "biz_ld2";
/** An id with characters a path segment must encode. */
const ODD = "c ld/ada#1";
const ODD_PATH = `/app/crm/contacts/${encodeURIComponent(ODD)}`;
const pushes = () => nav.router.push.mock.calls.map(([to]) => String(to));

beforeEach(() => {
  nav.router.push.mockClear();
  report.fetchRevenueReport.mockReset();
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "ld2-token");
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  await settle(50);
  cleanup();
  vi.restoreAllMocks();
});

const AT = "2026-11-28T00:00:00.000Z";
const STAGE: DealStage = {
  id: "st_ld2", businessId: BIZ, name: "Qualified", slug: "qualified", position: 0,
  category: "OPEN", isDefault: true, archivedAt: null, createdAt: AT, updatedAt: AT,
};
/** The deal's contactId differs from its joined contact's id: the link must follow the joined contact. */
const DEAL: Deal = {
  businessId: BIZ, currency: "TTD", stageId: STAGE.id, stage: STAGE, status: "OPEN", tags: [], createdAt: AT, updatedAt: AT,
  id: "deal_ld2", title: "LD2 deal", value: 900, contactId: "c_ld2_stale",
  contact: { id: ODD, firstName: "Ada", lastName: "Byron", displayName: null, email: "ada@ld2.test" },
};

describe("FU-CONTACTS-OPEN-DOORS round 2: encoded ids and the joined contact", () => {
  it("LD-08 pin: 'Referred by' with an id that needs encoding opens its page, encoded", () => {
    const contact = { id: "c_ld2_cat", firstName: "Cat", lastName: "Cole", status: "LEAD", custom: { referredBy: "Ada Byron", referredById: ODD } } as ContactDetailData;
    render(<ContactDetailInfo contact={contact} businessId={BIZ} />);
    fireEvent.click(screen.getByRole("button", { name: /referred by ada byron/i }));
    expect(pushes()).toEqual([ODD_PATH]);
  });

  it("LD-09 pin: the deals list links the joined contact, encoded", () => {
    render(<DealsListView businessId={BIZ} loading={false} deals={[DEAL]} stages={[STAGE]} reasons={[]} onChanged={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Ada Byron" }).getAttribute("href")).toBe(ODD_PATH);
  });

  it("LD-10 pin: the deals board links the joined contact, encoded", () => {
    render(<DealsBoardView businessId={BIZ} deals={[DEAL]} stages={[STAGE]} reasons={[]} onChanged={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Ada Byron" }).getAttribute("href")).toBe(ODD_PATH);
  });
});

describe("FU-CONTACTS-OPEN-DOORS round 2: doors outside the CRM", () => {
  it("LD-11 RED-BEFORE: Reports > Revenue by Contact, a row opens the customer's page", async () => {
    report.fetchRevenueReport.mockResolvedValue({
      data: { currency: "TTD", totalRevenue: 500, rows: [{ contactId: ODD, name: "Ada Byron", revenue: 500, invoiceCount: 2, avgInvoice: 250, lastPaymentAt: AT }] },
      error: null,
    });
    render(<RevenueReportsView businessId={BIZ} initialPreset="by-contact" />);
    fireEvent.click((await screen.findByText("Ada Byron", {}, { timeout: 4000 })).closest("tr")!);
    // At 2fe617ad: window.location.href = "/app/contacts/<id>", a route that does not exist.
    expect(pushes()).toEqual([ODD_PATH]);
  });

  it("LD-12 RED-BEFORE: the booking drawer's Open Client names the customer's page", () => {
    render(
      <BookingDetailDrawer
        selectedBooking={{
          id: "bk_ld2", startTime: "2026-11-20T14:00:00.000Z", endTime: "2026-11-20T15:00:00.000Z", status: "CONFIRMED",
          contactId: ODD, contact: { id: ODD, firstName: "Ada", lastName: "Byron", email: null, phone: null },
        }}
        onClose={vi.fn()}
        onStatusChange={vi.fn()}
        onSyncCalendar={vi.fn()}
        calendarConnected={false}
      />,
    );
    // At 2fe617ad: "/app/clients?contact=<id>", a route that does not exist.
    expect(screen.getByRole("link", { name: /open client/i }).getAttribute("href")).toBe(ODD_PATH);
  });

  it("LD-13 RED-BEFORE census: no source file links to /app/contacts or /app/clients (R3: any form)", () => {
    const root = join(__dirname, "../../../..");
    const offenders: string[] = [];
    let read = 0;
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== "__tests__" && name !== "node_modules") walk(path);
        } else if (/\.(tsx?|jsx?)$/.test(name) && !/\.(test|spec)\./.test(name)) {
          const text = readFileSync(path, "utf8");
          read += 1;
          // R3 (review A, item A): any link to /app/clients or /app/contacts (neither route exists), not only the two old forms.
          if (/["'`]\/app\/(?:clients|contacts)\b|\/app\/clients\?contact=/.test(text)) offenders.push(path.slice(root.length + 1));
        }
      }
    };
    walk(root);
    // The census really read the source tree (src/ holds well over a thousand source files).
    expect(statSync(join(root, "app/app/crm/contacts")).isDirectory(), "the census reads src/").toBe(true);
    expect(read, "source files read").toBeGreaterThan(500);
    expect(offenders).toEqual([]);
  });
});
