import { getApiBase } from "@/lib/api-base";
import { Clock, Sparkles, Wand2, Target, Hash, MessageSquare, Eye, Mail, PenSquare, Layers, Minimize2, Maximize2, Zap, type LucideIcon } from "lucide-react";
import type { ChannelDestination } from "@/lib/client";
import { type VariantData } from "./channel-variants-panel";

export type ContentTypeOption = "social" | "email" | "messaging" | "multi";

export type ComposerStep = "compose" | "distribute" | "review";

export const DRAFT_STORAGE_KEY = "kf_composer_draft";

export const OBJECTIVES = [
  { key: "awareness", label: "Awareness", emoji: "👁️" },
  { key: "engagement", label: "Engagement", emoji: "💬" },
  { key: "promotion", label: "Promotion", emoji: "🔥" },
  { key: "lead_capture", label: "Lead Capture", emoji: "🎯" },
  { key: "nurture", label: "Nurture", emoji: "💛" },
  { key: "reminder", label: "Reminder", emoji: "🔔" },
  { key: "announcement", label: "Announcement", emoji: "📢" },
  { key: "re_engagement", label: "Re-engagement", emoji: "🔄" },
] as const;

export const TONES = [
  { key: "informative", label: "Informative" },
  { key: "promotional", label: "Promotional" },
  { key: "warm", label: "Warm" },
  { key: "authority", label: "Authority" },
  { key: "concise", label: "Concise" },
] as const;

export const AUDIENCES = [
  { key: "all", label: "All Contacts" },
  { key: "vip", label: "VIP" },
  { key: "new", label: "New Leads" },
  { key: "active", label: "Active" },
  { key: "at_risk", label: "At-Risk" },
] as const;

export const CONTENT_TYPE_OPTIONS: { key: ContentTypeOption; label: string; icon: React.ElementType; desc: string }[] = [
  { key: "social", label: "Social Post", icon: PenSquare, desc: "Facebook, Instagram, etc." },
  { key: "email", label: "Email", icon: Mail, desc: "Newsletter, campaign" },
  { key: "messaging", label: "Messaging", icon: MessageSquare, desc: "WhatsApp, direct messages" },
  { key: "multi", label: "Multi-Channel", icon: Layers, desc: "Distribute everywhere" },
];

export const AI_ACTIONS: { key: string; label: string; icon: LucideIcon; desc: string; needsBody?: boolean }[] = [
  { key: "generate", label: "Generate Draft", icon: Sparkles, desc: "AI writes based on your objective" },
  { key: "rewrite", label: "Rewrite", icon: Wand2, desc: "Optimize for channel", needsBody: true },
  { key: "cta", label: "Add CTA", icon: Target, desc: "Compelling call-to-action", needsBody: true },
  { key: "hashtags", label: "Hashtags", icon: Hash, desc: "Auto-generate tags", needsBody: true },
  { key: "subjects", label: "Subject Lines", icon: Mail, desc: "AI subject suggestions", needsBody: true },
  { key: "shorten", label: "Shorten", icon: Minimize2, desc: "Make it concise", needsBody: true },
  { key: "expand", label: "Expand", icon: Maximize2, desc: "Add more detail", needsBody: true },
  { key: "send_time", label: "Best Time", icon: Clock, desc: "Optimal send time" },
  { key: "channels", label: "Suggest Channels", icon: Layers, desc: "Best channels for this", needsBody: true },
  { key: "preview_text", label: "Preview Text", icon: Eye, desc: "Email preheader text", needsBody: true },
  { key: "audience", label: "Audience Segments", icon: Target, desc: "AI-recommended segments", needsBody: true },
  { key: "ideas", label: "Content Ideas", icon: Zap, desc: "Cross-module inspiration" },
];

export const STEPS: { key: ComposerStep; label: string; num: number }[] = [
  { key: "compose", label: "Compose", num: 1 },
  { key: "distribute", label: "Distribute", num: 2 },
  { key: "review", label: "Review & Send", num: 3 },
];

export const TIMEZONES = [
  { value: "America/Port_of_Spain", label: "Trinidad (AST)" },
  { value: "America/New_York", label: "Eastern (ET)" },
  { value: "America/Chicago", label: "Central (CT)" },
  { value: "America/Los_Angeles", label: "Pacific (PT)" },
  { value: "Europe/London", label: "London (GMT/BST)" },
  { value: "America/Jamaica", label: "Jamaica (EST)" },
  { value: "America/Barbados", label: "Barbados (AST)" },
];

export const API_BASE = getApiBase();

