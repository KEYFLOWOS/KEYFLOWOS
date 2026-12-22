import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

vi.mock("@/lib/workspace", () => ({
  refreshAccessToken: vi.fn().mockResolvedValue(false),
}));

import {
  API_BASE,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPostOnce,
  apiPostSimple,
  apiPut,
  fetchWithAuthRetry,
} from "@/lib/api";
import { getWritesInFlightCount } from "@/lib/in-flight-writes";
import { refreshAccessToken } from "@/lib/workspace";

const BIZ_ID = "11111111-1111-4111-8111-111111111111";
const PROD_ID = "22222222-2222-4222-8222-222222222222";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function dispatchBeforeUnload(): boolean {
  const ev = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

describe("FU-PRODUCT-FORM-LEAVE-WHILE-SAVING: transport in-flight write count & census", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    expect(getWritesInFlightCount()).toBe(0);
  });

  const countedCases: Array<{
    name: string;
    invoke: () => Promise<unknown>;
    hasTimeout: boolean;
  }> = [
    {
      name: "apiPost",
      invoke: () => apiPost({ path: `/commerce/businesses/${BIZ_ID}/products`, body: { name: "A" } }),
      hasTimeout: true,
    },
    {
      name: "apiPostSimple",
      invoke: () => apiPostSimple(`/commerce/businesses/${BIZ_ID}/products`, { name: "A" }),
      hasTimeout: true,
    },
    {
      name: "apiPatch",
      invoke: () => apiPatch(`/commerce/businesses/${BIZ_ID}/products/${PROD_ID}`, { name: "B" }),
      hasTimeout: true,
    },
    {
      name: "apiPut",
      invoke: () => apiPut(`/commerce/businesses/${BIZ_ID}/products/${PROD_ID}`, { name: "C" }),
      hasTimeout: true,
    },
    {
      name: "apiDelete",
      invoke: () => apiDelete(`/commerce/businesses/${BIZ_ID}/products/${PROD_ID}`),
      hasTimeout: true,
    },
    {
      name: "fetchWithAuthRetry (POST)",
      invoke: () =>
        fetchWithAuthRetry(`${API_BASE}/commerce/businesses/${BIZ_ID}/products`, {
          method: "POST",
          body: JSON.stringify({ name: "D" }),
        }),
      hasTimeout: false,
    },
  ];

  for (const tc of countedCases) {
    it(`${tc.name} increments count while pending (including across 401 refresh re-send) and drops on settle`, async () => {
      const first = deferred<Response>();
      const second = deferred<Response>();
      let attempt = 0;
      vi.mocked(refreshAccessToken).mockResolvedValueOnce(true);
      vi.stubGlobal(
        "fetch",
        vi.fn(() => {
          attempt += 1;
          return attempt === 1 ? first.promise : second.promise;
        }),
      );

      const pending = tc.invoke();
      expect(getWritesInFlightCount()).toBe(1);
      expect(dispatchBeforeUnload()).toBe(true);

      // 401 triggers refresh + retry: count stays 1 throughout.
      first.resolve(jsonRes({ message: "Unauthorized" }, 401));
      await vi.waitFor(() => expect(attempt).toBe(2));
      expect(getWritesInFlightCount()).toBe(1);
      expect(dispatchBeforeUnload()).toBe(true);

      second.resolve(jsonRes({ ok: true }, 200));
      await pending;
      expect(getWritesInFlightCount()).toBe(0);
      expect(dispatchBeforeUnload()).toBe(false);
    });

    it(`${tc.name} releases count when fetch rejects or throws synchronously`, async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")));
      await tc.invoke().catch(() => {});
      expect(getWritesInFlightCount()).toBe(0);

      vi.stubGlobal(
        "fetch",
        vi.fn(() => {
          throw new Error("sync boom");
        }),
      );
      await tc.invoke().catch(() => {});
      expect(getWritesInFlightCount()).toBe(0);
    });

    if (tc.hasTimeout) {
      it(`${tc.name} releases count when the 30s attempt timeout aborts fetch`, async () => {
        vi.useFakeTimers();
        vi.stubGlobal(
          "fetch",
          vi.fn((_url: string, init?: RequestInit) => {
            return new Promise<Response>((_res, rej) => {
              init?.signal?.addEventListener("abort", () => {
                rej(new DOMException("Aborted", "AbortError"));
              });
            });
          }),
        );

        const pending = tc.invoke();
        expect(getWritesInFlightCount()).toBe(1);
        await vi.advanceTimersByTimeAsync(31_000);
        await pending;
        expect(getWritesInFlightCount()).toBe(0);
      });
    }
  }

  it("refused unsendableRequest never counts, apiGet never counts, and opt-outs never count", async () => {
    const gate = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(() => gate.promise));

    // Unsendable request refused before network
    const refused = await apiPost({ path: "/commerce/businesses//products", body: {} });
    expect(refused.error).toBe("No business selected");
    expect(getWritesInFlightCount()).toBe(0);

    // apiGet never counts
    const getPending = apiGet(`/commerce/businesses/${BIZ_ID}/products`);
    expect(getWritesInFlightCount()).toBe(0);

    // apiPost with nonMutating: true never counts
    const nonMutatingPending = apiPost({
      path: `/commerce/businesses/${BIZ_ID}/ai/suggest`,
      body: { prompt: "x" },
      nonMutating: true,
    });
    expect(getWritesInFlightCount()).toBe(0);

    // apiPost with init.method GET/HEAD/OPTIONS (any casing) never counts (FU-PRODUCT-FORM-LEAVE-NOTES)
    const getViaPostPending = apiPost({
      path: `/commerce/businesses/${BIZ_ID}/products`,
      init: { method: "GET" },
    });
    const lowerGetViaPostPending = apiPost({
      path: `/commerce/businesses/${BIZ_ID}/products`,
      init: { method: "get" },
    });
    const headViaPostPending = apiPost({
      path: `/commerce/businesses/${BIZ_ID}/products`,
      init: { method: "head" },
    });
    const optionsViaPostPending = apiPost({
      path: `/commerce/businesses/${BIZ_ID}/products`,
      init: { method: "OPTIONS" },
    });
    expect(getWritesInFlightCount()).toBe(0);

    // apiPostOnce never counts (sign-out push release, SEC-PFL-4)
    const oncePending = apiPostOnce({
      path: `/identity/businesses/${BIZ_ID}/push/release`,
      body: {},
      authorization: "Bearer tok",
    });
    expect(getWritesInFlightCount()).toBe(0);

    // fetchWithAuthRetry with GET/HEAD/OPTIONS or nonMutating never counts
    const authGetPending = fetchWithAuthRetry(`${API_BASE}/commerce/businesses/${BIZ_ID}/products`, {
      method: "GET",
    });
    const authOptionsPending = fetchWithAuthRetry(`${API_BASE}/commerce/businesses/${BIZ_ID}/products`, {
      method: "options",
    });
    const authOptOutPending = fetchWithAuthRetry(
      `${API_BASE}/commerce/businesses/${BIZ_ID}/ai/suggest`,
      { method: "POST", body: "{}" },
      { nonMutating: true },
    );
    expect(getWritesInFlightCount()).toBe(0);

    gate.resolve(jsonRes({ ok: true }, 200));
    await Promise.all([
      getPending,
      nonMutatingPending,
      getViaPostPending,
      lowerGetViaPostPending,
      headViaPostPending,
      optionsViaPostPending,
      oncePending,
      authGetPending,
      authOptionsPending,
      authOptOutPending,
    ]);
    expect(getWritesInFlightCount()).toBe(0);
  });

  it("Guard 1 transport census: every request-sending export in lib/api.ts is explicitly classified", () => {
    const apiSource = fs.readFileSync(path.resolve(__dirname, "..", "api.ts"), "utf8");
    const exportedFunctions = [...apiSource.matchAll(/^export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/gm)].map(
      (m) => m[1],
    );

    const COUNTED_WRITE_TRANSPORTS = new Set([
      "apiPost",
      "apiPostSimple",
      "apiPatch",
      "apiPut",
      "apiDelete",
      "fetchWithAuthRetry",
    ]);

    const UNCOUNTED_EXPORTS: Record<string, string> = {
      apiGet: "Read-only GET transport.",
      apiPostOnce: "Deliberately uncounted sign-out/push-release one-shot POST (SEC-PFL-4).",
      emitUnauthorizedEvent: "Event helper, sends no network request.",
      isPlanLimitError: "Type guard helper, sends no network request.",
      providerUnavailableOf: "Response inspector helper, sends no network request.",
    };

    const unclassified = exportedFunctions.filter(
      (fn) => !COUNTED_WRITE_TRANSPORTS.has(fn) && !(fn in UNCOUNTED_EXPORTS),
    );
    expect(unclassified).toEqual([]);
  });

  it("Guard 2 AST opt-out census (FU-PRODUCT-FORM-LEAVE-NOTES): catches all non-literal nonMutating forms and verifies zero unaudited production opt-outs", () => {
    const ASSIGNMENT_OPERATORS = new Set<ts.SyntaxKind>([
      ts.SyntaxKind.EqualsToken,
      ts.SyntaxKind.BarBarEqualsToken,
      ts.SyntaxKind.AmpersandAmpersandEqualsToken,
      ts.SyntaxKind.QuestionQuestionEqualsToken,
    ]);

    const findNonMutatingOptOutsInSource = (filePath: string, sourceText: string): number[] => {
      const scriptKind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
      const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, false, scriptKind);
      const lines: number[] = [];
      const stringBindings = new Map<string, Set<string>>();

      const unwrap = (expr: ts.Expression): ts.Expression => {
        let cur = expr;
        while (
          ts.isParenthesizedExpression(cur) ||
          ts.isAsExpression(cur) ||
          ts.isSatisfiesExpression(cur) ||
          ts.isNonNullExpression(cur)
        ) {
          cur = cur.expression;
        }
        return cur;
      };

      const resolveStaticStrings = (expr: ts.Expression, depth = 0): Set<string> => {
        if (depth > 8) return new Set();
        const cur = unwrap(expr);
        if (ts.isStringLiteral(cur) || ts.isNoSubstitutionTemplateLiteral(cur)) return new Set([cur.text]);
        if (ts.isIdentifier(cur)) return new Set(stringBindings.get(cur.text) ?? []);
        if (ts.isBinaryExpression(cur) && cur.operatorToken.kind === ts.SyntaxKind.PlusToken) {
          const left = resolveStaticStrings(cur.left, depth + 1);
          const right = resolveStaticStrings(cur.right, depth + 1);
          const out = new Set<string>();
          for (const l of left) {
            for (const r of right) out.add(l + r);
          }
          return out;
        }
        return new Set();
      };

      const collectBindings = (node: ts.Node) => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
          const resolved = resolveStaticStrings(node.initializer);
          if (resolved.size > 0) {
            const existing = stringBindings.get(node.name.text) ?? new Set<string>();
            for (const val of resolved) existing.add(val);
            stringBindings.set(node.name.text, existing);
          }
        }
        ts.forEachChild(node, collectBindings);
      };
      collectBindings(sf);

      const isNonMutatingPropName = (name: ts.PropertyName): boolean => {
        if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
          return name.text === "nonMutating";
        }
        if (ts.isComputedPropertyName(name)) {
          return resolveStaticStrings(name.expression).has("nonMutating");
        }
        return false;
      };

      const record = (node: ts.Node) => {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        lines.push(line + 1);
      };

      const visit = (node: ts.Node) => {
        if (ts.isPropertyAssignment(node) && isNonMutatingPropName(node.name)) {
          // Explicit `nonMutating: false` keeps the write counted; every other value (true, variable, expression) opts out or may opt out.
          if (node.initializer.kind !== ts.SyntaxKind.FalseKeyword) {
            record(node);
          }
        } else if (ts.isShorthandPropertyAssignment(node) && node.name.text === "nonMutating") {
          record(node);
        } else if (
          ts.isBinaryExpression(node) &&
          ASSIGNMENT_OPERATORS.has(node.operatorToken.kind) &&
          node.right.kind !== ts.SyntaxKind.FalseKeyword
        ) {
          if (ts.isPropertyAccessExpression(node.left) && node.left.name.text === "nonMutating") {
            record(node);
          } else if (
            ts.isElementAccessExpression(node.left) &&
            resolveStaticStrings(node.left.argumentExpression).has("nonMutating")
          ) {
            record(node);
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sf);
      return lines;
    };

    // Planted negative controls: every non-literal/computed/identifier-key/logical-assignment form is flagged, while explicit false and prose are clean.
    expect(findNonMutatingOptOutsInSource("sample.ts", "apiPost({ path: '/x', nonMutating: true });")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "const flag = true; apiPost({ path: '/x', nonMutating: flag });")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "const nonMutating = true; apiPost({ path: '/x', nonMutating });")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "apiPost({ path: '/x', ['nonMutating']: true });")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "apiPost({ path: '/x', ['non' + 'Mutating']: true });")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "const key = 'nonMutating'; apiPost({ path: '/x', [key]: true });")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "const key = 'nonMutating' as const; opts[key] = true;")).toEqual([1]);
    expect(
      findNonMutatingOptOutsInSource(
        "sample.ts",
        "function a() { const key = 'nonMutating'; apiPost({ path: '/x', [key]: true }); }\nfunction b() { const key = 'label'; return key; }",
      ),
    ).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "apiPost({ path: '/x', 'nonMutating': Boolean(x) });")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "opts.nonMutating = true; opts['nonMutating'] = flag;")).toEqual([1, 1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "const opts = { nonMutating: false }; opts.nonMutating ||= true;")).toEqual([1]);
    expect(findNonMutatingOptOutsInSource("sample.ts", "opts.nonMutating ??= flag; opts['nonMutating'] &&= true;")).toEqual([1, 1]);
    expect(
      findNonMutatingOptOutsInSource(
        "sample.ts",
        "// nonMutating: true in a comment\nconst note = 'nonMutating';\napiPost({ path: '/x', nonMutating: false });\nopts.nonMutating = false;",
      ),
    ).toEqual([]);

    // Production sweep across apps/web/src (excluding tests and lib/api.ts itself where the option is declared).
    // Scans every non-test file with the TypeScript AST (no literal prefilter) so computed forms like ['non' + 'Mutating'] cannot bypass.
    const srcRoot = path.resolve(__dirname, "..", "..");
    const findings: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "__tests__" || entry.name === "node_modules") continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
          const rel = path.relative(srcRoot, full).split(path.sep).join("/");
          if (rel === "lib/api.ts") continue;
          const text = fs.readFileSync(full, "utf8");
          for (const line of findNonMutatingOptOutsInSource(rel, text)) {
            findings.push(`${rel}:${line}`);
          }
        }
      }
    };
    walk(srcRoot);

    expect(findings).toEqual([]);
  }, 30_000);
});
