/**
 * P237 FU-OPS-STATUS-SAVE-RACE (launch-track, D-315). Operations' store status toggle called
 * onConfigChange("storeSettings", { storeStatus }) and then onSaveConfig() in the same tick, and the hook's
 * handleSaveConfig sent the storefrontConfig of its own render: the status just chosen was not in what was saved, so
 * the saved storefront kept the old status. A status change now saves the config with the new status.
 * Real hook (useStoreData) and real OperationsMode, wired as the Store page wires them; only lib/client's reads and
 * writes, lib/api, the workspace and toasts are stubbed (the harness is use-store-data-r7.test.tsx's).
 *
 * R1 (first review, 2 MINOR test gaps): R1-1 a change-and-save made for A after the page has switched to B sends
 * nothing (saveConfig's tenancy guard); R1-2 withConfigChange's three rules, pinned directly: "__root" merges at the
 * top, an array section (sections, faqEntries) is replaced, any other section is merged.
 *
 * R2 (D-331): R2-2 that late call also leaves B's own storefront config as it was (A's change is not applied to B's
 * local state); P280 the status toggle is disabled while a save is in flight, and a second press sends nothing.
 *
 * R3 (both reviews of R2, D-331): a store status press is one unit, handleStoreStatusChange: the config save and, when
 * the store's enabled state must follow, the store-enabled write. Nothing is shown before both succeed; a failure of
 * either (an error reply or a rejected request) shows the error, restores what was saved and leaves the screen as it
 * was; the busy state always ends (R3-1, R3-2, R3-6). One flight, even for two presses before a render (R3-3). Every
 * status control (the toggle, the Active / Paused / Coming Soon choices, the Go Live suggestion) is disabled and
 * aria-busy while a status save runs, and the toggle says "Saving..." (R3-4, R3-5, R3-10). A press before the
 * storefront read lands writes and shows nothing (R3-8); saveConfig's own tenancy guard is pinned (R3-9). The
 * console is no longer silenced here (R3-11).
 *
 * R4 (both reviews of R3, D-331; the WEDGE ruling for F6): F1 a unit's answer is applied, said and ended only while
 * its own token is the storefront write in flight (A -> B -> A; B's double press with A's unit in flight; the WEDGE:
 * A's answer on B's page changes nothing of B's). F3 a status change writes the last saved storefront with the new
 * status, never an unsaved draft, and the snapshot follows every load, save and reorder. F4 a restore that fails
 * re-reads and shows what is saved, or, if that read fails, says the status is not certain and locks every storefront
 * write until a reload. F5 a store-enabled write that fails is checked against the server before any rollback. F6 the
 * page header's Take Offline / Go Live is the same unit (store-header-status.test.tsx pins both header components).
 * F7 S1, S5-S9. F9-F11 the R2/R3 specs retitled or completed; the Store Status section is open from the start, so its
 * header is no longer clicked (that closed it, and the choices read were its frozen exit render). F12 a save, a
 * reorder and a status change share one guard. F13 the toast says published, unpublished or saved. The choices and
 * the Go Live suggestion say "Saving…".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useEffect } from "react";
import { render, renderHook, screen, waitFor, cleanup, fireEvent, act, within } from "@testing-library/react";

const A = "biz_A";
type Res<T> = { data: T | null; error: string | null };
const ok = <T,>(data: T): Res<T> => ({ data, error: null });
const failed = <T,>(): Res<T> => ({ data: null, error: "Internal server error" });
/** A request held until the test answers it. */
function held<T>() {
  let release!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { release = res; reject = rej; });
  return { promise, release, reject };
}

const ws = vi.hoisted(() => ({ businessId: "biz_A" }));
const client = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  updateBusiness: vi.fn(),
  fetchStorefrontConfig: vi.fn(),
  updateStorefrontConfig: vi.fn(),
  fetchServices: vi.fn(),
  fetchStaff: vi.fn(),
  fetchAllProducts: vi.fn(),
  fetchStoreGraph: vi.fn(),
  fetchStoreReadiness: vi.fn(),
  fetchStoreAnalytics: vi.fn(),
  backfillStoreLinks: vi.fn(),
}));
const api = vi.hoisted(() => ({ apiGet: vi.fn() }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));

