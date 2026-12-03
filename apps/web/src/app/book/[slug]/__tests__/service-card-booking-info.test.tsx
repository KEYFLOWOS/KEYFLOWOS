/**
 * PUBLIC-BOOKING-SERVICE-INFO (FU-L-063, RND-D section 3.4; journeys F1 and F4), the service card on /book/<slug>.
 *
 * At the base the page loaded the staff list but named staff only inside the checkout (F1: "the service's staff"
 * not visible on the card), and nothing on the page showed a deposit before Place Order (F4).
 *
 * The public storefront read now carries `serviceBookingInfo` (SiteService.getPublicStorefront): per bookable
 * service, the staff who perform it ({ id, name }) and `depositDue` in minor units with its currency, computed by
 * the server's booking rule. The card prints those; the page computes no deposit of its own.
 *
 *   PBSI-W1  the card names the staff who perform the service, and not staff who do not
 *   PBSI-W2  the card shows the deposit due from the server: "Deposit" and "TTD 30.00"
 *   PBSI-W3  a service the server gives no deposit for shows none, and no staff line when none perform it
 *   PBSI-W4  without the server's info (an older server, or the read failed) the card invents nothing
 *
 * Mounted on the real page; only lib/api (the HTTP edge) and the router are stubbed.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, within } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(async () => ({ data: null, error: null })) }));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: api.apiGet, apiPost: api.apiPost };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: SLUG }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => `/book/${SLUG}`,
}));

import PublicBookingPage from "../page";

const SLUG = "sample-studio";
const BUSINESS = { id: "biz_pbsi_web", name: "Sample Studio", slug: SLUG, currency: "TTD", timezone: "America/Port_of_Spain", storeEnabled: true };

type PublicService = { id: string; name: string; description: string | null; duration: number; price: number };
type ServiceInfo = { serviceId: string; staff: Array<{ id: string; name: string }>; depositDue: number; currency: string };

const SERVICES: PublicService[] = [
  { id: "svc_cut", name: "Signature Cut", description: null, duration: 45, price: 120 },
  { id: "svc_wash", name: "Quick Wash", description: null, duration: 15, price: 40 },
];
const STAFF = [
  { id: "stf_a", name: "Stylist One" },
  { id: "stf_b", name: "Stylist Two" },
];

let serviceInfo: ServiceInfo[] | undefined;

beforeAll(() => {
  class NoopObserver {
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() { return []; }
  }
  vi.stubGlobal("IntersectionObserver", NoopObserver);
});

beforeEach(() => {
  window.localStorage.clear();
  serviceInfo = [
    { serviceId: "svc_cut", staff: [{ id: "stf_a", name: "Stylist One" }], depositDue: 3000, currency: "TTD" },
    { serviceId: "svc_wash", staff: [], depositDue: 0, currency: "TTD" },
  ];
  api.apiGet.mockImplementation(async (path: string) => {
    if (path === `/identity/businesses/slug/${SLUG}`) return { data: BUSINESS, error: null };
    if (path === `/site/storefront/public/${SLUG}`) {
      return { data: serviceInfo ? { storefront: {}, serviceBookingInfo: serviceInfo } : { storefront: {} }, error: null };
    }
    if (path === `/bookings/public/businesses/${BUSINESS.id}/services`) return { data: SERVICES, error: null };
    if (path === `/bookings/public/businesses/${BUSINESS.id}/staff`) return { data: STAFF, error: null };
    if (path === `/commerce/public/businesses/${BUSINESS.id}/products`) return { data: [], error: null };
    return { data: null, error: null };
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The card that names a service: the nearest ancestor of its title that also holds its price and its Add button. */
async function cardOf(name: string): Promise<HTMLElement> {
  const title = await screen.findByText(name, { exact: true });
  let el: HTMLElement | null = title;
  while (el && !(/TTD \d/.test(el.textContent ?? "") && el.querySelector("button"))) el = el.parentElement;
  if (!el) throw new Error(`no card for ${name}`);
  return el;
}

describe("PUBLIC-BOOKING-SERVICE-INFO: the service card on /book/<slug>", () => {
  it("PBSI-W1 the card names the staff who perform the service, and not the others", async () => {
    render(<PublicBookingPage />);
    const card = await cardOf("Signature Cut");
    expect(await within(card).findByText(/Stylist One/)).toBeInTheDocument();
    expect(within(card).queryByText(/Stylist Two/)).toBeNull();
  });

  it("PBSI-W2 the card shows the deposit due the server computed (TTD 30.00)", async () => {
    render(<PublicBookingPage />);
    const card = await cardOf("Signature Cut");
    expect(await within(card).findByText(/Deposit/)).toBeInTheDocument();
    expect(within(card).getByText(/TTD 30\.00/)).toBeInTheDocument();
  });

  it("PBSI-W3 a service with no deposit and no staff shows neither", async () => {
    render(<PublicBookingPage />);
    await cardOf("Signature Cut");
    const card = await cardOf("Quick Wash");
    expect(within(card).queryByText(/Deposit/)).toBeNull();
    expect(within(card).queryByText(/Stylist/)).toBeNull();
  });

  it("PBSI-W4 without the server's info the card invents no deposit and names no staff", async () => {
    serviceInfo = undefined;
    render(<PublicBookingPage />);
    const card = await cardOf("Signature Cut");
    expect(within(card).queryByText(/Deposit/)).toBeNull();
    expect(within(card).queryByText(/Stylist/)).toBeNull();
  });
});
