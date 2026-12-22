import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { useOverlayLayer } from "../overlay-stack";
import { ModuleLauncherSheet } from "../module-launcher-sheet";
import { useConfirmDialog } from "../use-confirm-dialog";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
});

function TestModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlayLayer(open, ref, onClose);
  if (!open) return null;
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label="Trap Test">
      <button type="button" data-testid="first-btn">First</button>
      <button type="button" data-testid="last-btn">Last</button>
    </div>
  );
}

function ConfirmHarness({ onResult }: { onResult: (ok: boolean) => void }) {
  const { confirm, confirmDialog } = useConfirmDialog();
  const [status, setStatus] = useState("idle");
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const ok = await confirm({
            title: "Delete record?",
            message: "This cannot be undone.",
            confirmLabel: "Delete",
            variant: "danger",
          });
          setStatus(ok ? "confirmed" : "cancelled");
          onResult(ok);
        }}
      >
        Trigger Confirm
      </button>
      <span data-testid="confirm-status">{status}</span>
      {confirmDialog}
    </div>
  );
}

describe("UI-Wave 3 Overlay Focus Trap & Dialog Hygiene", () => {
  it("wraps Tab and Shift+Tab focus inside the topmost useOverlayLayer modal", () => {
    const onClose = vi.fn();
    render(
      <div>
        <button type="button" data-testid="outside-btn">Outside</button>
        <TestModal open onClose={onClose} />
      </div>,
    );

    const first = screen.getByTestId("first-btn");
    const last = screen.getByTestId("last-btn");

    last.focus();
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("renders exactly one accessible role=dialog in ModuleLauncherSheet", () => {
    render(
      <ModuleLauncherSheet
        open
        onClose={vi.fn()}
        title="All Modules"
        subtitle="Jump anywhere"
        sections={[]}
      />,
    );

    const dialogs = screen.getAllByRole("dialog");
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].getAttribute("aria-modal")).toBe("true");
    expect(screen.getAllByLabelText("Close")).toHaveLength(1);
  });

  it("useConfirmDialog renders themed ConfirmDialog and resolves true/false without window.confirm", async () => {
    const windowConfirmSpy = vi.spyOn(window, "confirm");
    const onResult = vi.fn();

    render(<ConfirmHarness onResult={onResult} />);
    fireEvent.click(screen.getByText("Trigger Confirm"));

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Delete record?")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(screen.getByTestId("confirm-status").textContent).toBe("confirmed");
    });

    expect(onResult).toHaveBeenCalledWith(true);
    expect(windowConfirmSpy).not.toHaveBeenCalled();
    windowConfirmSpy.mockRestore();
  });
});