vi.mock("@/lib/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/client")>()), ...client }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiGet: api.apiGet }));
vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/workspace")>()),
  refreshWorkspace: vi.fn(() => Promise.resolve(ws.businessId)),
  getStoredBusinessId: vi.fn(() => ws.businessId),
}));
vi.mock("@/hooks/use-app-layout", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/hooks/use-app-layout")>()), useMemberModuleLevels: () => null }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn() }));
vi.mock("sonner", () => ({ toast }));
// Panels of the Operations tab that read on their own; not what this pins.
vi.mock("../delivery-config-panel", () => ({ DeliveryConfigPanel: () => null }));
vi.mock("../shipping-zones-panel", () => ({ ShippingZonesPanel: () => null }));
vi.mock("../qualification-config", () => ({ QualificationConfig: () => null }));
vi.mock("../hours-editor", async (importOriginal) => ({ ...(await importOriginal<typeof import("../hours-editor")>()), HoursEditor: () => null }));

import { useStoreData, withConfigChange } from "../../hooks/use-store-data";
import type { StorefrontConfig } from "@/lib/client";
import { OperationsMode } from "../operations-mode";
import { StoreHeaderActions } from "../store-header-actions";

/** The hook as last committed by the harness (to start a save the Operations tab has no button for on screen). */
const committed: { current: ReturnType<typeof useStoreData> | null } = { current: null };
const latest = () => committed.current!;

/**
 * The Operations tab as the Store page renders it (store/page.tsx). R4 (F6): with `header`, the page header's
 * publish control too, wired as the page wires it, after the tab (so the tab's controls come first in the document).
 */
function Operations({ header = false }: { header?: boolean }) {
  const s = useStoreData();
  useEffect(() => { committed.current = s; });
  if (s.loading || !s.businessId) return <p>loading</p>;
  return (
    <>
    <OperationsMode
      businessId={s.businessId}
      storeEnabled={s.storeEnabled}
      businessHours={s.businessHours}
      storefrontConfig={s.storefrontConfig}
      onConfigChange={s.handleConfigChange}
      onSaveConfig={s.handleSaveConfig}
      onStoreStatusChange={s.handleStoreStatusChange}
      statusSaving={s.statusSaving}
      statusLocked={s.statusLocked}
      statusUncertain={s.statusUncertain}
      configSaving={s.configSaving}
      onHoursChange={s.setBusinessHours}
      onSaveHours={s.handleSaveHours}
      hoursSaving={s.hoursSaving}
      commerceProducts={s.commerceProducts}
    />
    {header && (
      <div data-testid="page-header">
        <p>{s.storeEnabled ? "Live" : "Draft"}</p>
        <StoreHeaderActions
          storeEnabled={s.storeEnabled}
          publicUrl=""
          onStoreStatusChange={s.handleStoreStatusChange}
          saving={s.statusSaving}
          busy={s.statusLocked}
        />
      </div>
    )}
    </>
  );
}

const B = "biz_B";
let storeEnabled = true;
/** R4: B, the business switched to: offline, Coming Soon, with its own hero. */
const bConfig = () => ({ hero: { headline: "B's hero" }, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "coming_soon" } });
beforeEach(() => {
  ws.businessId = A;
  storeEnabled = true;
  window.localStorage.clear();
  client.getBusinessById.mockImplementation(async (id: string) =>
    id === B
      ? ok({ id: B, name: "Shop B", slug: "shop-b", businessHours: null, storeEnabled: false })
      : ok({ id: A, name: "Shop A", slug: "shop-a", businessHours: null, storeEnabled }));
  client.updateBusiness.mockImplementation(async (b: { storeEnabled?: boolean }) => ok({ id: A, storeEnabled: b.storeEnabled }));
  client.fetchStorefrontConfig.mockImplementation(async (id: string) =>
    id === B
      ? ok(bConfig())
      : ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "active", deliveryOptions: ["pickup"] } }));
  client.updateStorefrontConfig.mockImplementation(async (_b: string, cfg: unknown) => ok(cfg));
  client.fetchServices.mockImplementation(async () => ok([]));
  client.fetchStaff.mockImplementation(async () => ok([]));
  client.fetchAllProducts.mockImplementation(async () => ok([]));
  client.fetchStoreGraph.mockImplementation(async () => ok({ mappings: [], liveCount: 0, draftCount: 0, driftCount: 0, totalProducts: 0 }));
  client.fetchStoreReadiness.mockImplementation(async () => failed());
  client.fetchStoreAnalytics.mockImplementation(async () => failed());
  client.backfillStoreLinks.mockImplementation(async () => {});
  api.apiGet.mockImplementation(async () => ({ data: null, error: null }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

const savedStatus = () => {
  const calls = client.updateStorefrontConfig.mock.calls;
  return (calls.at(-1)?.[1] as { storeSettings?: { storeStatus?: string } } | undefined)?.storeSettings?.storeStatus;
};

describe("P237: a store status change saves the status just chosen", () => {
  it("Active -> Pause: the storefront config sent has storeStatus 'paused'", async () => {
    render(<Operations />);
    const pause = await screen.findByRole("button", { name: "Pause" });
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalled());
    expect(client.updateStorefrontConfig.mock.calls.at(-1)?.[0]).toBe(A);
    expect(savedStatus(), "the save sent the status from before the change").toBe("paused");
  });
  it("the rest of the store settings are kept in what is saved (the new status is merged, not a reset)", async () => {
    render(<Operations />);
    const toggle = await screen.findByRole("button", { name: "Pause" }); // found outside act: act holds renders until it ends
    await act(async () => { fireEvent.click(toggle); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalled());
    const sent = client.updateStorefrontConfig.mock.calls.at(-1)?.[1] as { storeSettings?: Record<string, unknown> };
    expect(sent.storeSettings).toEqual({ storeStatus: "paused", deliveryOptions: ["pickup"] });
  });
  it("Paused -> Go Live: the config sent has storeStatus 'active', and the page then says Active", async () => {
    storeEnabled = false;
    client.fetchStorefrontConfig.mockImplementation(async () =>
      ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
    render(<Operations />);
    // two "Go Live" when paused (the status card's and the suggestion's); both call handleStatusChange("active")
    const [toggle] = await screen.findAllByRole("button", { name: "Go Live" }); // found outside act: act holds renders
    await act(async () => { fireEvent.click(toggle); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalled());
    expect(savedStatus()).toBe("active");
    expect(await screen.findByText(/Store Status: Active/)).toBeTruthy();
  });
  it("control: one save per change (the status is not saved twice)", async () => {
    render(<Operations />);
    const toggle = await screen.findByRole("button", { name: "Pause" }); // found outside act: act holds renders until it ends
    await act(async () => { fireEvent.click(toggle); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1);
  });
});

describe("P237 R1-1: a change-and-save made for A after a switch to B sends nothing", () => {
  it("the handler captured while A was shown, called once B is shown: no storefront config is written", async () => {
    const hook = renderHook(() => useStoreData());
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(hook.result.current.businessId).toBe(A);
    const captured = hook.result.current.handleStoreStatusChange; // A's handler
    act(() => {
      ws.businessId = "biz_B";
      window.dispatchEvent(new CustomEvent("kf:business-changed", { detail: { businessId: "biz_B" } }));
    });
    await waitFor(() => expect(hook.result.current.businessId).toBe("biz_B"));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    client.updateStorefrontConfig.mockClear();
    const bBefore = JSON.stringify(hook.result.current.storefrontConfig);
    await act(async () => { await captured("paused"); });
    expect(client.updateStorefrontConfig, "A's change was written after the page switched to B").not.toHaveBeenCalled();
    expect(client.updateBusiness, "A's store-enabled change was written after the switch").not.toHaveBeenCalled();
    // R2-2: and B's own config, as shown, is not changed by A's late call
    expect(JSON.stringify(hook.result.current.storefrontConfig), "A's change was applied to B's storefront config").toBe(bBefore);
  });
});

describe("P237 R1-2: withConfigChange", () => {
  const base = {
    hero: { headline: "Hi", imageUrl: "x" },
    sections: [{ id: "s1" }, { id: "s2" }],
    faqEntries: [{ q: "old", a: "old" }],
    storeSettings: { storeStatus: "active", deliveryOptions: ["pickup"] },
  } as unknown as StorefrontConfig;
  it('"__root" merges the updates at the top level', () => {
    const next = withConfigChange(base, "__root", { seo: { title: "T" } }) as unknown as Record<string, unknown>;
    expect(next.seo).toEqual({ title: "T" });
    expect(next.hero).toEqual({ headline: "Hi", imageUrl: "x" });
  });
  for (const key of ["sections", "faqEntries"]) {
    it(`an array section (${key}) is replaced by the updates, not merged`, () => {
      const replacement = [{ id: "only" }] as unknown as Record<string, unknown>;
      const next = withConfigChange(base, key, replacement) as unknown as Record<string, unknown>;
      expect(next[key]).toEqual([{ id: "only" }]);
      expect(Array.isArray(next[key]), `${key} became an object`).toBe(true);
    });
  }
  it("any other section is merged: its other keys are kept", () => {
    const next = withConfigChange(base, "storeSettings", { storeStatus: "paused" }) as unknown as Record<string, unknown>;
    expect(next.storeSettings).toEqual({ storeStatus: "paused", deliveryOptions: ["pickup"] });
    expect(next.hero, "another section changed").toEqual({ headline: "Hi", imageUrl: "x" });
  });
  it("a section that did not exist is created", () => {
    const next = withConfigChange(base, "promotions", { banner: "Sale" }) as unknown as Record<string, unknown>;
    expect(next.promotions).toEqual({ banner: "Sale" });
  });
  it("the config passed in is not changed (a new object is returned)", () => {
    const before = JSON.stringify(base);
    withConfigChange(base, "storeSettings", { storeStatus: "paused" });
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe("P237 R2 (P280): the status toggle waits for the save in flight", () => {
  it("while a save is in flight the toggle is disabled, and pressing it again sends no second save", async () => {
    let release!: (v: unknown) => void;
    client.updateStorefrontConfig.mockImplementation(() => new Promise((r) => { release = r; }));
    render(<Operations />);
    const pause = await screen.findByRole("button", { name: "Pause" });
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1));
    const toggle = screen.getByRole("button", { name: /Saving/ });
    expect(toggle, "the toggle can be pressed while its save is in flight").toBeDisabled();
    expect(toggle.getAttribute("aria-busy"), "the toggle does not say it is busy").toBe("true");
    await act(async () => { fireEvent.click(toggle); });
    expect(client.updateStorefrontConfig, "a second status save was sent while the first was in flight").toHaveBeenCalledTimes(1);
    await act(async () => { release(ok({})); });
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^(Pause|Go Live)$/ })[0]).toBeEnabled());
    expect(screen.queryByRole("button", { name: /Saving/ }), "the toggle still says Saving after the save").toBeNull();
  });
  // R4 F9: the suggestion is disabled mid-save (R3-10), so the press below shows that a disabled suggestion sends nothing.
  it("the Go Live suggestion is disabled, busy and says Saving mid-save, and a press on it sends no second save", async () => {
    storeEnabled = false;
    client.fetchStorefrontConfig.mockImplementation(async () =>
      ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
    // the config save held: the store stays offline, so the "Go Live" suggestion stays on screen
    let releaseConfig!: (v: unknown) => void;
    client.updateStorefrontConfig.mockImplementation((_b: string, cfg: unknown) => new Promise((r) => { releaseConfig = () => r(ok(cfg)); }));
    render(<Operations />);
    const [statusCard] = await screen.findAllByRole("button", { name: "Go Live" });
    await act(async () => { fireEvent.click(statusCard); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1));
    // R4: the suggestion says "Saving…" mid-save, as the toggle does; the toggle is the button pressed, so the other is it
    const suggestions = screen.getAllByRole("button", { name: /Saving/ }).filter((b) => b !== statusCard);
    expect(suggestions, "the Go Live suggestion does not say Saving mid-save").toHaveLength(1);
    expect(screen.getByText("Store is Offline"), "the Go Live suggestion is not on screen").toBeTruthy();
    const suggestion = suggestions[0];
    // R3-10: the suggestion is disabled and busy while the status save runs
    expect(suggestion, "the Go Live suggestion can be pressed mid-save").toBeDisabled();
    expect(suggestion!.getAttribute("aria-busy")).toBe("true");
    await act(async () => { fireEvent.click(suggestion!); });
    expect(client.updateStorefrontConfig, "the suggestion sent a second status save mid-flight").toHaveBeenCalledTimes(1);
    // R3-7: and no second store-enabled write either (the guard comes before every write): once the held config save
    // answers, the press's one store-enabled write follows, and only that one
    await act(async () => { releaseConfig(undefined); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(client.updateBusiness, "the suggestion sent a second store-enabled write mid-flight").toHaveBeenCalledTimes(1);
    expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1);
  });
});

/** The store status card's toggle (Pause or Go Live), once the page has loaded. */
const statusToggle = async () => (await screen.findAllByRole("button", { name: /^(Pause|Go Live)$/ }))[0];
const statusShown = () => screen.getByText(/^Store Status: /).textContent;

describe("P237 R3-1 / R3-2 / R3-6: a status press is one unit, and a failure leaves things as they were", () => {
  for (const [how, fail] of [
    ["an error reply", () => client.updateStorefrontConfig.mockResolvedValue({ data: null, error: "Internal server error" })],
    ["a rejected request (network drop)", () => client.updateStorefrontConfig.mockRejectedValue(new Error("network down"))],
  ] as const) {
    it(`the config save fails with ${how}: the error is said, the status shown and the store's enabled state are unchanged, and the toggle works again`, async () => {
      render(<Operations />);
      const pause = await statusToggle();
      expect(statusShown()).toBe("Store Status: Active");
      fail();
      await act(async () => { fireEvent.click(pause); });
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to save storefront config"));
      expect(statusShown(), "the card shows a status that was not saved").toBe("Store Status: Active");
      expect(client.updateBusiness, "the store was unpublished though its status was not saved").not.toHaveBeenCalled();
      const again = await statusToggle();
      await waitFor(() => expect(again, "the toggle stayed disabled after the failure").toBeEnabled());
      expect(again.getAttribute("aria-busy")).toBeNull();
      client.updateStorefrontConfig.mockImplementation(async (_b: string, cfg: unknown) => ok(cfg));
      await act(async () => { fireEvent.click(again); });
      await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    });
  }
  it("the store-enabled write fails after the config saved: the config is restored, nothing shown changes, and the error is said", async () => {
    client.updateBusiness.mockResolvedValue({ data: null, error: "Forbidden" });
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(2));
    const statuses = client.updateStorefrontConfig.mock.calls.map((c) => (c[1] as { storeSettings?: { storeStatus?: string } }).storeSettings?.storeStatus);
    expect(statuses, "the saved status was not put back").toEqual(["paused", "active"]);
    expect(statusShown()).toBe("Store Status: Active");
    expect(toast.error).toHaveBeenCalled();
    await waitFor(async () => expect(await statusToggle()).toBeEnabled());
  });
  it("the store-enabled write rejects: the same (config restored, nothing shown changes)", async () => {
    client.updateBusiness.mockRejectedValue(new Error("network down"));
    render(<Operations />);
    const toggle = await statusToggle(); // found outside act: act holds renders until it ends
    await act(async () => { fireEvent.click(toggle); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(2));
    expect(statusShown()).toBe("Store Status: Active");
  });
  it("control: both writes succeed: both are sent once, and the card then shows the new status", async () => {
    render(<Operations />);
    const toggle = await statusToggle(); // found outside act: act holds renders until it ends
    await act(async () => { fireEvent.click(toggle); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1);
    expect(client.updateBusiness).toHaveBeenCalledTimes(1);
    expect(client.updateBusiness.mock.calls[0][0]).toMatchObject({ businessId: A, storeEnabled: false });
  });
});

describe("P237 R3-3: two presses before a render send one save", () => {
  // R4 F10: the config save lands, so the store-enabled write the unit then sends is counted too.
  it("two activations in one act: one config save and one store-enabled write", async () => {
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); fireEvent.click(pause); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(client.updateStorefrontConfig, "a second press before the render sent a second save").toHaveBeenCalledTimes(1);
    expect(client.updateBusiness, "a second press before the render sent a second store-enabled write").toHaveBeenCalledTimes(1);
  });
});

describe("P237 R3-4 / R3-10: every status control waits for the status save", () => {
  it("the Active / Paused / Coming Soon choices are disabled and aria-busy mid-save", async () => {
    client.updateStorefrontConfig.mockImplementation(() => new Promise(() => {}));
    render(<Operations />);
    const toggle = await statusToggle(); // found outside act: act holds renders until it ends
    await act(async () => { fireEvent.click(toggle); });
    // R4: the section holding the choices is open from the start (defaultOpen); a click on its header closes it, and the
    // choices then read are the closing panel's last render, frozen while it animates out
    const section = screen.getByRole("button", { name: /^Store Status/ });
    expect(section.getAttribute("aria-expanded"), "the Store Status section is not open").toBe("true");
    const choices = screen.getAllByRole("button").filter((b) => /^(Active|Paused|Coming Soon)/.test(b.textContent ?? ""));
    expect(choices.length, "the status choices are not on screen").toBe(3);
    for (const c of choices) {
      expect(c, `${c.textContent} can be pressed mid-save`).toBeDisabled();
      expect(c.getAttribute("aria-busy")).toBe("true");
    }
  });
});

describe("P237 R3-8 / R4 F11: a press with no storefront read writes and shows nothing", () => {
  it("the storefront read failed: Pause sends no write and the card still shows Active", async () => {
    client.fetchStorefrontConfig.mockImplementation(async () => failed());
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(client.updateStorefrontConfig, "a status was saved over a storefront that was never read").not.toHaveBeenCalled();
    expect(client.updateBusiness).not.toHaveBeenCalled();
    expect(statusShown()).toBe("Store Status: Active");
  });
  it("R4 F11: the storefront read still in flight: a status change writes nothing and says the store is loading", async () => {
    const read = held<Res<unknown>>();
    client.fetchStorefrontConfig.mockImplementation(() => read.promise);
    const hook = renderHook(() => useStoreData());
    await waitFor(() => expect(client.fetchStorefrontConfig).toHaveBeenCalled());
    expect(hook.result.current.storefrontConfigRead).toBe(false);
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    expect(client.updateStorefrontConfig, "a status was saved before the storefront was read").not.toHaveBeenCalled();
    expect(client.updateBusiness).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith("This store is still loading. Try again in a moment.");
    await act(async () => { read.release(failed()); });
  });
});

describe("P237 R3-9: saveConfig's own tenancy guard", () => {
  it("A's handleSaveConfig, captured while A was shown and called after a switch to B, writes nothing", async () => {
    const hook = renderHook(() => useStoreData());
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    const captured = hook.result.current.handleSaveConfig; // A's
    act(() => {
      ws.businessId = "biz_B";
      window.dispatchEvent(new CustomEvent("kf:business-changed", { detail: { businessId: "biz_B" } }));
    });
    await waitFor(() => expect(hook.result.current.businessId).toBe("biz_B"));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    client.updateStorefrontConfig.mockClear();
    await act(async () => { await captured(); });
    expect(client.updateStorefrontConfig, "A's config was written after the switch to B").not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// R4 (both reviews of R3, D-331; WEDGE ruling for F6)
// ---------------------------------------------------------------------------------------------------------------------

const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
/** The page switched to another business (the workspace's kf:business-changed). */
const select = (id: string) =>
  act(() => {
    ws.businessId = id;
    window.dispatchEvent(new CustomEvent("kf:business-changed", { detail: { businessId: id } }));
  });
type Hook = { result: { current: ReturnType<typeof useStoreData> } };
/** The hook shows `id`, every read of it answered. */
async function loaded(hook: Hook, id: string) {
  await waitFor(() => expect(hook.result.current.businessId).toBe(id));
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  await waitFor(() => expect(hook.result.current.canSaveStorefront).toBe(true));
}
const statusOf = (hook: Hook) => (hook.result.current.storefrontConfig as { storeSettings?: { storeStatus?: string } }).storeSettings?.storeStatus;
const configWritesTo = (id: string) => client.updateStorefrontConfig.mock.calls.filter((c) => c[0] === id);
const sentStatuses = (id: string) => configWritesTo(id).map((c) => (c[1] as { storeSettings?: { storeStatus?: string } }).storeSettings?.storeStatus);
const header = () => screen.getByTestId("page-header");

/** A's server: what its storefront and business reads answer follows what was written (and can be made to fail). */
function mirrorA() {
  const server = { status: "active", enabled: true, configReadFails: false, businessReadFails: false };
  client.fetchStorefrontConfig.mockImplementation(async (id: string) => {
    if (id === B) return ok(bConfig());
    if (server.configReadFails) return failed();
    return ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: server.status, deliveryOptions: ["pickup"] } });
  });
  client.getBusinessById.mockImplementation(async (id: string) => {
    if (id === B) return ok({ id: B, name: "Shop B", slug: "shop-b", businessHours: null, storeEnabled: false });
    if (server.businessReadFails) return failed();
    return ok({ id: A, name: "Shop A", slug: "shop-a", businessHours: null, storeEnabled: server.enabled });
  });
  const save = async (_b: string, cfg: unknown) => {
    server.status = (cfg as { storeSettings: { storeStatus: string } }).storeSettings.storeStatus;
    return ok(cfg);
  };
  client.updateStorefrontConfig.mockImplementation(save);
  client.updateBusiness.mockImplementation(async (b: { storeEnabled?: boolean }) => {
    if (typeof b.storeEnabled === "boolean") server.enabled = b.storeEnabled;
    return ok({ id: A, storeEnabled: server.enabled });
  });
  return { server, save };
}

describe("P237 R4 F1: a status unit's answer is applied only while it is still the current unit", () => {
  it("A -> B -> A with A's first unit in flight: its late answer writes nothing more, shows nothing and does not end the second unit", async () => {
    const first = held<Res<unknown>>();
    const second = held<Res<unknown>>();
    client.updateStorefrontConfig.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1));
    select(B);
    await loaded(hook, B);
    select(A);
    await loaded(hook, A);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(2));
    expect(hook.result.current.statusSaving).toBe(true);
    await act(async () => { first.release(ok({})); });
    await tick();
    expect(client.updateBusiness, "the first unit went on writing after A was selected again").not.toHaveBeenCalled();
    expect(hook.result.current.statusSaving, "the first unit's end ended the second unit's busy state").toBe(true);
    expect(statusOf(hook), "the first unit's change was shown").toBe("active");
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    // the second unit is still in flight: a press now is refused
    await act(async () => { await hook.result.current.handleStoreStatusChange("coming_soon"); });
    expect(client.updateStorefrontConfig, "a press was let through while the second unit was in flight").toHaveBeenCalledTimes(2);
    await act(async () => { second.release(ok({})); });
    await waitFor(() => expect(hook.result.current.statusSaving).toBe(false));
    expect(client.updateBusiness).toHaveBeenCalledTimes(1);
    expect(statusOf(hook)).toBe("paused");
    expect(hook.result.current.storeEnabled).toBe(false);
  });

  it("S8: on B, a press while A's unit is in flight is sent at once; A's answer then does not end B's unit, so B's second press sends nothing", async () => {
    const a = held<Res<unknown>>();
    const b = held<Res<unknown>>();
    client.updateStorefrontConfig.mockImplementationOnce(() => a.promise).mockImplementationOnce(() => b.promise);
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1));
    select(B);
    await loaded(hook, B);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(configWritesTo(B), "B's press waited on A's unit").toHaveLength(1));
    await act(async () => { a.release(ok({})); });
    await tick();
    expect(hook.result.current.statusSaving, "A's unit ended B's busy state").toBe(true);
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    expect(configWritesTo(B), "B's second press was sent while B's unit was in flight").toHaveLength(1);
    expect(client.updateBusiness, "A's unit went on writing after the switch").not.toHaveBeenCalled();
    await act(async () => { b.release(ok({})); });
    await waitFor(() => expect(hook.result.current.statusSaving).toBe(false));
    expect(statusOf(hook)).toBe("paused");
    expect(hook.result.current.storefrontConfig.hero).toEqual({ headline: "B's hero" });
  });
});

