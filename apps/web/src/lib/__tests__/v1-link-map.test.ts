import { describe, it, expect, vi, afterEach } from "vitest";
import { resolveV1AppLink, isHiddenV1AppLink } from "@keyflow/shared";

const flagState = vi.hoisted(() => ({ enabled: false }));

vi.mock("../feature-flags", async (orig) => {
  const actual = await orig<typeof import("../feature-flags")>();
  return {
    ...actual,
    isFeatureEnabled: () => flagState.enabled,
  };
});

import { resolveWebAppLink } from "../v1-link-map";

afterEach(() => {
  flagState.enabled = false;
});

describe("NAV-B-LINKS: shared + web V1 link resolver", () => {
  it("remaps hidden routes and ?tab=pipeline onto canonical V1 hubs", () => {
    expect(resolveV1AppLink("/app/payroll")).toBe("/app/money");
    expect(resolveV1AppLink("/app/contracts")).toBe("/app/commerce");
    expect(resolveV1AppLink("/app/projects?focus=p_1")).toBe("/app/command-center");
    expect(resolveV1AppLink("/app/work/projects")).toBe("/app/command-center");
    expect(resolveV1AppLink("/app/key-inbox")).toBe("/app/key/chat");
    expect(resolveV1AppLink("/app/key")).toBe("/app/key/chat");
    expect(resolveV1AppLink("/app/key/chat")).toBe("/app/key/chat");
    expect(resolveV1AppLink("/app/key-modes?mode=STRATEGIST")).toBe("/app/key/chat?mode=STRATEGIST");
    expect(resolveV1AppLink("/app/commerce?tab=pipeline")).toBe("/app/commerce?tab=quotes");
    expect(resolveV1AppLink("/app/crm/deals")).toBe("/app/crm/contacts");
    expect(resolveV1AppLink("/me/refer")).toBe("/app/store");
  });

  it("leaves live V1 routes untouched", () => {
    for (const live of [
      "/app/command-center",
      "/app/crm/contacts",
      "/app/commerce",
      "/app/commerce/invoices",
      "/app/bookings",
      "/app/money",
      "/app/store",
      "/app/key/chat",
      "/app/settings",
    ]) {
      expect(isHiddenV1AppLink(live)).toBe(false);
      expect(resolveWebAppLink(live)).toBe(live);
    }
  });

  it("keeps hidden route for a legacy business or advancedCrm switch, and remaps for non-legacy", () => {
    expect(resolveWebAppLink("/app/payroll")).toBe("/app/money");
    expect(resolveWebAppLink("/app/payroll", { legacyModules: ["payroll"] })).toBe("/app/payroll");
    expect(resolveWebAppLink("/app/crm/deals")).toBe("/app/crm/contacts");
    expect(resolveWebAppLink("/app/crm/deals", { advancedCrm: true })).toBe("/app/crm/deals");
  });

  it("keeps hidden route when build-time flag is enabled (dev default)", () => {
    flagState.enabled = true;
    expect(resolveWebAppLink("/app/payroll")).toBe("/app/payroll");
  });
});
