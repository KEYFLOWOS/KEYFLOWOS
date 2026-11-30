/**
 * P421 (same mechanism, found in the P419 review): /app/crm/contacts?action=new opens quick add only while mounted.
 *
 * The page opened quick add with `setTimeout(() => window.dispatchEvent(...), 0)` that nothing cleared, so a page
 * unmounted before the timer ran still dispatched kf:open-quick-add-contact (and, at teardown, against a gone
 * `window`).
 *
 *   CQT-01  RED-BEFORE  ?action=new, unmounted at once: quick add is not asked to open
 *   CQT-03  RED-BEFORE  (P421 R2, correctness review MINOR-2) under StrictMode's simulated unmount and remount, quick
 *                       add still opens, once
 *   CQT-02  pin         ?action=new, mounted: quick add is asked to open, once
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StrictMode, type ReactNode } from "react";
import { render, cleanup } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
  searchParams: new URLSearchParams("action=new"),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => "/app/crm/contacts",
  useSearchParams: () => nav.searchParams,
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: () => {} }) }));

import ContactsPage from "../contacts/page";
import { NavigationContextProvider } from "@/lib/navigation-context";
import { AiContextProvider } from "@/contexts/ai-context";
import { NotesProvider } from "@/components/keyflow/notes-context";
import { GuideProvider } from "@/contexts/guide-context";
import { TtsProvider } from "@/components/tts";
import { KeyChatProvider } from "@/components/key/chat";
import { GenomeProvider } from "@/contexts/genome-context";
import { settle } from "@/test/settle";

const BIZ = "biz_cqt";
const OPEN = "kf:open-quick-add-contact";

function AppProviders({ children }: { children: ReactNode }) {
  return (
    <NavigationContextProvider>
      <AiContextProvider>
        <NotesProvider>
          <GuideProvider>
            <TtsProvider>
              <KeyChatProvider>
                <GenomeProvider>{children}</GenomeProvider>
              </KeyChatProvider>
            </TtsProvider>
          </GuideProvider>
        </NotesProvider>
      </AiContextProvider>
    </NavigationContextProvider>
  );
}

let opened = 0;
const onOpen = () => { opened += 1; };

beforeEach(() => {
  opened = 0;
  window.addEventListener(OPEN, onOpen);
  window.history.replaceState(null, "", "/app/crm/contacts?action=new");
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "cqt-token");
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (pathname === "/identity/businesses") return json(200, [{ id: BIZ }]);
    if (pathname === "/identity/me") return json(200, { id: "u_cqt", email: "owner@cqt.test" });
    if (pathname === `/crm/businesses/${BIZ}/contacts`) return json(200, { contacts: [], nextCursor: null, hasMore: false });
    if (pathname === `/crm/businesses/${BIZ}/next-actions`) return json(200, []);
    return json(404, { statusCode: 404, message: `not stubbed: ${pathname}` });
  }));
});
afterEach(async () => {
  await settle(20);
  cleanup();
  window.removeEventListener(OPEN, onOpen);
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("P421: ?action=new opens quick add only while mounted", () => {
  it("CQT-01 RED-BEFORE: unmounted at once, quick add is not asked to open", async () => {
    const view = render(<AppProviders><ContactsPage /></AppProviders>);
    view.unmount();
    await settle(30);
    expect(opened, "kf:open-quick-add-contact after unmount").toBe(0);
  });

  it("CQT-02 pin: mounted, quick add is asked to open once", async () => {
    render(<AppProviders><ContactsPage /></AppProviders>);
    await settle(30);
    expect(opened).toBe(1);
  });

  it("CQT-03 RED-BEFORE: under StrictMode's simulated unmount and remount, quick add still opens once", async () => {
    render(<StrictMode><AppProviders><ContactsPage /></AppProviders></StrictMode>);
    await settle(30);
    expect(opened).toBe(1);
  });
});
