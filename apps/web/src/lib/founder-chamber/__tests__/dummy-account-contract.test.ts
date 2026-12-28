import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  DUMMY_EMAIL_DOMAIN,
  buildDummyEmail,
  isEligibleForDummyDelete,
  isSafeDummyEmail,
  normalizePlanTier,
  recommendedLandingPath,
} from "../dummy-account-contract";
import { buildDummyUserJwt } from "../dummy-account-server";

describe("Founder-Only Dummy Account Contract", () => {
  it("builds sanitized dummy emails strictly under dummy.keyflow.local", () => {
    const email = buildDummyEmail("Caribbean Café & Co!!", "a1b2c3d4");
    expect(email).toBe(`dummy-caribbean-caf-co-a1b2c3d4@${DUMMY_EMAIL_DOMAIN}`);
    expect(isSafeDummyEmail(email)).toBe(true);
    expect(isSafeDummyEmail("real.user@example.com")).toBe(false);
    expect(isSafeDummyEmail(`admin@${DUMMY_EMAIL_DOMAIN}`)).toBe(false);
  });

  it("enforces triple fail-closed delete guard (rejects real users, admins, and untagged rows)", () => {
    const validEmail = buildDummyEmail("store", "99aa");
    expect(
      isEligibleForDummyDelete({
        email: validEmail,
        role: "USER",
        metaData: { founderDummy: true },
      }),
    ).toBe(true);

    // Must reject SUPER_ADMIN even if email and metaData match
    expect(
      isEligibleForDummyDelete({
        email: validEmail,
        role: "SUPER_ADMIN",
        metaData: { founderDummy: true },
      }),
    ).toBe(false);

    // Must reject real domain emails
    expect(
      isEligibleForDummyDelete({
        email: "founder@example.com",
        role: "USER",
        metaData: { founderDummy: true },
      }),
    ).toBe(false);

    // Must reject rows without founderDummy metadata flag
    expect(
      isEligibleForDummyDelete({
        email: validEmail,
        role: "USER",
        metaData: {},
      }),
    ).toBe(false);
  });

  it("mints a valid 24h HMAC token strictly pinned to role=USER and refuses non-dummy emails", () => {
    const secret = "test-local-signing-secret-32-chars";
    const email = buildDummyEmail("pilot", "1234");
    const token = buildDummyUserJwt({ id: "usr_dummy_1", email }, secret, 1_700_000_000_000);
    const [header, body, sig] = token.split(".");
    const expectedSig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
    expect(sig).toBe(expectedSig);

    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    expect(decoded.sub).toBe("usr_dummy_1");
    expect(decoded.email).toBe(email);
    expect(decoded.role).toBe("USER");
    expect(decoded.role).not.toBe("SUPER_ADMIN");
    expect(decoded.dummySandbox).toBe(true);
    expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60 * 1000);

    expect(() =>
      buildDummyUserJwt({ id: "usr_real", email: "someone@example.com" }, secret),
    ).toThrow(/non-dummy email/i);
  });

  it("defaults to KEYFLOW unlimited free plan and maps onboarding vs ready landing paths", () => {
    expect(normalizePlanTier(undefined)).toBe("KEYFLOW");
    expect(normalizePlanTier("INVALID")).toBe("KEYFLOW");
    expect(normalizePlanTier("FREE")).toBe("FREE");
    expect(recommendedLandingPath("fresh_onboarding")).toBe("/app/onboarding");
    expect(recommendedLandingPath("ready_workspace")).toBe("/app/key/void");
  });
});