describe("P237 R4 WEDGE: A's unit answered after the switch to B changes nothing of B's", () => {
  it("A's Go Live with both writes in flight, the page switched to B and B loaded, then answered: B's card, enabled state and toasts stay B's", async () => {
    storeEnabled = false;
    client.fetchStorefrontConfig.mockImplementation(async (id: string) =>
      id === B ? ok(bConfig()) : ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
    const cfg = held<Res<unknown>>();
    const pub = held<Res<unknown>>();
    client.updateStorefrontConfig.mockImplementationOnce(() => cfg.promise);
    client.updateBusiness.mockImplementationOnce(() => pub.promise);
    render(<Operations header />);
    const goLive = await statusToggle();
    await act(async () => { fireEvent.click(goLive); });
    await act(async () => { cfg.release(ok({})); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalledTimes(1));
    select(B);
    await waitFor(() => expect(statusShown()).toBe("Store Status: Coming Soon"));
    expect(within(header()).getByText("Draft")).toBeTruthy();
    await act(async () => { pub.release(ok({ id: A, storeEnabled: true })); });
    await tick();
    expect(statusShown(), "A's status was shown on B's page").toBe("Store Status: Coming Soon");
    expect(within(header()).getByText("Draft"), "A's enabled state was shown on B's page").toBeTruthy();
    expect(screen.getByText("Store is Offline")).toBeTruthy();
    expect(toast.success, "A's success was said on B's page").not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    expect(latest().statusSaving).toBe(false);
  });
});

describe("P237 R4 F3: a status press saves the last saved storefront, never an unsaved draft", () => {
  it("an unsaved hero draft and a Pause whose store-enabled write fails: no write carries the draft, and the draft is still on screen", async () => {
    client.updateBusiness.mockResolvedValue({ data: null, error: "Forbidden" });
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { hook.result.current.handleConfigChange("hero", { headline: "Unsaved draft" }); });
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    expect(sentStatuses(A)).toEqual(["paused", "active"]);
    for (const [, sent] of client.updateStorefrontConfig.mock.calls) {
      expect(JSON.stringify(sent), "a status write carried the unsaved draft").not.toContain("Unsaved draft");
    }
    expect(hook.result.current.storefrontConfig.hero, "the unsaved draft was lost").toEqual({ headline: "Unsaved draft" });
    expect(statusOf(hook)).toBe("active");
  });
  it("an unsaved hero draft and a Pause that succeeds: the status is saved without the draft, and the draft stays on screen", async () => {
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { hook.result.current.handleConfigChange("hero", { headline: "Unsaved draft" }); });
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    expect(sentStatuses(A)).toEqual(["paused"]);
    expect(JSON.stringify(client.updateStorefrontConfig.mock.calls[0][1]), "the status write carried the unsaved draft").not.toContain("Unsaved draft");
    expect(hook.result.current.storefrontConfig.hero).toEqual({ headline: "Unsaved draft" });
    expect(statusOf(hook)).toBe("paused");
  });
  it("a Save, then a Pause: the Pause's write carries what the Save saved (the snapshot follows every save)", async () => {
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { hook.result.current.handleConfigChange("hero", { headline: "Saved headline" }); });
    await act(async () => { await hook.result.current.handleSaveConfig(); });
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    const last = client.updateStorefrontConfig.mock.calls.at(-1)?.[1] as { hero?: { headline?: string } };
    expect(last.hero?.headline, "the Pause wrote the storefront as it was before the Save").toBe("Saved headline");
  });
  it("a reorder, then a Pause: the Pause's write keeps the saved order", async () => {
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { hook.result.current.handleReorderProducts(["p2", "p1"]); });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Display order saved"));
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    const last = client.updateStorefrontConfig.mock.calls.at(-1)?.[1] as { catalog?: { productOrder?: string[] } };
    expect(last.catalog?.productOrder, "the Pause put back the order from before the reorder").toEqual(["p2", "p1"]);
  });
});

