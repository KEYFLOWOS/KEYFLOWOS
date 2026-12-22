/**
 * FU-L-091 (RND-C rule E): Automations cross-module workflow updates must hit
 * FlowController's actual `/api/flows/businesses/:businessId/cross-module-workflows/:workflowKey`
 * route rather than the non-existent `/flow/businesses/...` prefix.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fetchCrossModuleWorkflows, updateCrossModuleWorkflow } from "@/lib/client";

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      out.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("FU-L-091: updateCrossModuleWorkflow uses /api/flows/businesses/ prefix", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends PATCH to /api/flows/businesses/:businessId/cross-module-workflows/:workflowKey matching FlowController", async () => {
    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      calls.push({ url, method: init?.method, body: typeof init?.body === "string" ? init.body : undefined });
      return new Response(JSON.stringify({ key: "invoice_to_task", enabled: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await updateCrossModuleWorkflow({
      businessId: "biz 123",
      workflowKey: "wf/key",
      enabled: false,
      config: { delayHours: 4 },
    });

    expect(result.error).toBeNull();
    expect(result.data).toEqual({ key: "invoice_to_task", enabled: false });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe("PATCH");
    expect(new URL(calls[0]!.url, "http://localhost").pathname).toBe(
      "/api/flows/businesses/biz%20123/cross-module-workflows/wf%2Fkey",
    );
    expect(JSON.parse(calls[0]!.body ?? "{}")).toEqual({
      enabled: false,
      config: { delayHours: 4 },
    });
  });

  it("shares the same /api/flows/businesses/:businessId/cross-module-workflows prefix as fetchCrossModuleWorkflows", async () => {
    const paths: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        paths.push(new URL(url, "http://localhost").pathname);
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    await fetchCrossModuleWorkflows("biz_sync");
    await updateCrossModuleWorkflow({ businessId: "biz_sync", workflowKey: "wf_alpha", enabled: true });

    expect(paths).toEqual([
      "/api/flows/businesses/biz_sync/cross-module-workflows",
      "/api/flows/businesses/biz_sync/cross-module-workflows/wf_alpha",
    ]);
  });

  it("returns error when server refuses the workflow update", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ message: "Forbidden" }), { status: 403, statusText: "Forbidden" })),
    );

    const result = await updateCrossModuleWorkflow({
      businessId: "biz_1",
      workflowKey: "wf_1",
      enabled: true,
    });

    expect(result.data).toBeNull();
    expect(result.error).toBe("Forbidden");
  });

  it("static guard: no non-test web source file calls the broken /flow/businesses/ prefix", () => {
    const webSrc = path.resolve(__dirname, "../..");
    const offenders: string[] = [];
    for (const file of collectSourceFiles(webSrc)) {
      const content = fs.readFileSync(file, "utf8");
      if (/\/flow\/businesses\//.test(content)) {
        offenders.push(path.relative(webSrc, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
