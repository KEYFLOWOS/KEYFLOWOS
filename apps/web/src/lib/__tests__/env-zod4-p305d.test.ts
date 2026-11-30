/**
 * P305d (zod 3 -> 4): the web's boot check still names an unset
 * NEXT_PUBLIC_API_BASE_URL as "Required". zod 4's own wording for an absent
 * value is "Invalid input: expected string, received undefined".
 */
import { describe, it, expect } from "vitest";
import { validateWebEnv } from "../env";

describe("P305d: web env messages under zod 4", () => {
  it("an unset NEXT_PUBLIC_API_BASE_URL is reported as Required", () => {
    const report = validateWebEnv({} as NodeJS.ProcessEnv);
    expect(report.ok).toBe(false);
    expect(report.missingRequired).toContain("NEXT_PUBLIC_API_BASE_URL: Required");
  });

  it("an empty one keeps its own message", () => {
    const report = validateWebEnv({ NEXT_PUBLIC_API_BASE_URL: "  " } as unknown as NodeJS.ProcessEnv);
    expect(report.missingRequired[0]).toMatch(/^NEXT_PUBLIC_API_BASE_URL: is required \(e\.g\./);
  });
});
