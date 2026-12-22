"use client";

import { motion } from "framer-motion";
import { CreditCard, CheckCircle2, AlertCircle } from "lucide-react";
import { useBusinessSettings } from "./use-business-settings";
import { PaymentsTab } from "./payments-tab";

function SkeletonBusiness() {
  return (
    <div className="space-y-6 max-w-3xl animate-pulse">
      <div className="kf-card p-6 space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-12 bg-muted/20 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default function BusinessSettingsPage() {
  const { loading, business, status, form, setField, saving, handleSaveFields } = useBusinessSettings();

  if (loading) return <SkeletonBusiness />;

  if (!business) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="kf-card p-8 text-center max-w-md mx-auto">
        <CreditCard className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold mb-1">No Business Found</h3>
        <p className="text-sm text-muted-foreground">Please set up your workspace first through the onboarding wizard.</p>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 max-w-3xl"
    >
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Business Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Payments, tax registration, branding, and workspace configuration.</p>
      </div>
      {status && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm ${
            status.type === "success"
              ? "border border-emerald-400/40 bg-emerald-900/20 text-emerald-200"
              : "border border-red-400/40 bg-red-900/20 text-red-200"
          }`}
        >
          {status.type === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          {status.message}
        </motion.div>
      )}

      <section aria-labelledby="tax-vat-heading" className="kf-card p-6 space-y-4">
        <div>
          <h2 id="tax-vat-heading" className="text-base font-semibold tracking-tight">Tax &amp; VAT Registration</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Printed on taxed invoices, receipts, and PDFs whenever tax is charged.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="business-vat-number" className="block text-sm font-medium text-foreground">
              VAT registration number
            </label>
            <input
              id="business-vat-number"
              name="vatNumber"
              type="text"
              value={form.vatNumber}
              onChange={(e) => setField("vatNumber", e.target.value)}
              placeholder="e.g. VAT-123456"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="business-default-tax-rate" className="block text-sm font-medium text-foreground">
                Default tax rate (%)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setField("defaultTaxRate", "12.5")}
                  className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
                >
                  12.5% VAT
                </button>
                <button
                  type="button"
                  onClick={() => setField("defaultTaxRate", "0")}
                  className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
                >
                  Off (0%)
                </button>
              </div>
            </div>
            <input
              id="business-default-tax-rate"
              name="defaultTaxRate"
              type="number"
              step="0.1"
              min="0"
              max="100"
              placeholder="Off (0)"
              value={form.defaultTaxRate}
              onChange={(e) => setField("defaultTaxRate", e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveFields(["vatNumber", "defaultTaxRate"])}
            className="kf-btn-primary px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </section>

      <div className="kf-card p-6">
        <PaymentsTab />
      </div>
    </motion.div>
  );
}
