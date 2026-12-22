"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, RefreshCw, ChevronRight, Inbox, Save, Settings2, Tag } from "lucide-react";
import { toast } from "sonner";
import { Button, Badge } from "@keyflow/ui";
import { EmptyState } from "@/components/ui/empty-state";
import { apiGet, apiPostSimple } from "@/lib/api";
import { CONNECTOR_CRM_FIELDS, formatDate, type Provider, type ConnectorForm, type Submission, type ConnectorMappingState } from "./forms-drawer-shared";

export function ConnectorFormsTab({
  businessId,
  source,
}: {
  businessId: string;
  source: Exclude<Provider, "google">;
}) {
  const router = useRouter();
  const [forms, setForms] = useState<ConnectorForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ConnectorForm | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [mapping, setMapping] = useState<ConnectorMappingState | null>(null);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [savingMapping, setSavingMapping] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [tagsDraft, setTagsDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState("");
  const [view, setView] = useState<"list" | "responses" | "mapping">("list");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiGet<ConnectorForm[]>(
      `/connect/businesses/${businessId}/connector-forms/${source}`,
    );
    if (res.error) setError(res.error);
    else setForms(res.data ?? []);
    setLoading(false);
  }, [businessId, source]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async hydration plus view reset on source change
    load();
    setSelected(null);
    setView("list");
  }, [load]);

  const openForm = async (form: ConnectorForm) => {
    setSelected(form);
    setView("responses");
    setSubmissionsLoading(true);
    const res = await apiGet<{ submissions?: Submission[] }>(
      `/connect/businesses/${businessId}/connector-forms/${source}/${form.leadFormId}/submissions?limit=100`,
    );
    setSubmissionsLoading(false);
    setSubmissions(res.data?.submissions ?? []);
  };

  const openMapping = async (form: ConnectorForm) => {
    setSelected(form);
    setView("mapping");
    setMappingLoading(true);
    const res = await apiGet<ConnectorMappingState>(
      `/connect/businesses/${businessId}/connector-forms/${source}/${form.externalFormId}/mapping`,
    );
    setMappingLoading(false);
    const mp: ConnectorMappingState = res.data
      ? {
          formTitle: res.data.formTitle ?? form.name,
          fieldMappings: res.data.fieldMappings ?? [],
          defaultTags: res.data.defaultTags ?? [],
          defaultStatus: res.data.defaultStatus ?? null,
          autoCreate: res.data.autoCreate ?? true,
        }
      : {
          formTitle: form.name,
          fieldMappings: [],
          defaultTags: [],
          defaultStatus: null,
          autoCreate: true,
        };
    const subRes = await apiGet<{ submissions?: Submission[] }>(
      `/connect/businesses/${businessId}/connector-forms/${source}/${form.leadFormId}/submissions?limit=20`,
    );
    const allKeys = new Set<string>();
    for (const s of subRes.data?.submissions ?? []) {
      const data = (s.data ?? {}) as Record<string, unknown>;
      Object.keys(data).forEach((k) => {
        if (!k.startsWith("__")) allKeys.add(k);
      });
    }
    const existingKeys = new Set(mp.fieldMappings.map((f) => f.questionId));
    const seeded = [
      ...mp.fieldMappings,
      ...Array.from(allKeys)
        .filter((k) => !existingKeys.has(k))
        .map((k) => ({
          questionId: k,
          questionTitle: k,
          crmField: "ignore",
        })),
    ];
    setMapping({ ...mp, fieldMappings: seeded });
    setTagsDraft((mp.defaultTags ?? []).join(", "));
    setStatusDraft(mp.defaultStatus ?? "");
  };

  const saveMapping = async () => {
    if (!selected || !mapping) return;
    setSavingMapping(true);
    const tags = tagsDraft
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const res = await apiPostSimple(
      `/connect/businesses/${businessId}/connector-forms/${source}/${selected.externalFormId}/mapping`,
      {
        formTitle: mapping.formTitle ?? selected.name,
        fieldMappings: mapping.fieldMappings.filter(
          (f) => f.crmField !== "ignore",
        ),
        defaultTags: tags,
        defaultStatus: statusDraft || null,
        autoCreate: mapping.autoCreate ?? true,
      },
    );
    setSavingMapping(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success("Mapping saved");
      await load();
    }
  };

  const runBackfill = async () => {
    if (!selected) return;
    setBackfilling(true);
    const res = await apiPostSimple<{
      responsesProcessed: number;
      contactsCreated: number;
      responsesSkipped: number;
    }>(
      `/connect/businesses/${businessId}/connector-forms/${source}/${selected.leadFormId}/backfill`,
      {},
    );
    setBackfilling(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(
        `Processed ${res.data?.responsesProcessed ?? 0} (created ${res.data?.contactsCreated ?? 0} contacts)`,
      );
      await load();
    }
  };

  if (view === "mapping" && selected) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setView("list");
            setSelected(null);
          }}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" />
          Back to list
        </button>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold inline-flex items-center gap-2">
            <Settings2 className="h-4 w-4" />
            Mapping for {selected.name}
          </h3>
          <Button size="sm" onClick={saveMapping} disabled={savingMapping}>
            {savingMapping ? (
              <Loader2 className="h-3 w-3 animate-spin mr-1" />
            ) : (
              <Save className="h-3 w-3 mr-1" />
            )}
            Save mapping
          </Button>
        </div>

        {mappingLoading || !mapping ? (
          <div className="h-40 rounded-2xl bg-muted/10 border border-border/20 animate-pulse" />
        ) : mapping.fieldMappings.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No submissions captured yet. Send a test submission and refresh —
            fields will appear automatically.
          </p>
        ) : (
          <div className="rounded-2xl border border-border/40 bg-card/40 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-muted-foreground bg-muted/10">
                <tr>
                  <th className="text-left px-3 py-2">Submission key</th>
                  <th className="text-left px-3 py-2">CRM field</th>
                </tr>
              </thead>
              <tbody>
                {mapping.fieldMappings.map((m, idx) => (
                  <tr
                    key={m.questionId}
                    className="border-t border-border/30"
                  >
                    <td className="px-3 py-2 font-mono">{m.questionId}</td>
                    <td className="px-3 py-2">
                      <select
                        value={m.crmField}
                        onChange={(e) => {
                          const next = [...mapping.fieldMappings];
                          next[idx] = { ...next[idx], crmField: e.target.value };
                          setMapping({ ...mapping, fieldMappings: next });
                        }}
                        className="rounded-lg border border-border/60 bg-background/60 px-2 py-1 text-xs"
                      >
                        {CONNECTOR_CRM_FIELDS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rounded-2xl border border-border/40 bg-card/40 p-4 space-y-3">
          <h4 className="text-xs font-semibold inline-flex items-center gap-2">
            <Tag className="h-3.5 w-3.5 text-amber-400" />
            Defaults applied to every new contact
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                Default tags (comma)
              </label>
              <input
                value={tagsDraft}
                onChange={(e) => setTagsDraft(e.target.value)}
                placeholder="lead, webform"
                className="w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                Default status
              </label>
              <input
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value)}
                placeholder="LEAD"
                className="w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={mapping?.autoCreate ?? true}
              onChange={(e) =>
                setMapping((prev) =>
                  prev ? { ...prev, autoCreate: e.target.checked } : prev,
                )
              }
            />
            Auto-create contacts from new submissions
          </label>
        </div>
      </div>
    );
  }

  if (view === "responses" && selected) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setView("list");
              setSelected(null);
            }}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to list
          </button>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => openMapping(selected)}
            >
              <Settings2 className="h-3 w-3 mr-1" />
              Edit mapping
            </Button>
            <Button
              size="sm"
              onClick={runBackfill}
              disabled={backfilling || !selected.hasMapping}
            >
              {backfilling ? (
                <Loader2 className="h-3 w-3 animate-spin mr-1" />
              ) : (
                <RefreshCw className="h-3 w-3 mr-1" />
              )}
              Backfill to CRM
            </Button>
          </div>
        </div>
        <h3 className="text-sm font-semibold">{selected.name}</h3>
        {!selected.hasMapping && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            No field mapping yet — set one before backfilling so fields land in
            the right CRM columns.
          </div>
        )}
        {submissionsLoading ? (
          <div className="h-40 rounded-2xl bg-muted/10 border border-border/20 animate-pulse" />
        ) : submissions.length === 0 ? (
          <p className="text-xs text-muted-foreground">No submissions yet.</p>
        ) : (
          <div className="space-y-2">
            {submissions.map((s) => {
              const data = (s.data ?? {}) as Record<string, unknown>;
              const entries = Object.entries(data).filter(
                ([k]) => !k.startsWith("__"),
              );
              return (
                <div
                  key={s.id}
                  className="rounded-xl border border-border/30 bg-card/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-muted-foreground">
                      {formatDate(s.createdAt)}
                    </span>
                    {s.contactId ? (
                      <Link
                        href={`/app/crm/contacts/${s.contactId}`}
                        className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                      >
                        Contact linked
                        <ChevronRight className="h-3 w-3" />
                      </Link>
                    ) : (
                      <Badge tone="warning" className="text-[9px]">
                        No contact
                      </Badge>
                    )}
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5">
                    {entries.slice(0, 12).map(([k, v]) => (
                      <div key={k} className="truncate">
                        <span className="text-muted-foreground">{k}: </span>
                        <span>
                          {typeof v === "string" ? v : JSON.stringify(v)}
                        </span>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Forms appear here automatically the first time a submission arrives.
        </p>
        <Button size="sm" variant="ghost" onClick={load} disabled={loading}>
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
          )}
          Refresh
        </Button>
      </div>
      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}
      {loading ? (
        <div className="h-40 rounded-2xl bg-muted/10 border border-border/20 animate-pulse" />
      ) : forms.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No submissions yet"
          description="Once your form sends a submission to KeyFlow, it will appear here."
          actionLabel="Open KeyFlow Connect"
          onAction={() => router.push("/app/connect")}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {forms.map((f) => (
            <div
              key={f.leadFormId}
              className="rounded-2xl border border-border/40 bg-card/40 p-4"
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold truncate">{f.name}</h3>
                  <div className="text-[11px] text-muted-foreground font-mono truncate">
                    {f.externalFormId}
                  </div>
                </div>
                <Badge
                  tone={f.hasMapping ? "success" : "default"}
                  className="text-[9px]"
                >
                  {f.hasMapping ? "Mapped" : "No mapping"}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <Badge tone="info" className="text-[9px]">
                  {f.processedCount} processed
                </Badge>
                <Badge
                  tone={f.pendingCount > 0 ? "warning" : "default"}
                  className="text-[9px]"
                >
                  {f.pendingCount} pending
                </Badge>
                <span>· {f.submissionCount} total</span>
                {!f.autoCreate && (
                  <Badge tone="default" className="text-[9px]">
                    Auto-create off
                  </Badge>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                {f.lastBackfillAt
                  ? `Last backfill ${formatDate(f.lastBackfillAt)}`
                  : "Never backfilled"}
              </div>
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border/30">
                <Button size="sm" variant="ghost" onClick={() => openForm(f)}>
                  <Inbox className="h-3 w-3 mr-1" />
                  Responses
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openMapping(f)}
                >
                  <Settings2 className="h-3 w-3 mr-1" />
                  Mapping
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
