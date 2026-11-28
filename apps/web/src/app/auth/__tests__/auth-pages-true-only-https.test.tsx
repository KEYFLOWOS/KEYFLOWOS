// @vitest-environment-options {"url": "https://localhost/"}
/**
 * P319 R1 (WEDGE M1): the auth pages served over https. The cases are auth-pages-cases.tsx's, shared with the
 * other scheme's file.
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

import { defineAuthPageCases } from "./auth-pages-cases";

defineAuthPageCases("https:");

