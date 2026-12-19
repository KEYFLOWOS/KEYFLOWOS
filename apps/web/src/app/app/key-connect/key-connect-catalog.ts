import type React from "react";
import {
  Mail,
  Calendar,
  HardDrive,
  FileText,
  FileSpreadsheet,
  Users,
  Building2,
  Map as MapIcon,
  MessageCircle,
  Share2,
  CreditCard,
  Wallet,
  Plug2,
  Facebook,
  Instagram,
  Music,
} from "lucide-react";

export type ConnectorGroup =
  | "priority"
  | "meta"
  | "google"
  | "social"
  | "messaging"
  | "storage"
  | "payments"
  | "accounting"
  | "marketing"
  | "forms"
  | "productivity"
  | "developer"
  | "other";

export interface ConnectorMeta {
  type: string;
  name: string;
  description: string;
  category: string;
  group?: ConnectorGroup;
  icon: string;
  supportsSync: boolean;
  supportsWebhook?: boolean;
  authType?: string;
  externalUrl?: string;
  connectMode?: "dialog" | "oauth" | "webhook" | "external";
  oauthStartPath?: string;
  isPlaceholder?: boolean;
}

export interface ConnectorHealth {
  status: "connected" | "disconnected" | "error" | "expired" | "syncing";
  lastSyncAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  errorCount: number;
  errorMessage?: string | null;
  syncCount: number;
  connectedAt: string | null;
  connectedAccount: string | null;
  flows?: { keyInbox: boolean; temporal: boolean };
}

export interface DashboardEntry {
  meta: ConnectorMeta;
  health: ConnectorHealth;
}

export const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  mail: Mail,
  calendar: Calendar,
  "hard-drive": HardDrive,
  "file-text": FileText,
  users: Users,
  building: Building2,
  map: MapIcon,
  "message-circle": MessageCircle,
  "share-2": Share2,
  "credit-card": CreditCard,
  wallet: Wallet,
  plug: Plug2,
  facebook: Facebook,
  instagram: Instagram,
  music: Music,
};

export const GROUP_LABELS: Record<ConnectorGroup, { label: string; emoji: string }> = {
  priority: { label: "Priority Connections", emoji: "★" },
  meta: { label: "Meta Business Suite", emoji: "M" },
  google: { label: "Google Suite", emoji: "G" },
  social: { label: "Social Channels", emoji: "S" },
  messaging: { label: "Messaging & Email", emoji: "@" },
  storage: { label: "Storage & Documents", emoji: "D" },
  payments: { label: "Payments & Finance", emoji: "$" },
  accounting: { label: "Accounting", emoji: "A" },
  marketing: { label: "Marketing", emoji: "E" },
  forms: { label: "Forms & Webhooks", emoji: "F" },
  productivity: { label: "Productivity", emoji: "P" },
  developer: { label: "Developer / Webhooks", emoji: "</>" },
  other: { label: "Other", emoji: "•" },
};

export const GROUP_ORDER: ConnectorGroup[] = [
  "priority",
  "meta",
  "google",
  "social",
  "messaging",
  "storage",
  "payments",
  "accounting",
  "marketing",
  "forms",
  "productivity",
  "developer",
  "other",
];

export const CONNECTOR_GROUP_MAP: Record<string, ConnectorGroup> = {
  google_forms: "google",
  google_contacts: "google",
  google_business_profile: "google",
  google_calendar: "google",
  google_drive: "google",
  gmail: "google",
  outlook_contacts: "google",
  outlook_calendar: "google",
  whatsapp: "messaging",
  meta_social: "meta",
  paypal: "payments",
  wipay: "payments",
  stripe: "payments",
  quickbooks: "accounting",
  xero: "accounting",
  mailchimp: "marketing",
  klaviyo: "marketing",
  linkedin: "social",
  tiktok: "social",
  twitter: "social",
  typeform: "forms",
  jotform: "forms",
  webhook_form: "developer",
  shopify: "productivity",
  slack: "productivity",
  zapier: "productivity",
};

export const PRIORITY_TYPES = new Set([
  "whatsapp",
  "instagram",
  "facebook_page",
  "meta_messenger",
  "gmail",
  "google_calendar",
  "google_drive",
  "google_forms",
  "google_contacts",
  "google_business_profile",
  "tiktok",
]);

export const _PLACEHOLDER_TYPES = new Set(["facebook_page", "instagram", "meta_messenger"]);

export const PLACEHOLDER_ENTRIES: DashboardEntry[] = [
  {
    meta: {
      type: "facebook_page",
      name: "Facebook Page",
      description:
        "Connect your Facebook business page to capture reviews, messages, and leads in Key Inbox.",
      category: "social",
      group: "meta",
      icon: "facebook",
      supportsSync: false,
      supportsWebhook: true,
      authType: "oauth2",
      connectMode: "oauth",
      isPlaceholder: true,
    },
    health: {
      status: "disconnected",
      lastSyncAt: null,
      lastErrorAt: null,
      lastError: null,
      errorCount: 0,
      syncCount: 0,
      connectedAt: null,
      connectedAccount: null,
      flows: { keyInbox: false, temporal: false },
    },
  },
  {
    meta: {
      type: "instagram",
      name: "Instagram Business",
      description: "Sync Instagram Business messages, comments, and mentions with Key Inbox.",
      category: "social",
      group: "meta",
      icon: "instagram",
      supportsSync: false,
      supportsWebhook: true,
      authType: "oauth2",
      connectMode: "oauth",
      isPlaceholder: true,
    },
    health: {
      status: "disconnected",
      lastSyncAt: null,
      lastErrorAt: null,
      lastError: null,
      errorCount: 0,
      syncCount: 0,
      connectedAt: null,
      connectedAccount: null,
      flows: { keyInbox: false, temporal: false },
    },
  },
  {
    meta: {
      type: "meta_messenger",
      name: "Messenger",
      description: "Receive and respond to Facebook Messenger conversations from Key Inbox.",
      category: "social",
      group: "meta",
      icon: "message-circle",
      supportsSync: false,
      supportsWebhook: true,
      authType: "oauth2",
      connectMode: "oauth",
      isPlaceholder: true,
    },
    health: {
      status: "disconnected",
      lastSyncAt: null,
      lastErrorAt: null,
      lastError: null,
      errorCount: 0,
      syncCount: 0,
      connectedAt: null,
      connectedAccount: null,
      flows: { keyInbox: false, temporal: false },
    },
  },
];

export const STATUS_STYLES: Record<string, { bg: string; text: string; border: string; label: string }> = {
  connected: { bg: "bg-emerald-500/10", text: "text-emerald-400", border: "border-emerald-500/30", label: "Connected" },
  disconnected: { bg: "bg-zinc-500/10", text: "text-zinc-400", border: "border-zinc-500/30", label: "Not connected" },
  error: { bg: "bg-red-500/10", text: "text-red-400", border: "border-red-500/30", label: "Error" },
  expired: { bg: "bg-amber-500/10", text: "text-amber-400", border: "border-amber-500/30", label: "Re-auth needed" },
  syncing: { bg: "bg-blue-500/10", text: "text-blue-400", border: "border-blue-500/30", label: "Syncing" },
};

export function formatTimeAgo(dateStr: string | null): string {
  if (!dateStr) return "Never";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

