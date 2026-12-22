"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Save, X } from "lucide-react";
import { toast } from "sonner";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import { createBookableService, updateService, type Service, type StaffMember } from "@/lib/client";
import { roundMoney } from "@/lib/finance/document-amounts";
import { formatAmount } from "../../commerce/utils/commerce-utils";
import { depositAmount, depositProblem, type DepositType } from "./catalog-capacity-tab";

/**
 * CATALOG-GAPS (FU-L-064, RND-N-JOURNEYS-RED-18 section 6 packet 1; journey B2): Schedule > Services' New service and
 * a service's Edit. One form for both: name, price (in the business currency), duration in minutes, the staff who
 * perform it, and an optional deposit under the deposit editor's own rule (depositProblem, the server's
 * normalizeServiceDeposit). The staff are written as staffIds; the server checks each is a live staff member of the
 * business (catalog.service.ts assertBusinessStaff) and its 400 is shown here as it was said.
 *
 * The form checks what the server would refuse before it sends, so an impossible service is never sent; nothing is
 * reported saved until the server answers with the stored row.
 */

export type ServiceFormValues = {
  name: string;
  duration: number;
  price: number;
  /** Omitted when the staff list could not be read and the owner chose none: the stored links are kept (review F1). */
  staffIds?: string[];
  depositRequired: boolean;
  depositType?: DepositType;
  depositValue?: number;
};

type FieldErrors = { name?: string; price?: string; duration?: string };

/** What the form would refuse, field by field (empty when it can be sent). */
export function serviceFieldErrors(name: string, priceText: string, durationText: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!name.trim()) errors.name = "Enter a name for the service.";
  const price = priceText.trim() === "" ? Number.NaN : Number(priceText);
  if (!Number.isFinite(price) || price < 0) errors.price = "Enter a price of 0 or more.";
  else if (roundMoney(price) !== price) errors.price = "A price can have at most two decimal places (whole cents).";
  const duration = durationText.trim() === "" ? Number.NaN : Number(durationText);
  if (!Number.isInteger(duration) || duration < 1 || duration > 100_000) {
    errors.duration = "Enter the duration in whole minutes (1 or more).";
  }
  return errors;
}

function initialStaffIds(service: Service | null, staff: StaffMember[]): string[] {
  const known = new Set(staff.map((s) => s.id));
  return (service?.staffIds ?? []).filter((id) => known.has(id));
}

