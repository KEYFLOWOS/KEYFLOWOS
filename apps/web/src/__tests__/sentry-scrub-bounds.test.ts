/**
 * P323 R3 (WEDGE B on R2, MAJOR F6, availability): with a DSN set, the scrubber walked every value the SDK gave it with
 * no cycle guard and no size budget (only a depth of 20), and the console breadcrumb hands it a logged object raw: in
 * real Chromium `console.log(document.body)` and `console.log(window)` froze the tab, a 30-object fully linked graph
 * froze it, a cyclic `{self, list:[self,self]}` took 1.7 s and a 6×8 tree 1.3 s.
 *
 * The walk is bounded now: each object is walked once (a repeat is "[Circular]"), each payload has a value budget
 * (then "[Truncated]"), a breadcrumb is walked 5 deep (an event keeps its depth of 20, for its stack frames), and only
 * plain objects, arrays, Maps, Errors, URLs and Dates are walked: anything else (a DOM node, window, Headers, a Set, a
 * class instance) is sent as its tag ("[object Window]"), never read.
 *
 * Every walk below is given its objects through a counting proxy that throws after 200,000 reads, so the unbounded
 * walk fails here in milliseconds instead of hanging the run.
 *
 *   SB-01  RED-BEFORE  F6: a cyclic {self, list:[self,self]} returns, with "[Circular]", and few reads
 *   SB-02  RED-BEFORE  F6: a 30-node fully linked graph returns, with a bounded number of reads and of scrub passes
 *   SB-03  RED-BEFORE  F6: a jsdom element, `window`, Headers, a Set and a class instance are sent as their tag, unread
 *   SB-04  RED-BEFORE  F6: a breadcrumb is walked 5 deep (deeper is [Filtered]); an event still 20 deep
 *   SB-05  RED-BEFORE  F6: a breadcrumb's values are budgeted (2,000, then [Truncated]); an event's larger budget keeps
 *                      a 5,000-span transaction whole and truncates a 30,000-value one
 *   SB-06  RED-BEFORE  LOW: values under key, pass, pin, jwt, credentials, card, bearer, authState, cvv, hash, sig,
 *                      passphrase and set-cookie keys are [Filtered]; keys that only contain those letters are kept;
 *                      an event's user loses its ip_address
 *   SB-07  RED-BEFORE  LOW: the free-text shapes the value scrub could not read are filtered: an Authorization line of
 *                      any value, cookie= and Set-Cookie/Cookie lines, sig= hash= jwt= pin= cvv= card= passphrase=,
 *                      single- and double-quoted values, "is" and "=>", a bare JWT, //user@host, a token after
 *                      /pay/link/ past a space or a newline, and JSON-escaped slashes and quotes
 *   SB-08  RED-BEFORE  survivors 2 and 3: a "Headers" key in another case is reduced; an allowed header's value is
 *                      scrubbed (a token= inside user-agent), a string or not
 *   SB-09  RED-BEFORE  survivor 5: the cap is 4096, by value
 *   SB-10  RED-BEFORE  survivors 6–8: the email pass, called directly (no cap), masks an email with a long local part,
 *                      is linear on 200k characters built to make an unanchored pattern quadratic, and does not run
 *                      its pattern on a text with no @ or %40
 *   SB-11  RED-BEFORE  an invalid Date is sent as "Invalid Date" (toISOString threw, and the event was lost)
 */
import { describe, it, expect, vi } from "vitest";
import * as options from "@/lib/sentry-options";
import { scrubUrl, scrubEvent, scrubBreadcrumb, SCRUB_MAX_CHARS } from "@/lib/sentry-options";

const MAX_READS = 200_000;

/** A deep counting proxy over `root`: every property read is counted, and the walk is stopped past MAX_READS. */
function counted<T extends object>(root: T) {
  const state = { reads: 0 };
  const proxies = new WeakMap<object, object>();
  const wrap = (value: unknown): unknown => {
    if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
    const target = value as object;
    const known = proxies.get(target);
    if (known) return known;
    const proxy = new Proxy(target, {
      get(obj, key) {
        state.reads += 1;
        if (state.reads > MAX_READS) throw new Error(`unbounded walk: over ${MAX_READS} reads`);
        const got = Reflect.get(obj, key, obj);
        return typeof got === "function" ? got : wrap(got);
      },
      getOwnPropertyDescriptor(obj, key) {
        state.reads += 1;
        if (state.reads > MAX_READS) throw new Error(`unbounded walk: over ${MAX_READS} reads`);
        return Reflect.getOwnPropertyDescriptor(obj, key);
      },
    });
    proxies.set(target, proxy);
    return proxy;
  };
  return { value: wrap(root) as T, state };
}

