// @vitest-environment-options {"url": "http://localhost/"}
/**
 * P319 R1 (WEDGE M1): the auth pages served over http. The cases are auth-pages-cases.tsx's, shared with the
 * other scheme's file; the head and the census run here, once.
 */
import { vi } from "vitest";

// every wait has a 10 s ceiling (a ceiling, not a delay); the case timeout is above them
vi.setConfig({ testTimeout: 30_000 });

const env = vi.hoisted(() => {
  // the login form offers password reset only with Supabase configured (read when the module loads)
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://p319.supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "p319-anon-key-not-real";
  return { router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => env.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
// the root layout, imported for its metadata (as the P238 spec mounts it)
vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "" }), Geist_Mono: () => ({ variable: "" }) }));
vi.mock("@/components/providers", () => ({ Providers: ({ children }: { children: unknown }) => children }));
vi.mock("@/components/register-sw", () => ({ RegisterSW: () => null }));
vi.mock("@/components/ui/offline-banner", () => ({ OfflineBanner: () => null }));
vi.mock("@/components/web-vitals", () => ({ WebVitals: () => null }));
import { defineAuthPageCases, defineHeadCases, defineCopyCases } from "./auth-pages-cases";

defineAuthPageCases("http:");
defineHeadCases();
defineCopyCases();
