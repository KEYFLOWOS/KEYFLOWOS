"use client";

import React, { useEffect, useId, useLayoutEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { useTopmostEscape } from "@/components/ui/overlay-stack";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
  children?: React.ReactNode;
}

const variantStyles = {
  danger: { btn: "bg-red-500/10 text-red-400 hover:bg-red-500/20 border-red-500/30", icon: "text-red-400 bg-red-500/10" },
  warning: { btn: "bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 border-amber-500/30", icon: "text-amber-400 bg-amber-500/10" },
  primary: { btn: "bg-[hsl(var(--kf-accent1))]/10 text-[hsl(var(--kf-accent1))] hover:bg-[hsl(var(--kf-accent1))]/20 border-[hsl(var(--kf-accent1))]/30", icon: "text-[hsl(var(--kf-accent1))] bg-[hsl(var(--kf-accent1))]/10" },
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  onConfirm,
  onCancel,
  loading,
  children,
}: ConfirmDialogProps) {
  const style = variantStyles[variant];
  // P263 R6-11: a layer over what opened it (a sheet, say): Escape cancels this dialog only. R7-3: not while the
  // confirmed action is in flight (loading): Escape, Cancel and the backdrop then do nothing.
  const overlayRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // R8 (F7): while it animates out (closed), the dialog does nothing on a click. AnimatePresence renders the exiting
  // dialog as it last was (its handlers from while it was open), so whether it is still open is read through a ref.
  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
  });
  const cancel = () => { if (openRef.current && !loading) onCancel(); };
  const confirm = () => { if (openRef.current && !loading) onConfirm(); };
  useTopmostEscape(open, overlayRef, cancel);
  // R7-5: a dialog (role, aria-modal, labelled by its title, described by its description); focus moves to Cancel
  // when it opens and back to what had it when it closes.
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    (cancelRef.current && !cancelRef.current.disabled ? cancelRef.current : dialogRef.current)?.focus();
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); };
  }, [open]);
  // R8 (F5): the action's start disables the button that has focus (Confirm, pressed; or Cancel), and the browser
  // drops focus from a disabled button to <body>: focus moves to the dialog itself first.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const active = document.activeElement;
    if (loading && dialog && active instanceof HTMLButtonElement && active.disabled && dialog.contains(active)) dialog.focus();
  }, [loading]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={overlayRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--kf-z-stacked)] p-4"
          onClick={cancel}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-border/60 bg-card shadow-2xl overflow-hidden outline-none"
          >
            <div className="px-5 py-4">
              <div className="flex items-start gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.icon}`}>
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 id={titleId} className="text-sm font-semibold text-foreground">{title}</h3>
                  <p id={descriptionId} className="text-xs text-muted-foreground mt-1 leading-relaxed">{description}</p>
                  {children && <div className="mt-3 space-y-2">{children}</div>}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 px-5 py-4 border-t border-border/40">
              <button
                ref={cancelRef}
                onClick={cancel}
                disabled={loading}
                className="flex-1 px-4 py-2.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-white/[0.05] transition-colors border border-border/40 disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              <button
                onClick={confirm}
                disabled={loading}
                className={`flex-1 px-4 py-2.5 rounded-xl text-xs font-medium transition-colors border disabled:opacity-50 ${style.btn}`}
              >
                {loading ? "Working..." : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
