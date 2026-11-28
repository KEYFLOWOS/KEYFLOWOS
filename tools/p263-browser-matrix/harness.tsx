import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { SsrSheet } from "./ssr-sheet";
import { flushSync } from "react-dom";
import { SideSheet, QuickSheet } from "@/app/app/commerce/components/side-sheet";
import { useKeyboardShortcuts, useRouteKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useIsMobile as useIsMobileH } from "@/hooks/use-is-mobile";
import { ConfirmDialog as UiConfirmDialog } from "@/components/ui/confirm-dialog";
import { ConfirmDialog as FinanceConfirmDialog } from "@/app/app/finance/components/confirm-dialog";
import { BillPayDialog } from "@/app/app/expenses/components/bill-pay-dialog";
import { ExpenseFormSideSheet } from "@/app/app/expenses/components/expense-form-sidesheet";
import { ContactSelect } from "@/components/contacts";
import { AnimatePresence, motion } from "framer-motion";

declare global { interface Window { H: any } }
const H: any = (window.H = { pushes: [] as string[], nativeBlurs: 0, nativeFocuses: 0, aNativeBlurs: 0, aReactBlurs: 0, bFocuses: 0, reactBlurs: 0, reactFocuses: 0, ancestorClicks: 0, layoutEffect: [] as boolean[], autoFocused: [] as boolean[], log: [] as string[] });

function Probe() {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { H.layoutEffect.push(!!ref.current && ref.current.isConnected); }, []);
  return <input ref={ref} data-probe="1" placeholder="probe" />;
}
function AutoFocusProbe() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { H.autoFocused.push(document.activeElement === ref.current); }, []);
  return <input ref={ref} autoFocus placeholder="autofocus" />;
}

function Basic() {
  const [open, setOpen] = useState(false);
  const [open2, setOpen2] = useState(false);
  const [closeDisabled, setCloseDisabled] = useState(false);
  const [withAuto, setWithAuto] = useState(false);
  H.setOpen = (v: boolean) => flushSync(() => setOpen(v));
  H.setOpen2 = (v: boolean) => flushSync(() => setOpen2(v));
  H.setCloseDisabled = (v: boolean) => flushSync(() => setCloseDisabled(v));
  H.setWithAuto = (v: boolean) => flushSync(() => setWithAuto(v));
  return (
    <div>
      <button id="opener" onClick={() => setOpen(true)}>Open</button>
      <div id="ancestor" onClick={() => { H.ancestorClicks++; }}>
        <SideSheet open={open} onClose={() => { H.log.push("close"); setOpen(false); }} title="Basic Sheet" closeDisabled={closeDisabled} footer={<button>Save basic</button>}>
          <input placeholder="Name" defaultValue="" />
          <textarea placeholder="Notes" />
          <button>Inside button</button>
          <Probe />
          {withAuto && <AutoFocusProbe />}
        </SideSheet>
      </div>
      <SideSheet open={open2} onClose={() => setOpen2(false)} title="Second Sheet">
        <input placeholder="Second field" />
      </SideSheet>
    </div>
  );
}

function Expense() {
  const [open, setOpen] = useState(true);
  return (
    <div id="ancestor" onClick={() => { H.ancestorClicks++; }}>
      {open && <ExpenseFormSideSheet businessId="biz_A" categories={[{ id: "cat_1", name: "Supplies", color: "#f97316" }] as never} editingExpense={new URLSearchParams(location.search).get("edit") ? ({ id: "exp_A1", description: "Printer toner", amount: 100, currency: "TTD", date: new URLSearchParams(location.search).get("edate") ?? "2026-10-15T00:00:00.000Z", vendor: "Office Depot", paymentMethod: "cash", tags: [], isRecurring: false, status: "PAID", categoryId: null, createdAt: "2026-10-15T00:00:00.000Z", updatedAt: "2026-10-15T00:00:00.000Z" } as never) : null} onClose={() => setOpen(false)} onSaved={() => {}} isCurrentBusiness={() => true} prefill={new URLSearchParams(location.search).get("ocr") ? ({ receiptUrl: "https://drive.google.com/file/d/abc/view" } as never) : new URLSearchParams(location.search).get("pdate") ? ({ date: new URLSearchParams(location.search).get("pdate"), description: "Toner", amount: 99 } as never) : undefined} />}
    </div>
  );
}