describe("P237 R4 F4: a status that could not be put back is read again", () => {
  it("the restore fails and the re-read answers: the screen shows what the server has, and says it was refreshed", async () => {
    const { save } = mirrorA();
    client.updateBusiness.mockResolvedValue({ data: null, error: "Forbidden" });
    client.updateStorefrontConfig.mockImplementationOnce(save).mockImplementationOnce(async () => failed());
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(statusShown(), "the screen does not show the status the server has").toBe("Store Status: Paused"));
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Failed to update store status: Forbidden\. .*refreshed to show what is saved/));
    expect(within(header()).getByText("Live"), "the store's enabled state shown is not the server's").toBeTruthy();
    await waitFor(async () => expect(await statusToggle(), "the controls stayed locked though what is saved is known").toBeEnabled());
  });
  it("the restore fails and the re-read fails too: the error says the status is not certain, and the status controls stay disabled", async () => {
    const { server, save } = mirrorA();
    client.updateBusiness.mockResolvedValue({ data: null, error: "Forbidden" });
    client.updateStorefrontConfig.mockImplementationOnce(save).mockImplementationOnce(async () => {
      server.configReadFails = true;
      return failed();
    });
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/not certain/)));
    await tick();
    const toggle = await statusToggle();
    expect(toggle, "the status can be changed though what is saved is not known").toBeDisabled();
    expect(within(header()).getByRole("button", { name: /Take Offline|Go Live/ })).toBeDisabled();
    expect(screen.getByRole("alert").textContent).toMatch(/not certain/);
    await act(async () => { fireEvent.click(toggle); });
    await act(async () => { await latest().handleStoreStatusChange("coming_soon"); });
    expect(client.updateStorefrontConfig, "a status was written while what is saved is not known").toHaveBeenCalledTimes(2);
    // a Save or a reorder writes the whole storefront, the status shown in it: refused too, and said
    await act(async () => { await latest().handleSaveConfig(); });
    act(() => { latest().handleReorderProducts(["p2", "p1"]); });
    await tick();
    expect(client.updateStorefrontConfig, "a storefront write was sent while the status saved is not known").toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenCalledWith("The store's status is not certain, so nothing was saved. Refresh the page to try again.");
  });
});

