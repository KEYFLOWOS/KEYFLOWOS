/**
 * CATALOG-GAPS (FU-L-064, RND-N-JOURNEYS-RED-18 section 6 packet 1; journey B1): the product form takes stock at
 * create. Owner ruling D-402 (4), answering OQ-N-01: "the product form takes stock at create (a Stock field when the
 * mode is Tracked, written through the existing inventory door after the create)".
 *
 * WHY this test exists: B1 fills a field labelled Stock (b-catalog.spec.ts:258), and the form had none: a Tracked
 * product started with 0 in stock and the form sent the owner to Inventory. The inventory door is
 * POST /marketplace/businesses/:b/inventory { productId, warehouseId, quantity } (a SET with its stock movement); it
 * needs a warehouse, so a business with none gets one named "Main" first, through the existing warehouse door.
 *
 * Mounted as products-page.test.tsx mounts the page: the real client.ts calls, useProducts, the panel and the form;
 * only the HTTP edge (lib/api) and the workspace lookup are stubbed, and the toast.
 *
 *   STK-01  RED-BEFORE  Tracked shows a labelled Stock field; Untracked does not
 *   STK-02  RED-BEFORE  Tracked with Stock 12 and no warehouse: the product is created, then a "Main" warehouse, then
 *                       the stock is set to 12 for that product in it, in that order
 *   STK-03  RED-BEFORE  an existing warehouse is used; none is created
 *   STK-04  RED-BEFORE  a Stock that is not a whole number of 0 or more is a field error and nothing is sent
 *   STK-05  RED-BEFORE  a refused stock write keeps the created product and says the stock was not saved
 *   STK-06  control     Tracked with Stock left empty writes no stock (it starts at 0, as before)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));
const nav = vi.hoisted(() => ({ search: "" }));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: api.apiGet, apiPost: api.apiPost, apiPatch: api.apiPatch, apiDelete: api.apiDelete };
});

vi.mock("@/lib/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workspace")>();
  return {
    ...actual,
    refreshWorkspace: vi.fn(async () => BUSINESS),
    getStoredBusinessId: vi.fn(() => BUSINESS),
  };
});

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: toastError, info: vi.fn(), warning: vi.fn(), message: vi.fn() }),
  Toaster: () => null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce/products",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const BUSINESS = "biz_catalog_web_1";
const PRODUCTS_PATH = `/commerce/businesses/${BUSINESS}/products`;
const WAREHOUSES_PATH = `/marketplace/businesses/${BUSINESS}/warehouses`;
const INVENTORY_PATH = `/marketplace/businesses/${BUSINESS}/inventory`;
let warehouses: Array<{ id: string; name: string }> = [];
let inventoryAnswer: { data: unknown; error: string | null; status?: number } = { data: { id: "stock_1" }, error: null, status: 201 };

type Row = { id: string; name: string; price: number; currency: string; category: string; isActive: boolean; createdAt: string; sku?: string | null; imageUrl?: string | null; description?: string | null; duration?: number | null };

const PEPPER: Row = { id: "prod_pepper", name: "Pepper sauce", price: 45, currency: "USD", category: "PRODUCT", isActive: true, createdAt: "2026-11-20T10:00:00.000Z" };
const SORREL: Row = { id: "prod_sorrel", name: "Sorrel drink", price: 20, currency: "USD", category: "PRODUCT", isActive: true, createdAt: "2026-11-19T10:00:00.000Z" };

let rows: Row[] = [];

function envelope(data: Row[]) {
  return { data, total: data.length, page: 1, pageSize: 50, totalPages: 1 };
}

/** The page module, imported by each case (a path in a variable, so a missing page fails the case, not the file). */
const PAGE_MODULE = "../page";

async function mountPage() {
  const { default: ProductsPage } = (await import(/* @vite-ignore */ PAGE_MODULE)) as { default: React.ComponentType };
  render(<ProductsPage />);
  await screen.findByRole("heading", { name: /^products$/i });
  return ProductsPage;
}

/** The product's row on the page: the article that names it. */
function rowOf(name: string): HTMLElement {
  const rowEl = screen.getAllByRole("article").find((a) => within(a).queryByText(name));
  if (!rowEl) throw new Error(`no row names '${name}'`);
  return rowEl;
}

/** A row action: on the row, or in its More actions menu. */
async function rowAction(name: string, action: RegExp) {
  const row = rowOf(name);
  const direct = within(row).queryAllByRole("button", { name: action });
  if (direct.length) return direct[0];
  fireEvent.click(within(row).getByRole("button", { name: /more actions/i }));
  return screen.findByRole("menuitem", { name: action });
}

