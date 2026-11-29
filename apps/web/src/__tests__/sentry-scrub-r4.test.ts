/**
 * P323 R4 (review A of R2, local real build: 118 envelopes across browser, node and edge), checked against R3.
 *
 *   S4-01  RED-BEFORE  item 1 (BLOCKER, availability): the event's sdkProcessingMetadata (live Scope objects: client,
 *                      options, integrations, OTel state) is never walked: it is handed back as it is, unread
 *   S4-02  RED-BEFORE  item 2 (MAJOR, availability): every census mask is linear on a run of slashes (plain,
 *                      JSON-escaped, backslashes, dot segments): R5 counts the places a mask enters a run (one per run)
 *                      instead of timing it
 *   S4-03  pin         item 3 (MAJOR, availability): the shapes that were exponential (a width-3 tree of shared
 *                      references 10, 12 and 14 deep; a 3-reference cycle) return in bounded reads
 *   S4-04  RED-BEFORE  item 4 (MINOR, leak): a JSON value with an escaped quote ("password":"a\"X"), authorization=
 *                      with a scheme (Token X), and a compound name and its value with no "=" (access_token X) are
 *                      filtered; the quoted, single-quoted, util.inspect, escaped-JSON, jwt=, sig=, X-Amz-Credential=,
 *                      pin= and bare-JWT forms stay filtered (pins)
 *   S4-05  RED-BEFORE  item 5: 5 levels of percent-encoding are decoded; a non-ASCII email is masked; /quote/./X,
 *                      /quote\X and /order%5cX are masked; values under keys named code and state are filtered (jwt
 *                      and credentials pinned)
 *   S4-07  pin         item 7, review A's survivors not already killed in R3: passwd and pwd keys; DROP_KEY in any
 *                      case; a response header attribute; an Error is sent as a plain, scrubbed object; a Bearer value
 *                      in a pair; email= and auth= pairs; a %2F the decoder cannot read (a malformed run) still
 *                      separates a token path
 */
import { describe, it, expect } from "vitest";
import * as options from "@/lib/sentry-options";
import { scrubUrl, scrubEvent, scrubBreadcrumb, SCRUB_MAX_CHARS } from "@/lib/sentry-options";

const TOKEN = "tok_R4abcdef012345";

/** A deep counting proxy: every property read is counted; past `max` reads the walk is stopped (fails fast). */
function counted<T extends object>(root: T, max = 200_000) {
  const state = { reads: 0 };
  const proxies = new WeakMap<object, object>();
  const wrap = (value: unknown): unknown => {
    if (value === null || typeof value !== "object") return value;
    const known = proxies.get(value);
    if (known) return known;
    const count = () => {
      state.reads += 1;
      if (state.reads > max) throw new Error(`unbounded walk: over ${max} reads`);
    };
    const proxy = new Proxy(value, {
      get(obj, key) { count(); return wrap(Reflect.get(obj, key, obj)); },
      getOwnPropertyDescriptor(obj, key) { count(); return Reflect.getOwnPropertyDescriptor(obj, key); },
      ownKeys(obj) { count(); return Reflect.ownKeys(obj); },
    });
    proxies.set(value, proxy);
    return proxy;
  };
  return { value: wrap(root) as T, state };
}

