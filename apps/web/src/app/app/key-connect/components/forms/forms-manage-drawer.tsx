"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiGet } from "@/lib/api";
import { TYPE_TO_PROVIDER, PROVIDER_TABS, ProviderDisconnected, type ConnectorType, type Provider, type DashboardConnectionEntry } from "./forms-drawer-shared";
import { GoogleFormDetail } from "./google-form-detail";
import { GoogleFormsTab } from "./google-forms-tab";
import { ConnectorFormsTab } from "./connector-forms-tab";

/* ------------------------------------------------------------------ */
// Exported drawer body
/* ------------------------------------------------------------------ */

export function FormsManageDrawer({
  businessId,
  type,
}: {
  businessId: string;
  type: ConnectorType;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Provider>(TYPE_TO_PROVIDER[type]);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [selectedGoogleFormId, setSelectedGoogleFormId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    apiGet<DashboardConnectionEntry[]>(
      `/connectors/businesses/${businessId}/dashboard`,
    ).then((res) => {
      if (res.data) {
        const map: Record<string, string> = {};
        for (const e of res.data) map[e.meta.type] = e.health.status;
        setStatuses(map);
      }
    });
  }, [businessId]);

  const providerStatus = (p: Provider): string => {
    if (p === "google")
      return statuses.google_forms ?? statuses.google ?? "unknown";
    return statuses[p] ?? "unknown";
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 border-b border-border/40 overflow-x-auto">
        {PROVIDER_TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          const st = providerStatus(t.id);
          const connected = st === "connected";
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setSelectedGoogleFormId(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? "border-emerald-400 text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              } ${connected ? "" : "opacity-60"}`}
              title={
                connected ? `${t.label} connected` : `${t.label} not connected`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${
                  connected ? "bg-emerald-400" : "bg-muted-foreground/40"
                }`}
              />
            </button>
          );
        })}
      </div>

      {providerStatus(tab) !== "connected" &&
      Object.keys(statuses).length > 0 ? (
        <ProviderDisconnected
          label={PROVIDER_TABS.find((t) => t.id === tab)?.label ?? tab}
          onConnect={() => router.push("/app/connect")}
        />
      ) : tab === "google" ? (
        selectedGoogleFormId ? (
          <GoogleFormDetail
            businessId={businessId}
            formId={selectedGoogleFormId}
            onBack={() => setSelectedGoogleFormId(null)}
          />
        ) : (
          <GoogleFormsTab
            businessId={businessId}
            onOpenForm={(id) => setSelectedGoogleFormId(id)}
          />
        )
      ) : (
        <ConnectorFormsTab businessId={businessId} source={tab} />
      )}
    </div>
  );
}
