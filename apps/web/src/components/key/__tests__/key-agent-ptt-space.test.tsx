/**
 * FU-KEY-PTT-SPACE-SWALLOWED (board P398; WCAG 2.1.1; found by the P347 R2 review in real Chromium).
 *
 * KeyAgent's push-to-talk listener sits on `window` and took every Space outside a text field: it cancelled the
 * keydown and the keyup, so while KEY is on, Space never pressed a focused button, link, tab, switch, checkbox or menu
 * item anywhere in the app (a cancelled keydown stops the browser from activating the control). Space now belongs to
 * the control that has it; push-to-talk starts only from somewhere that does nothing with Space.
 *
 * KeyAgent is mounted for real (the app's providers, the KEY switch read from GET /identity/me); only fetch is stubbed.
 * fireEvent returns dispatchEvent's answer: false when a listener called preventDefault.
 *
 *   PS-01  RED-BEFORE  Space on each kind of control (an element or an ARIA role) is not cancelled, down or up
 *   PS-02  RED-BEFORE  Space on something inside a control (its icon, its label text) is the control's
 *   PS-03  RED-BEFORE  a Space the control's own handler has already taken does not also start push-to-talk
 *   PS-04  control     Space on the page itself still starts push-to-talk, and releasing it ends it
 *   PS-05  control     text fields keep Space, as before
 *   PS-06  control     with KEY off (KEY_DISABLED) nothing takes Space anywhere, as before
 *   PS-09  RED-BEFORE  (R1) while a modal dialog is open (aria-modal="true") push-to-talk does not start: not on the
 *                      dialog's own surface or text, and not on the page behind it, which is inert (a click on the
 *                      dialog's padding leaves focus on <body>). A panel that is not modal is part of the page, and
 *                      still starts it
 *   PS-10  RED-BEFORE  (R1) the window losing focus ends push-to-talk: the key's release went to another window, so the
 *                      overlay would stay, and the next Space, wherever it was, would be taken as that release
 *   PS-11  RED-BEFORE  (R1) so does the tab being hidden
 *   PS-12  RED-BEFORE  (R1) hooks/use-push-to-talk.ts, a second copy of this listener that nothing used, is gone, and
 *                      nothing imports it
 *   PS-08  pin         a repeat on its own never starts push-to-talk
 *   PS-07  RED-BEFORE  a held Space repeats: while push-to-talk is on, the repeats are cancelled too (the page does
 *                      not scroll under the overlay); a repeat on a control stays the control's
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/command-center",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { Providers } from "@/components/providers";
import { TtsProvider } from "@/components/tts";
import { KeyChatProvider } from "@/components/key/chat";
import { KeyAgent } from "@/components/key/key-agent";

const BIZ = "biz_ps";
let keyDisabled = false;
let tokenSeq = 0;

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}
function answer(input: RequestInfo | URL): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, "http://localhost").pathname;
  if (path.endsWith("/identity/me")) return json(200, { id: "usr_ps", email: "owner@ps.test", keyDisabled });
  if (/\/(sessions|notifications|items|list)(\/|$)/.test(path)) return json(200, []);
  return json(200, {});
}

/** One of every kind of control Space presses, and things that are not controls. */
function Controls({ withModal = false }: { withModal?: boolean }) {
  return (
    <main>
      <button type="button" data-testid="button">Save</button>
      <button type="button" data-testid="icon-button" aria-label="Add to favorites"><svg data-testid="icon" /><span data-testid="label">Add</span></button>
      <a href="/app/money" data-testid="link">Money</a>
      <details><summary data-testid="summary">More</summary><p>Details</p></details>
      <div role="button" tabIndex={0} data-testid="role-button">Open</div>
      <span role="link" tabIndex={0} data-testid="role-link">Go</span>
      <div role="tab" tabIndex={0} data-testid="role-tab">Recurring</div>
      <div role="switch" tabIndex={0} aria-checked="false" data-testid="role-switch">Bank transfer</div>
      <div role="checkbox" tabIndex={0} aria-checked="false" data-testid="role-checkbox">Select</div>
      <div role="radio" tabIndex={0} aria-checked="false" data-testid="role-radio">Cash</div>
      <div role="menuitem" tabIndex={-1} data-testid="role-menuitem">Delete</div>
      <div role="menuitemcheckbox" tabIndex={-1} aria-checked="false" data-testid="role-menuitemcheckbox">Pinned</div>
      <div role="menuitemradio" tabIndex={-1} aria-checked="false" data-testid="role-menuitemradio">Newest</div>
      <div role="option" tabIndex={-1} aria-selected="false" data-testid="role-option">Ada Byron</div>
      <div role="combobox" tabIndex={0} aria-expanded="false" aria-controls="ps-list" data-testid="role-combobox">Customer</div>
      <div role="slider" tabIndex={0} aria-valuenow={1} data-testid="role-slider" />
      <div role="spinbutton" tabIndex={0} aria-valuenow={1} data-testid="role-spinbutton" />
      <div role="treeitem" tabIndex={0} aria-selected="false" data-testid="role-treeitem">Folder</div>
      <div role="textbox" tabIndex={0} data-testid="role-textbox" />
      <div role="searchbox" tabIndex={0} data-testid="role-searchbox" />
      <video controls data-testid="video" />
      <audio controls data-testid="audio" />
      <input data-testid="input" />
      <input type="checkbox" data-testid="native-checkbox" />
      <textarea data-testid="textarea" />
      <select data-testid="select"><option>One</option></select>
      <div contentEditable suppressContentEditableWarning data-testid="editable">Edit me</div>
      <p data-testid="text">Plain text</p>
      {withModal && (
        <div role="dialog" aria-modal="true" aria-label="New contact" tabIndex={-1} data-testid="modal">
          <p data-testid="modal-text">Add a contact</p>
        </div>
      )}
      <div role="dialog" aria-label="A panel that is not modal" tabIndex={-1} data-testid="panel">
        <p data-testid="panel-text">Notes</p>
      </div>
      <div data-testid="plain">A plain box</div>
      <div
        role="row"
        tabIndex={0}
        data-testid="own-handler"
        onKeyDown={(e) => { if (e.key === " ") e.preventDefault(); }}
      >
        A row that opens on Space itself
      </div>
    </main>
  );
}

