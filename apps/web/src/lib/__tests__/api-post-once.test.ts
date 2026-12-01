/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT R3 (board P241; review A of 7f82ff8a, MINOR): lib/api.ts apiPostOnce's own contract.
 * Its callers rely on it to send exactly the session they began in and nothing else: the sign-out push release
 * (hooks/use-push-notifications.ts) and, from R3, the sign-out's logout (hooks/use-app-layout.ts).
 *
 *   PO-01  pin  the Authorization sent is the one given, whatever is stored now (another member's token, or none)
 *   PO-02  pin  a path naming no business or a missing id is refused before anything is sent
 *   PO-03  pin  a 4xx or 5xx answer is an error (data null, the server's message), never a success
 *   PO-04  pin  a request that fails outright, or is aborted, is an error; nothing is retried
 *   PO-05  RED-BEFORE  only the two sign-out callers import it (a new caller is looked at before it ships); RED until the
 *                      logout uses it
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { join, relative } from "node:path";
import { apiPostOnce } from "../api";

type Sent = { path: string; auth: string | null; body: string | null };
let sent: Sent[] = [];
const answer = { status: 200, body: { ok: true } as unknown };

beforeEach(() => {
  sent = [];
  answer.status = 200;
  answer.body = { ok: true };
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    sent.push({ path: url.pathname, auth: new Headers(init?.headers).get("Authorization"), body: typeof init?.body === "string" ? init.body : null });
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("apiPostOnce: one POST, with the session it is given (P241 R3)", () => {
  it.each([["another member's token stored", "token-B1"], ["nothing stored", null]])("PO-01 pin: %s: the given Authorization is sent", async (_label, stored) => {
    if (stored) window.localStorage.setItem("kf_token", stored);
    const res = await apiPostOnce<{ ok: boolean }>({ path: "/identity/logout", body: { a: 1 }, authorization: "Bearer token-A1" });
    expect(res).toEqual({ data: { ok: true }, error: null });
    expect(sent).toEqual([{ path: "/identity/logout", auth: "Bearer token-A1", body: JSON.stringify({ a: 1 }) }]);
  });

  it.each([["/api/businesses//push/unsubscribe"], ["/api/businesses/undefined/push/unsubscribe"], ["/crm/businesses/b1/contacts//notes"]])(
    "PO-02 pin: %s is refused and nothing is sent",
    async (path) => {
      const res = await apiPostOnce({ path, body: {}, authorization: "Bearer token-A1" });
      expect(res.data).toBeNull();
      expect(res.error).toMatch(/No business selected|Missing id/);
      expect(sent).toEqual([]);
    },
  );

  it.each([[401, "Unauthorized"], [403, "Forbidden: no access"], [500, "Internal server error"]])("PO-03 pin: a %i is an error with the server's message", async (status, message) => {
    answer.status = status;
    answer.body = { message };
    const res = await apiPostOnce({ path: "/identity/logout", body: {}, authorization: "Bearer token-A1" });
    expect(res).toMatchObject({ data: null, error: message, status });
    expect(sent.length, "sent once, never retried").toBe(1);
  });

  it("PO-04 pin: a request that fails outright, or is aborted, is an error, and is not retried", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ path: String(input), auth: new Headers(init?.headers).get("Authorization"), body: null });
      throw new TypeError("Failed to fetch");
    });
    const failed = await apiPostOnce({ path: "/identity/logout", body: {}, authorization: "Bearer token-A1" });
    expect(failed).toMatchObject({ data: null, error: "Failed to fetch" });
    const aborter = new AbortController();
    aborter.abort();
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      return new Response("{}", { status: 200 });
    });
    const aborted = await apiPostOnce({ path: "/identity/logout", body: {}, authorization: "Bearer token-A1", signal: aborter.signal });
    expect(aborted.data).toBeNull();
    expect(aborted.error, "an aborted request is an error").toBeTruthy();
    expect(sent.length, "the failed request was not retried").toBe(1);
  });

  it("PO-05 RED-BEFORE: only the sign-out's two callers import apiPostOnce", () => {
    const SRC = join(__dirname, "..", "..");
    const importers: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "__tests__") walk(p); }
        else if (/\.(tsx?|jsx?)$/.test(e.name) && /\bapiPostOnce\b/.test(fs.readFileSync(p, "utf8"))) importers.push(relative(SRC, p).split("\\").join("/"));
      }
    };
    walk(SRC);
    expect(importers.sort()).toEqual(["hooks/use-app-layout.ts", "hooks/use-push-notifications.ts", "lib/api.ts"]);
  });
});