function Contact() {
  const [contactId, setContactId] = useState("");
  return (
    <SideSheet open onClose={() => {}} title="New Recurring Schedule">
      <ContactSelect value={contactId} onChange={(id: string) => setContactId(id)} contacts={[{ id: "ct_ada", firstName: "Ada", lastName: "Customer", email: "ada@example.test" }] as never} label="Contact" required />
    </SideSheet>
  );
}

function ComposeTo() {
  const [show, setShow] = useState(false);
  return (<>
    <input placeholder="To" ref={(el) => { if (el && !(el as any).__n) { (el as any).__n = 1; el.addEventListener("blur", () => H.nativeBlurs++); el.addEventListener("focus", () => H.nativeFocuses++); } }}
      onFocus={() => { H.reactFocuses++; setShow(true); }} onBlur={() => { H.reactBlurs++; setTimeout(() => setShow(false), 150); }} />
    {show && <ul aria-label="Contacts"><li>Ana</li></ul>}
    <input placeholder="Subject" />
  </>);
}
function Compose() {
  return <SideSheet open onClose={() => {}} title="Compose" footer={<button>Send</button>}><ComposeTo /></SideSheet>;
}
function R6FocusesItself() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return <input ref={ref} placeholder="mount-effect" />;
}
function R6Mover() {
  const isMobile = useIsMobileH();
  const a = useRef<HTMLInputElement>(null);
  const b = useRef<HTMLInputElement>(null);
  useEffect(() => { const el = a.current!; const f = () => H.aNativeBlurs++; el.addEventListener("blur", f); return () => el.removeEventListener("blur", f); }, []);
  useLayoutEffect(() => { if (isMobile) b.current?.focus(); }, [isMobile]);
  return <><input ref={a} placeholder="A" onBlur={() => H.aReactBlurs++} /><input ref={b} placeholder="B" onFocus={() => H.bFocuses++} /></>;
}
function R7Shell() { useKeyboardShortcuts(); useRouteKeyboardShortcuts(); return null; }
function R7Stack({ nested }: { nested: string }) {
  const [s, setS] = useState({ A: false, inner: false, busy: false });
  H.r7 = (v: any) => flushSync(() => setS((x) => ({ ...x, ...v })));
  const close = (who: string) => () => { H.log.push(who); };
  return (
    <div>
      <R7Shell />
      <button id="opener" onClick={() => setS({ A: true, inner: true, busy: false })}>Open both</button>
      <SideSheet open={s.A} onClose={() => { close("A:close")(); setS((x) => ({ ...x, A: false })); }} title="Sheet A">
        <input placeholder="Draft" defaultValue="Weekly clean" />
        {nested === "ui" && <UiConfirmDialog open={s.inner} inFlight={s.busy} title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => { close("inner:cancel")(); setS((x) => ({ ...x, inner: false })); }} />}
        {nested === "finance" && <FinanceConfirmDialog open={s.inner} loading={s.busy} title="Void payment?" description="This cannot be undone." onConfirm={() => {}} onCancel={() => { close("inner:cancel")(); setS((x) => ({ ...x, inner: false })); }} />}
        {nested === "quick" && <QuickSheet open={s.inner} onClose={() => { close("inner:cancel")(); setS((x) => ({ ...x, inner: false })); }} title="Quick"><p>q</p></QuickSheet>}
        {nested === "sheet" && <SideSheet open={s.inner} onClose={() => { close("inner:cancel")(); setS((x) => ({ ...x, inner: false })); }} title="Sheet B"><p>b</p></SideSheet>}
        {nested === "contact" && <ContactSelect value="" onChange={() => {}} contacts={[{ id: "c1", firstName: "Ana", lastName: "Lee", email: "ana@example.test" }]} />}
      </SideSheet>
    </div>
  );
}
function R8Modes({ m }: { m: string }) {
  // a6-ui / a6-fin: a sheet and a dialog (a sibling after it) opened in one commit
  // f5-ui / f5-fin: a dialog whose Confirm puts it in flight (and keeps it there)
  // f7: finance's dialog, closed by H.close(); clicks land on it while it animates out
  // f8: a confirm over the page with the shortcut hooks; kf:escape is sent by H.back()
  // ime: a sheet with a field; Escape during an IME composition
  const [o, setO] = useState(false);
  const [busy, setBusy] = useState(false);
  H.close = () => flushSync(() => setO(false));
  H.back = () => window.dispatchEvent(new CustomEvent("kf:escape"));
  H.r8 = (v: any) => flushSync(() => { if ("busy" in v) setBusy(v.busy); if ("open" in v) setO(v.open); });
  const cancel = () => { H.log.push("cancel"); setO(false); };
  const confirm = () => { H.log.push("confirm"); if (m.startsWith("f5")) setBusy(true); };
  const fin = m.endsWith("fin") || m === "f7";
  const dialog = fin
    ? <FinanceConfirmDialog open={o} loading={busy} title="Void payment?" description="This cannot be undone." onConfirm={confirm} onCancel={cancel} />
    : <UiConfirmDialog open={o} inFlight={busy} title="Stop schedule?" message="It will not run again." onConfirm={confirm} onCancel={cancel} />;
  return (
    <div>
      <R7Shell />
      <button id="opener" onClick={() => setO(true)}>Open</button>
      {(m.startsWith("a6") || m === "ime") && <SideSheet open={m === "ime" || o} onClose={() => H.log.push("sheet:close")} title="Sheet"><input placeholder="Body" /></SideSheet>}
      {m !== "ime" && dialog}
    </div>
  );
}
function DialogOverSheet({ which }: { which: string }) {
  const [ask, setAsk] = useState(false);
  const [sheet, setSheet] = useState(true);
  const close = () => { H.log.push(which + "-close"); setAsk(false); };
  return (
    <div>
      <SideSheet open={sheet} onClose={() => { H.log.push("sheet-close"); setSheet(false); }} title="Edit Recurring"><button onClick={() => setAsk(true)}>Ask</button></SideSheet>
      {which === "confirm" && <UiConfirmDialog open={ask} title="Stop schedule?" message="It will not run again." onConfirm={() => {}} onCancel={close} />}
      {which === "finance" && <FinanceConfirmDialog open={ask} title="Void payment?" description="This cannot be undone." onConfirm={() => {}} onCancel={close} />}
      {which === "pay" && ask && <BillPayDialog businessId="biz_A" bill={{ id: "exp_r6", description: "Phone bill", amount: 320, currency: "TTD", date: "2026-11-01T00:00:00.000Z", dueDate: "2026-11-30T00:00:00.000Z", vendor: "Digicel", paymentMethod: null, tags: [], isRecurring: false, status: "BILL", categoryId: null, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z" } as never} onClose={close} onPaid={() => {}} isCurrentBusiness={() => true} />}
    </div>
  );
}
function R6Modes({ m }: { m: string }) {
  const [open, setOpen] = useState(m === "cd" || m === "esc6" || m === "move");
  const [showOpener, setShowOpener] = useState(true);
  H.setOpen = (v: boolean) => flushSync(() => setOpen(v));
  H.setShowOpener = (v: boolean) => flushSync(() => setShowOpener(v));
  return (
    <div>
      {showOpener && <button id="opener" onClick={() => setOpen(true)}>Open</button>}
      {m === "pm" && open && <SideSheet open onClose={() => setOpen(false)} title="Phone mount"><input placeholder="auto" autoFocus /></SideSheet>}
      {m === "pme" && open && <SideSheet open onClose={() => setOpen(false)} title="Phone mount"><R6FocusesItself /></SideSheet>}
      {m === "noop" && <SideSheet open={open} onClose={() => setOpen(false)} title="No opener"><input placeholder="Field" /></SideSheet>}
      {m === "cd" && <SideSheet open onClose={() => {}} closeDisabled title="Close disabled"><input placeholder="To" onFocus={() => H.reactFocuses++} /></SideSheet>}
      {m === "move" && <SideSheet open onClose={() => {}} title="Mover"><R6Mover /></SideSheet>}
      {m === "esc6" && open && (
        <SideSheet open onClose={() => { H.log.push("sheet-close"); setOpen(false); }} title="New Schedule">
          <input placeholder="Combo" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); H.log.push("combo-escape"); } }} />
          <ContactSelect value="" onChange={() => {}} contacts={[{ id: "c1", firstName: "Ana", lastName: "Lee", email: "ana@example.test" }]} />
        </SideSheet>
      )}
    </div>
  );
}
const mode = new URLSearchParams(location.search).get("mode") ?? "basic";
localStorage.setItem("keyflow_business_id", "biz_A"); localStorage.setItem("kf_business_id", "biz_A"); { const tz = new URLSearchParams(location.search).get("tz"); if (tz) localStorage.setItem("kf_business_cache", JSON.stringify({ id: "biz_A", name: "Shop A", currency: "TTD", timezone: tz })); else localStorage.removeItem("kf_business_cache"); }
function Outer() {
  const [show, setShow] = useState(true);
  H.setShow = (v: boolean) => flushSync(() => setShow(v));
  H.saves = 0;
  return (
    <AnimatePresence>
      {show && (
        <SideSheet key="s" open onClose={() => {}} title="Outer Sheet">
          <input placeholder="Outer field" />
          <motion.div exit={{ opacity: 0 }} transition={{ duration: 1 }}>
            <button onClick={() => { H.saves++; }}>Save outer</button>
          </motion.div>
        </SideSheet>
      )}
    </AnimatePresence>
  );
}