const settle = (ms = 120) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

async function mount(withModal = false) {
  render(
    <Providers>
      <TtsProvider>
        <KeyChatProvider>
          <KeyAgent />
          <Controls withModal={withModal} />
        </KeyChatProvider>
      </TtsProvider>
    </Providers>,
  );
  // GET /identity/me answers, and KeyAgent reads the KEY switch.
  await settle(200);
}

const overlay = () => screen.queryByText("Hold Space to speak");
/** A Space pressed on an element: whether the keydown, then the keyup, was left alone (not cancelled). */
function space(el: Element) {
  const down = fireEvent.keyDown(el, { key: " ", code: "Space" });
  const up = fireEvent.keyUp(el, { key: " ", code: "Space" });
  return { down, up };
}

beforeEach(async () => {
  const mod = (await import("@/hooks/use-key-enabled")) as { resetKeySwitchForTests?: () => void };
  mod.resetKeySwitchForTests?.();
  keyDisabled = false;
  tokenSeq += 1;
  window.localStorage.setItem("kf_token", `ps-token-${tokenSeq}`);
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.spyOn(globalThis, "fetch").mockImplementation((input: RequestInfo | URL) => answer(input));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const CONTROLS = [
  "button", "icon-button", "link", "summary", "role-button", "role-link", "role-tab", "role-switch", "role-checkbox",
  "role-radio", "role-menuitem", "role-menuitemcheckbox", "role-menuitemradio", "role-option", "role-combobox",
  "role-slider", "role-spinbutton", "role-treeitem", "role-textbox", "role-searchbox", "video", "audio",
] as const;

describe("FU-KEY-PTT-SPACE-SWALLOWED: with KEY on, Space belongs to the control that has it", () => {
  it("control: KEY is on in this harness (Space on the page starts push-to-talk)", async () => {
    await mount();
    expect(fireEvent.keyDown(screen.getByTestId("plain"), { key: " ", code: "Space" }), "push-to-talk takes Space on the page").toBe(false);
    expect(overlay()).not.toBeNull();
    fireEvent.keyUp(screen.getByTestId("plain"), { key: " ", code: "Space" });
  });

  it.each(CONTROLS)("PS-01 RED-BEFORE: Space on %s is not cancelled, and push-to-talk does not start", async (id) => {
    await mount();
    const pressed = space(screen.getByTestId(id));
    expect(pressed.down, "the keydown is left to the control").toBe(true);
    expect(pressed.up, "the keyup is left to the control").toBe(true);
    expect(overlay(), "no push-to-talk overlay").toBeNull();
  });

  it.each(["icon", "label"])("PS-02 RED-BEFORE: Space on the %s inside a button is the button's", async (id) => {
    await mount();
    const pressed = space(screen.getByTestId(id));
    expect(pressed).toEqual({ down: true, up: true });
    expect(overlay()).toBeNull();
  });

  it("PS-03 RED-BEFORE: a Space the control's own handler has taken does not also start push-to-talk", async () => {
    await mount();
    const row = screen.getByTestId("own-handler");
    // The row's own handler cancels it (false): that is the row's doing, not push-to-talk's.
    expect(fireEvent.keyDown(row, { key: " ", code: "Space" })).toBe(false);
    expect(overlay(), "push-to-talk did not start on a key already handled").toBeNull();
    expect(fireEvent.keyUp(row, { key: " ", code: "Space" }), "and the keyup is not cancelled either").toBe(true);
  });

  it.each(["plain", "text"])("PS-04 control: Space on %s (not a control) starts push-to-talk, and releasing ends it", async (id) => {
    await mount();
    const el = screen.getByTestId(id);
    expect(fireEvent.keyDown(el, { key: " ", code: "Space" })).toBe(false);
    expect(overlay()).not.toBeNull();
    expect(fireEvent.keyUp(el, { key: " ", code: "Space" }), "the keyup that ends push-to-talk is cancelled").toBe(false);
    await settle(400);
    expect(overlay(), "the overlay goes when the key is released").toBeNull();
  });

  it("PS-04b control: Space on the document body starts push-to-talk", async () => {
    await mount();
    expect(fireEvent.keyDown(document.body, { key: " ", code: "Space" })).toBe(false);
    expect(overlay()).not.toBeNull();
    fireEvent.keyUp(document.body, { key: " ", code: "Space" });
  });

  it.each(["input", "native-checkbox", "textarea", "select", "editable"])("PS-05 control: %s keeps Space, as before", async (id) => {
    await mount();
    expect(space(screen.getByTestId(id))).toEqual({ down: true, up: true });
    expect(overlay()).toBeNull();
  });

  it("PS-07 RED-BEFORE: while Space is held on the page, its repeats are cancelled too, and a control's are not", async () => {
    await mount();
    const plain = screen.getByTestId("plain");
    expect(fireEvent.keyDown(plain, { key: " ", code: "Space" })).toBe(false);
    expect(fireEvent.keyDown(plain, { key: " ", code: "Space", repeat: true }), "a repeat while push-to-talk is on does not scroll the page").toBe(false);
    fireEvent.keyUp(plain, { key: " ", code: "Space" });
    await settle(50);
    expect(fireEvent.keyDown(screen.getByTestId("button"), { key: " ", code: "Space", repeat: true }), "a repeat on a button is the button's").toBe(true);
  });

  it("PS-08 pin: a repeat alone does not start push-to-talk (Space held since before focus reached the page)", async () => {
    await mount();
    expect(fireEvent.keyDown(screen.getByTestId("plain"), { key: " ", code: "Space", repeat: true }), "a repeat with push-to-talk off is left alone").toBe(true);
    expect(overlay()).toBeNull();
  });
});

describe("FU-KEY-PTT-SPACE-SWALLOWED R1: modal dialogs, a window that loses focus, and the unused hook", () => {
  it.each(["modal", "modal-text", "plain", "text"])("PS-09 RED-BEFORE: with a modal dialog open, Space on %s does not start push-to-talk and is not cancelled", async (id) => {
    await mount(true);
    expect(space(screen.getByTestId(id))).toEqual({ down: true, up: true });
    expect(overlay(), "no push-to-talk over a modal dialog").toBeNull();
  });

  it("PS-09 RED-BEFORE: with a modal dialog open and focus on the page itself (a click on the dialog's padding leaves it there), Space does not start push-to-talk", async () => {
    await mount(true);
    expect(space(document.body)).toEqual({ down: true, up: true });
    expect(overlay()).toBeNull();
  });

  it("PS-09 control: a control inside the modal dialog keeps Space", async () => {
    await mount(true);
    expect(space(screen.getByTestId("button"))).toEqual({ down: true, up: true });
  });

  it.each(["panel", "panel-text"])("PS-09 control: Space on %s (a dialog that is not modal) still starts push-to-talk", async (id) => {
    await mount();
    expect(fireEvent.keyDown(screen.getByTestId(id), { key: " ", code: "Space" })).toBe(false);
    expect(overlay()).not.toBeNull();
    fireEvent.keyUp(screen.getByTestId(id), { key: " ", code: "Space" });
  });

  it("PS-10 RED-BEFORE: the window losing focus ends push-to-talk; the next Space is not taken as its release", async () => {
    await mount();
    expect(fireEvent.keyDown(screen.getByTestId("plain"), { key: " ", code: "Space" })).toBe(false);
    expect(overlay()).not.toBeNull();
    // The key is released in another window: no keyup reaches this one.
    fireEvent.blur(window);
    await settle(400);
    expect(overlay(), "the overlay goes when the window loses focus").toBeNull();
    // Back in the window: a Space typed in a field is the field's, down and up.
    expect(space(screen.getByTestId("input")), "the next Space is not cancelled").toEqual({ down: true, up: true });
    // And the page starts push-to-talk afresh.
    expect(fireEvent.keyDown(screen.getByTestId("plain"), { key: " ", code: "Space" })).toBe(false);
    expect(overlay()).not.toBeNull();
    fireEvent.keyUp(screen.getByTestId("plain"), { key: " ", code: "Space" });
  });

  it("PS-11 RED-BEFORE: the tab being hidden ends push-to-talk", async () => {
    await mount();
    expect(fireEvent.keyDown(screen.getByTestId("plain"), { key: " ", code: "Space" })).toBe(false);
    expect(overlay()).not.toBeNull();
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    await settle(400);
    expect(overlay(), "the overlay goes when the tab is hidden").toBeNull();
    expect(fireEvent.keyUp(screen.getByTestId("input"), { key: " ", code: "Space" }), "a later keyup is not cancelled").toBe(true);
    hidden.mockRestore();
  });

  it("PS-11 control: the tab becoming visible again does not end a push-to-talk that is on", async () => {
    await mount();
    expect(fireEvent.keyDown(screen.getByTestId("plain"), { key: " ", code: "Space" })).toBe(false);
    fireEvent(document, new Event("visibilitychange")); // visibilityState is "visible" in jsdom
    await settle(100);
    expect(overlay(), "still on").not.toBeNull();
    fireEvent.keyUp(screen.getByTestId("plain"), { key: " ", code: "Space" });
  });

  it("PS-12 RED-BEFORE: the unused hook is gone, and no source file imports it", () => {
    const src = join(__dirname, "..", "..", "..");
    expect(existsSync(join(src, "hooks", "use-push-to-talk.ts")), "hooks/use-push-to-talk.ts").toBe(false);
    const importers: string[] = [];
    let read = 0;
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) { if (name !== "node_modules") walk(path); continue; }
        if (!/\.(tsx?|jsx?)$/.test(name) || path === __filename) continue;
        read += 1;
        if (/use-push-to-talk|usePushToTalk/.test(readFileSync(path, "utf8"))) importers.push(path.slice(src.length + 1));
      }
    };
    walk(src);
    expect(read, "source files read").toBeGreaterThan(500);
    expect(importers).toEqual([]);
  });
});

describe("FU-KEY-PTT-SPACE-SWALLOWED: with KEY off (KEY_DISABLED), nothing takes Space", () => {
  it.each([...CONTROLS, "plain", "text", "input"])("PS-06 control: Space on %s is not cancelled and no overlay shows", async (id) => {
    keyDisabled = true;
    await mount();
    expect(space(screen.getByTestId(id))).toEqual({ down: true, up: true });
    expect(overlay()).toBeNull();
  });
});
