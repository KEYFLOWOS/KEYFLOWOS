"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Plug,
  RefreshCw,
  Share2,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { apiPost } from "@/lib/api";
import {
  authenticateConnector,
  disconnectConnector,
  fetchDriveAuthUrl,
  syncConnector,
  syncGoogleDrive,
} from "@/lib/api/key-connect";
import { getGmailAuthUrl } from "@/lib/client/quotes-identity-services";
import { getGoogleContactsAuthUrl } from "@/lib/client/crm-deals-accounts";
import type { DashboardEntry } from "@/app/app/key-connect/key-connect-catalog";
import {
  generateCompleteBrandPacket,
  GOOGLE_WORKSPACE_CHANNELS,
  META_AND_SOCIAL_CHANNELS,
  type BrandSetupDraft,
  type SocialHandlesState,
  type WorkspaceChannelSpec,
} from "@/lib/brand-setup/brand-setup-engine";
import { cn } from "@/lib/utils";

const SOCIAL_HANDLE_FIELDS: ReadonlyArray<{
  key: keyof SocialHandlesState;
  label: string;
  placeholder: string;
}> = [
  { key: "instagram", label: "Instagram", placeholder: "@yourbrand" },
  { key: "facebook", label: "Facebook Page", placeholder: "yourbrandpage" },
  { key: "whatsapp", label: "WhatsApp Business", placeholder: "+18685550199" },
  { key: "tiktok", label: "TikTok", placeholder: "@yourbrand" },
  { key: "linkedin", label: "LinkedIn", placeholder: "company/yourbrand" },
  { key: "twitter", label: "X (Twitter)", placeholder: "@yourbrand" },
  { key: "youtube", label: "YouTube", placeholder: "@yourbrand" },
];

