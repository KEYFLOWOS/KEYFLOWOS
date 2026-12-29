"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { API_BASE } from "@/lib/api";

interface LeadFormField {
  name: string;
  label?: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

interface PublicLeadForm {
  id: string;
  name: string;
  description?: string | null;
  fields: LeadFormField[];
  settings?: { submitLabel?: string; successMessage?: string } | null;
  businessName: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
}

export default function PublicLeadFormWidgetPage() {
  const params = useParams();
  const formId = typeof params?.formId === "string" ? params.formId : "";
  const [form, setForm] = useState<PublicLeadForm | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [honeypot, setHoneypot] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!formId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/site/storefront/public/__lead_form__?formId=${encodeURIComponent(formId)}`);
        if (!res.ok) throw new Error("This form is unavailable or inactive.");
        const data = (await res.json()) as PublicLeadForm;
        if (!cancelled) {
          setForm({
            ...data,
            fields: Array.isArray(data.fields) ? data.fields : [],
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load form.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [formId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/public/lead-forms/${encodeURIComponent(form.id)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: values,
          source: typeof window !== "undefined" ? window.location.href : "widget",
          _hp: honeypot,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Submission failed. Please check your details and try again.");
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const accent = form?.primaryColor || "#F97316";

  if (loading) {
    return (
      <div className="min-h-[320px] flex items-center justify-center bg-[#0D0F14] text-neutral-300 p-6">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-neutral-600 border-t-orange-500" />
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-[320px] flex items-center justify-center bg-[#0D0F14] text-neutral-300 p-6 text-center">
        <p className="text-sm">{error || "Form not found."}</p>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-[320px] flex flex-col items-center justify-center bg-[#0D0F14] text-white p-8 text-center">
        <div
          className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl text-white font-bold text-xl"
          style={{ backgroundColor: accent }}
        >
          ✓
        </div>
        <h2 className="text-lg font-semibold mb-1.5">Thank you!</h2>
        <p className="text-sm text-neutral-400 max-w-sm">
          {form.settings?.successMessage || `Your details were sent to ${form.businessName}.`}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0D0F14] text-white p-5 sm:p-7 flex items-center justify-center">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#14171F] p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center gap-3">
          {form.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={form.logoUrl}
              alt={form.businessName}
              className="h-10 w-10 rounded-xl object-cover border border-white/10"
            />
          )}
          <div>
            <p className="text-xs uppercase tracking-wider text-neutral-400">{form.businessName}</p>
            <h1 className="text-lg font-semibold text-white">{form.name}</h1>
          </div>
        </div>

        {form.description && (
          <p className="text-sm text-neutral-400 leading-relaxed">{form.description}</p>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Hidden anti-spam honeypot matching HoneypotGuard('_hp') */}
        <input
          type="text"
          name="_hp"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />

        {form.fields.map((field) => {
          const val = values[field.name] ?? "";
          const label = field.label || field.name;
          return (
            <div key={field.name} className="space-y-1.5">
              <label className="block text-xs font-medium text-neutral-300">
                {label}
                {field.required ? <span className="text-red-400 ml-0.5">*</span> : null}
              </label>
              {field.type === "textarea" ? (
                <textarea
                  required={Boolean(field.required)}
                  value={val}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                  placeholder={field.placeholder || ""}
                  rows={3}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-orange-500 focus:outline-none"
                />
              ) : (
                <input
                  type={field.type || "text"}
                  required={Boolean(field.required)}
                  value={val}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                  placeholder={field.placeholder || ""}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-orange-500 focus:outline-none"
                />
              )}
            </div>
          );
        })}

        <button
          type="submit"
          disabled={submitting}
          style={{ backgroundColor: accent }}
          className="w-full rounded-xl py-3 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50 transition-all"
        >
          {submitting ? "Sending..." : form.settings?.submitLabel || "Submit"}
        </button>
      </form>
    </div>
  );
}
