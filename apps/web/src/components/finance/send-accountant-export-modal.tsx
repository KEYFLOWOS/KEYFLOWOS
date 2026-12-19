"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Mail, Send, X } from "lucide-react";
import { toast } from "sonner";
import { sendAccountantExportEmail } from "@/lib/client";
import { isModuleScopeRefusal } from "@/lib/module-scope-refusal";
import { isTopmostLayer, stopComposingEscape, useOverlayLayer } from "@/components/ui/overlay-stack";

/** The controls Tab moves between inside the box. */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * FU-FINANCE-SETTINGS-SCOPE (V1-71): the server refuses a send that saves a new accountant address (saveRecipient)
 * unless the member holds settings admin and revenue read: "Insufficient permissions: saving the accountant's email
 * address, which receives the business's books (the accountant export), needs settings admin access (you have none)".
 * The whole request is undone (nothing sent, nothing written), so the box says that and claims nothing.
 *
 * Repair (review FSS-CR-2): the words say what this box refused, saving a new default from here. Review FSS-CR-3: a
 * refused save unticks "Remember" and offers "Send without saving", the same address in one click.
 *
 * FU-FINANCE-SETTINGS-PATCH (owner ruling D-205): PATCH settings now holds the address to the same rule, and GET
 * settings says in advance whether the member may save it (mayChangeAccountantEmail), which the pages pass here as
 * `mayRemember`. When it is false the box offers no "Remember" (nothing to tick, nothing to be refused) and says why in
 * one line; when it is not known (an older answer) the box offers it as before and the refusal path above still holds.
 */
export const ACCOUNTANT_SAVE_REFUSED =
  "Nothing was sent, and the saved accountant address was not changed: saving a new default recipient from here needs settings admin access in this business. You can still send the export to this address without saving it.";

/** What the box says, in place of "Remember", to a member who may not save the address (mayRemember false). */
export const ACCOUNTANT_SEND_ONLY =
  "This address is not saved as the default recipient: saving one needs settings admin access in this business.";

/** What the box says when a send throws, the request never answered (R1, review B). */
export const ACCOUNTANT_SEND_FAILED = "Nothing was sent: the export could not be sent. Try again.";

/** What the box says when the workspace has no mail sender (R1, review A L2). */
export const ACCOUNTANT_NO_MAIL_SENDER = "Nothing was sent: email isn't set up for this workspace yet.";
/**
 * FU-L-012 (ACCOUNTANT-BOX-HONEST, RND-B packet 6): a 503 from a proxy/gateway
 * can arrive after upstream delivery started, so never claim "Nothing was sent"
 * and never mention an internal "email service".
 */
export const ACCOUNTANT_SERVICE_UNAVAILABLE =
  "We couldn't confirm the send because KEYFLOWOS didn't answer. Check with your accountant before sending again.";
/** Bounded wait timeout when the request never answers (never claims "nothing was sent"). */
export const ACCOUNTANT_SEND_UNCONFIRMED =
  "We couldn't confirm the send. Check with your accountant before sending again.";
export const ACCOUNTANT_SEND_TIMEOUT_MS = 30_000;

type SendAnswer = { error?: string | null; status?: number } | null | undefined;