describe("P323 R4: review A of R2, against R3", () => {
  it("S4-01 RED-BEFORE (item 1): sdkProcessingMetadata is handed back as it is, never read", () => {
    class Scope { client = { options: { dsn: "x" } }; integrations = new Map([["a", 1]]); }
    const metadata = { capturedSpanScope: new Scope(), capturedSpanIsolationScope: new Scope(), normalizedRequest: { url: "/x" } };
    const { value, state } = counted(metadata);
    const event = { type: "transaction", transaction: "GET /x", sdkProcessingMetadata: value };
    const out = scrubEvent(event) as typeof event;
    expect(out.sdkProcessingMetadata, "the same object, untouched").toBe(value);
    // R5 (review A of R4, item 5): its dynamic sampling context's transaction is the one field read (there is none here).
    expect(state.reads, "one read: dynamicSamplingContext").toBeLessThanOrEqual(1);
    expect(out.transaction).toBe("GET /x");
  });

  it("S4-02 RED-BEFORE (item 2): every census mask is linear on runs of slashes, by its entries, not a clock", () => {
    // P323 R5 (review A of R4, BLOCKER 2): R4 timed this with generous ceilings, which passed while /./ runs were still
    // quadratic (and failed on a loaded machine). The separator is matched atomically, so a mask's work on a run is
    // bounded by the number of places it enters the run: one per run, counted, at the cap and past it.
    const entries = (options as unknown as { censusEntries?: (text: string) => number }).censusEntries;
    expect(typeof entries, "censusEntries is exported").toBe("function");
    for (const [run, runs] of [
      ["/".repeat(10_000), 1], ["\\/".repeat(5_000), 1], ["\\".repeat(10_000), 1], [`/pay${"/".repeat(10_000)}x`, 2],
      ["/./".repeat(3_000), 1], ["/./".repeat(Math.ceil(SCRUB_MAX_CHARS / 3)), 1],
    ] as const) {
      expect(entries!(run), `entries into ${JSON.stringify(run.slice(0, 6))}… (${run.length})`).toBeLessThanOrEqual(runs);
    }
    expect(scrubUrl("/".repeat(SCRUB_MAX_CHARS)), "a run of slashes the length of the cap is returned as it is").toBe("/".repeat(SCRUB_MAX_CHARS));
  });

  it.each([10, 12, 14])("S4-03 pin (item 3): a width-3 tree of shared references %i deep returns in bounded reads", (depth) => {
    // Each level's three keys all point at the same next node: 3^depth paths, `depth` objects.
    let node: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < depth; i += 1) node = { a: node, b: node, c: node };
    const { value, state } = counted(node);
    const out = scrubBreadcrumb({ category: "console", data: { arguments: [value] } });
    expect(JSON.stringify(out)).toContain("[Circular]");
    expect(state.reads).toBeLessThan(500);
  });

  it("S4-03 pin (item 3): a 3-reference cycle returns", () => {
    const a: Record<string, unknown> = {};
    const b: Record<string, unknown> = { a };
    const c: Record<string, unknown> = { a, b };
    a.b = b;
    a.c = c;
    b.c = c;
    c.self = c;
    const { value, state } = counted(a);
    expect(JSON.stringify(scrubBreadcrumb({ data: { arguments: [value, value, value] } }))).toContain("[Circular]");
    expect(state.reads).toBeLessThan(200);
  });

  it.each([
    ["a JSON value with an escaped quote", String.raw`{"password":"a\"QX1","ok":1}`, true],
    ["authorization= with a scheme", "authorization=Token QX2 rest", true],
    ["a compound name and its value with no =", "sent access_token QX3 to the API", true],
    ["refresh_token with no =", "refresh_token QX4", true],
    ["a double-quoted pair", 'password="QX5"', false],
    ["a single-quoted pair", "token='QX6'", false],
    ["util.inspect's form", "{ accessToken: 'QX7', ok: 1 }", false],
    ["escaped JSON", String.raw`{\"token\":\"QX8\"}`, false],
    ["jwt=", "jwt=QX9", false],
    ["sig=", "sig=QX10", false],
    ["X-Amz-Credential=", "https://s3.example/x?X-Amz-Credential=QX11", false],
    ["pin=", "pin=QX12", false],
    ["a bare JWT", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJRWDEzIn0.QX13sig", false],
  ])("S4-04 (item 4): %s", (_label, text, red) => {
    void red; // true: RED before R4; false: a pin that R3 already held
    expect(scrubUrl(text), scrubUrl(text)).not.toMatch(/QX\d+/);
  });

  it("S4-04: the text around a filtered value stays", () => {
    expect(scrubUrl("sent access_token QX3 to the API")).toBe("sent access_token [Filtered] to the API");
    expect(scrubUrl("authorization=Token QX2 rest")).toBe("authorization=[Filtered] rest");
    expect(scrubUrl("the token expired")).toBe("the token expired");
  });

  it.each([
    ["5 levels of percent-encoding", "ada%2525252540example.test", "example.test"],
    ["a non-ASCII email", "write to jösé.ñ@exämple.test today", "exämple"],
    ["a dot segment", `/quote/./${TOKEN}`, TOKEN],
    ["a backslash", `/quote\\${TOKEN}`, TOKEN],
    ["an encoded backslash", `/order%5c${TOKEN}`, TOKEN],
    ["an encoded backslash, upper case", `/order%5C${TOKEN}`, TOKEN],
  ])("S4-05 RED-BEFORE (item 5): %s", (_label, text, secret) => {
    expect(scrubUrl(text)).not.toContain(secret);
  });

  it("S4-05 RED-BEFORE (item 5): values under code and state are filtered by their key; status_code is kept", () => {
    const out = JSON.stringify(scrubBreadcrumb({ data: { code: "CD9", state: "ST9", jwt: "JW9", credentials: "CR9", status_code: 200, stateful: "OK9" } }));
    for (const secret of ["CD9", "ST9", "JW9", "CR9"]) expect(out, `no ${secret}`).not.toContain(secret);
    expect(out).toContain('"status_code":200');
    expect(out).toContain("OK9");
  });

  it("S4-07 pin (item 7): review A's survivors", () => {
    const crumb = JSON.stringify(scrubBreadcrumb({ data: { passwd: "PW71", pwd: "PW72", "HTTP.QUERY": "?q=Q73", "Http.Fragment": "#Q74", "http.response.header.set-cookie": "Q75", kept: "OK" } }));
    for (const secret of ["PW71", "PW72", "Q73", "Q74", "Q75"]) expect(crumb, `no ${secret}`).not.toContain(secret);
    expect(crumb).toContain("OK");
    const event = scrubEvent({ extra: { err: new Error(`failed at /pay/link/${TOKEN}`) } }) as unknown as { extra: { err: Record<string, unknown> } };
    expect(event.extra.err).not.toBeInstanceOf(Error);
    expect(event.extra.err.message).toBe("failed at /pay/link/<token>");
    expect(event.extra.err.name).toBe("Error");
    expect(scrubUrl("token: Bearer QB1 end")).toBe("token: [Filtered] end");
    for (const pair of ["email=EM77", "auth=AU77"]) expect(scrubUrl(`said ${pair} ok`)).toBe(`said ${pair.split("=")[0]}=[Filtered] ok`);
    // R4 mutant survivors: a response header attribute is dropped as a key (not only scrubbed as a value); a compound
    // name's "is" form is filtered once, "is" kept; a backslash after /pay is a separator, so /pay\link\X is the pay link.
    const attrs = scrubBreadcrumb({ data: { "http.response.header.location": "/x", "http.response.header.content_length": "12", ok: 1 } }) as { data: Record<string, unknown> };
    expect(attrs.data).toEqual({ ok: 1 });
    expect(scrubUrl("refresh_token is QR1")).toBe("refresh_token is [Filtered]");
    expect(scrubUrl(`GET /pay\\link\\${TOKEN}`)).toBe("GET /pay\\link\\<token>");
    // %E0 cannot be decoded, so its run ("%E0%2F") is left encoded: the %2F there still separates the path.
    expect(scrubUrl(`%E0%2Fpay%2Flink%2F${TOKEN}`)).not.toContain(TOKEN);
  });
});