export function ServiceFormDialog({
  open,
  service,
  staff,
  staffLoaded = true,
  businessId,
  currency,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** The service to edit; null makes a new one. */
  service: Service | null;
  staff: StaffMember[];
  /**
   * Review F1: false when the page's staff read failed, so `staff` is not the business's staff. The form then sends
   * no staffIds (unless the owner changed the selection) and the service keeps its stored staff.
   */
  staffLoaded?: boolean;
  businessId?: string | null;
  currency: string;
  onClose: () => void;
  /** The service as the server stored it, and whether it is new. */
  onSaved: (service: Service, created: boolean) => void;
}) {
  const ids = useId();
  const nameRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const editing = service !== null;
  const storedType: DepositType = service?.depositType === "FIXED" ? "FIXED" : "PERCENT";

  const [name, setName] = useState(service?.name ?? "");
  const [priceText, setPriceText] = useState(service ? String(service.price) : "");
  const [durationText, setDurationText] = useState(service ? String(service.durationMins ?? service.duration ?? 60) : "60");
  const [staffIds, setStaffIds] = useState<string[]>(() => initialStaffIds(service, staff));
  const [staffTouched, setStaffTouched] = useState(false);
  const [depositRequired, setDepositRequired] = useState(service?.depositRequired === true);
  const [depositType, setDepositType] = useState<DepositType>(storedType);
  const [depositText, setDepositText] = useState(
    typeof service?.depositValue === "number" && service.depositRequired ? String(service.depositValue) : "",
  );
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  // Each opening starts from what is stored (or blank for a new service), adjusted while rendering.
  const openKey = open ? `open|${service?.id ?? "new"}` : "closed";
  const [lastOpenKey, setLastOpenKey] = useState(openKey);
  if (openKey !== lastOpenKey) {
    setLastOpenKey(openKey);
    if (open) {
      setName(service?.name ?? "");
      setPriceText(service ? String(service.price) : "");
      setDurationText(service ? String(service.durationMins ?? service.duration ?? 60) : "60");
      setStaffIds(initialStaffIds(service, staff));
      setStaffTouched(false);
      setDepositRequired(service?.depositRequired === true);
      setDepositType(storedType);
      setDepositText(typeof service?.depositValue === "number" && service.depositRequired ? String(service.depositValue) : "");
      setSubmitted(false);
      setRefusal(null);
    }
  }

  // Escape closes the topmost overlay only (overlay-stack), and not while a save is in flight.
  const closeUnlessSaving = useCallback(() => {
    if (!saving) onClose();
  }, [saving, onClose]);
  useOverlayLayer(open, dialogRef, closeUnlessSaving, { stopPropagation: true });

  useEffect(() => {
    if (open) nameRef.current?.focus();
  }, [open]);

  if (!open) return null;

  const errors = serviceFieldErrors(name, priceText, durationText);
  const price = Number(priceText);
  const depositPrice = errors.price ? 0 : price;
  const problem = depositRequired ? depositProblem(depositPrice, depositType, depositText, currency) : null;
  const shown = submitted ? errors : {};

  const values = (): ServiceFormValues => {
    const known = new Set(staff.map((s) => s.id));
    // Review F1: the staff are sent only from a list that was read, or as the owner chose them; otherwise a failed
    // staff read (an empty list) would send [] and clear every stored link.
    const sendStaff = staffLoaded || staffTouched;
    const base = {
      name: name.trim(),
      duration: Number(durationText),
      price,
      ...(sendStaff ? { staffIds: staffIds.filter((id) => known.has(id)) } : {}),
    };
    return depositRequired
      ? { ...base, depositRequired: true, depositType, depositValue: Number(depositText.trim()) }
      : { ...base, depositRequired: false };
  };

  const handleSave = async () => {
    setSubmitted(true);
    if (!businessId || saving || Object.keys(errors).length > 0 || problem) return;
    const payload = values();
    setSaving(true);
    setRefusal(null);
    try {
      const res = service ? await updateService(service.id, payload, businessId) : await createBookableService(payload, businessId);
      if (res.error || !res.data) {
        const text = res.error ?? "Could not save the service. Please try again.";
        setRefusal(text);
        toast.error(text);
        return;
      }
      const row = res.data as Partial<Service>;
      const saved: Service = {
        ...(service ?? {}),
        ...row,
        id: row.id ?? service?.id ?? "",
        name: row.name ?? payload.name,
        price: typeof row.price === "number" ? row.price : payload.price,
        staffIds: Array.isArray(row.staffIds) ? row.staffIds : (payload.staffIds ?? service?.staffIds),
      };
      toast.success(editing ? "Service saved" : "Service created");
      onSaved(saved, !editing);
      onClose();
    } catch (__nfErr) { console.warn(`[service-form-dialog] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      const text = "Could not save the service. Please try again.";
      setRefusal(text);
      toast.error(text);
    } finally {
      setSaving(false);
    }
  };

  const toggleStaff = (id: string, on: boolean) => {
    setRefusal(null);
    setStaffTouched(true);
    setStaffIds((prev) => (on ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id)));
  };

  const title = editing ? "Edit service" : "New service";
  const inputClass = "kf-input w-full text-sm px-3 py-2 min-h-[40px]";
  const labelClass = "text-[11px] font-medium text-muted-foreground mb-1 block";
  const errorClass = "text-[11px] mt-1";

  return (
    <div
      className="fixed inset-0 z-[var(--kf-z-modal)] bg-black/60 backdrop-blur-sm flex items-start justify-center p-4 pt-8 overflow-y-auto"
      onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        className="kf-card w-full max-w-lg p-4 sm:p-5 space-y-4 mb-24"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={`${ids}-title`} className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          noValidate
          className="space-y-3"
          onSubmit={(e) => { e.preventDefault(); void handleSave(); }}
        >
          <div>
            <label htmlFor={`${ids}-name`} className={labelClass}>Name</label>
            <input
              id={`${ids}-name`}
              ref={nameRef}
              type="text"
              value={name}
              maxLength={200}
              onChange={(e) => { setName(e.target.value); setRefusal(null); }}
              aria-invalid={shown.name ? true : undefined}
              aria-describedby={shown.name ? `${ids}-name-error` : undefined}
              className={inputClass}
            />
            {shown.name && <p id={`${ids}-name-error`} className={errorClass} style={{ color: "hsl(var(--kf-error))" }}>{shown.name}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${ids}-price`} className={labelClass}>Price ({currency})</label>
              <input
                id={`${ids}-price`}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={priceText}
                onChange={(e) => { setPriceText(e.target.value); setRefusal(null); }}
                aria-invalid={shown.price ? true : undefined}
                aria-describedby={shown.price ? `${ids}-price-error` : undefined}
                className={inputClass}
              />
              {shown.price && <p id={`${ids}-price-error`} className={errorClass} style={{ color: "hsl(var(--kf-error))" }}>{shown.price}</p>}
            </div>
            <div>
              <label htmlFor={`${ids}-duration`} className={labelClass}>Duration (minutes)</label>
              <input
                id={`${ids}-duration`}
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={durationText}
                onChange={(e) => { setDurationText(e.target.value); setRefusal(null); }}
                aria-invalid={shown.duration ? true : undefined}
                aria-describedby={shown.duration ? `${ids}-duration-error` : undefined}
                className={inputClass}
              />
              {shown.duration && (
                <p id={`${ids}-duration-error`} className={errorClass} style={{ color: "hsl(var(--kf-error))" }}>{shown.duration}</p>
              )}
            </div>
          </div>

          <div role="group" aria-labelledby={`${ids}-staff`} className="space-y-1">
            <span id={`${ids}-staff`} className={labelClass}>Staff</span>
            {!staffLoaded && (
              <p role="status" className="text-[11px]" style={{ color: "hsl(var(--kf-warning))" }}>
                Staff could not be loaded, so this service keeps the staff it has. Reload the page to change them.
              </p>
            )}
            {!staffLoaded && staff.length === 0 ? null : staff.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">No staff yet. Add staff in the Staff tab, then choose who performs this service.</p>
            ) : (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {staff.map((member) => (
                  <label key={member.id} className="flex items-center gap-2 text-xs min-h-[36px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffIds.includes(member.id)}
                      onChange={(e) => toggleStaff(member.id, e.target.checked)}
                      className="w-4 h-4 shrink-0"
                    />
                    {member.name}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-border/30">
            <label className="flex items-center gap-2 text-xs font-medium min-h-[36px] cursor-pointer">
              <input
                type="checkbox"
                checked={depositRequired}
                onChange={(e) => { setDepositRequired(e.target.checked); setRefusal(null); }}
                className="w-4 h-4 shrink-0"
              />
              Require a deposit
            </label>
            {depositRequired && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${ids}-deposit-type`} className={labelClass}>Deposit type</label>
                  <select
                    id={`${ids}-deposit-type`}
                    value={depositType}
                    onChange={(e) => { setDepositType(e.target.value as DepositType); setRefusal(null); }}
                    className={inputClass}
                  >
                    <option value="PERCENT">Percent of price (%)</option>
                    <option value="FIXED">Fixed amount ({currency})</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={`${ids}-deposit-value`} className={labelClass}>
                    {depositType === "PERCENT" ? "Deposit percent" : `Deposit amount (${currency})`}
                  </label>
                  <input
                    id={`${ids}-deposit-value`}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min={depositType === "PERCENT" ? 1 : 0}
                    max={depositType === "PERCENT" ? 100 : undefined}
                    value={depositText}
                    onChange={(e) => { setDepositText(e.target.value); setRefusal(null); }}
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={problem ? `${ids}-deposit-problem` : undefined}
                    className={inputClass}
                  />
                </div>
              </div>
            )}
            {depositRequired && problem && (
              <p id={`${ids}-deposit-problem`} className="text-[11px]" style={{ color: "hsl(var(--kf-warning))" }}>{problem}</p>
            )}
            {depositRequired && !problem && (
              <p className="text-[11px] text-muted-foreground">
                Customers pay {formatAmount(depositAmount(depositPrice, depositType, Number(depositText.trim())), currency)} of{" "}
                {formatAmount(depositPrice, currency)} when they book.
              </p>
            )}
          </div>

          {refusal && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-xs rounded-lg px-2.5 py-1.5"
              style={{ background: "hsl(var(--kf-error) / 0.06)", color: "hsl(var(--kf-error))" }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {refusal}
            </p>
          )}

          <div className="flex gap-2 justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-3 py-2 text-xs text-muted-foreground hover:text-foreground min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !businessId}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md min-h-[40px] disabled:opacity-50"
              style={{ background: "hsl(var(--kf-accent1))", color: "white" }}
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Saving..." : editing ? "Save changes" : "Create service"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
