import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LaunchMode } from "../launch-mode";
import type { StorefrontConfig } from "@/lib/client";

vi.mock("framer-motion", () => ({
  motion: new Proxy(
    {},
    {
      get: (_target, prop) => {
        const Tag = String(prop);
        return ({ children, ...rest }: Record<string, unknown>) => {
          const domProps: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(rest)) {
            if (!["initial", "animate", "exit", "transition", "whileHover", "whileTap", "layout"].includes(k)) {
              domProps[k] = v;
            }
          }
          // @ts-expect-error dynamic intrinsic mock
          return <Tag {...domProps}>{children}</Tag>;
        };
      },
    },
  ),
  AnimatePresence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/lib/client");
  return {
    ...actual,
    createCampaign: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
});

describe("FU-L-075 CUSTOM-DOMAIN-HIDE: unbuilt custom domain inputs are unmounted", () => {
  it("LaunchMode renders no Custom Domain section, input, or KeyFlow plan custom-domain promise", () => {
    render(
      <LaunchMode
        businessId="biz_cdh_1"
        storeEnabled={true}
        slug="test-shop"
        currentSlug="test-shop"
        publicUrl="https://keyflowos.com/book/test-shop"
        onSlugChange={() => {}}
        onSaveSlug={async () => {}}
        slugSaving={false}
        storefrontConfig={{ customDomain: "shop.example.com" } as unknown as StorefrontConfig}
        businessData={{
          name: "Test Shop",
          slug: "test-shop",
          primaryColor: "#f97316",
          secondaryColor: "#14b8a6",
          logoUrl: null,
          tagline: null,
          phone: null,
          email: null,
        }}
        services={[]}
        commerceProducts={[]}
        hasHeroImage={true}
        hoursConfigured={true}
        hasTestimonials={false}
        onModeChange={() => {}}
        readiness={null}
      />,
    );

    expect(screen.queryByText(/Custom Domain/i)).toBeNull();
    expect(screen.queryByText(/available on the KeyFlow plan/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/yourbusiness\.com/i)).toBeNull();
  });

  it("StorefrontTab and Presence pages editor do not mount CustomDomainPanel or coming-soon custom domain input", () => {
    const webRoot = resolve(__dirname, "../../../../..");
    const launchSrc = readFileSync(resolve(webRoot, "app/app/store/components/launch-mode.tsx"), "utf8");
    const storefrontSrc = readFileSync(resolve(webRoot, "app/app/store/components/storefront-tab.tsx"), "utf8");
    const presenceSrc = readFileSync(resolve(webRoot, "app/app/presence/pages/page.tsx"), "utf8");

    expect(launchSrc).not.toMatch(/CustomDomainPanel/);
    expect(storefrontSrc).not.toMatch(/CustomDomainPanel/);
    expect(presenceSrc).not.toMatch(/Custom domain \(coming soon\)/i);
    expect(presenceSrc).not.toMatch(/placeholder="www\.yourbusiness\.com"/);
  });
});