export function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const token = window.localStorage?.getItem("kf_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function inferContentType(destinations: ChannelDestination[]): ContentTypeOption {
  if (destinations.length === 0) return "social";
  const platforms = new Set(destinations.map((d) => d.platform.toUpperCase()));
  const hasEmail = platforms.has("GOOGLE") || platforms.has("EMAIL");
  const hasWhatsApp = platforms.has("WHATSAPP");
  const hasSocial = platforms.has("FACEBOOK") || platforms.has("INSTAGRAM") || platforms.has("META");
  const hasMultipleChannelTypes = [hasEmail, hasWhatsApp, hasSocial].filter(Boolean).length > 1;
  if (hasMultipleChannelTypes) return "multi";
  if (hasEmail) return "email";
  if (hasWhatsApp) return "messaging";
  return "social";
}

export const PLATFORM_MAP: Record<string, string> = { GOOGLE: "EMAIL", META: "FACEBOOK" };

export interface ChannelWarning {
  platform: string;
  message: string;
  severity: "error" | "warning";
}

export function resolveEffectiveContent(
  dest: ChannelDestination,
  masterBody: string,
  masterSubject: string,
  variants: VariantData[],
): { body: string; subject: string } {
  const variant = variants.find(v => v.destinationId === dest.id && v.customized);
  return {
    body: variant?.textBody || masterBody,
    subject: variant?.subject || masterSubject,
  };
}

export function getChannelWarnings(
  destinations: ChannelDestination[],
  masterBody: string,
  masterSubject: string,
  mediaUrls: string[],
  variants: VariantData[],
): ChannelWarning[] {
  const warnings: ChannelWarning[] = [];
  const seen = new Set<string>();

  for (const dest of destinations) {
    const plat = (PLATFORM_MAP[dest.platform.toUpperCase()] || dest.platform).toUpperCase();
    const { body: effBody, subject: effSubject } = resolveEffectiveContent(dest, masterBody, masterSubject, variants);
    const key = `${plat}:${dest.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (plat === "INSTAGRAM" && mediaUrls.length === 0) {
      warnings.push({ platform: "Instagram", message: "Instagram posts require at least one image or video", severity: "error" });
    }
    if (plat === "EMAIL" && !effSubject.trim()) {
      warnings.push({ platform: "Email", message: `Email requires a subject line${dest.displayName ? ` (${dest.displayName})` : ""}`, severity: "error" });
    }
    if (plat === "WHATSAPP" && effBody.length > 4096) {
      warnings.push({ platform: "WhatsApp", message: `Content exceeds WhatsApp limit (${effBody.length}/4096 chars)`, severity: "error" });
    }
    if (plat === "INSTAGRAM" && effBody.length > 2200) {
      warnings.push({ platform: "Instagram", message: `Caption exceeds limit (${effBody.length}/2200 chars)`, severity: "warning" });
    }
    if (plat === "FACEBOOK" && effBody.length > 63206) {
      warnings.push({ platform: "Facebook", message: `Post exceeds Facebook limit`, severity: "warning" });
    }
  }
  return warnings;
}

export interface DraftState {
  body: string;
  subject: string;
  objective: string;
  tone: string;
  audience: string;
  contentType: string;
  mediaUrls: string[];
  selectedDestinationIds?: string[];
  variants?: VariantData[];
  scheduleMode?: string;
  scheduledAt?: string;
  timezone?: string;
  savedAt?: number;
}

export function saveDraftToStorage(data: DraftState) {
  try { sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ ...data, savedAt: Date.now() })); } catch (__nfErr) { console.warn(`[unified-composer] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
}

export function loadDraftFromStorage(): DraftState | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - (parsed.savedAt ?? 0) > 24 * 60 * 60 * 1000) {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch (__nfErr) { console.warn(`[unified-composer] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr)); return null; }
}

export function clearDraftFromStorage() {
  try { sessionStorage.removeItem(DRAFT_STORAGE_KEY); } catch (__nfErr) { console.warn(`[unified-composer] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
}

export function peekCrossModulePrefill(): { body?: string; subject?: string } {
  const result: { body?: string; subject?: string } = {};
  try {
    const b = sessionStorage.getItem("kf_composer_body");
    const s = sessionStorage.getItem("kf_composer_subject");
    if (b) result.body = b;
    if (s) result.subject = s;
  } catch (__nfErr) { console.warn(`[unified-composer] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
  return result;
}

export function clearCrossModulePrefill() {
  try {
    sessionStorage.removeItem("kf_composer_body");
    sessionStorage.removeItem("kf_composer_subject");
  } catch (__nfErr) { console.warn(`[unified-composer] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
}
