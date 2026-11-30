/**
 * FU-CONTACTS-OPEN-DOORS (board P347; journey C4, "every door to a customer opens /app/crm/contacts/<id>"): the
 * links to a customer that point at /app/crm?contactId= or /app/crm/contacts?contactId=. Nothing reads that
 * parameter (the Customers list opens with no one selected), so each must name the customer's own page.
 *
 *   LD-01  RED-BEFORE  "Referred by" with the referrer's id, in a panel given no selection callback, opens the
 *                      referrer's page
 *   LD-02  RED-BEFORE  "Referred by" with a name only that matches a related contact, and no callback, opens that
 *                      contact's page
 *   LD-03  RED-BEFORE  a related contact under "More details", with no callback, opens that contact's page
 *   LD-04  control     with a selection callback (the Customers page's side panel), "Referred by" and a related
 *                      contact call it and navigate nowhere; a name-only referrer with no match still searches
 *   LD-05  RED-BEFORE  the deals board's contact link names /app/crm/contacts/<id>
 *   LD-06  RED-BEFORE  the deals list's contact link names /app/crm/contacts/<id>
 *   LD-07  RED-BEFORE  the account page's contact links name /app/crm/contacts/<id>
 *
 * The components render for real; only fetch, the Next router, the toaster and the email composer are stubbed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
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

import { ContactDetailInfo } from "@/components/contacts/contact-detail-info";
import type { ContactDetailData } from "@/components/contacts/contact-detail";
import { DealsBoardView } from "../deals/deals-board-view";
import { DealsListView } from "../deals/deals-list-view";
import AccountDetailPage from "../accounts/[accountId]/page";
import type { Deal, DealStage } from "@/lib/client";

const BIZ = "biz_ld";
const ADA = { id: "c_ld_ada", firstName: "Ada", lastName: "Byron", email: "ada@ld.test", status: "CLIENT" };
const BEN = { id: "c_ld_ben", firstName: "Ben", lastName: "Baker", email: "ben@ld.test", status: "LEAD" };
const pushes = () => nav.router.push.mock.calls.map(([to]) => String(to));

beforeEach(() => {
  nav.router.push.mockClear();
  nav.params = {};
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "ld-token");
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  await settle(50);
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function contact(custom: Record<string, unknown>): ContactDetailData {
  return { id: "c_ld_cat", firstName: "Cat", lastName: "Cole", status: "LEAD", custom } as ContactDetailData;
}

describe("FU-CONTACTS-OPEN-DOORS: the contact panel's doors to another customer", () => {
  it("LD-01 RED-BEFORE: 'Referred by' with the referrer's id and no callback opens the referrer's page", () => {
    render(<ContactDetailInfo contact={contact({ referredBy: "Ada Byron", referredById: ADA.id })} businessId={BIZ} />);
    fireEvent.click(screen.getByRole("button", { name: /referred by ada byron/i }));
    expect(pushes()).toEqual([`/app/crm/contacts/${ADA.id}`]);
  });

  it("LD-02 RED-BEFORE: a name-only referrer that matches a related contact, with no callback, opens that contact's page", () => {
    render(<ContactDetailInfo contact={contact({ referredBy: "Ada Byron" })} relatedContacts={[ADA, BEN]} businessId={BIZ} />);
    fireEvent.click(screen.getByRole("button", { name: /referred by ada byron/i }));
    expect(pushes()).toEqual([`/app/crm/contacts/${ADA.id}`]);
  });

  it("LD-03 RED-BEFORE: a related contact under 'More details', with no callback, opens that contact's page", () => {
    render(<ContactDetailInfo contact={contact({})} relatedContacts={[ADA, BEN]} businessId={BIZ} />);
    fireEvent.click(screen.getByRole("button", { name: /more details/i }));
    fireEvent.click(screen.getByRole("button", { name: /ben baker/i }));
    expect(pushes()).toEqual([`/app/crm/contacts/${BEN.id}`]);
  });

  it("LD-04 control: with a selection callback the panel selects in place and navigates nowhere; an unmatched name still searches", () => {
    const onSelect = vi.fn();
    const { unmount } = render(
      <ContactDetailInfo contact={contact({ referredBy: "Ada Byron", referredById: ADA.id })} relatedContacts={[ADA, BEN]} onSelectRelatedContact={onSelect} businessId={BIZ} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /referred by ada byron/i }));
    fireEvent.click(screen.getByRole("button", { name: /more details/i }));
    fireEvent.click(screen.getByRole("button", { name: /ben baker/i }));
    expect(onSelect.mock.calls).toEqual([[ADA.id], [BEN.id]]);
    expect(pushes()).toEqual([]);
    unmount();
    render(<ContactDetailInfo contact={contact({ referredBy: "Dee Dunn" })} relatedContacts={[ADA]} businessId={BIZ} />);
    fireEvent.click(screen.getByRole("button", { name: /referred by dee dunn/i }));
    expect(pushes()).toEqual(["/app/crm/contacts?search=Dee%20Dunn"]);
  });
});

const AT = "2026-11-28T00:00:00.000Z";
const STAGE: DealStage = {
  id: "st_ld", businessId: BIZ, name: "Qualified", slug: "qualified", position: 0,
  category: "OPEN", isDefault: true, archivedAt: null, createdAt: AT, updatedAt: AT,
};
const DEAL: Deal = {
  businessId: BIZ, currency: "TTD", stageId: STAGE.id, stage: STAGE, status: "OPEN", tags: [], createdAt: AT, updatedAt: AT,
  id: "deal_ld", title: "LD deal", value: 900, contactId: ADA.id,
  contact: { id: ADA.id, firstName: "Ada", lastName: "Byron", displayName: null, email: ADA.email },
};

describe("FU-CONTACTS-OPEN-DOORS: deal and account links to a customer", () => {
  it("LD-05 RED-BEFORE: the deals board's contact link names /app/crm/contacts/<id>", () => {
    render(<DealsBoardView businessId={BIZ} deals={[DEAL]} stages={[STAGE]} reasons={[]} onChanged={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Ada Byron" }).getAttribute("href")).toBe(`/app/crm/contacts/${ADA.id}`);
  });

  it("LD-06 RED-BEFORE: the deals list's contact link names /app/crm/contacts/<id>", () => {
    render(<DealsListView businessId={BIZ} loading={false} deals={[DEAL]} stages={[STAGE]} reasons={[]} onChanged={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Ada Byron" }).getAttribute("href")).toBe(`/app/crm/contacts/${ADA.id}`);
  });

  it("LD-07 RED-BEFORE: the account page's contact links name /app/crm/contacts/<id>", async () => {
    nav.params = { accountId: "acc_ld" };
    const person = (c: typeof ADA) => ({
      id: c.id, firstName: c.firstName, lastName: c.lastName, displayName: null, email: c.email, phone: null, jobTitle: null,
      lifecycleStage: null, relationshipHealth: null, ownerId: null, lastInteractionAt: null, nextActionAt: null, nextActionType: null, leadScore: null,
    });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (pathname === `/crm/businesses/${BIZ}/accounts/acc_ld`) {
        return json(200, {
          account: { id: "acc_ld", businessId: BIZ, name: "LD Holdings", domain: null, industry: null, createdAt: AT, updatedAt: AT },
          contacts: [person(ADA), person(BEN)],
          deals: [],
          recentEvents: [],
          rollup: { contactCount: 2, dealCount: 0, openDealCount: 0, wonDealCount: 0, lostDealCount: 0, openDealValue: 0, lifetimeRevenue: 0, currency: "TTD", winRate: 0, eventsPerMonth: 0, lastActivityAt: null, nextAction: null },
        });
      }
      return json(404, { statusCode: 404, message: `not stubbed: ${pathname}` });
    }));
    render(<AccountDetailPage />);
    const ada = await screen.findByRole("link", { name: "Ada Byron" }, { timeout: 4000 });
    const table = ada.closest("table") as HTMLElement;
    expect(within(table).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      `/app/crm/contacts/${ADA.id}`,
      `/app/crm/contacts/${BEN.id}`,
    ]);
  });
});