/** How many times String.prototype.replace ran while `run` did (each scrubUrl call is a fixed number of them). */
function replaces<T>(run: () => T): { out: T; calls: number } {
  let calls = 0;
  const replace = String.prototype.replace;
  const spy = vi.spyOn(String.prototype, "replace").mockImplementation(function (this: string, ...args: unknown[]) {
    calls += 1;
    return (replace as (...a: unknown[]) => string).apply(this, args);
  });
  try {
    return { out: run(), calls };
  } finally {
    spy.mockRestore();
  }
}

/** The number of values (leaves and containers) in a JSON-shaped result. */
function size(value: unknown): number {
  if (value === null || typeof value !== "object") return 1;
  return 1 + Object.values(value as object).reduce<number>((sum, item) => sum + size(item), 0);
}

describe("P323 R3: the scrub walk is bounded, and reads the shapes it missed", () => {
  it("SB-01 RED-BEFORE (F6): a cyclic object returns, with [Circular]", () => {
    const self: Record<string, unknown> = { name: "loop" };
    self.self = self;
    self.list = [self, self];
    const { value, state } = counted({ category: "console", data: { arguments: [self] } });
    const out = scrubBreadcrumb(value);
    expect(JSON.stringify(out)).toContain("[Circular]");
    expect(JSON.stringify(out)).toContain("loop");
    expect(state.reads, "a handful of reads").toBeLessThan(100);
  });

  it("SB-02 RED-BEFORE (F6): a 30-node fully linked graph returns, in bounded reads and scrub passes", () => {
    const nodes = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}` }) as Record<string, unknown>);
    for (const node of nodes) for (const [j, other] of nodes.entries()) node[`to${j}`] = other;
    const { value, state } = counted({ category: "console", data: { arguments: [nodes[0]] } });
    const started = performance.now();
    const { out, calls } = replaces(() => scrubBreadcrumb(value));
    expect(performance.now() - started, "returns promptly").toBeLessThan(2000);
    expect(state.reads, "each node read once").toBeLessThan(5_000);
    // Each scrubbed string (a value or a key) is a fixed number of passes; the budget caps the strings.
    expect(calls, `${calls} replace passes`).toBeLessThan(2_000 * 2 * 40);
    expect(size(out), "within the breadcrumb budget").toBeLessThan(2_100);
  });

  it("SB-03 RED-BEFORE (F6): DOM nodes, window and other host or class objects are sent as their tag, unread", () => {
    class Holder { secret = "tok_HOLDER1"; }
    const element = document.createElement("div");
    element.setAttribute("data-token", "tok_ELEMENT1");
    document.body.append(element);
    const { value: body, state: bodyReads } = counted(document.body);
    const { value: win, state: winReads } = counted(window as unknown as object);
    const crumb = scrubBreadcrumb({
      category: "console",
      data: {
        arguments: [body, win, element, new Headers({ authorization: "Bearer tok_HEADERS1" }), new Set(["tok_SET1"]), new Holder(), new Uint8Array([1, 2])],
      },
    }) as { data: { arguments: unknown[] } };
    // Under vitest, jsdom's window is Node's global ("[object global]"); in a browser it is "[object Window]".
    expect(crumb.data.arguments).toEqual([
      "[object HTMLBodyElement]", Object.prototype.toString.call(window), "[object HTMLDivElement]", "[object Headers]", "[object Set]", "[object Object]", "[object Uint8Array]",
    ]);
    expect(bodyReads.reads + winReads.reads, "a tag is a few reads").toBeLessThan(50);
    element.remove();
  });

  it("SB-04 RED-BEFORE (F6): a breadcrumb is walked 5 deep; an event 20 deep", () => {
    // crumb (0) > data (1) > arguments (2) > [0] (3) > a (4) > b (5) > c (6, filtered)
    const crumb = scrubBreadcrumb({ data: { arguments: [{ a: { kept: "LEVEL5", b: { kept: "LEVEL6", c: { lost: "LEVEL7" } } } }] } });
    const text = JSON.stringify(crumb);
    expect(text).toContain("LEVEL5");
    expect(text).toContain("LEVEL6");
    expect(text).not.toContain("LEVEL7");
    expect(text).toContain("[Filtered]");
    const deep: Record<string, unknown> = {};
    let cursor = deep;
    for (let i = 0; i < 12; i += 1) { const next: Record<string, unknown> = {}; cursor.n = next; cursor = next; }
    cursor.kept = "EVENT_LEVEL14";
    expect(JSON.stringify(scrubEvent({ extra: { deep } }))).toContain("EVENT_LEVEL14");
  });

  it("SB-05 RED-BEFORE (F6): a breadcrumb has a value budget; an event a larger one", () => {
    const many = Array.from({ length: 10_000 }, (_, i) => `v${i}`);
    const crumb = scrubBreadcrumb({ category: "console", data: { arguments: many } }) as { data: { arguments: string[] } };
    expect(crumb.data.arguments.length, "cut to the budget").toBeLessThan(2_001);
    expect(crumb.data.arguments.at(-1)).toBe("[Truncated]");
    expect(crumb.data.arguments[0]).toBe("v0");
    // An object is cut too: past the budget its remaining keys are neither read nor scrubbed.
    const wide = Object.fromEntries(Array.from({ length: 50_000 }, (_, i) => [`k${i}`, i]));
    const { out: wideOut, calls } = replaces(() => scrubBreadcrumb({ category: "console", data: { arguments: [wide] } }) as { data: { arguments: Array<Record<string, unknown>> } });
    expect(Object.keys(wideOut.data.arguments[0]).length, "cut to the budget").toBeLessThan(2_002);
    expect(wideOut.data.arguments[0]["[Truncated]"]).toBe("[Truncated]");
    expect(calls, `${calls} replace passes`).toBeLessThan(2_000 * 2 * 40);
    const spans = (n: number) => Array.from({ length: n }, (_, i) => ({ op: "http.client", description: `GET /x/${i}` }));
    const whole = scrubEvent({ type: "transaction", spans: spans(5_000) }) as { spans: unknown[] };
    expect(whole.spans).toHaveLength(5_000);
    expect(JSON.stringify(whole)).not.toContain("[Truncated]");
    const cut = scrubEvent({ type: "transaction", spans: spans(30_000) }) as { spans: unknown[] };
    expect(JSON.stringify(cut)).toContain("[Truncated]");
    expect(cut.spans.length).toBeLessThan(30_000);
  });

  it("SB-06 RED-BEFORE (LOW): values under the extra secret names are filtered; look-alike keys and the user's IP are handled", () => {
    const secrets = {
      key: "KY1", pass: "PS1", pin: "PN1", jwt: "JW1", credentials: { user: "CR1" }, card: "CD1", bearer: "BR1", authState: "AS1",
      cvv: "CV1", hash: "HS1", sig: "SG1", passphrase: "PP1", "set-cookie": "SC1", "x-api-key": "XK1", userPin: "PN2", card_number: "CD2",
    };
    const kept = { keyflow: "OK1", shipping: "OK2", design: "OK3", category: "OK4", hashtag_count: "OK5", monkey: "OK6", discardable: "OK7" };
    const out = JSON.stringify(scrubBreadcrumb({ data: { ...secrets, ...kept } }));
    for (const secret of ["KY1", "PS1", "PN1", "JW1", "CR1", "CD1", "BR1", "AS1", "CV1", "HS1", "SG1", "PP1", "SC1", "XK1", "PN2", "CD2"]) {
      expect(out, `no ${secret}`).not.toContain(secret);
    }
    for (const value of Object.values(kept)) expect(out, `${value} kept`).toContain(value);
    const event = scrubEvent({ user: { id: "u1", ip_address: "203.0.113.7" } }) as { user: Record<string, unknown> };
    expect(event.user).toEqual({ id: "u1" });
  });

  it.each([
    ["an Authorization line, any scheme", "Authorization: Digest username=OPQ1, response=OPQ2", false],
    ["an Authorization line, opaque", "authorization: OPQ3", false],
    ["a cookie pair", "message cookie=OPQ4 end", true],
    ["a Set-Cookie line", "Set-Cookie: sid=OPQ5; Path=/; HttpOnly", false],
    ["a Cookie line of several", "Cookie: a=OPQ6; b=OPQ7", false],
    ["sig=", "message sig=OPQ8 end", true],
    ["hash=", "message hash=OPQ9 end", true],
    ["jwt=", "message jwt=OPQ10 end", true],
    ["pin=", "message pin=OPQ11 end", true],
    ["cvv=", "message cvv=OPQ12 end", true],
    ["card=", "message card=OPQ13 end", true],
    ["passphrase=", "message passphrase=OPQ14 end", true],
    ["a single-quoted value", "message token='OPQ15' end", true],
    ["a double-quoted value with a space", 'message password: "OPQ16 more" end', true],
    ["an 'is' form", "message password is OPQ17 end", true],
    ["an '=>' form", "message token => OPQ18 end", true],
    ["a bare JWT", "message eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJPUVExOSJ9.OPQ19signature end", true],
    ["a protocol-relative userinfo", "message //OPQ20:pw@cdn.example/x end", true],
    ["a token after /pay/link/ past a space", "message /pay/link/ OPQ21 end", true],
    ["a token after /pay/link/ past a newline", "message /pay/link/\nOPQ22 end", true],
    ["JSON-escaped slashes", String.raw`{"url":"https:\/\/k.example\/pay\/link\/OPQ23"}`, false],
    ["JSON-escaped quotes", String.raw`{\"token\":\"OPQ24\",\"ok\":1}`, false],
  ])("SB-07 RED-BEFORE (LOW): %s is filtered", (_label, text, framed) => {
    const out = scrubUrl(text);
    expect(out, out).not.toMatch(/OPQ\d+/);
    if (framed) expect(out, out).toMatch(/^message .*end$/);
  });

  it("SB-07 RED-BEFORE (LOW): what is not secret in the same shapes stays", () => {
    expect(scrubUrl("loaded //cdn.example/app.js ok")).toBe("loaded //cdn.example/app.js ok");
    expect(scrubUrl("version is 1.2.3 here")).toBe("version is 1.2.3 here");
    expect(scrubUrl("GET /pay/link done")).toBe("GET /pay/link done");
  });

  it("SB-08 RED-BEFORE (survivors 2, 3): a Headers key in another case is reduced; allowed header values are scrubbed", () => {
    const out = scrubEvent({
      contexts: { x: { Headers: { authorization: "Bearer HD1", "user-agent": "UA" }, HEADERS: { cookie: "HD2", accept: "*/*" } } },
      request: { headers: { "User-Agent": "Mozilla/5.0 token=HD3", Accept: "text/html" } },
      breadcrumbs: [{ data: { headers: { "user-agent": "UA email=ada@example.test" } } }, { data: { headers: { "user-agent": ["UA token=HD4"] } } }],
    }) as unknown as { contexts: { x: Record<string, unknown> }; request: { headers: Record<string, string> } };
    expect(out.contexts.x.Headers).toEqual({ "user-agent": "UA" });
    expect(out.contexts.x.HEADERS).toEqual({ accept: "*/*" });
    const text = JSON.stringify(out);
    for (const secret of ["HD1", "HD2", "HD3", "HD4", "ada@example.test"]) expect(text, `no ${secret}`).not.toContain(secret);
    expect(out.request.headers["User-Agent"]).toMatch(/^Mozilla\/5\.0 token=\[Filtered\]$/);
  });

  it("SB-11 RED-BEFORE: an invalid Date does not throw out of the scrubber (the event would be lost)", () => {
    expect(scrubEvent({ extra: { when: new Date("not a date"), ok: new Date(0) } })).toEqual({ extra: { when: "Invalid Date", ok: "1970-01-01T00:00:00.000Z" } });
  });

  it("SB-09 RED-BEFORE (survivor 5): the cap is 4096 characters, by value", () => {
    expect(SCRUB_MAX_CHARS).toBe(4096);
    const out = scrubUrl("A".repeat(100_000));
    expect(out.startsWith("A".repeat(4096))).toBe(true);
    expect(out.length).toBe(4096 + "…[cut]".length);
  });

  describe("SB-10 (survivors 6–8): the email pass, uncapped", () => {
    const scrubEmails = (options as unknown as { scrubEmails?: (text: string) => string }).scrubEmails;

    it("SB-10 RED-BEFORE: is exported, and masks an email whose local part is long", () => {
      expect(typeof scrubEmails).toBe("function");
      expect(scrubEmails!(`to ${"x".repeat(100)}@example.test now`)).toBe("to [email] now");
      expect(scrubEmails!("to ada%40example.test now")).toBe("to [email] now");
    });

    it("SB-10 RED-BEFORE: is linear on 200k characters built to make an unanchored pattern quadratic", () => {
      expect(typeof scrubEmails).toBe("function");
      for (const text of [`${`${"a".repeat(5_000)} `.repeat(40)}@`, `${"a.".repeat(100_000)}@`, `${"a@".repeat(100_000)}`, `${"a".repeat(200_000)}%40`]) {
        const started = performance.now();
        scrubEmails!(text);
        const took = performance.now() - started;
        expect(took, `took ${Math.round(took)} ms on ${text.length} characters`).toBeLessThan(150);
      }
    });

    it("SB-10 RED-BEFORE: does not run its pattern where there is no @ or %40", () => {
      expect(typeof scrubEmails).toBe("function");
      const { out, calls } = replaces(() => scrubEmails!("a".repeat(200_000)));
      expect(calls).toBe(0);
      expect(out).toHaveLength(200_000);
      expect(replaces(() => scrubEmails!("ada@example.test")).calls).toBe(1);
    });
  });
});