function InnerExit() {
  const [open, setOpen] = useState(true);
  H.setInnerOpen = (v: boolean) => flushSync(() => setOpen(v));
  return (
    <SideSheet open={open} onClose={() => setOpen(false)} title="Inner Exit">
      <motion.div exit={{ opacity: 0 }} transition={{ duration: 1 }}><span>exiting child</span></motion.div>
    </SideSheet>
  );
}

function App() {
  const [mounted, setMounted] = useState(true);
  H.setMounted = (v: boolean) => flushSync(() => setMounted(v));
  if (!mounted) return <div id="unmounted" />;
  return mode.startsWith("r8-") ? <R8Modes m={mode.slice(3)} /> : mode.startsWith("r7-") ? <R7Stack nested={mode.slice(3)} /> : mode.startsWith("dlg-") ? <DialogOverSheet which={mode.slice(4)} /> : ["pm", "pme", "noop", "cd", "move", "esc6"].includes(mode) ? <R6Modes m={mode} /> : mode === "compose" ? <Compose /> : mode === "expense" ? <Expense /> : mode === "contact" ? <Contact /> : mode === "outer" ? <Outer /> : mode === "inner" ? <InnerExit /> : <Basic />;
}
if (mode === "hydrate") {
  H.recoverable = [] as string[];
  hydrateRoot(document.getElementById("root")!, <SsrSheet />, { onRecoverableError: (e: unknown) => H.recoverable.push(String(e).slice(0, 200)) });
} else {
  createRoot(document.getElementById("root")!).render(<App />);
}