beforeEach(() => {
  rows = [PEPPER, SORREL];
  warehouses = [];
  inventoryAnswer = { data: { id: "stock_1" }, error: null, status: 201 };
  toastError.mockReset();
  // fetchProducts reads through client.ts's own apiGet, which calls fetch itself (not lib/api).
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://api.test.local");
    if (url.pathname.endsWith(PRODUCTS_PATH)) {
      return new Response(JSON.stringify(envelope(rows)), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ message: "not stubbed" }), { status: 404, headers: { "content-type": "application/json" } });
  }));
  nav.search = "";
  window.localStorage.clear();
  window.localStorage.setItem("kf_business_id", BUSINESS);
  window.localStorage.setItem("kf-products-view", "list");
  api.apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith(PRODUCTS_PATH)) return { data: envelope(rows), error: null };
    if (path === WAREHOUSES_PATH) return { data: warehouses, error: null };
    if (path === `/identity/businesses/${BUSINESS}`) return { data: { id: BUSINESS, name: "Hot Pepper Co", currency: "USD" }, error: null };
    return { data: null, error: null };
  });
  api.apiPost.mockImplementation(async ({ path, body }: { path: string; body: Record<string, unknown> }) => {
    if (path === PRODUCTS_PATH) {
      const created: Row = { id: "prod_new", createdAt: "2026-11-25T10:00:00.000Z", isActive: true, category: "PRODUCT", ...(body as object) } as Row;
      rows = [created, ...rows];
      return { data: created, error: null, status: 201 };
    }
    if (path === WAREHOUSES_PATH) {
      const created = { id: "wh_main", name: String(body.name) };
      warehouses = [...warehouses, created];
      return { data: created, error: null, status: 201 };
    }
    if (path === INVENTORY_PATH) return inventoryAnswer;
    return { data: null, error: "unexpected POST " + path };
  });
  api.apiPatch.mockImplementation(async (path: string, body: Record<string, unknown>) => {
    const id = path.split("/").pop();
    const prev = rows.find((r) => r.id === id);
    if (!prev) return { data: null, error: "Not found" };
    const next = { ...prev, ...body } as Row;
    rows = rows.map((r) => (r.id === id ? next : r));
    return { data: next, error: null };
  });
  api.apiDelete.mockImplementation(async (path: string) => {
    const id = path.split("/").pop();
    rows = rows.filter((r) => r.id !== id);
    return { data: { id }, error: null };
  });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const posts = () => (api.apiPost.mock.calls as Array<[{ path: string; body: Record<string, unknown> }]>).map(([c]) => c);

async function openNewProduct() {
  await mountPage();
  fireEvent.click(await screen.findByRole("button", { name: /^new product$/i }));
  const form = await screen.findByRole("dialog");
  fireEvent.change(within(form).getByLabelText(/^name/i), { target: { value: "Sponge cake" } });
  fireEvent.change(within(form).getByLabelText(/^price/i), { target: { value: "45" } });
  return form;
}

function chooseMode(form: HTMLElement, mode: "tracked" | "untracked") {
  fireEvent.change(within(form).getByLabelText(/^inventory mode/i), { target: { value: mode } });
}

const create = (form: HTMLElement) => fireEvent.click(within(form).getByRole("button", { name: /^create product$/i }));

describe("CATALOG-GAPS: stock at create (journey B1, D-402 (4))", () => {
  it("STK-01 RED-BEFORE: Tracked shows a labelled Stock field; Untracked does not", async () => {
    const form = await openNewProduct();
    chooseMode(form, "untracked");
    expect(within(form).queryByLabelText(/^stock/i)).toBeNull();
    chooseMode(form, "tracked");
    const stock = within(form).getByLabelText(/^stock/i);
    expect(stock).toHaveAttribute("type", "number");
    expect(stock).toHaveAttribute("min", "0");
    expect(stock).toHaveAttribute("step", "1");
  });

  it("STK-02 RED-BEFORE: Stock 12 with no warehouse: product, then a Main warehouse, then the stock, in that order", async () => {
    const form = await openNewProduct();
    chooseMode(form, "tracked");
    fireEvent.change(within(form).getByLabelText(/^stock/i), { target: { value: "12" } });
    create(form);
    await waitFor(() => expect(posts().map((p) => p.path)).toEqual([PRODUCTS_PATH, WAREHOUSES_PATH, INVENTORY_PATH]));
    expect(posts()[0]!.body).toMatchObject({ name: "Sponge cake", inventoryMode: "tracked" });
    expect(posts()[0]!.body).not.toHaveProperty("stock");
    expect(posts()[1]!.body).toEqual({ name: "Main" });
    expect(posts()[2]!.body).toEqual({ productId: "prod_new", warehouseId: "wh_main", quantity: 12 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toastError).not.toHaveBeenCalled();
  });

  it("STK-03 RED-BEFORE: an existing warehouse is used and none is created", async () => {
    warehouses = [{ id: "wh_shop", name: "Shop" }, { id: "wh_back", name: "Back room" }];
    const form = await openNewProduct();
    chooseMode(form, "tracked");
    fireEvent.change(within(form).getByLabelText(/^stock/i), { target: { value: "3" } });
    create(form);
    await waitFor(() => expect(posts().map((p) => p.path)).toEqual([PRODUCTS_PATH, INVENTORY_PATH]));
    expect(posts()[1]!.body).toEqual({ productId: "prod_new", warehouseId: "wh_shop", quantity: 3 });
  });

  for (const bad of ["-1", "2.5"]) {
    it(`STK-04 RED-BEFORE: Stock ${bad} is a field error and nothing is sent`, async () => {
      const form = await openNewProduct();
      chooseMode(form, "tracked");
      fireEvent.change(within(form).getByLabelText(/^stock/i), { target: { value: bad } });
      create(form);
      expect(await within(form).findByText(/stock must be a whole number/i)).toBeInTheDocument();
      expect(api.apiPost).not.toHaveBeenCalled();
    });
  }

  it("STK-05 RED-BEFORE: a refused stock write keeps the product and says the stock was not saved", async () => {
    inventoryAnswer = { data: null, error: "Forbidden", status: 403 };
    const form = await openNewProduct();
    chooseMode(form, "tracked");
    fireEvent.change(within(form).getByLabelText(/^stock/i), { target: { value: "12" } });
    create(form);
    await waitFor(() => expect(posts().map((p) => p.path)).toContain(INVENTORY_PATH));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/stock was not saved/i)));
    await waitFor(() => expect(rowOf("Sponge cake")).toBeInTheDocument());
  });

  it("STK-06 control: Tracked with Stock left empty writes no stock", async () => {
    const form = await openNewProduct();
    chooseMode(form, "tracked");
    create(form);
    await waitFor(() => expect(api.apiPost).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(posts().map((p) => p.path)).toEqual([PRODUCTS_PATH]);
  });
});