/** Whether a send was refused for its saveRecipient (the server's binding refusal), not for the send itself. */
export function isAccountantSaveRefusal(res: SendAnswer): boolean {
  return Boolean(res && res.error && res.status === 403 && /\baccountant's email address\b/.test(res.error));
}

/** What the accountant box says when a send is answered with an error, in plain words, or null when it went through. */
export function accountantSendRefusal(res: SendAnswer): string | null {
  if (!res || !res.error) return null;
  if (isAccountantSaveRefusal(res)) return ACCOUNTANT_SAVE_REFUSED;
  if (isModuleScopeRefusal(res, "revenue")) return "Nothing was sent: sending the accountant export needs access to this business's books.";
  // R1 (review A, L2): no mail sender (the server's 400 'Email sender is not configured…') is said in plain words; the
  // server's operator text (which names its environment variables) is not shown.
  if (res.status === 400 && /email sender is not configured/i.test(res.error)) return ACCOUNTANT_NO_MAIL_SENDER;
  // FU-L-012: a 503 is from the proxy/gateway in front of the API (which may have already dispatched the upstream request),
  // so it says the send could not be confirmed, with no "email service" mention and no raw server text.
  if (res.status === 503) return ACCOUNTANT_SERVICE_UNAVAILABLE;
  return `Nothing was sent. ${res.error}`;
}

/**
 * The "Send to accountant" box of the Reports and Tax pages (one component: the two copies had drifted apart only in
 * their icons). Sends the accountant export ZIP for a period to an address; "Remember this as the default recipient"
 * asks the server to save it as Business.accountantEmail, and `onSavedDefault` runs only when the server says it did.
 * `mayRemember` is GET settings' mayChangeAccountantEmail: false hides "Remember" (FU-FINANCE-SETTINGS-PATCH); undefined
 * (not known) offers it.
 *
 * SEND-TO-ACCOUNTANT (board P348, journey H9): the box is a modal dialog (role="dialog", aria-modal, named by its
 * title and described by the period line). Focus moves to the recipient field on open, stays inside on Tab and
 * Shift+Tab, and returns to what opened the box on close. Escape closes it as the topmost overlay layer (the shared
 * overlay stack; an Escape that ends an IME composition is the composition's). While a send is in flight nothing
 * closes it (Escape, Cancel, the X, the backdrop) and its fields and buttons are disabled.
 */
export function SendAccountantExportModal({
  businessId, start, end, defaultEmail, mayRemember, onClose, onSavedDefault, timeoutMs = ACCOUNTANT_SEND_TIMEOUT_MS,
}: {
  businessId: string;
  start: string;
  end: string;
  defaultEmail: string | null;
  mayRemember?: boolean;
  onClose: () => void;
  onSavedDefault: (v: string | null) => void;
  timeoutMs?: number;
}) {
  const offerRemember = mayRemember !== false;
  const [to, setTo] = useState(defaultEmail ?? "");
  const [message, setMessage] = useState("");
  const [saveDefault, setSaveDefault] = useState(offerRemember && !defaultEmail);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  // Review FSS-CR-3: the saveRecipient was refused, so the box offers the same send without saving.
  const [offerUnsaved, setOfferUnsaved] = useState(false);
  const inFlight = useRef(false);
  const requestSeqRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const titleId = useId();
  const periodId = useId();

  // What had focus when the box opened (read on the first render, before the recipient field takes focus).
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, []);
  /** Closes the box, unless a send is in flight. */
  const close = () => {
    if (!inFlight.current) onCloseRef.current();
  };
  const dialogRef = useRef<HTMLDivElement>(null);
  const recipientRef = useRef<HTMLInputElement>(null);
  const sendButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);
  const focusSendButton = () => {
    restoreFocusRef.current = true;
  };
  useEffect(() => {
    // Move focus back to the Send button once React commits disabled=false (FU-L-012)
    // so focus is never stranded on the dialog container after a refusal or timeout.
    if (!sending && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      sendButtonRef.current?.focus();
    }
  }, [sending]);
  // R2 (sweep S2, P308 census): Escape is the shared overlay stack's, with stopPropagation, so while the box is the
  // topmost layer the stack marks the Escape handled and stops it before closing the box (synchronously, so the app's
  // window Escape shortcuts never see it); R1's own capture-phase listener is gone, the census allows none.
  useOverlayLayer(true, dialogRef, close, { stopPropagation: true });
  useEffect(() => {
    recipientRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (e.key !== "Tab" || !isTopmostLayer(dialog)) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        // Every control is disabled while a send is in flight: focus stays on the box itself, not the page behind.
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const outside = active === dialog || !dialog.contains(active);
      if (outside || (e.shiftKey ? active === first : active === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener && opener.isConnected) opener.focus();
    };
  }, [opener]);

  const submit = async (saveRecipient: boolean) => {
    // R1 (review A, S1/S2): one send at a time, whatever the buttons show (two presses in one batch, or a stale button).
    if (inFlight.current) return;
    if (!to.trim()) {
      toast.error("Recipient email is required");
      return;
    }
    const seq = ++requestSeqRef.current;
    inFlight.current = true;
    setSending(true);
    // R1 (review A, L1): the control pressed is about to be disabled; focus stays in the box, on the box itself.
    dialogRef.current?.focus();
    setRefusal(null);
    setOfferUnsaved(false);

    const TIMED_OUT = Symbol("accountant_send_timeout");
    const timeoutPromise = new Promise<typeof TIMED_OUT>((resolve) => {
      timeoutRef.current = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
    });

    let r: Awaited<ReturnType<typeof sendAccountantExportEmail>> | typeof TIMED_OUT;
    try {
      r = await Promise.race([
        sendAccountantExportEmail(businessId, {
          start, end,
          to: to.trim(),
          message: message.trim() || null,
          saveRecipient,
        }),
        timeoutPromise,
      ]);
    } catch (__nfErr) {
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      console.warn(`[send-accountant-export-modal] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // R1 (review B): a send that throws (the request never answered) is said, and the box stays usable.
      setRefusal(ACCOUNTANT_SEND_FAILED);
      toast.error(ACCOUNTANT_SEND_FAILED);
      focusSendButton();
      return;
    } finally {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (seq === requestSeqRef.current) {
        inFlight.current = false;
        if (mountedRef.current) setSending(false);
      }
    }
    if (!mountedRef.current || seq !== requestSeqRef.current) return;
    if (r === TIMED_OUT) {
      requestSeqRef.current += 1;
      setRefusal(ACCOUNTANT_SEND_UNCONFIRMED);
      toast.error(ACCOUNTANT_SEND_UNCONFIRMED);
      focusSendButton();
      return;
    }
    const refused = accountantSendRefusal(r);
    if (refused) {
      // The box stays open with what was typed. A refused save of the recipient unticks "Remember" (so a plain Send
      // does not ask again) and offers "Send without saving".
      setRefusal(refused);
      if (isAccountantSaveRefusal(r)) {
        setSaveDefault(false);
        setOfferUnsaved(true);
      }
      toast.error(refused);
      focusSendButton();
      return;
    }
    toast.success(`Sent to ${r.data?.to ?? to.trim()}`);
    if (r.data?.savedAsDefault) onSavedDefault(r.data.to);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[var(--kf-z-modal)] flex items-center justify-center p-4">
      <div data-testid="accountant-export-backdrop" className="absolute inset-0 bg-black/50" onClick={close} aria-hidden="true" />
      <div
        ref={dialogRef}
        // R2: an Escape that ends an IME composition is the composition's: the overlay stack leaves it alone, so the box
        // stops it here (element-scoped) before the app's window Escape shortcuts see it (R1 review A S3, SR-03).
        onKeyDown={stopComposingEscape}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={periodId}
        aria-busy={sending || undefined}
        tabIndex={-1}
        className="relative w-full max-w-md bg-background border border-border rounded-xl shadow-xl outline-none"
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-primary" />
            <h3 id={titleId} className="text-sm font-semibold">Send accountant export</h3>
          </div>
          <button type="button" onClick={close} disabled={sending} className="p-1 rounded hover:bg-card text-muted-foreground disabled:opacity-50" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <p id={periodId} className="text-xs text-muted-foreground">
            Sends the accountant export ZIP for <strong>{start}</strong> to <strong>{end}</strong> as an email attachment.
          </p>
          <label className="block">
            <span className="text-xs font-medium">Recipient email</span>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              ref={recipientRef}
              disabled={sending}
              placeholder="accountant@firm.com"
              className="mt-1 w-full rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-sm disabled:opacity-50"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium">Cover note (optional)</span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={sending}
              rows={4}
              placeholder="Hi — attached is the latest export for your review."
              className="mt-1 w-full rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-sm resize-none"
            />
          </label>
          {offerRemember ? (
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={saveDefault}
                onChange={(e) => setSaveDefault(e.target.checked)}
                disabled={sending}
                className="rounded border-border"
              />
              Remember this as the default recipient
            </label>
          ) : (
            <p className="text-xs text-muted-foreground">{ACCOUNTANT_SEND_ONLY}</p>
          )}
          {refusal && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
              {refusal}
            </p>
          )}
          {offerUnsaved && (
            <button
              type="button"
              onClick={() => submit(false)}
              disabled={sending || !to.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-card disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Send without saving
            </button>
          )}
        </div>
        <div className="px-4 py-3 border-t border-border flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={close}
            disabled={sending}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-card disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            ref={sendButtonRef}
            type="button"
            onClick={() => submit(offerRemember && saveDefault)}
            disabled={sending || !to.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send email
          </button>
        </div>
      </div>
    </div>
  );
}
