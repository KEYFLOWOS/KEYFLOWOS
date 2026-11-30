/**
 * P421 (same mechanism, found in the P419 review): Your page's workspace retry stops when the page unmounts.
 *
 * use-store-data.ts, finding no workspace, waited 1 s and read it again, then set state (switchTo, or the "Could not
 * find your workspace" error), whether or not the page was still mounted: a page left within that second still read
 * the workspace and dispatched state after unmount (and, at teardown, against a gone `window`).
 *
 *   SDT-01  RED-BEFORE  no workspace, unmounted during the 1 s wait: the workspace is not read again
 *   SDT-01b RED-BEFORE  (P421 R2, correctness review MINOR-1) the retry read fails after unmount: the fallback is
 *                       not read and nothing is set
 *   SDT-02  pin         no workspace while mounted: after the second read it still says it could not find it
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, cleanup, act } from "@testing-library/react";

const ws = vi.hoisted(() => ({
  refreshWorkspace: vi.fn(async (): Promise<string | null> => null),
  getStoredBusinessId: vi.fn((): string | null => null),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: vi.fn(async () => ({ data: null, error: null })), apiPost: vi.fn(async () => ({ data: null, error: null })) };
});
vi.mock("@/lib/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workspace")>();
  return { ...actual, refreshWorkspace: ws.refreshWorkspace, getStoredBusinessId: ws.getStoredBusinessId };
});
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }) }));

import { useStoreData } from "../use-store-data";

beforeEach(() => {
  ws.refreshWorkspace.mockReset();
  ws.refreshWorkspace.mockImplementation(async () => null);
  ws.getStoredBusinessId.mockClear();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("P421: the workspace retry stops at unmount", () => {
  it("SDT-01 RED-BEFORE: unmounted during the 1 s wait, the workspace is not read again", async () => {
    vi.useFakeTimers();
    const hook = renderHook(() => useStoreData());
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(ws.refreshWorkspace).toHaveBeenCalledTimes(1);
    hook.unmount();
    await vi.advanceTimersByTimeAsync(1500);
    expect(ws.refreshWorkspace, "a workspace read after unmount").toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount(), "timers left running after unmount").toBe(0);
  });

  it("SDT-01b RED-BEFORE: the retry read fails after unmount: the fallback is not read and nothing is set", async () => {
    vi.useFakeTimers();
    let failRetry: (e: Error) => void = () => {};
    ws.refreshWorkspace
      .mockImplementationOnce(async () => null)
      .mockImplementationOnce(() => new Promise<string | null>((_, reject) => { failRetry = reject; }));
    const hook = renderHook(() => useStoreData());
    await act(async () => { await vi.advanceTimersByTimeAsync(1010); });
    expect(ws.refreshWorkspace).toHaveBeenCalledTimes(2);
    const storedReads = ws.getStoredBusinessId.mock.calls.length;
    hook.unmount();
    failRetry(new Error("network"));
    await vi.advanceTimersByTimeAsync(10);
    expect(ws.getStoredBusinessId.mock.calls.length, "the fallback read after unmount").toBe(storedReads);
  });

  it("SDT-02 pin: mounted, the retry still runs and says it could not find the workspace", async () => {
    vi.useFakeTimers();
    const hook = renderHook(() => useStoreData());
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(ws.refreshWorkspace).toHaveBeenCalledTimes(2);
    expect(hook.result.current.loadError).toBe("Could not find your workspace. Please refresh the page.");
  });
});
