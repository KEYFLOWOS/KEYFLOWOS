/**
 * CHECKOUT-GETTING-PAID review repair (CGP correctness CR-3; owner question OQ-JRN-03, recommended default): Settings >
 * Getting paid shows Cash as checkout offers it. A business that never saved Getting paid (no `cashEnabled` key) is
 * offered Cash at checkout (@keyflow/shared readGettingPaid: `cashEnabled !== false`), so the tab loads Cash as on, and
 * its first Save keeps Cash on. Only an explicit `cashEnabled: false` loads it off.
 *
 * At 9a0f20c5c the tab loaded `cashEnabled === true`: a never-saved business saw Cash off, and its first Save for any
 * reason (adding WiPay keys) wrote `cashEnabled: false`, silently taking Cash away from its customers.
 *
 *   PTC-01  never saved: the Cash card reads Connected and Save sends cashEnabled: true
 *   PTC-02  cashEnabled: false: the Cash card reads Not configured and Save sends cashEnabled: false
 *   PTC-03  cashEnabled: true: Connected, Save sends true
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { PaymentsTab } from "../payments-tab";

const BUSINESS = "biz_ptc_pay";
const json = (status: number, body: unknown) => {
  const text = JSON.stringify(body);
  return { ok: status < 300, status, statusText: "OK", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
};

let patches: Array<Record<string, unknown>> = [];

function serve(metaData: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!new URL(url, "http://localhost").pathname.endsWith(`/identity/businesses/${BUSINESS}`)) return json(404, { message: "Not stubbed" });
    if ((init?.method ?? "GET").toUpperCase() === "PATCH") {
      patches.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return json(200, { id: BUSINESS, metaData });
    }
    return json(200, { id: BUSINESS, address: "1 Frederick St", metaData });
  }));
}

beforeEach(() => {
  patches = [];
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "token-ptc");
  window.localStorage.setItem("kf_business_id", BUSINESS);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });

/** The status label on the Cash card's header. */
async function cashStatus(): Promise<string> {
  const header = (await screen.findByText("Cash / In-Person", { selector: "h3" })).closest("button")!;
  return header.textContent ?? "";
}

async function savedCash(): Promise<unknown> {
  fireEvent.click(screen.getByRole("button", { name: /Save Payment Settings/ }));
  await waitFor(() => expect(patches).toHaveLength(1));
  return (patches[0].metaData as Record<string, unknown>).cashEnabled;
}

describe("CHECKOUT-GETTING-PAID CR-3: the Cash toggle loads as checkout reads it (cashEnabled !== false)", () => {
  it("PTC-01: a business that never saved Getting paid sees Cash on, and its first Save keeps it on", async () => {
    serve({});
    render(<PaymentsTab />);
    // At 9a0f20c5c: "Not configured", and Save sent cashEnabled: false.
    await waitFor(async () => expect(await cashStatus()).toContain("Connected"));
    expect(await savedCash()).toBe(true);
  });

  it("PTC-02: an explicit cashEnabled: false loads off and saves off", async () => {
    serve({ cashEnabled: false });
    render(<PaymentsTab />);
    await screen.findByText("Cash / In-Person", { selector: "h3" });
    await new Promise((r) => setTimeout(r, 20));
    expect(await cashStatus()).toContain("Not configured");
    expect(await savedCash()).toBe(false);
  });

  it("PTC-03: cashEnabled: true loads on and saves on", async () => {
    serve({ cashEnabled: true });
    render(<PaymentsTab />);
    await waitFor(async () => expect(await cashStatus()).toContain("Connected"));
    expect(await savedCash()).toBe(true);
  });
});
