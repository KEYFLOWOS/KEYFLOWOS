/**
 * P308a (FU-OVERLAY-STACK-APP-WIDE, Part 1 — shared components/* & hooks/*):
 *
 * Every shared overlay in `apps/web/src/components/**` and `apps/web/src/hooks/**`
 * that handles Escape or renders a `role="dialog"` / `role="alertdialog"` must
 * register on the shared `overlay-stack.ts` (`useOverlayLayer` / `useTopmostEscape`)
 * so pressing Escape ALWAYS closes ONLY the topmost layer — never dismissing an
 * underlying sheet, drawer, popover, or modal beneath a stacked dialog.
 */
import fs from "node:fs";
import path from "node:path";
import type { ElementType, ReactNode } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup, act } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/app/command-center",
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

vi.mock("@/lib/client", () => ({
  referContact: vi.fn(),
  flowSearch: vi.fn().mockResolvedValue({ data: null }),
  scanContactImage: vi.fn(),
  submitPublicIntake: vi.fn(),
}));

vi.mock("@/components/email/compose-context", () => ({
  useCompose: () => ({ openCompose: vi.fn() }),
}));

import { ConfirmDialog } from "../confirm-dialog";
import { SideSheet } from "../side-sheet";
import { SetupModal } from "../setup-modal";
import { UpgradeModal } from "../upgrade-modal";
import { MobileActionSheet } from "../mobile-action-sheet";
import { ModuleLauncherSheet } from "../module-launcher-sheet";
import { RecordDetailDrawer } from "../record-detail-drawer";
import { ShareLinkModal } from "../share-link-modal";
import { InfoBadge } from "../info-badge";
import { ReferContactDialog } from "../../contacts/refer-contact-dialog";
import { MergeContactsModal } from "../../contacts/merge-contacts-modal";
import { KeyboardShortcutsHelp } from "../../functional/keyboard-shortcuts-help";
import { CommandPalette } from "../../command-palette";
import { hasOpenLayers } from "../overlay-stack";

afterEach(() => {
  cleanup();
});

function pressEscape() {
  fireEvent.keyDown(document, { key: "Escape" });
}

function renderStacked(
  renderUnder: (onClose: () => void) => ReactNode,
  opts?: { triggerOpen?: () => void; expectUnderCloseCount?: number },
) {
  const onUnderClose = vi.fn();
  const onTopCancel = vi.fn();

  const view = render(
    <>
      {renderUnder(onUnderClose)}
      <ConfirmDialog
        open={false}
        title="Top confirm"
        message="Confirm topmost action"
        onConfirm={vi.fn()}
        onCancel={onTopCancel}
      />
    </>,
  );

  opts?.triggerOpen?.();

  // Open ConfirmDialog AFTER the underlying overlay so ConfirmDialog is topmost.
  view.rerender(
    <>
      {renderUnder(onUnderClose)}
      <ConfirmDialog
        open={true}
        title="Top confirm"
        message="Confirm topmost action"
        onConfirm={vi.fn()}
        onCancel={onTopCancel}
      />
    </>,
  );

  // First Escape MUST close ONLY the topmost ConfirmDialog — NEVER the underlying overlay.
  pressEscape();
  expect(onTopCancel).toHaveBeenCalledTimes(1);
  expect(onUnderClose).toHaveBeenCalledTimes(0);

  // Once the topmost ConfirmDialog closes, the next Escape closes the underlying overlay.
  view.rerender(
    <>
      {renderUnder(onUnderClose)}
      <ConfirmDialog
        open={false}
        title="Top confirm"
        message="Confirm topmost action"
        onConfirm={vi.fn()}
        onCancel={onTopCancel}
      />
    </>,
  );

  pressEscape();
  if (opts?.expectUnderCloseCount !== undefined) {
    expect(onUnderClose).toHaveBeenCalledTimes(opts.expectUnderCloseCount);
  } else {
    expect(onUnderClose).toHaveBeenCalledTimes(1);
  }
}

