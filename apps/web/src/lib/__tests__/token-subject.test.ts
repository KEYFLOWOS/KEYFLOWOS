/**
 * FU-REFRESH-AFTER-SIGNOUT round 2 (NIT): one tokenSubject, shared by lib/workspace.ts (the refresh) and
 * components/require-auth.tsx (the shell), pinned here.
 *
 *   TS-01  a three-part JWT with a string sub gives that sub (base64url, unpadded)
 *   TS-02  not three parts (two, four, none, null) gives null
 *   TS-03  an empty sub, a non-string sub, or no sub gives null
 *   TS-04  a payload that is not base64 JSON gives null, and never throws
 */
import { describe, it, expect } from "vitest";
import { tokenSubject } from "../token-subject";

const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (payload: unknown) => `h.${part(payload)}.s`;

describe("tokenSubject: the sub claim of a JWT, read locally (FU-REFRESH-AFTER-SIGNOUT R2)", () => {
  it("TS-01: a three-part JWT with a string sub", () => {
    expect(tokenSubject(jwt({ sub: "user_1" }))).toBe("user_1");
    // A payload whose base64url needs padding to decode.
    expect(tokenSubject(jwt({ sub: "u", x: "ab" }))).toBe("u");
  });

  it("TS-02: anything that is not three parts gives null", () => {
    const p = part({ sub: "user_1" });
    for (const token of [`h.${p}`, `h.${p}.s.extra`, p, "", null]) expect(tokenSubject(token), String(token)).toBeNull();
  });

  it("TS-03: an empty, non-string or missing sub gives null", () => {
    for (const payload of [{ sub: "" }, { sub: 42 }, { sub: null }, { sub: ["user_1"] }, {}, null]) {
      expect(tokenSubject(jwt(payload)), JSON.stringify(payload)).toBeNull();
    }
  });

  it("TS-04: a payload that is not base64 JSON gives null and does not throw", () => {
    expect(tokenSubject("h.%%%.s")).toBeNull();
    expect(tokenSubject(`h.${Buffer.from("not json").toString("base64url")}.s`)).toBeNull();
  });
});
