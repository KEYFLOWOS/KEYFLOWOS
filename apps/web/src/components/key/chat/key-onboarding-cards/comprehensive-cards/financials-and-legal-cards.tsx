"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { updateBusinessBlueprint } from "@/lib/api/business-blueprint";
import { updateBusinessProfile } from "@/lib/api/business-profile";
import { seedDemoData } from "@/lib/api/onboarding-concierge";
import {
  CardFrame,
  PrimaryButton,
  SecondaryButton,
  FieldLabel,
  TextInput,
  NumberInput,
  SelectInput,
  ToggleButton,
  useBusinessId,
} from "../shared";
import {
  type ComprehensiveCardProps,
  COUNTRIES,
  CURRENCIES,
  ENTITY_TYPES,
  COMPLIANCE_STATUSES,
  PAYMENT_METHODS,
} from "./constants";
// Financials
// ------------------------------------------------------------------
export function FinancialsCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const financials = (blueprint.financials as Record<string, unknown>) ?? {};
  const projection = (blueprint.projectionProfile as Record<string, unknown>) ?? {};
  const [loading, setLoading] = useState(false);
  const [currency, setCurrency] = useState((financials.currency as string) ?? "TTD");
  const [pricingModel, setPricingModel] = useState((financials.pricingModel as string) ?? "");
  const [avgTicket, setAvgTicket] = useState<number | "">((financials.avgTicket as number) ?? "");
  const [monthlyTarget, setMonthlyTarget] = useState<number | "">((financials.monthlyTarget as number) ?? "");
  const [startupCapital, setStartupCapital] = useState<number | "">((projection.startupCapital as number) ?? "");
  const [startupCosts, setStartupCosts] = useState<number | "">((projection.startupCosts as number) ?? "");
  const [monthlyFixedCosts, setMonthlyFixedCosts] = useState<number | "">((projection.monthlyFixedCosts as number) ?? "");
  const [variableCostPercent, setVariableCostPercent] = useState<number | "">((projection.variableCostPercent as number) ?? "");

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const { error } = await updateBusinessBlueprint(businessId, {
      financials: {
        currency,
        pricingModel,
        avgTicket: avgTicket === "" ? undefined : avgTicket,
        monthlyTarget: monthlyTarget === "" ? undefined : monthlyTarget,
      },
      projectionProfile: {
        startupCapital: startupCapital === "" ? undefined : startupCapital,
        startupCosts: startupCosts === "" ? undefined : startupCosts,
        monthlyFixedCosts: monthlyFixedCosts === "" ? undefined : monthlyFixedCosts,
        variableCostPercent: variableCostPercent === "" ? undefined : variableCostPercent,
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Financial plan saved");
    onAdvance?.("genesis");
  };

  return (
    <CardFrame title={card.title || "Financial plan"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel>Currency</FieldLabel>
          <SelectInput value={currency} onChange={setCurrency} options={CURRENCIES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Pricing model</FieldLabel>
          <SelectInput
            value={pricingModel}
            onChange={setPricingModel}
            options={["One-time purchase", "Subscription", "Hourly rate", "Project-based", "Freemium", "Hybrid"]}
          />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="Average sale value">Average ticket</FieldLabel>
          <NumberInput value={avgTicket} onChange={setAvgTicket} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="Monthly revenue target">Monthly target</FieldLabel>
          <NumberInput value={monthlyTarget} onChange={setMonthlyTarget} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Startup capital</FieldLabel>
          <NumberInput value={startupCapital} onChange={setStartupCapital} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Startup costs</FieldLabel>
          <NumberInput value={startupCosts} onChange={setStartupCosts} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Monthly fixed costs</FieldLabel>
          <NumberInput value={monthlyFixedCosts} onChange={setMonthlyFixedCosts} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="0–100">Variable cost %</FieldLabel>
          <NumberInput value={variableCostPercent} onChange={setVariableCostPercent} placeholder="0" />
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading} disabled={avgTicket === "" || monthlyFixedCosts === ""}>
          Save financials
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("genesis")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------

// Ownership & Legal
// ------------------------------------------------------------------
function OwnerRow({ owner, onChange, onRemove }: { owner: Record<string, string>; onChange: (o: Record<string, string>) => void; onRemove: () => void }) {
  return (
    <div className="flex items-start gap-2">
      <TextInput value={owner.name ?? ""} onChange={(v) => onChange({ ...owner, name: v })} placeholder="Name" />
      <TextInput value={owner.role ?? ""} onChange={(v) => onChange({ ...owner, role: v })} placeholder="Role" />
      <TextInput value={owner.share ?? ""} onChange={(v) => onChange({ ...owner, share: v })} placeholder="Share %" />
      <button type="button" onClick={onRemove} className="rounded-lg p-2 text-muted-foreground hover:bg-muted">
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

export function OwnershipLegalCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const legalProfile = (blueprint.legalProfile as Record<string, unknown>) ?? {};
  const ownershipProfile = (blueprint.ownershipProfile as Record<string, unknown>) ?? {};
  const registrationProfile = (blueprint.registrationProfile as Record<string, unknown>) ?? {};
  const [loading, setLoading] = useState(false);
  const [entityType, setEntityType] = useState((legalProfile.recommendedEntityType as string) ?? "");
  const [hasPartners, setHasPartners] = useState<boolean>((ownershipProfile.hasPartners as boolean) ?? false);
  const [owners, setOwners] = useState<Record<string, string>[]>(
    (ownershipProfile.owners as Record<string, string>[]) ?? []
  );
  const [country, setCountry] = useState((legalProfile.country as string) ?? "");
  const [companiesRegistry, setCompaniesRegistry] = useState((registrationProfile.companiesRegistryStatus as string) ?? "NOT_STARTED");
  const [birStatus, setBirStatus] = useState((registrationProfile.birStatus as string) ?? "NOT_STARTED");
  const [vatStatus, setVatStatus] = useState((registrationProfile.vatStatus as string) ?? "NOT_STARTED");
  const [bankStatus, setBankStatus] = useState((registrationProfile.businessBankStatus as string) ?? "NOT_STARTED");

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const { error } = await updateBusinessBlueprint(businessId, {
      legalProfile: { country, recommendedEntityType: entityType },
      ownershipProfile: { hasPartners, owners: hasPartners ? owners : [] },
      registrationProfile: {
        companiesRegistryStatus: companiesRegistry,
        birStatus,
        vatStatus,
        businessBankStatus: bankStatus,
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Ownership & legal saved");
    onAdvance?.("genesis");
  };

  return (
    <CardFrame title={card.title || "Ownership & legal"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel>Recommended entity type</FieldLabel>
          <SelectInput
            value={entityType}
            onChange={setEntityType}
            options={ENTITY_TYPES.map((v) => ({ value: v, label: v.replace(/-/g, " ") }))}
          />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Country of registration</FieldLabel>
          <SelectInput value={country} onChange={setCountry} options={COUNTRIES} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel>Do you have partners / co-founders?</FieldLabel>
          <ToggleButton
            value={hasPartners}
            onChange={setHasPartners}
            options={[
              { value: true, label: "Yes" },
              { value: false, label: "No — solo founder" },
            ]}
          />
        </div>
        {hasPartners && (
          <div className="space-y-2 sm:col-span-2">
            <div className="flex items-center justify-between">
              <FieldLabel>Owners</FieldLabel>
              <button
                type="button"
                onClick={() => setOwners((prev) => [...prev, { name: "", role: "", share: "" }])}
                className="flex items-center gap-1 text-xs text-[hsl(var(--kf-accent1))]"
              >
                <Plus className="h-3 w-3" /> Add owner
              </button>
            </div>
            <div className="space-y-2">
              {owners.map((owner, i) => (
                <OwnerRow
                  key={i}
                  owner={owner}
                  onChange={(o) => setOwners((prev) => prev.map((p, idx) => (idx === i ? o : p)))}
                  onRemove={() => setOwners((prev) => prev.filter((_, idx) => idx !== i))}
                />
              ))}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <FieldLabel>Companies registry</FieldLabel>
          <SelectInput value={companiesRegistry} onChange={setCompaniesRegistry} options={COMPLIANCE_STATUSES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>BIR / tax ID</FieldLabel>
          <SelectInput value={birStatus} onChange={setBirStatus} options={COMPLIANCE_STATUSES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>VAT registration</FieldLabel>
          <SelectInput value={vatStatus} onChange={setVatStatus} options={COMPLIANCE_STATUSES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Business bank account</FieldLabel>
          <SelectInput value={bankStatus} onChange={setBankStatus} options={COMPLIANCE_STATUSES} />
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading} disabled={!entityType}>
          Save ownership & legal
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("genesis")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------

// Payments, Storefront & Contacts
// ------------------------------------------------------------------
export function PaymentsStorefrontContactsCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const setupStatus = (card.data?.setupStatus as Record<string, boolean> | undefined) ?? {};
  const business = (card.data?.business as Record<string, unknown> | undefined) ?? {};
  const meta = (business.metaData as Record<string, unknown> | undefined) ?? {};
  const [loading, setLoading] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(
    Array.isArray(meta.paymentMethods) ? (meta.paymentMethods as string[]) : []
  );
  const [storefrontSlug, setStorefrontSlug] = useState((business.slug as string) ?? "");
  const [storeEnabled, setStoreEnabled] = useState((business.storeEnabled as boolean) ?? false);

  const togglePayment = (method: string) => {
    setPaymentMethods((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  };

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const profilePatch: Parameters<typeof updateBusinessProfile>[1] = {
      storeEnabled,
      metaData: { ...meta, paymentMethods, paymentMethodsConfigured: paymentMethods.length > 0 },
    };
    if (storefrontSlug.trim()) profilePatch.slug = storefrontSlug.trim();

    const profileRes = await updateBusinessProfile(businessId, profilePatch);
    setLoading(false);
    if (profileRes.error) {
      toast.error(profileRes.error);
      return;
    }
    toast.success("Payments & storefront saved");
    onAdvance?.("configure");
  };

  const handleSeedContact = async () => {
    if (!businessId) return;
    setLoading(true);
    const { error } = await seedDemoData(businessId);
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Sample contact added");
  };

  return (
    <CardFrame title={card.title || "Payments, storefront & contacts"}>
      <div className="space-y-4">
        <div className="space-y-2">
          <FieldLabel>Payment methods you accept</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => togglePayment(method)}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-sm transition-colors",
                  paymentMethods.includes(method)
                    ? "border-[hsl(var(--kf-accent1))] bg-[hsl(var(--kf-accent1)/0.1)] text-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted"
                )}
              >
                {method}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <FieldLabel>Storefront slug</FieldLabel>
            <TextInput value={storefrontSlug} onChange={setStorefrontSlug} placeholder="your-business" />
          </div>
          <div className="space-y-1.5">
            <FieldLabel>Online store</FieldLabel>
            <ToggleButton
              value={storeEnabled}
              onChange={setStoreEnabled}
              options={[
                { value: true, label: "Enabled" },
                { value: false, label: "Disabled" },
              ]}
            />
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-background p-3">
          <p className="text-sm font-medium">Customer contacts</p>
          <p className="text-xs text-muted-foreground">
            {setupStatus.contacts
              ? "You have at least one contact."
              : "No contacts yet. You can add them later in the CRM or seed a sample contact now."}
          </p>
          {!setupStatus.contacts && (
            <div className="mt-2">
              <SecondaryButton onClick={handleSeedContact}>Seed sample contact</SecondaryButton>
            </div>
          )}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <PrimaryButton onClick={handleSave} loading={loading}>
          Save payments & storefront
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("configure")}>Skip</SecondaryButton>
        <SecondaryButton onClick={() => onAdvance?.("template")}>Back</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------