describe("P308a: shared components/* overlays register on overlay-stack", () => {
  it("components/ui/side-sheet yields Escape to a stacked ConfirmDialog", () => {
    renderStacked((onClose) => (
      <SideSheet open={true} onClose={onClose} title="Shared Sheet">
        <p>Body</p>
      </SideSheet>
    ));
  });

  it("components/ui/setup-modal yields Escape to a stacked ConfirmDialog", () => {
    renderStacked((onClose) => (
      <SetupModal open={true} onClose={onClose} title="Setup">
        <p>Body</p>
      </SetupModal>
    ));
  });

  it("components/ui/upgrade-modal yields Escape to a stacked ConfirmDialog", () => {
    renderStacked((onClose) => (
      <UpgradeModal open={true} onClose={onClose} feature="Pro Reports" />
    ));
  });

  it("components/ui/mobile-action-sheet yields Escape to a stacked ConfirmDialog", () => {
    renderStacked((onClose) => (
      <MobileActionSheet
        open={true}
        onClose={onClose}
        title="Actions"
        items={[{ key: "edit", label: "Edit", onSelect: vi.fn() }]}
      />
    ));
  });

  it("components/ui/module-launcher-sheet yields Escape to a stacked ConfirmDialog", () => {
    renderStacked((onClose) => (
      <ModuleLauncherSheet
        open={true}
        onClose={onClose}
        title="Flows"
        sections={[{ id: "core", label: "Core", items: [{ id: "crm", label: "CRM", href: "/app/crm", icon: () => null }] }]}
      />
    ));
  });

  it("components/ui/record-detail-drawer yields Escape to a stacked ConfirmDialog", () => {
    renderStacked((onClose) => (
      <RecordDetailDrawer open={true} onClose={onClose} entity="invoice" title="INV-001">
        <p>Details</p>
      </RecordDetailDrawer>
    ));
  });

  it("components/ui/share-link-modal yields Escape to a stacked ConfirmDialog", () => {
    renderStacked((onClose) => (
      <ShareLinkModal open={true} onClose={onClose} url="https://example.com/pay/1" title="Share" />
    ));
  });

  it("components/ui/info-badge yields Escape to a stacked ConfirmDialog", () => {
    const onTopCancel = vi.fn();
    const view = render(
      <>
        <InfoBadge title="Help tip" body="Helpful detail" />
        <ConfirmDialog
          open={false}
          title="Top confirm"
          message="Confirm"
          onConfirm={vi.fn()}
          onCancel={onTopCancel}
        />
      </>,
    );

    const trigger = view.getByRole("button", { name: "Info: Help tip" });
    fireEvent.click(trigger);
    expect(view.getByText("Helpful detail")).toBeTruthy();

    view.rerender(
      <>
        <InfoBadge title="Help tip" body="Helpful detail" />
        <ConfirmDialog
          open={true}
          title="Top confirm"
          message="Confirm"
          onConfirm={vi.fn()}
          onCancel={onTopCancel}
        />
      </>,
    );

    pressEscape();
    expect(onTopCancel).toHaveBeenCalledTimes(1);
    expect(view.queryByText("Helpful detail")).toBeTruthy();

    view.rerender(
      <>
        <InfoBadge title="Help tip" body="Helpful detail" />
        <ConfirmDialog
          open={false}
          title="Top confirm"
          message="Confirm"
          onConfirm={vi.fn()}
          onCancel={onTopCancel}
        />
      </>,
    );

    pressEscape();
    expect(view.queryByText("Helpful detail")).toBeNull();
  });

  it("components/contacts/refer-contact-dialog closes on Escape via overlay-stack and yields to ConfirmDialog", () => {
    renderStacked((onClose) => (
      <ReferContactDialog open={true} contactId="c1" onClose={onClose} />
    ));
  });

  it("components/contacts/merge-contacts-modal yields Escape to a stacked ConfirmDialog", () => {
    const left = { id: "c1", firstName: "Ada", lastName: "Lovelace" };
    const right = { id: "c2", firstName: "Ada", lastName: "Byron" };
    renderStacked((onClose) => (
      <MergeContactsModal
        open={true}
        left={left}
        right={right}
        onClose={onClose}
        onMerge={vi.fn().mockResolvedValue(undefined)}
      />
    ));
  });

  it("components/command-palette closes on Escape via overlay-stack and yields to ConfirmDialog", () => {
    renderStacked((onClose) => (
      <CommandPalette open={true} onClose={onClose} />
    ));
  });

  it("components/functional/keyboard-shortcuts-help yields Escape to a stacked ConfirmDialog", () => {
    const onTopCancel = vi.fn();
    const view = render(
      <>
        <KeyboardShortcutsHelp />
        <ConfirmDialog
          open={false}
          title="Top confirm"
          message="Confirm"
          onConfirm={vi.fn()}
          onCancel={onTopCancel}
        />
      </>,
    );

    act(() => {
      window.dispatchEvent(new CustomEvent("kf:show-shortcuts"));
    });
    expect(view.getByText("Keyboard Shortcuts")).toBeTruthy();

    view.rerender(
      <>
        <KeyboardShortcutsHelp />
        <ConfirmDialog
          open={true}
          title="Top confirm"
          message="Confirm"
          onConfirm={vi.fn()}
          onCancel={onTopCancel}
        />
      </>,
    );

    pressEscape();
    expect(onTopCancel).toHaveBeenCalledTimes(1);
    expect(view.queryByText("Keyboard Shortcuts")).toBeTruthy();

    view.rerender(
      <>
        <KeyboardShortcutsHelp />
        <ConfirmDialog
          open={false}
          title="Top confirm"
          message="Confirm"
          onConfirm={vi.fn()}
          onCancel={onTopCancel}
        />
      </>,
    );

    pressEscape();
    expect(view.queryByText("Keyboard Shortcuts")).toBeNull();
    expect(hasOpenLayers()).toBe(false);
  });

  it("static P308a contract: every overlay in components/* and hooks/* uses overlay-stack", () => {
    const webSrc = path.resolve(__dirname, "../../..");
    const roots = [path.join(webSrc, "components"), path.join(webSrc, "hooks")];
    const files: string[] = [];

    const walk = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (ent.name === "__tests__") continue;
          walk(full);
        } else if (/\.(tsx|ts)$/.test(ent.name) && !/\.(test|spec)\./.test(ent.name)) {
          files.push(full);
        }
      }
    };
    roots.forEach(walk);

    // Non-overlay files legitimately handling Escape on an inline input (not a global listener):
    const NON_OVERLAY_INLINE_ESC = new Set([
      "components/key/chat/key-chat-command-bar.tsx",
    ]);

    const offenders: string[] = [];
    for (const file of files) {
      const rel = path.relative(webSrc, file).replace(/\\/g, "/");
      if (rel === "components/ui/overlay-stack.ts") continue;
      if (NON_OVERLAY_INLINE_ESC.has(rel)) continue;
      const src = fs.readFileSync(file, "utf8");
      const hasGlobalEsc =
        /addEventListener\s*\(\s*["'`]keydown["'`]/.test(src) &&
        /["'`]Escape["'`]/.test(src);
      const hasDialogRole = /role\s*=\s*["'`](?:dialog|alertdialog)["'`]/.test(src);
      if (!hasGlobalEsc && !hasDialogRole) continue;
      const importsStack = /from\s+["'`](?:@\/components\/ui\/overlay-stack|\.\.?\/(?:ui\/)?overlay-stack)["'`]/.test(src);
      if (!importsStack) {
        offenders.push(`${rel} (missing overlay-stack import)`);
      }
    }

    expect(offenders).toEqual([]);
  });
});
