/**
 * HIDE-DEV-WEBHOOKS (v1 launch track, step 7, web — devhooks ruling):
 * Settings > Developers (API keys) and Settings > Webhooks are hidden behind
 * build-time dormant flags (api_keys, webhooks) under production defaults:
 *   - Settings index (/app/settings) lists neither Developers nor Webhooks
 *   - Settings tab layout hides both tabs when flags are off
 *   - /app/settings/developers and /app/settings/webhooks layouts render the
 *     DormantFeatureGate placeholder without mounting their children
 *   - nav-config.ts tags Developers with dormantFlag: "api_keys"
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const flagState = vi.hoisted(() => ({ api_keys: false, webhooks: false }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/settings",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/navigation-context", () => ({
  useNavigationContext: () => ({ getOriginContext: () => null }),
}));

vi.mock("@/hooks/use-app-layout", () => ({
  useMemberModuleLevels: () => ({
    settings: "write",
    team: "write",
    operations: "write",
    revenue: "write",
    crm: "write",
  }),
}));

vi.mock("@/hooks/use-key-enabled", () => ({
  useKeyEnabled: () => ({ enabled: true, loading: false }),
}));

vi.mock("@/lib/feature-flags", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/feature-flags")>();
  return {
    ...actual,
    isFeatureEnabled: (key: string) => {
      if (key === "api_keys") return flagState.api_keys;
      if (key === "webhooks") return flagState.webhooks;
      return actual.isFeatureEnabled(key as never);
    },
  };
});

import SettingsIndexPage from "../page";
import SettingsLayout from "../layout";
import DevelopersSettingsLayout from "../developers/layout";
import WebhooksSettingsLayout from "../webhooks/layout";
import { DORMANT_FEATURE_FLAG_KEYS } from "@/lib/feature-flags";
import { operateNav } from "@/lib/nav-config";

afterEach(() => {
  cleanup();
  flagState.api_keys = false;
  flagState.webhooks = false;
});

describe("HIDE-DEV-WEBHOOKS (devhooks ruling)", () => {
  it("registers api_keys and webhooks as dormant feature flags", () => {
    expect(DORMANT_FEATURE_FLAG_KEYS).toContain("api_keys");
    expect(DORMANT_FEATURE_FLAG_KEYS).toContain("webhooks");
  });

  it("tags Developers with dormantFlag: 'api_keys' in nav-config.ts", () => {
    const dev = operateNav.find((item) => item.href === "/app/settings/developers");
    expect(dev).toBeDefined();
    expect(dev?.dormantFlag).toBe("api_keys");
  });

  it("omits Developers and Webhooks from SettingsIndexPage and SettingsLayout tabs under production flags", () => {
    flagState.api_keys = false;
    flagState.webhooks = false;

    render(
      <SettingsLayout>
        <SettingsIndexPage />
      </SettingsLayout>,
    );

    expect(screen.queryByRole("tab", { name: "Developers" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Webhooks" })).toBeNull();
    expect(screen.queryByRole("link", { name: /developers/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /webhooks/i })).toBeNull();
    expect(screen.getByRole("tab", { name: "Billing" })).toBeInTheDocument();
  });

  it("gates /app/settings/developers and /app/settings/webhooks behind DormantFeatureGate when off", () => {
    flagState.api_keys = false;
    flagState.webhooks = false;

    const devView = render(
      <DevelopersSettingsLayout>
        <div data-testid="dev-secret-content">API Keys Screen</div>
      </DevelopersSettingsLayout>,
    );
    expect(screen.queryByTestId("dev-secret-content")).toBeNull();
    expect(screen.getByText(/Developers is coming soon/i)).toBeInTheDocument();
    devView.unmount();

    render(
      <WebhooksSettingsLayout>
        <div data-testid="webhooks-secret-content">Webhooks Screen</div>
      </WebhooksSettingsLayout>,
    );
    expect(screen.queryByTestId("webhooks-secret-content")).toBeNull();
    expect(screen.getByText(/Webhooks is coming soon/i)).toBeInTheDocument();
  });

  it("renders both tabs and layouts when flags are enabled", () => {
    flagState.api_keys = true;
    flagState.webhooks = true;

    const layoutView = render(
      <SettingsLayout>
        <div>Body</div>
      </SettingsLayout>,
    );
    expect(screen.getByRole("tab", { name: "Developers" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Webhooks" })).toBeInTheDocument();
    layoutView.unmount();

    render(
      <DevelopersSettingsLayout>
        <div data-testid="dev-content">API Keys Screen</div>
      </DevelopersSettingsLayout>,
    );
    expect(screen.getByTestId("dev-content")).toBeInTheDocument();
  });
});