export function ChannelsWorkspaceStep({
  businessId,
  draft,
  entries,
  onChange,
  onRefreshConnectors,
}: {
  businessId: string | null;
  draft: BrandSetupDraft;
  entries: DashboardEntry[];
  onChange: (patch: Partial<BrandSetupDraft>) => void;
  onRefreshConnectors: () => Promise<void>;
}) {
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
  const [copiedBio, setCopiedBio] = useState<string | null>(null);

  const entryByType = new Map(entries.map((e) => [e.meta.type, e]));
  const packet = generateCompleteBrandPacket(
    draft,
    typeof window !== "undefined" ? window.location.origin : "https://keyflowos.com",
  );

  const setChannelBusy = (type: string, value: boolean) => {
    setBusyMap((prev) => ({ ...prev, [type]: value }));
  };

  const handleConnect = async (channel: WorkspaceChannelSpec) => {
    if (!businessId) {
      toast.error("Sign in to connect live accounts.");
      return;
    }
    setChannelBusy(channel.connectorType, true);
    try {
      if (channel.connectMode === "drive") {
        const res = await fetchDriveAuthUrl(businessId);
        if (res.data?.url) {
          window.location.href = res.data.url;
          return;
        }
        toast.info(res.error || "Google Drive OAuth requires GOOGLE_CLIENT_ID on the server — or connect via Key Connect.");
        return;
      }
      if (channel.connectMode === "gmail") {
        const res = await getGmailAuthUrl(businessId);
        if (res.data?.url) {
          window.location.href = res.data.url;
          return;
        }
        toast.info(res.error || "Gmail OAuth is not configured on this server yet.");
        return;
      }
      if (channel.connectMode === "contacts") {
        const res = await getGoogleContactsAuthUrl(businessId);
        const url = (res.data as { url?: string } | null)?.url;
        if (url) {
          window.location.href = url;
          return;
        }
        toast.info(res.error || "Google Contacts OAuth is not configured on this server yet.");
        return;
      }

      const authRes = await authenticateConnector(businessId, channel.connectorType);
      if (authRes.error) {
        toast.info(`${channel.name}: ${authRes.error}`);
        return;
      }
      if (authRes.data?.connected) {
        toast.success(`${channel.name} is connected.`);
        await onRefreshConnectors();
        return;
      }
      const authUrl = authRes.data?.authUrl;
      if (authUrl && /^https?:\/\//i.test(authUrl)) {
        window.location.href = authUrl;
        return;
      }
      if (authUrl && authUrl.endsWith("/oauth/start")) {
        const start = await apiPost<{ authUrl?: string }>({ path: authUrl, body: {} });
        if (start.data?.authUrl) {
          window.location.href = start.data.authUrl;
          return;
        }
      }
      toast.info(`Open Key Connect to finish ${channel.name} credentials.`);
    } finally {
      setChannelBusy(channel.connectorType, false);
    }
  };

  const handleSync = async (channel: WorkspaceChannelSpec) => {
    if (!businessId) return;
    setChannelBusy(channel.connectorType, true);
    try {
      const res =
        channel.connectorType === "google_drive"
          ? await syncGoogleDrive(businessId)
          : await syncConnector(businessId, channel.connectorType);
      if (res.error) toast.error(res.error);
      else toast.success(`${channel.name} synced.`);
      await onRefreshConnectors();
    } finally {
      setChannelBusy(channel.connectorType, false);
    }
  };

  const handleDisconnect = async (channel: WorkspaceChannelSpec) => {
    if (!businessId) return;
    setChannelBusy(channel.connectorType, true);
    try {
      const res = await disconnectConnector(businessId, channel.connectorType);
      if (res.error) toast.error(res.error);
      else {
        toast.success(`${channel.name} disconnected.`);
        await onRefreshConnectors();
      }
    } finally {
      setChannelBusy(channel.connectorType, false);
    }
  };

  const copyBio = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedBio(id);
    window.setTimeout(() => setCopiedBio((c) => (c === id ? null : c)), 1800);
  };

  const renderChannelGrid = (channels: readonly WorkspaceChannelSpec[], accent: "teal" | "orange") => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {channels.map((ch) => {
        const entry = entryByType.get(ch.connectorType);
        const connected = entry?.health.status === "connected";
        const busy = Boolean(busyMap[ch.connectorType]);
        return (
          <div
            key={ch.id}
            className={cn(
              "rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all",
              connected
                ? "border-emerald-400/35 bg-emerald-500/[0.06]"
                : "border-white/[0.09] bg-[#080a10] hover:border-white/20",
            )}
          >
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <span>{ch.name}</span>
                    {connected && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                  </div>
                  <p className="text-xs text-neutral-400 mt-0.5">{ch.shortDesc}</p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider",
                    connected
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                      : "bg-white/[0.05] text-neutral-400 border border-white/[0.08]",
                  )}
                >
                  {connected ? "Connected" : "Ready"}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {ch.capabilities.map((cap) => (
                  <span
                    key={cap}
                    className="rounded-full bg-white/[0.04] border border-white/[0.07] px-2 py-0.5 text-[10px] text-neutral-300"
                  >
                    {cap}
                  </span>
                ))}
              </div>
              {entry?.health.connectedAccount && (
                <div className="font-mono text-[10px] text-emerald-300/90 truncate">
                  Account: {entry.health.connectedAccount}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {connected ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSync(ch)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    Sync Now
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDisconnect(ch)}
                    className="inline-flex items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] p-2 text-neutral-400 hover:text-rose-300 hover:border-rose-400/30"
                    title={`Disconnect ${ch.name}`}
                  >
                    <Unlink className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConnect(ch)}
                  className={cn(
                    "w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all disabled:opacity-60",
                    accent === "teal"
                      ? "border-teal-400/40 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25"
                      : "border-orange-400/40 bg-orange-500/15 text-orange-200 hover:bg-orange-500/25",
                  )}
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
                  Connect {ch.name}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Google Workspace Suite */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Google Workspace &amp; Search Suite</h3>
            <p className="text-xs text-neutral-400">
              Gmail, Calendar, Drive, Contacts, Business Profile &amp; Forms — synced directly with your CRM and Bookings.
            </p>
          </div>
          <Link
            href="/app/key-connect?tab=google"
            className="inline-flex items-center gap-1 text-xs text-teal-300 hover:underline shrink-0"
          >
            Advanced <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
        {renderChannelGrid(GOOGLE_WORKSPACE_CHANNELS, "teal")}
      </section>

      {/* Meta & Social Suite */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Meta, WhatsApp, Instagram, TikTok &amp; Socials</h3>
            <p className="text-xs text-neutral-400">
              Connect OAuth channels for automated publishing, DM/comment lead capture, and WhatsApp broadcasts.
            </p>
          </div>
          <Link
            href="/app/key-connect?tab=meta"
            className="inline-flex items-center gap-1 text-xs text-orange-300 hover:underline shrink-0"
          >
            Key Connect <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
        {renderChannelGrid(META_AND_SOCIAL_CHANNELS, "orange")}
      </section>

      {/* Social Handles + Auto-Generated Bio Pack */}
      <section className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Share2 className="h-4 w-4 text-orange-400" />
          Social Profile Handles &amp; Auto-Generated Bio Pack
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SOCIAL_HANDLE_FIELDS.map((field) => (
            <div key={field.key} className="space-y-1">
              <label className="text-xs font-medium text-neutral-400">{field.label}</label>
              <input
                type="text"
                value={draft.socials[field.key]}
                onChange={(e) =>
                  onChange({
                    socials: { ...draft.socials, [field.key]: e.target.value },
                  })
                }
                placeholder={field.placeholder}
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-orange-400/60 outline-none"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {(
            [
              { id: "ig", label: "Instagram Bio (<= 150 chars)", text: packet.socialBios.instagram },
              { id: "wa", label: "WhatsApp Business Greeting", text: packet.socialBios.whatsappGreeting },
              { id: "tt", label: "TikTok Bio", text: packet.socialBios.tiktok },
              { id: "li", label: "LinkedIn Headline", text: packet.socialBios.linkedin },
            ] as const
          ).map((bio) => (
            <div key={bio.id} className="rounded-xl border border-white/[0.08] bg-black/45 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
                  {bio.label}
                </span>
                <button
                  type="button"
                  onClick={() => copyBio(bio.id, bio.text)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] text-neutral-200 hover:border-teal-400/40"
                >
                  {copiedBio === bio.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedBio === bio.id ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="text-xs text-neutral-200 whitespace-pre-line leading-relaxed">{bio.text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