describe("P237 R4 F5: a store-enabled write that fails is checked against the server", () => {
  for (const [how, answer] of [
    ["rejects (network drop)", () => Promise.reject(new Error("network down"))],
    ["answers an error", async () => ({ data: null, error: "Gateway timeout" })],
  ] as const) {
    it(`the write ${how} but the server committed it: the change is shown as made, and the status is not put back`, async () => {
      const { server } = mirrorA();
      client.updateBusiness.mockImplementation((b: { storeEnabled?: boolean }) => {
        if (typeof b.storeEnabled === "boolean") server.enabled = b.storeEnabled;
        return answer();
      });
      render(<Operations header />);
      const pause = await statusToggle();
      await act(async () => { fireEvent.click(pause); });
      await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
      await tick();
      expect(sentStatuses(A), "the status was put back though the store was unpublished").toEqual(["paused"]);
      expect(within(header()).getByText("Draft")).toBeTruthy();
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.info).toHaveBeenCalledWith("Store is now unpublished.");
    });
  }
  it("the write rejects and the server did not commit it: the business is read again, and the status is put back", async () => {
    mirrorA();
    client.updateBusiness.mockRejectedValue(new Error("network down"));
    render(<Operations header />);
    const pause = await statusToggle();
    const readsBefore = client.getBusinessById.mock.calls.length;
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(sentStatuses(A)).toEqual(["paused", "active"]));
    expect(client.getBusinessById.mock.calls.length, "the business was not read again before the rollback").toBeGreaterThan(readsBefore);
    expect(statusShown()).toBe("Store Status: Active");
    expect(within(header()).getByText("Live")).toBeTruthy();
    expect(toast.error).toHaveBeenCalledWith("Failed to update store status: network down");
  });
  it("the write rejects and the business cannot be read: the status is put back, and the error says the store's state is not certain", async () => {
    const { server } = mirrorA();
    client.updateBusiness.mockImplementation(async () => {
      server.businessReadFails = true;
      throw new Error("network down");
    });
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/not certain/)));
    expect(sentStatuses(A)).toEqual(["paused", "active"]);
    expect(await statusToggle()).toBeDisabled();
  });
});

