import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  search: "",
  businessId: "biz_tt_demo",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(h.search),
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => h.businessId,
}));

vi.mock("@/lib/api", () => ({
  API_BASE: "https://api.keyflowos.test",
  getAuthHeaders: () => ({ Authorization: "Bearer test-session-token" }),
}));

import ShareIntakePage from "../page";
import { MobileShareCard } from "../../key-connect/components/mobile-share-card";
import {
  clearShareCaptureMemoryForTests,
  listShareCaptures,
  putShareCapture,
} from "@/lib/share-intake-queue";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const PE_BYTES = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

beforeEach(async () => {
  h.push.mockReset();
  h.search = "";
  await clearShareCaptureMemoryForTests();
  vi.restoreAllMocks();
});

afterEach(async () => {
  cleanup();
  await clearShareCaptureMemoryForTests();
  Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
});

describe("UH-04 PWA File Share Target, Offline Queue & iOS Shortcut", () => {
  it("sw-share-intake.js intercepts POST multipart/form-data, persists zero headers/tokens, and returns 303 redirect", async () => {
    const swHelperPath = path.resolve(__dirname, "../../../../../public/sw-share-intake.js");
    const source = fs.readFileSync(swHelperPath, "utf8");

    const storedRecords: Array<Record<string, unknown>> = [];
    const fakeIndexedDB = {
      open: () => {
        const req: Record<string, unknown> = {};
        queueMicrotask(() => {
          const store = {
            put: (record: Record<string, unknown>) => {
              storedRecords.push(record);
            },
            createIndex: () => {},
          };
          const db = {
            objectStoreNames: { contains: () => false },
            createObjectStore: () => store,
            transaction: () => {
              const tx: Record<string, unknown> = {
                objectStore: () => store,
              };
              queueMicrotask(() => {
                if (typeof tx.oncomplete === "function") (tx.oncomplete as () => void)();
              });
              return tx;
            },
          };
          if (typeof req.onupgradeneeded === "function") {
            (req.onupgradeneeded as (e: unknown) => void)({ target: { result: db } });
          }
          req.result = db;
          if (typeof req.onsuccess === "function") (req.onsuccess as () => void)();
        });
        return req;
      },
    };

    const sandbox: Record<string, unknown> = {
      self: {
        crypto: { randomUUID: () => "11111111-2222-4333-8444-555555555555" },
      },
      indexedDB: fakeIndexedDB,
      Response: {
        redirect: (url: string, status: number) => ({
          status,
          headers: new Map([["location", url]]),
        }),
      },
      console,
    };
    vm.runInNewContext(source, sandbox);

    const handler = (sandbox.self as { kfHandleShareTargetPost: (req: unknown) => Promise<{ status: number; headers: Map<string, string> }> })
      .kfHandleShareTargetPost;

    const fakeFormData = new Map<string, unknown[]>();
    fakeFormData.set("title", ["Transfer Slip"]);
    fakeFormData.set("text", ["Republic Bank Transfer Paid TTD 450.00 Ref RBL-99102"]);
    fakeFormData.set("url", [""]);
    fakeFormData.set("files", [
      {
        name: "receipt.png",
        type: "image/png",
        size: PNG_BYTES.byteLength,
        arrayBuffer: async () => PNG_BYTES.buffer.slice(0),
      },
    ]);

    const fakeRequest = {
      headers: new Headers({ Authorization: "Bearer TOP_SECRET_NEVER_STORE", Cookie: "kf_session=secret" }),
      formData: async () => ({
        get: (k: string) => (fakeFormData.get(k)?.[0] ?? null),
        getAll: (k: string) => fakeFormData.get(k) ?? [],
      }),
    };

    const response = await handler(fakeRequest);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "/app/share-intake?captureId=11111111-2222-4333-8444-555555555555",
    );

    expect(storedRecords).toHaveLength(1);
    const saved = storedRecords[0];
    expect(saved.id).toBe("11111111-2222-4333-8444-555555555555");
    expect(saved.text).toBe("Republic Bank Transfer Paid TTD 450.00 Ref RBL-99102");
    expect(JSON.stringify(saved)).not.toContain("TOP_SECRET_NEVER_STORE");
    expect(JSON.stringify(saved)).not.toContain("kf_session");
    expect("headers" in saved).toBe(false);
  });

  it("hydrates SW-captured receipt offline, blocks disguised executable files, queues offline, and flushes idempotently online", async () => {
    const captureId = "cap-offline-001";
    await putShareCapture({
      id: captureId,
      title: "Bank Slip",
      text: "First Citizens Transfer Paid TTD 320.00 Ref FCB-55120",
      url: "",
      sourceApp: "pwa_share_target",
      files: [
        {
          name: "slip.png",
          type: "image/png",
          size: PNG_BYTES.byteLength,
          bytes: PNG_BYTES.buffer.slice(0),
        },
      ],
      createdAt: Date.now(),
      status: "pending",
      lastError: null,
      retryCount: 0,
    });

    h.search = `captureId=${captureId}`;
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ item: { id: "ing_1" }, deduplicated: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<ShareIntakePage />);

    // Hydrated from IndexedDB capture
    await waitFor(() => {
      expect(screen.getByTestId("share-file-valid")).toHaveTextContent("slip.png");
    });
    expect(screen.getByTestId("parsed-bank")).toHaveTextContent("First Citizens (FCB)");

    // Click send while offline -> persists locally, zero network fetch attempted
    fireEvent.click(screen.getByTestId("share-intake-send-inbox"));
    await waitFor(() => {
      expect(screen.getByTestId("share-intake-status")).toHaveTextContent(/saved offline/i);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await listShareCaptures()).toHaveLength(1);

    // Go back online -> automatic idempotent replay fires with Idempotency-Key
    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("share-intake-status")).toHaveTextContent(/synced 1 queued capture/i);
    });

    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe("https://api.keyflowos.test/data-inbox/businesses/biz_tt_demo/mobile-share");
    const calledHeaders = calledInit?.headers as Record<string, string>;
    expect(calledHeaders["Idempotency-Key"]).toBe(captureId);
    expect(calledHeaders.Authorization).toBe("Bearer test-session-token");

    await waitFor(async () => {
      expect(await listShareCaptures()).toHaveLength(0);
    });
  });

  it("rejects disguised executable files immediately in the share-intake file picker and disables upload", async () => {
    render(<ShareIntakePage />);

    const input = screen.getByTestId("share-intake-file-input") as HTMLInputElement;
    const disguisedExe = new File([PE_BYTES], "fake-invoice.pdf", { type: "application/pdf" });
    Object.defineProperty(disguisedExe, "arrayBuffer", {
      value: async () => PE_BYTES.buffer.slice(0),
    });

    fireEvent.change(input, { target: { files: [disguisedExe] } });

    await waitFor(() => {
      expect(screen.getByTestId("share-file-rejected")).toHaveTextContent(/executable/i);
    });
    expect(screen.getByTestId("share-intake-send-inbox")).toBeDisabled();
  });

  it("renders MobileShareCard in /app/key-connect with expandable iOS Shortcut recipe and zero embedded secrets", () => {
    render(<MobileShareCard businessId="biz_tt_demo" />);

    expect(screen.getByTestId("mobile-share-card")).toBeInTheDocument();
    expect(screen.queryByTestId("ios-shortcut-recipe-panel")).toBeNull();

    fireEvent.click(screen.getByTestId("toggle-ios-shortcut-recipe"));
    expect(screen.getByTestId("ios-shortcut-recipe-panel")).toBeInTheDocument();
    expect(screen.getByTestId("ios-shortcut-endpoint")).toHaveTextContent(
      "https://api.keyflowos.test/data-inbox/businesses/biz_tt_demo/mobile-share",
    );
    expect(screen.getByTestId("ios-shortcut-recipe-panel")).not.toHaveTextContent("test-session-token");
  });
});
