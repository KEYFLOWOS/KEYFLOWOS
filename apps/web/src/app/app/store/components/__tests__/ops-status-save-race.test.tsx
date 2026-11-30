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
  it("R5 (F1): the status is sent on its own, and the server keeps the rest of the store settings (it merges them key by key)", async () => {
    const { server } = mirrorA();
    render(<Operations />);
    const toggle = await screen.findByRole("button", { name: "Pause" }); // found outside act: act holds renders until it ends
    await act(async () => { fireEvent.click(toggle); });
    await waitFor(() => expect(client.updateStorefrontConfig).toHaveBeenCalled());
    expect(client.updateStorefrontConfig.mock.calls.at(-1)?.[1], "more than the status was sent").toEqual({ storeSettings: { storeStatus: "paused" } });
    expect(server.config.storeSettings).toEqual({ storeStatus: "paused", deliveryOptions: ["pickup"] });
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
/**
 * P436 (a full-suite flake, 2026-11-30): a save is made only once this business's storefront read has landed
 * (canSaveStorefront; until then it is refused with "still loading"). The status toggle can be on screen before that
 * read lands, so a test that starts a save by hand waits for it first; otherwise, under load, the save is refused and
 * the controls are never disabled.
 */
const storefrontReadLanded = () => waitFor(() => expect(latest().canSaveStorefront, "the storefront read landed").toBe(true));

describe("P237 R3-1 / R3-2 / R3-6: a status press is one unit, and a failure leaves things as they were", () => {
  // R5 (F2): the store-enabled write comes first, the status label second
  for (const [how, fail] of [
    ["an error reply", () => client.updateStorefrontConfig.mockResolvedValue({ data: null, error: "Internal server error" })],
    ["a rejected request (network drop)", () => client.updateStorefrontConfig.mockRejectedValue(new Error("network down"))],
  ] as const) {
    it(`the label save fails with ${how} after the store was unpublished: the store is published again, nothing shown changes, the error is said, and the toggle works again`, async () => {
      render(<Operations />);
      const pause = await statusToggle();
      expect(statusShown()).toBe("Store Status: Active");
      fail();
      await act(async () => { fireEvent.click(pause); });
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to save storefront config"));
      expect(client.updateBusiness.mock.calls.map((c) => (c[0] as { storeEnabled?: boolean }).storeEnabled), "the store was not published again").toEqual([false, true]);
      expect(statusShown(), "the card shows a status that was not saved").toBe("Store Status: Active");
      expect(screen.queryByText("Store is Offline"), "the store is shown unpublished").toBeNull();
      const again = await statusToggle();
      await waitFor(() => expect(again, "the toggle stayed disabled after the failure").toBeEnabled());
      expect(again.getAttribute("aria-busy")).toBeNull();
      client.updateStorefrontConfig.mockImplementation(async (_b: string, cfg: unknown) => ok(cfg));
      await act(async () => { fireEvent.click(again); });
      await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    });
  }
  it("the store-enabled write fails (the server did not change): no label is written, nothing shown changes, and the error is said", async () => {
    client.updateBusiness.mockResolvedValue({ data: null, error: "Forbidden" });
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update store status: Forbidden"));
    expect(client.updateStorefrontConfig, "the status was labelled though the store was not unpublished").not.toHaveBeenCalled();
    expect(statusShown()).toBe("Store Status: Active");
    await waitFor(async () => expect(await statusToggle()).toBeEnabled());
  });
  it("the store-enabled write rejects: the same (no label written, nothing shown changes)", async () => {
    client.updateBusiness.mockRejectedValue(new Error("network down"));
    render(<Operations />);
    const toggle = await statusToggle(); // found outside act: act holds renders until it ends
    await act(async () => { fireEvent.click(toggle); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update store status: network down"));
    expect(client.updateStorefrontConfig).not.toHaveBeenCalled();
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

/**
 * A's server: what its storefront and business reads answer follows what was written (and can be made to fail). R5: a
 * storefront write is merged as the server merges it (site.service.ts updateStorefrontConfig: each object key merged
 * key by key into what is held, arrays and plain values replaced), so a partial write keeps everything else.
 */
function mirrorA() {
  const server = {
    config: { hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "active", deliveryOptions: ["pickup"] } } as Record<string, unknown>,
    enabled: true, configReadFails: false, businessReadFails: false,
    get status() { return (this.config.storeSettings as { storeStatus?: string } | undefined)?.storeStatus; },
  };
  client.fetchStorefrontConfig.mockImplementation(async (id: string) => {
    if (id === B) return ok(bConfig());
    if (server.configReadFails) return failed();
    return ok(JSON.parse(JSON.stringify(server.config)));
  });
  client.getBusinessById.mockImplementation(async (id: string) => {
    if (id === B) return ok({ id: B, name: "Shop B", slug: "shop-b", businessHours: null, storeEnabled: false });
    if (server.businessReadFails) return failed();
    return ok({ id: A, name: "Shop A", slug: "shop-a", businessHours: null, storeEnabled: server.enabled });
  });
  const save = async (_b: string, body: unknown) => {
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      server.config[k] = v && typeof v === "object" && !Array.isArray(v) ? { ...((server.config[k] as object) ?? {}), ...(v as object) } : v;
    }
    return ok(server.config);
  };
  client.updateStorefrontConfig.mockImplementation(save);
  client.updateBusiness.mockImplementation(async (b: { storeEnabled?: boolean }) => {
    if (typeof b.storeEnabled === "boolean") server.enabled = b.storeEnabled;
    return ok({ id: A, storeEnabled: server.enabled });
  });
  return { server, save };
}

describe("P237 R4 F1 / R5 (F2): a unit finishes its pair for its own business; only what it shows and says is gated", () => {
  it("A -> B -> A with A's first unit in flight: it still labels A, but shows nothing, says nothing, and does not end the second unit", async () => {
    const first = held<Res<unknown>>();
    const second = held<Res<unknown>>();
    client.updateBusiness.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalledTimes(1));
    select(B);
    await loaded(hook, B);
    select(A);
    await loaded(hook, A);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalledTimes(2));
    expect(hook.result.current.statusSaving).toBe(true);
    await act(async () => { first.release(ok({ id: A, storeEnabled: false })); });
    await tick();
    expect(configWritesTo(A).map((c) => c[1]), "the first unit did not finish its pair for A").toEqual([{ storeSettings: { storeStatus: "paused" } }]);
    expect(hook.result.current.statusSaving, "the first unit's end ended the second unit's busy state").toBe(true);
    expect(statusOf(hook), "the first unit's change was shown").toBe("active");
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    // the second unit is still in flight: a press now is refused
    await act(async () => { await hook.result.current.handleStoreStatusChange("coming_soon"); });
    expect(client.updateBusiness, "a press was let through while the second unit was in flight").toHaveBeenCalledTimes(2);
    await act(async () => { second.release(ok({ id: A, storeEnabled: false })); });
    await waitFor(() => expect(hook.result.current.statusSaving).toBe(false));
    expect(configWritesTo(A)).toHaveLength(2);
    expect(statusOf(hook)).toBe("paused");
    expect(hook.result.current.storeEnabled).toBe(false);
  });

  it("S8: on B, a press while A's unit is in flight is sent at once; A's unit then finishes for A without ending B's, so B's second press sends nothing", async () => {
    const a = held<Res<unknown>>();
    const b = held<Res<unknown>>();
    client.updateBusiness.mockImplementationOnce(() => a.promise);
    client.updateStorefrontConfig.mockImplementationOnce(() => b.promise);
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalledTimes(1));
    select(B);
    await loaded(hook, B);
    act(() => { void hook.result.current.handleStoreStatusChange("paused"); });
    await waitFor(() => expect(configWritesTo(B), "B's press waited on A's unit").toHaveLength(1));
    await act(async () => { a.release(ok({ id: A, storeEnabled: false })); });
    await tick();
    expect(configWritesTo(A), "A's unit did not label A").toHaveLength(1);
    expect(hook.result.current.statusSaving, "A's unit ended B's busy state").toBe(true);
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    expect(configWritesTo(B), "B's second press was sent while B's unit was in flight").toHaveLength(1);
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

describe("P237 R4 F3 / R5 (F1): a status press never writes the storefront this page holds", () => {
  it("an unsaved hero draft and a Pause whose store-enabled write fails: nothing is written to the storefront, and the draft is still on screen", async () => {
    client.updateBusiness.mockResolvedValue({ data: null, error: "Forbidden" });
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { hook.result.current.handleConfigChange("hero", { headline: "Unsaved draft" }); });
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    expect(client.updateStorefrontConfig).not.toHaveBeenCalled();
    expect(hook.result.current.storefrontConfig.hero, "the unsaved draft was lost").toEqual({ headline: "Unsaved draft" });
    expect(statusOf(hook)).toBe("active");
  });
  it("an unsaved hero draft and a Pause that succeeds: only the status is sent, and the draft stays on screen", async () => {
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { hook.result.current.handleConfigChange("hero", { headline: "Unsaved draft" }); });
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    expect(client.updateStorefrontConfig.mock.calls.map((c) => c[1])).toEqual([{ storeSettings: { storeStatus: "paused" } }]);
    expect(hook.result.current.storefrontConfig.hero).toEqual({ headline: "Unsaved draft" });
    expect(statusOf(hook)).toBe("paused");
  });
  it("R5 (F1, MAJOR): another writer saves a custom domain after this page read the storefront; a Pause sends only storeSettings.storeStatus, and the domain survives", async () => {
    const { server, save } = mirrorA();
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    // CustomDomainPanel saves on its own: updateStorefrontConfig(businessId, { customDomain })
    await save(A, { customDomain: { domain: "shop-a.example", verified: false } });
    client.updateStorefrontConfig.mockClear();
    await act(async () => { await hook.result.current.handleStoreStatusChange("paused"); });
    const sent = client.updateStorefrontConfig.mock.calls.map((c) => c[1]);
    expect(sent, "the status write carried more than the status").toEqual([{ storeSettings: { storeStatus: "paused" } }]);
    expect(Object.keys(sent[0] as object)).toEqual(["storeSettings"]);
    expect(server.config.customDomain, "the Pause wrote back the domain this page had read").toEqual({ domain: "shop-a.example", verified: false });
    expect(server.config.storeSettings).toEqual({ storeStatus: "paused", deliveryOptions: ["pickup"] });
  });
  it("R5: a reorder sends only the catalog, so another writer's domain survives it too", async () => {
    const { server, save } = mirrorA();
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    await save(A, { customDomain: { domain: "shop-a.example" } });
    client.updateStorefrontConfig.mockClear();
    act(() => { hook.result.current.handleReorderProducts(["p2", "p1"]); });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Display order saved"));
    expect(client.updateStorefrontConfig.mock.calls.map((c) => Object.keys(c[1] as object))).toEqual([["catalog"]]);
    expect(server.config.customDomain).toEqual({ domain: "shop-a.example" });
    expect((server.config.catalog as { productOrder?: string[] }).productOrder).toEqual(["p2", "p1"]);
  });
  it("R6 (MINOR): a reorder sends only the product order, so another writer's catalog setting saved after this page read it survives", async () => {
    const { server, save } = mirrorA();
    server.config.catalog = { productOrder: ["p1", "p2"], showSectionHeader: false };
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    // another writer turns the section header on after this page read the catalog
    await save(A, { catalog: { showSectionHeader: true } });
    client.updateStorefrontConfig.mockClear();
    act(() => { hook.result.current.handleReorderProducts(["p2", "p1"]); });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Display order saved"));
    expect(client.updateStorefrontConfig.mock.calls.map((c) => c[1]), "the reorder wrote back catalog keys it had read").toEqual([{ catalog: { productOrder: ["p2", "p1"] } }]);
    expect(server.config.catalog).toEqual({ productOrder: ["p2", "p1"], showSectionHeader: true });
  });
  it("R5 (F5): a reorder whose save fails says so, and the order shown goes back to the one saved before", async () => {
    client.fetchStorefrontConfig.mockImplementation(async () =>
      ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "active" }, catalog: { productOrder: ["p1", "p2"] } }));
    client.updateStorefrontConfig.mockResolvedValue({ data: null, error: "Internal server error" });
    const hook = renderHook(() => useStoreData());
    await loaded(hook, A);
    act(() => { hook.result.current.handleReorderProducts(["p2", "p1"]); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to save the display order"));
    expect(hook.result.current.storefrontConfig.catalog?.productOrder, "the unsaved order was left on screen").toEqual(["p1", "p2"]);
    expect(hook.result.current.configSaving).toBe(false);
  });
});

describe("P237 R4 F4 / R5: a label that failed after the store changed, whose undo fails too, is read again", () => {
  it("the undo fails and the re-read answers: the screen shows what the server has (unpublished, still Active), and says it was refreshed", async () => {
    const { server } = mirrorA();
    client.updateStorefrontConfig.mockResolvedValue({ data: null, error: "Internal server error" });
    client.updateBusiness.mockImplementationOnce(async (b: { storeEnabled?: boolean }) => { server.enabled = !!b.storeEnabled; return ok({ id: A }); })
      .mockImplementationOnce(async () => ({ data: null, error: "Forbidden" }));
    render(<Operations header />);
    const pause = await statusToggle();
    expect(within(header()).getByText("Live")).toBeTruthy();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Failed to save storefront config\. .*refreshed to show what is saved/)));
    expect(statusShown(), "the screen does not show the status the server has").toBe("Store Status: Active");
    // p42: the enabled state shown is the server's, read again
    expect(within(header()).getByText("Draft"), "the store's enabled state shown is not the server's").toBeTruthy();
    await waitFor(async () => expect(await statusToggle(), "the controls stayed locked though what is saved is known").toBeEnabled());
  });
  it("the undo fails and the re-read fails too: the error says the status is not certain, and every storefront write is refused", async () => {
    const { server } = mirrorA();
    client.updateStorefrontConfig.mockResolvedValue({ data: null, error: "Internal server error" });
    client.updateBusiness.mockImplementationOnce(async () => ok({ id: A }))
      .mockImplementationOnce(async () => { server.configReadFails = true; return { data: null, error: "Forbidden" }; });
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/not certain/)));
    await tick();
    const toggle = await statusToggle();
    expect(toggle, "the status can be changed though what is saved is not known").toBeDisabled();
    expect(within(header()).getByRole("button", { name: /Take Offline|Go Live/ })).toBeDisabled();
    expect(screen.getByRole("alert").textContent).toMatch(/not certain/);
    const writes = client.updateStorefrontConfig.mock.calls.length;
    await act(async () => { fireEvent.click(toggle); });
    await act(async () => { await latest().handleStoreStatusChange("coming_soon"); });
    await act(async () => { await latest().handleSaveConfig(); });
    act(() => { latest().handleReorderProducts(["p2", "p1"]); });
    await tick();
    expect(client.updateStorefrontConfig.mock.calls.length, "a storefront write was sent while the status saved is not known").toBe(writes);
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
  it("the write rejects and the server did not commit it: the business is read again, and no label is written", async () => {
    mirrorA();
    client.updateBusiness.mockRejectedValue(new Error("network down"));
    render(<Operations header />);
    const pause = await statusToggle();
    const readsBefore = client.getBusinessById.mock.calls.length;
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update store status: network down"));
    expect(client.getBusinessById.mock.calls.length, "the business was not read again").toBeGreaterThan(readsBefore);
    expect(sentStatuses(A), "the status was labelled though the store did not change").toEqual([]);
    expect(statusShown()).toBe("Store Status: Active");
    expect(within(header()).getByText("Live")).toBeTruthy();
  });
  it("the write rejects and the business cannot be read: nothing is labelled, and the error says the store's state is not certain", async () => {
    const { server } = mirrorA();
    client.updateBusiness.mockImplementation(async () => {
      server.businessReadFails = true;
      throw new Error("network down");
    });
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/not certain/)));
    expect(sentStatuses(A)).toEqual([]);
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
    client.updateBusiness.mockImplementation(() => new Promise(() => {}));
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    const control = within(header()).getByRole("button", { name: /Saving/ });
    expect(control, "the header can be pressed mid-save").toBeDisabled();
    expect(control.getAttribute("aria-busy")).toBe("true");
    await act(async () => { fireEvent.click(control); });
    // R5 (F2): the unit's own store-enabled write is the one sent; the header sent nothing more
    expect(client.updateBusiness).toHaveBeenCalledTimes(1);
    expect(client.updateStorefrontConfig).not.toHaveBeenCalled();
  });
  it("a header press during an ordinary storefront save: disabled and refused", async () => {
    client.updateStorefrontConfig.mockImplementation(() => new Promise(() => {}));
    render(<Operations header />);
    await statusToggle();
    await storefrontReadLanded();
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
    await storefrontReadLanded();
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
    // The reorder is taken only once every read of this business has landed (canSaveStorefront); the toggle can show
    // before that, so wait for it as R3's hook cases do, then check the reorder's write really went out.
    await waitFor(() => expect(latest().canSaveStorefront).toBe(true));
    act(() => { latest().handleReorderProducts(["p2", "p1"]); });
    expect(client.updateStorefrontConfig, "the reorder was refused, so this case proves nothing").toHaveBeenCalledTimes(1);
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

// ---------------------------------------------------------------------------------------------------------------------
// R5 (WEDGE review B of R4)
// ---------------------------------------------------------------------------------------------------------------------

describe("P237 R5 (F2): the store-enabled write first, then the label; a switch between them leaves A whole", () => {
  it("Pause sends the store-enabled write before the label", async () => {
    render(<Operations />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    const enabledAt = client.updateBusiness.mock.invocationCallOrder[0];
    const labelAt = client.updateStorefrontConfig.mock.invocationCallOrder[0];
    expect(enabledAt < labelAt, "the label was written before the store was unpublished").toBe(true);
  });
  it("Pause on A, held, switch to B, release: A is unpublished and labelled paused; nothing shows on B; no toast", async () => {
    const { server } = mirrorA();
    const pub = held<Res<unknown>>();
    client.updateBusiness.mockImplementationOnce((b: { storeEnabled?: boolean }) => pub.promise.then((r) => { server.enabled = !!b.storeEnabled; return r; }));
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalledTimes(1));
    select(B);
    await waitFor(() => expect(statusShown()).toBe("Store Status: Coming Soon"));
    await act(async () => { pub.release(ok({ id: A, storeEnabled: false })); });
    await tick();
    expect([server.enabled, server.status], "A was left labelled one way and published the other").toEqual([false, "paused"]);
    expect(statusShown(), "A's status was shown on B's page").toBe("Store Status: Coming Soon");
    expect(within(header()).getByText("Draft")).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("P237 R5 (F3): what A's unit shows after a switch is gated, at every step (p29, p30, p19)", () => {
  it("p29: A's store-enabled write fails, its re-read answers after the switch: nothing is shown or said on B", async () => {
    const read = held<Res<unknown>>();
    client.updateBusiness.mockResolvedValueOnce({ data: null, error: "Forbidden" });
    render(<Operations header />);
    const pause = await statusToggle();
    client.getBusinessById.mockImplementationOnce(() => read.promise);
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(client.getBusinessById).toHaveBeenCalledTimes(2));
    select(B);
    await waitFor(() => expect(statusShown()).toBe("Store Status: Coming Soon"));
    await act(async () => { read.release(ok({ id: A, name: "Shop A", slug: "shop-a", businessHours: null, storeEnabled: true })); });
    await tick();
    expect(within(header()).getByText("Draft"), "A's enabled state was shown on B's page").toBeTruthy();
    expect(toast.error, "A's failure was said on B's page").not.toHaveBeenCalled();
  });
  it("p30: A's label fails and its undo answers after the switch: B's enabled state stays B's, and nothing is said", async () => {
    const undo = held<Res<unknown>>();
    client.updateStorefrontConfig.mockResolvedValueOnce({ data: null, error: "Internal server error" });
    client.updateBusiness.mockImplementationOnce(async () => ok({ id: A, storeEnabled: false })).mockImplementationOnce(() => undo.promise);
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalledTimes(2));
    expect(client.updateBusiness.mock.calls[1][0], "the undo is not for A").toMatchObject({ businessId: A, storeEnabled: true });
    select(B);
    await waitFor(() => expect(statusShown()).toBe("Store Status: Coming Soon"));
    await act(async () => { undo.release(ok({ id: A, storeEnabled: true })); });
    await tick();
    expect(within(header()).getByText("Draft"), "A's undone state (Live) was shown on B's page").toBeTruthy();
    expect(toast.error).not.toHaveBeenCalled();
  });
  it("p19: A's undo fails and its re-read answers after the switch: B is not marked uncertain and shows B's", async () => {
    const reread = held<Res<unknown>>();
    client.updateStorefrontConfig.mockResolvedValueOnce({ data: null, error: "Internal server error" });
    client.updateBusiness.mockImplementationOnce(async () => ok({ id: A, storeEnabled: false })).mockImplementationOnce(async () => ({ data: null, error: "Forbidden" }));
    render(<Operations header />);
    const pause = await statusToggle();
    client.fetchStorefrontConfig.mockImplementationOnce(() => reread.promise);
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(client.updateBusiness).toHaveBeenCalledTimes(2));
    select(B);
    await waitFor(() => expect(statusShown()).toBe("Store Status: Coming Soon"));
    await act(async () => { reread.release(failed()); });
    await tick();
    expect(screen.queryByRole("alert"), "B was marked uncertain by A's failed re-read").toBeNull();
    expect(latest().statusUncertain).toBe(false);
    expect(statusShown()).toBe("Store Status: Coming Soon");
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("P237 R5 (F3 p43, F6): the not-certain lock belongs to the business, and clears when what is saved is read again", () => {
  /** A whose Pause fails, undo fails and re-read fails: A's status is not certain. */
  async function leaveAUncertain() {
    const m = mirrorA();
    client.updateStorefrontConfig.mockResolvedValue({ data: null, error: "Internal server error" });
    client.updateBusiness.mockImplementationOnce(async () => ok({ id: A }))
      .mockImplementationOnce(async () => { m.server.configReadFails = true; return { data: null, error: "Forbidden" }; });
    render(<Operations header />);
    const pause = await statusToggle();
    await act(async () => { fireEvent.click(pause); });
    await waitFor(() => expect(latest().statusUncertain).toBe(true));
    return m;
  }
  it("p43: A left not certain, the page switched to B: B's status controls work", async () => {
    await leaveAUncertain();
    select(B);
    await waitFor(() => expect(statusShown()).toBe("Store Status: Coming Soon"));
    expect(latest().statusUncertain, "A's lock was carried to B").toBe(false);
    expect(await statusToggle()).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("p43: A left not certain, then B whose storefront read fails (so no load of B clears it): B is not marked uncertain", async () => {
    await leaveAUncertain();
    client.fetchStorefrontConfig.mockImplementation(async () => failed());
    select(B);
    await waitFor(() => expect(latest().businessId).toBe(B));
    await waitFor(() => expect(latest().loading).toBe(false));
    expect(latest().statusUncertain, "A's lock was carried to B (the switch did not reset it)").toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("F6: A left not certain, then a load that reads both the storefront and the business answers: the lock clears", async () => {
    const { server } = await leaveAUncertain();
    server.configReadFails = false;
    await act(async () => { await latest().loadData(); });
    await waitFor(() => expect(latest().statusUncertain).toBe(false));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(await statusToggle()).toBeEnabled();
  });
  it("F6 control: a load whose storefront read fails leaves the lock, and the alert still says to refresh", async () => {
    await leaveAUncertain();
    await act(async () => { await latest().loadData(); });
    expect(latest().statusUncertain).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/Refresh the page/);
  });
});

describe("P237 R5: the header's publish control under the new order", () => {
  it("header Take Offline: the store-enabled write first, then only the status label", async () => {
    render(<Operations header />);
    await statusToggle();
    await act(async () => { fireEvent.click(within(header()).getByRole("button", { name: "Take Offline" })); });
    await waitFor(() => expect(statusShown()).toBe("Store Status: Paused"));
    expect(client.updateBusiness.mock.invocationCallOrder[0]).toBeLessThan(client.updateStorefrontConfig.mock.invocationCallOrder[0]);
    expect(client.updateStorefrontConfig.mock.calls.map((c) => c[1])).toEqual([{ storeSettings: { storeStatus: "paused" } }]);
  });
  it("header Go Live whose label fails: the store is unpublished again, and the header still says Go Live", async () => {
    storeEnabled = false;
    client.fetchStorefrontConfig.mockImplementation(async () =>
      ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
    client.updateStorefrontConfig.mockResolvedValue({ data: null, error: "Internal server error" });
    render(<Operations header />);
    await statusToggle();
    await act(async () => { fireEvent.click(within(header()).getByRole("button", { name: "Go Live" })); });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to save storefront config"));
    expect(client.updateBusiness.mock.calls.map((c) => (c[0] as { storeEnabled?: boolean }).storeEnabled)).toEqual([true, false]);
    expect(within(header()).getByRole("button", { name: "Go Live" })).toBeEnabled();
    expect(within(header()).getByText("Draft")).toBeTruthy();
  });
});