describe("P237 R4 F6 (WEDGE ruling): the page header's publish control is the same status unit", () => {
  it("header Take Offline: the Operations card reads Paused, storeStatus 'paused' is saved, and the store is unpublished", async () => {
    render(<Operations header />);
    await statusToggle();
    await act(async () => { fireEvent.click(within(header()).getByRole("button", { name: "Take Offline" })); });
    await waitFor(() => expect(statusShown(), "the header unpublished the store but the status card still says Active").toBe("Store Status: Paused"));
    expect(savedStatus(), "the header did not save the status").toBe("paused");
    expect(client.updateBusiness).toHaveBeenCalledTimes(1);
    expect(client.updateBusiness.mock.calls[0][0]).toMatchObject({ businessId: A, storeEnabled: false });
    expect(within(header()).getByText("Draft")).toBeTruthy();
    expect(within(header()).getByRole("button", { name: "Go Live" })).toBeEnabled();
  });
  it("header Go Live on an offline store: 'active' is saved and the store is published", async () => {
    storeEnabled = false;
    client.fetchStorefrontConfig.mockImplementation(async () =>
      ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
    render(<Operations header />);
    await statusToggle();
    await act(async () => { fireEvent.click(within(header()).getByRole("button", { name: "Go Live" })); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Active"));
    expect(savedStatus()).toBe("active");
    expect(client.updateBusiness.mock.calls[0][0]).toMatchObject({ businessId: A, storeEnabled: true });
    expect(within(header()).getByText("Live")).toBeTruthy();
  });
  it("a header press during a status unit: the header control is disabled, busy and says Saving, and sends nothing", async () => {
    client.updateStorefrontConfig.mockImplementation(() => new Promise(() => {}));
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    const control = within(header()).getByRole("button", { name: /Saving/ });
    expect(control, "the header can be pressed mid-save").toBeDisabled();
    expect(control.getAttribute("aria-busy")).toBe("true");
    await act(async () => { fireEvent.click(control); });
    expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1);
    expect(client.updateBusiness).not.toHaveBeenCalled();
  });
  it("a header press during an ordinary storefront save: disabled and refused", async () => {
    client.updateStorefrontConfig.mockImplementation(() => new Promise(() => {}));
    render(<Operations header />);
    await statusToggle();
    act(() => { void latest().handleSaveConfig(); });
    const control = within(header()).getByRole("button", { name: "Take Offline" });
    expect(control).toBeDisabled();
    await act(async () => { fireEvent.click(control); });
    expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1);
    expect(client.updateBusiness).not.toHaveBeenCalled();
  });
});

describe("P237 R4 F7: the unit's remaining edges", () => {
  it("S1: a storefront save whose request rejects ends its saving state, says so, and does not reject", async () => {
    client.updateStorefrontConfig.mockRejectedValue(new Error("network down"));
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    let outcome: unknown = "pending";
    await act(async () => {
      outcome = await hook.result.current.handleSaveConfig().then(() => "resolved", () => "rejected");
    });
    expect(outcome).toBe("resolved");
    expect(hook.result.current.configSaving).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Failed to save storefront config");
  });
  it("S5: the status controls are disabled while an ordinary storefront save is in flight, and a press sends nothing", async () => {
    client.updateStorefrontConfig.mockImplementation(() => new Promise(() => {}));
    render(<Operations />);
    const toggle = await statusToggle();
    act(() => { void latest().handleSaveConfig(); });
    expect(toggle).toBeDisabled();
    await act(async () => { fireEvent.click(toggle); });
    expect(client.updateStorefrontConfig).toHaveBeenCalledTimes(1);
  });
  it("S6: Paused -> Coming Soon while unpublished sends no store-enabled write, and says 'Storefront saved!'", async () => {
    storeEnabled = false;
    client.fetchStorefrontConfig.mockImplementation(async () =>
      ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
    render(<Operations />);
    await statusToggle();
    expect(screen.getByRole("button", { name: /^Store Status/ }).getAttribute("aria-expanded")).toBe("true");
    const comingSoon = screen.getAllByRole("button").find((b) => /^Coming Soon/.test(b.textContent ?? ""));
    await act(async () => { fireEvent.click(comingSoon!); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Coming Soon"));
    await tick();
    expect(savedStatus()).toBe("coming_soon");
    expect(client.updateBusiness, "an unpublished store was written unpublished again").not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Storefront saved!");
  });
  it("S7: the business read failed and the change must unpublish the store: refused, nothing written or shown", async () => {
    client.getBusinessById.mockImplementation(async () => failed());
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await tick();
    expect(client.updateStorefrontConfig).not.toHaveBeenCalled();
    expect(client.updateBusiness).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("This business's details did not load, so nothing was saved. Refresh the page to try again.");
    expect(statusShown()).toBe("Store Status: Active");
  });
  it("S9: after a Pause the page shows the store unpublished (the badge and the Go Live suggestion)", async () => {
    render(<Operations header />);
    const pause = await statusToggle();
    expect(screen.queryByText("Store is Offline")).toBeNull();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    expect(within(header()).getByText("Draft")).toBeTruthy();
    expect(screen.getByText("Store is Offline")).toBeTruthy();
  });
});

describe("P237 R4 F12: a storefront save and a status change share one guard", () => {
  for (const order of ["save first", "status first"] as const) {
    it(`a Save and a status press in one act (${order}): one storefront write`, async () => {
      client.updateStorefrontConfig.mockImplementation(() => new Promise(() => {}));
      const hook = renderHook(() => useStoreData());
      await loaded(hook, A);
      act(() => {
        const s = hook.result.current;
        if (order === "save first") { void s.handleSaveConfig(); void s.handleStoreStatusChange("paused"); }
        else { void s.handleStoreStatusChange("paused"); void s.handleSaveConfig(); }
      });
      await tick();
      expect(client.updateStorefrontConfig, "two whole-storefront writes raced").toHaveBeenCalledTimes(1);
    });
  }
});

describe("P237 R4 F12: a reorder waits for the storefront write in flight", () => {
  it("a reorder while a status change is in flight writes nothing, keeps the order shown, and says a save is in progress", async () => {
    client.updateStorefrontConfig.mockImplementation(() => new Promise(() => {}));
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    act(() => { hook.result.current.handleReorderProducts(["p2", "p1"]); });
    await tick();
    expect(client.updateStorefrontConfig, "the reorder raced the status write").toHaveBeenCalledTimes(1);
    expect(hook.result.current.storefrontConfig.catalog?.productOrder).toBeUndefined();
    expect(toast.info).toHaveBeenCalledWith("A storefront save is in progress. Try again in a moment.");
  });
  it("a reorder in flight locks the status controls until it lands", async () => {
    const write = held<Res<unknown>>();
    client.updateStorefrontConfig.mockImplementationOnce(() => write.promise);
    render(<Operations />);
    const toggle = await statusToggle();
    act(() => { latest().handleReorderProducts(["p2", "p1"]); });
    expect(toggle, "a status press could race the reorder's write").toBeDisabled();
    await act(async () => { write.release(ok({})); });
    await waitFor(() => expect(toggle).toBeEnabled());
  });
});

describe("P237 R4 F13: the toast says what changed", () => {
  it("a Pause that unpublishes the store says 'Store is now unpublished.', not 'Storefront saved!'", async () => {
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    expect(toast.info).toHaveBeenCalledWith("Store is now unpublished.");
    expect(toast.success).not.toHaveBeenCalledWith("Storefront saved!");
  });
  it("a Go Live that publishes the store says 'Store is now published!'", async () => {
    storeEnabled = false;
    client.fetchStorefrontConfig.mockImplementation(async () =>
      ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
    render(<Operations />);
    const goLive = await statusToggle();
    await act(async () => { fireEvent.click(goLive); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Active"));
    expect(toast.success).toHaveBeenCalledWith("Store is now published!");
    expect(toast.success).not.toHaveBeenCalledWith("Storefront saved!");
  });
});

describe("P237 R4: the status choices say Saving mid-save", () => {
  it("while a status save runs the choices say Saving…, and stop once it ends", async () => {
    const cfg = held<Res<unknown>>();
    client.updateStorefrontConfig.mockImplementationOnce(() => cfg.promise);
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    expect(screen.getByRole("button", { name: /^Store Status/ }).getAttribute("aria-expanded")).toBe("true");
    const group = screen.getByRole("group", { name: "Store status" });
    expect(within(group).getByText("Saving…")).toBeTruthy();
    await act(async () => { cfg.release(ok({})); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    expect(within(screen.getByRole("group", { name: "Store status" })).queryByText("Saving…")).toBeNull();
  });
});
