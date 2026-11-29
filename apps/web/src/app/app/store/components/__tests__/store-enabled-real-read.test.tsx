/**
 * P237 R6 (review B of R5, MAJOR, truthfulness): the business read kept no `storeEnabled`. getBusinessById's schema
 * (lib/client.ts) did not name it and apiGet parses without passthrough, so the key the server sends
 * (sanitizeBusiness(row), column store_enabled) was dropped, and every read gave `undefined ?? true`: an unpublished
 * store loaded as Live, and Go Live with the publish refused re-read "published", wrote the label and said "Store is
 * now published!". These pins go through the real getBusinessById, updateBusiness, apiGet and apiPatch, with only
 * fetch mocked (the storefront reads and writes, which are not what is pinned, stay mocked).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useEffect } from "react";
import { render, screen, waitFor, cleanup, fireEvent, act, within } from "@testing-library/react";

const A = "biz_A";
const ok = <T,>(data: T) => ({ data, error: null });
const client = vi.hoisted(() => ({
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
// getBusinessById and updateBusiness are the real ones
vi.mock("@/lib/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/client")>()), ...client }));
// lib/api's apiGet serves other reads of the hook (not the business read); its apiPatch, which updateBusiness sends
// through, is the real one
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiGet: api.apiGet }));
vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/workspace")>()),
  refreshWorkspace: vi.fn(() => Promise.resolve(A)),
  getStoredBusinessId: vi.fn(() => A),
}));
vi.mock("@/hooks/use-app-layout", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/hooks/use-app-layout")>()), useMemberModuleLevels: () => null }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../delivery-config-panel", () => ({ DeliveryConfigPanel: () => null }));
vi.mock("../shipping-zones-panel", () => ({ ShippingZonesPanel: () => null }));
vi.mock("../qualification-config", () => ({ QualificationConfig: () => null }));
vi.mock("../hours-editor", async (importOriginal) => ({ ...(await importOriginal<typeof import("../hours-editor")>()), HoursEditor: () => null }));

import { useStoreData } from "../../hooks/use-store-data";
import { getBusinessById } from "@/lib/client";
import { OperationsMode } from "../operations-mode";
import { StoreHeaderActions } from "../store-header-actions";

const committed: { current: ReturnType<typeof useStoreData> | null } = { current: null };
function Store() {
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
      <div data-testid="page-header">
        <p>{s.storeEnabled ? "Live" : "Draft"}</p>
        <StoreHeaderActions storeEnabled={s.storeEnabled} publicUrl="" onStoreStatusChange={s.handleStoreStatusChange} saving={s.statusSaving} busy={s.statusLocked} />
      </div>
    </>
  );
}

/** The server's business row as sanitizeBusiness sends it, and whether a PATCH is refused. */
const server = { storeEnabled: false, refusePatch: false, patches: [] as unknown[] };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method ?? "GET").toUpperCase();
  if (url.endsWith(`/identity/businesses/${A}`)) {
    if (method === "PATCH") {
      server.patches.push(JSON.parse(String(init?.body ?? "null")));
      if (server.refusePatch) return json(403, { message: "Forbidden" });
      const body = JSON.parse(String(init?.body ?? "{}")) as { storeEnabled?: boolean };
      if (typeof body.storeEnabled === "boolean") server.storeEnabled = body.storeEnabled;
      return json(200, { id: A, storeEnabled: server.storeEnabled });
    }
    return json(200, { id: A, name: "Shop A", slug: "shop-a", businessHours: null, currency: "TTD", storeEnabled: server.storeEnabled });
  }
  return json(404, { message: `not mocked: ${method} ${url}` });
});

beforeEach(() => {
  server.storeEnabled = false;
  server.refusePatch = false;
  server.patches = [];
  vi.stubGlobal("fetch", fetchMock);
  client.fetchStorefrontConfig.mockImplementation(async () =>
    ok({ hero: {}, appearance: {}, merchandising: {}, promotions: {}, socialProof: {}, seo: {}, storeSettings: { storeStatus: "paused" } }));
  client.updateStorefrontConfig.mockImplementation(async (_b: string, cfg: unknown) => ok(cfg));
  client.fetchServices.mockImplementation(async () => ok([]));
  client.fetchStaff.mockImplementation(async () => ok([]));
  client.fetchAllProducts.mockImplementation(async () => ok([]));
  client.fetchStoreGraph.mockImplementation(async () => ok({ mappings: [], liveCount: 0, draftCount: 0, driftCount: 0, totalProducts: 0 }));
  client.fetchStoreReadiness.mockImplementation(async () => ({ data: null, error: "Internal server error" }));
  client.fetchStoreAnalytics.mockImplementation(async () => ({ data: null, error: "Internal server error" }));
  client.backfillStoreLinks.mockImplementation(async () => {});
  api.apiGet.mockImplementation(async () => ({ data: null, error: null }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("P237 R6: the business read keeps storeEnabled (the real getBusinessById and apiGet, fetch mocked)", () => {
  it("getBusinessById returns the storeEnabled the server sends (false and true)", async () => {
    expect((await getBusinessById(A)).data).toMatchObject({ id: A, storeEnabled: false });
    server.storeEnabled = true;
    expect((await getBusinessById(A)).data).toMatchObject({ id: A, storeEnabled: true });
  });
  it("an unpublished business loads as unpublished: the header says Draft", async () => {
    render(<Store />);
    await waitFor(() => expect(committed.current?.loading).toBe(false));
    await waitFor(() => expect(within(screen.getByTestId("page-header")).getByText(/^(Live|Draft)$/).textContent).toBe("Draft"));
    expect(committed.current?.storeEnabled).toBe(false);
  });
  it("control: a published business loads as published: the header says Live", async () => {
    server.storeEnabled = true;
    render(<Store />);
    await waitFor(() => expect(committed.current?.loading).toBe(false));
    expect(within(screen.getByTestId("page-header")).getByText(/^(Live|Draft)$/).textContent).toBe("Live");
  });
  it("Go Live on a paused, unpublished store with the publish refused: it ends Draft and Paused, says it failed, writes no label, never says published", async () => {
    server.refusePatch = true;
    render(<Store />);
    const [goLive] = await screen.findAllByRole("button", { name: "Go Live" });
    await act(async () => { fireEvent.click(goLive); });
    await waitFor(() => expect(server.patches.length).toBeGreaterThan(0));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(committed.current?.statusSaving).toBe(false));
    expect(server.storeEnabled).toBe(false);
    expect(client.updateStorefrontConfig, "the label was written though the store was not published").not.toHaveBeenCalled();
    expect(toast.success, "it said the store was published").not.toHaveBeenCalledWith("Store is now published!");
    expect(within(screen.getByTestId("page-header")).getByText(/^(Live|Draft)$/).textContent).toBe("Draft");
    expect((committed.current?.storefrontConfig as { storeSettings?: { storeStatus?: string } }).storeSettings?.storeStatus).toBe("paused");
  });
});
