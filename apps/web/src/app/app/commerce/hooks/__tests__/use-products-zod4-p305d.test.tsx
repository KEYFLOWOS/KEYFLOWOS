/**
 * P305d (GHSA-mrhx-c7xc-m3w5, zod 3 -> 4) on the web.
 *
 * 1. The zod the web resolves stops at a collection's size bound with one
 *    `too_big` issue (zod <4.6.6 kept one issue per failing element). See
 *    scripts/security/tests/dep-high-p305d.spec.mjs.
 * 2. The product form still shows its own message when validation fails. It
 *    read `error.errors[0]`, which zod 4 removed (`error.issues` is the list),
 *    so the save would throw instead of showing "Name is required".
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { z } from "zod";

const client = vi.hoisted(() => ({ createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn() }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));

vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, ...client };
});
vi.mock("@/lib/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workspace")>();
  return { ...actual, getStoredBusinessId: vi.fn(() => "biz_A") };
});
vi.mock("sonner", () => ({ toast }));

import { useProducts } from "../use-products";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("P305d: bounded collections fail fast on the web (zod >= 4.6.6)", () => {
  it("an array over its .max() fails with one too_big issue", () => {
    const r = z.array(z.string().email()).max(25).safeParse(Array(200_000).fill("x"));
    expect(r.success).toBe(false);
    expect(r.error?.issues).toHaveLength(1);
    expect(r.error?.issues[0]?.code).toBe("too_big");
  });
});

describe("P305d: the product form's own messages under zod 4", () => {
  it("an empty name shows 'Name is required' and nothing is sent", async () => {
    const { result } = renderHook(() => useProducts("biz_A", vi.fn() as never));
    act(() => result.current.setProductForm((f) => ({ ...f, name: "", price: "10" })));
    await act(async () => { await result.current.handleSaveProduct(); });
    expect(result.current.formError).toBe("Name is required");
    expect(client.createProduct).not.toHaveBeenCalled();
  });

  it("a zero price shows 'Price must be positive' and nothing is sent", async () => {
    const { result } = renderHook(() => useProducts("biz_A", vi.fn() as never));
    act(() => result.current.setProductForm((f) => ({ ...f, name: "Pepper sauce", price: "0" })));
    await act(async () => { await result.current.handleSaveProduct(); });
    expect(result.current.formError).toBe("Price must be positive");
    expect(client.createProduct).not.toHaveBeenCalled();
  });
});
