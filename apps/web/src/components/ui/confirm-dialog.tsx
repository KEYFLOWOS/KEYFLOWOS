"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { Button } from "@keyflow/ui";
import { useTopmostEscape } from "@/components/ui/overlay-stack";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: "danger" | "default";
  /**
   * Confirm is unavailable (the confirmed action is in flight, or what it acts on is still being read): the confirm
   * button is disabled so it is not sent twice or too early. Cancel, Escape and the backdrop stay live (P263 R7-3: the
   * refund dialog is busy while it reads the amount, and can be cancelled then).
   */
  busy?: boolean;
  /**
   * P263 R7-3: the confirmed action is in flight. Confirm is disabled, and Escape, Cancel and the backdrop do nothing,
   * so the dialog stays until the action answers (as SideSheet's closeDisabled and BillPayDialog do).
   */
  inFlight?: boolean;
};

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  variant = "default",
  busy = false,
  inFlight = false,
}: ConfirmDialogProps) {
  // P263 R6-11: a layer over what opened it (a sheet, say): Escape cancels this dialog only. R7-3: not while the
  // confirmed action is in flight (inFlight): Escape, Cancel and the backdrop then do nothing.
  const overlayRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const cancel = () => { if (!inFlight) onCancel(); };
  useTopmostEscape(open, overlayRef, cancel);
  // R7-5: focus moves to Cancel when the dialog opens, and back to what had it when it closes.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    (cancelRef.current && !cancelRef.current.disabled ? cancelRef.current : overlayRef.current)?.focus();
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); };
  }, [open]);
  // R8 (F5): the action's start disables the button that has focus (Confirm, pressed; or Cancel), and the browser
  // drops focus from a disabled button to <body>: focus moves to the dialog itself first.
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const active = document.activeElement;
    if (inFlight && overlay && active instanceof HTMLButtonElement && active.disabled && overlay.contains(active)) overlay.focus();
  }, [inFlight]);
  // R8 (A8): each dialog is labelled and described by its own title and message (two can be open at once).
  const titleId = useId();
  const messageId = useId();
  if (!open) return null;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const container = overlayRef.current;
    if (!container) return;
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div ref={overlayRef} tabIndex={-1} onKeyDown={handleKeyDown} className="fixed inset-0 z-[var(--kf-z-modal)] flex items-center justify-center outline-none" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={messageId}>
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={cancel}
        role="button"
        aria-label="Close dialog"
      />
      <div className="relative z-10 w-full max-w-md mx-4 rounded-xl border border-border bg-popover text-popover-foreground backdrop-blur-xl p-6 shadow-2xl">
        <h3 className="text-lg font-semibold mb-2 text-popover-foreground" id={titleId}>{title}</h3>
        <p className="text-sm text-muted-foreground mb-6" id={messageId}>{message}</p>
        <div className="flex justify-end gap-2">
          <Button ref={cancelRef} variant="subtle" onClick={cancel} disabled={inFlight} className="min-h-[44px]">
            {cancelLabel}
          </Button>
          <Button
            onClick={onConfirm}
            disabled={busy || inFlight}
            aria-busy={busy || inFlight || undefined}
            className={
              variant === "danger"
                ? "min-h-[44px] bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                : "min-h-[44px]"
            }
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
