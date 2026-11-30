/**
 * P308a R2: immutable RED spec pinning all R1 A11y/Security + Correctness review findings:
 *   1. NewEntityMenu registers directly on overlay-stack (`useOverlayLayer(!whatsAppOpen, menuRef, onClose)`),
 *      preventing Escape from navigating away on detail pages (`e.defaultPrevented`), closing NewEntityMenu
 *      before an underlying SideSheet, and responding to `closeTopmostLayer()` (mobile back gesture).
 *   2. KeyAgent's window Escape listener respects `e.defaultPrevented` / stacked modal dialogs so closing a
 *      topmost ConfirmDialog does not also abort an underlying VoiceConversation / PTT session or double-fire.
 *   3. RecordDetailDrawer registers its outer `role="dialog" aria-modal="true"` element on overlay-stack so
 *      `isTopmostLayer(dialog)` and `isTopmostModalLayer(dialog)` match the dialog wrapper.
 *   4. ReferContactDialog backdrop click does not close while submitting.
 */
import type { ElementType, ReactNode } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/app/crm/contacts/c_123",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  motion: new Proxy(
    {},
    {
      get: (_target, prop: string) => {
        const Tag = prop as ElementType;
        return function MotionStub({
          children,
          initial: _i,
          animate: _a,
          exit: _e,
          transition: _t,
          whileHover: _wh,
          whileTap: _wt,
          layout: _l,
          drag: _d,
          dragConstraints: _dc,
          dragElastic: _de,
          onDragEnd: _ode,
          ...rest
        }: Record<string, unknown> & { children?: ReactNode }) {
          return <Tag {...rest}>{children}</Tag>;
        };
      },
    },
  ),
}));

vi.mock("@/lib/business-settings", () => ({
  useBusinessSettings: () => ({ status: "ready", sells: "services" }),
}));

vi.mock("@/lib/client", () => ({
  referContact: vi.fn(() => new Promise(() => {})),
  flowSearch: vi.fn().mockResolvedValue({ data: null }),
  scanContactImage: vi.fn(),
  submitPublicIntake: vi.fn(),
}));

import { SideSheet } from "../side-sheet";
import { RecordDetailDrawer } from "../record-detail-drawer";
import { ConfirmDialog } from "../confirm-dialog";
import { NewEntityMenu } from "../../layout/new-entity-menu";
import { ReferContactDialog } from "../../contacts/refer-contact-dialog";
import { closeTopmostLayer, isTopmostLayer, isTopmostModalLayer } from "../overlay-stack";
import fs from "node:fs";
import path from "node:path";

afterEach(() => {
  cleanup();
});

describe("P308a R2: NewEntityMenu stacking, KeyAgent defaultPrevented guard, RecordDetailDrawer dialog ref", () => {
  it("NewEntityMenu registers on overlay-stack, closes before an underlying SideSheet, prevents default, and responds to closeTopmostLayer", () => {
    const onSheetClose = vi.fn();
    const onMenuClose = vi.fn();

    const view = render(
      <SideSheet open={true} onClose={onSheetClose} title="Underlying Sheet">
        <p>Sheet content</p>
      </SideSheet>,
    );

    // Open NewEntityMenu AFTER SideSheet so NewEntityMenu is visually & logically topmost
    view.rerender(
      <>
        <SideSheet open={true} onClose={onSheetClose} title="Underlying Sheet">
          <p>Sheet content</p>
        </SideSheet>
        <NewEntityMenu onClose={onMenuClose} />
      </>,
    );

    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(onMenuClose).toHaveBeenCalledTimes(1);
    expect(onSheetClose).toHaveBeenCalledTimes(0);

    // Also verify closeTopmostLayer() (mobile back gesture kf:escape) hits NewEntityMenu first
    onMenuClose.mockClear();
    expect(closeTopmostLayer()).toBe(true);
    expect(onMenuClose).toHaveBeenCalledTimes(1);
    expect(onSheetClose).toHaveBeenCalledTimes(0);
  });

  it("RecordDetailDrawer registers its outer role='dialog' aria-modal='true' wrapper on overlay-stack", () => {
    const onClose = vi.fn();
    render(
      <RecordDetailDrawer open={true} onClose={onClose} entity="invoice" title="INV-002">
        <p>Body</p>
      </RecordDetailDrawer>,
    );
    const dialog = screen.getByRole("dialog");
    expect(isTopmostLayer(dialog)).toBe(true);
    expect(isTopmostModalLayer(dialog)).toBe(true);
  });

  it("KeyAgent window Escape handler guards against e.defaultPrevented and modalDialogOpen; use-app-layout has no raw Escape listener", () => {
    const webSrc = path.resolve(__dirname, "../../..");
    const keyAgentSrc = fs.readFileSync(path.join(webSrc, "components/key/key-agent.tsx"), "utf8");
    const escBranchMatch = /else\s+if\s*\(\s*e\.key\s*===\s*"Escape"\s*\)\s*\{([^}]+)\}/.exec(keyAgentSrc);
    expect(escBranchMatch, "KeyAgent Escape branch must exist").not.toBeNull();
    expect(escBranchMatch![1]).toContain("e.defaultPrevented");
    expect(escBranchMatch![1]).toContain("modalDialogOpen()");

    const layoutSrc = fs.readFileSync(path.join(webSrc, "hooks/use-app-layout.ts"), "utf8");
    expect(layoutSrc).not.toMatch(/e\.key\s*===\s*["'`]Escape["'`]/);
  });

  it("ReferContactDialog backdrop click is ignored while submitting", () => {
    const onClose = vi.fn();
    const { container } = render(
      <>
        <ReferContactDialog open={true} contactId="c1" onClose={onClose} />
        <ConfirmDialog
          open={false}
          title="Hidden"
          message="Hidden"
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      </>,
    );

    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Log referral" }));
    // Submission is now in-flight (never resolves) -> backdrop click must NOT close
    const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(0);
  });
});
