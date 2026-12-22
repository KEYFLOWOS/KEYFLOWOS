"use client";

import { useMemo } from "react";
import { Mail, PenSquare, Users, CalendarDays, Send, FileText, Clock, Sparkles, AlertTriangle, TrendingUp, Zap, LayoutList, DollarSign, Activity, Target, UserPlus, Settings, Wifi, WifiOff, Globe, BarChart3, Eye } from "lucide-react";
import type { EmailCampaign, OutboundContent, SocialPost } from "@/lib/client";
import type { BusinessPulse, MarketingStats } from "../hooks/use-marketing";
import type { ChannelHealthData, EnrichedConnection } from "@/hooks/use-channel-health";

export function ContentKpiStrip({ stats, outboundContent, campaigns }: { stats: MarketingStats; outboundContent: OutboundContent[]; campaigns: EmailCampaign[] }) {
  const totalRecipients = useMemo(() => {
    return campaigns.filter(c => c.status === "SENT").reduce((sum, c) => sum + (c.totalRecipients ?? 0), 0);
  }, [campaigns]);

  const publishedCount = useMemo(() => {
    return outboundContent.filter(c => c.status === "Sent" || c.status === "Published").length;
  }, [outboundContent]);

  const metrics = [
    { label: "Campaigns Sent", value: stats.sentCampaigns, color: "text-emerald-400", icon: Send },
    { label: "Posts Published", value: publishedCount, color: "text-blue-400", icon: Globe },
    { label: "Scheduled", value: stats.scheduledCampaigns, color: "text-amber-400", icon: Clock },
    { label: "Drafts", value: stats.draftCampaigns, color: "text-muted-foreground", icon: FileText },
    { label: "Avg Open Rate", value: `${stats.avgOpenRate.toFixed(1)}%`, color: stats.avgOpenRate > 20 ? "text-emerald-400" : stats.avgOpenRate > 10 ? "text-amber-400" : "text-muted-foreground", icon: Eye },
    { label: "Recipients", value: totalRecipients > 999 ? `${(totalRecipients / 1000).toFixed(1)}k` : totalRecipients, color: "text-[hsl(var(--kf-accent2))]", icon: Users },
  ];

  return (
    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
      {metrics.map((m) => {
        const Icon = m.icon;
        return (
          <div key={m.label} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card border border-border/20">
            <Icon className={`w-3.5 h-3.5 ${m.color} shrink-0`} />
            <div className="min-w-0">
              <div className={`text-sm font-semibold ${m.color}`}>{m.value}</div>
              <div className="text-[9px] text-muted-foreground truncate">{m.label}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ChannelHealthSummaryStrip({ healthData, onOpenStudio }: { healthData: ChannelHealthData; onOpenStudio: () => void }) {
  const statusCounts = useMemo(() => {
    const counts = { connected: 0, warning: 0, error: 0 };
    healthData.connections.forEach((conn: EnrichedConnection) => {
      if (conn.healthState === "Connected") counts.connected++;
      else if (conn.healthState === "NeedsRefresh" || conn.healthState === "DestinationMissing" || conn.healthState === "Disabled") counts.warning++;
      else counts.error++;
    });
    return counts;
  }, [healthData.connections]);

  const totalDests = healthData.destinations.length;
  const activeDests = healthData.destinations.filter(d => d.isActive !== false).length;

  if (healthData.connections.length === 0) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border/20 bg-card">
        <WifiOff className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-[11px] text-muted-foreground">No channels connected</span>
        <button className="text-[10px] text-[hsl(var(--kf-accent1))] ml-auto hover:underline"
          onClick={onOpenStudio}>
          Connect channels
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 px-3 py-2 rounded-lg border border-border/20 bg-card flex-wrap">
      <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span className="text-[11px] font-medium text-foreground">Channels</span>
      <div className="flex items-center gap-2">
        {statusCounts.connected > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            {statusCounts.connected} healthy
          </span>
        )}
        {statusCounts.warning > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-amber-400">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            {statusCounts.warning} warning
          </span>
        )}
        {statusCounts.error > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-red-400">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
            {statusCounts.error} error
          </span>
        )}
      </div>
      <span className="text-muted-foreground/30">|</span>
      <span className="text-[10px] text-muted-foreground">{activeDests}/{totalDests} destinations active</span>
      {healthData.connections.some((c: EnrichedConnection) => c.healthState !== "Connected") && (
        <button
          className="ml-auto p-0.5 rounded hover:bg-muted/20 transition-colors"
          onClick={onOpenStudio}
          aria-label="View channel health details"
        >
          <BarChart3 className="w-3 h-3 text-amber-400" />
        </button>
      )}
    </div>
  );
}

export type ContentTab = "create" | "calendar" | "audience" | "studio";

export type CreateSubmode = "compose" | "campaigns" | "posts" | "scheduled" | "history";

export const TABS: { key: ContentTab; label: string; icon: React.ElementType; tooltip?: string }[] = [
  { key: "create", label: "Create & Schedule", icon: PenSquare, tooltip: "Compose content, manage campaigns and posts, and schedule delivery." },
  { key: "calendar", label: "Calendar", icon: CalendarDays, tooltip: "Visual calendar of all scheduled and sent content." },
  { key: "audience", label: "Audiences & Forms", icon: Users, tooltip: "Build audience segments and lead capture forms for targeting." },
  { key: "studio", label: "Studio", icon: Settings, tooltip: "Manage connected channels, health diagnostics, and sender settings." },
];

export const TAB_KEYS = TABS.map((t) => t.key);

export const CREATE_SUBMODES: { key: CreateSubmode; label: string; icon: React.ElementType }[] = [
  { key: "compose", label: "Compose", icon: PenSquare },
  { key: "campaigns", label: "Campaigns", icon: Mail },
  { key: "posts", label: "Posts", icon: LayoutList },
  { key: "scheduled", label: "Scheduled", icon: Clock },
  { key: "history", label: "History", icon: Send },
];

export const LEGACY_TAB_MAP: Record<string, ContentTab> = {
  audiences: "audience",
  social: "create",
  campaigns: "create",
  forms: "audience",
  insights: "create",
  performance: "create",
  connections: "studio",
  channels: "studio",
};

export function ContentIntelligenceStrip({
  campaigns,
  socialPosts,
  onCreateCampaign,
  onCreatePost,
  onScheduleDraft,
}: {
  campaigns: EmailCampaign[];
  socialPosts: SocialPost[];
  onCreateCampaign: () => void;
  onCreatePost: () => void;
  onScheduleDraft: () => void;
}) {
  const insights = useMemo(() => {
    const items: { icon: React.ElementType; text: string; color: string; action?: () => void; actionLabel?: string }[] = [];

    const drafts = campaigns.filter((c) => c.status === "DRAFT");
    const readyDrafts = drafts.filter((c) => c.name?.trim() && c.subject?.trim() && c.body?.trim());
    const socialDrafts = socialPosts.filter((p) => p.status === "DRAFT");

    const now = new Date();
    const fiveDaysFromNow = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

    const scheduledCampaigns = campaigns.filter((c) => c.status === "SCHEDULED" && c.scheduledAt);
    const scheduledPosts = socialPosts.filter((p) => p.status === "SCHEDULED" && p.scheduledFor);
    const upcomingCount = [...scheduledCampaigns, ...scheduledPosts].filter((item) => {
      const it = item as { scheduledAt?: string | null; scheduledFor?: string | null };
      const d = new Date(it.scheduledAt || it.scheduledFor || "");
      return d >= now && d <= fiveDaysFromNow;
    }).length;

    if (upcomingCount === 0) {
      items.push({
        icon: AlertTriangle,
        text: "No content scheduled for the next 5 days",
        color: "text-amber-400",
        action: onScheduleDraft,
        actionLabel: readyDrafts.length > 0 ? "Schedule draft" : "Create content",
      });
    }

    if (readyDrafts.length > 0) {
      items.push({
        icon: Send,
        text: `${readyDrafts.length} campaign${readyDrafts.length > 1 ? "s" : ""} ready to send`,
        color: "text-emerald-400",
        action: onScheduleDraft,
        actionLabel: "Review",
      });
    }

    if (socialDrafts.length > 0) {
      items.push({
        icon: FileText,
        text: `${socialDrafts.length} social draft${socialDrafts.length > 1 ? "s" : ""} ready to schedule`,
        color: "text-blue-400",
        action: onCreatePost,
        actionLabel: "Schedule",
      });
    }

    const sentCampaigns = campaigns.filter((c) => c.status === "SENT" && c.totalRecipients > 0);
    const avgOpenRate = sentCampaigns.length > 0
      ? sentCampaigns.reduce((sum, c) => sum + (c.openCount / c.totalRecipients), 0) / sentCampaigns.length
      : 0;
    if (sentCampaigns.length >= 2 && avgOpenRate > 0.2) {
      items.push({
        icon: TrendingUp,
        text: `${Math.round(avgOpenRate * 100)}% avg open rate across ${sentCampaigns.length} campaigns`,
        color: "text-emerald-400",
      });
    }

    if (items.length === 0) {
      items.push({
        icon: Sparkles,
        text: "Start creating content to see planning insights",
        color: "text-muted-foreground",
        action: onCreateCampaign,
        actionLabel: "Get started",
      });
    }

    return items;
  }, [campaigns, socialPosts, onCreateCampaign, onCreatePost, onScheduleDraft]);

  if (insights.length === 0) return null;

  return (
    <div className="rounded-xl border border-border/30 bg-card p-2.5 space-y-1.5">
      <div className="flex items-center gap-2">
        <Zap className="w-3.5 h-3.5 text-[hsl(var(--kf-accent1))]" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/50">Content Intelligence</span>
      </div>
      <div className="space-y-1">
        {insights.slice(0, 4).map((insight, i) => (
          <div key={i} className="flex items-center justify-between gap-2 group">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <insight.icon className={`w-3 h-3 shrink-0 ${insight.color}`} />
              <span className="text-[11px] text-muted-foreground truncate">{insight.text}</span>
            </div>
            {insight.action && insight.actionLabel && (
              <button
                onClick={insight.action}
                className="text-[10px] font-medium text-[hsl(var(--kf-accent1))] hover:underline shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
              >
                {insight.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function BusinessPulseStrip({
  pulse,
  crossModuleSignals,
  onCreateCampaign,
  onCreatePost,
}: {
  pulse: BusinessPulse;
  crossModuleSignals: { type: string; message: string; timestamp: number }[];
  onCreateCampaign: () => void;
  onCreatePost: () => void;
}) {
  const insights = useMemo(() => {
    const items: { icon: React.ElementType; text: string; color: string; action?: () => void; actionLabel?: string }[] = [];

    if (pulse.pipeline) {
      const { contactsGoingCold, newThisWeek, totalContacts, leads } = pulse.pipeline;

      if (contactsGoingCold > 0) {
        items.push({
          icon: AlertTriangle,
          text: `${contactsGoingCold} contact${contactsGoingCold > 1 ? "s" : ""} going cold — send a re-engagement campaign`,
          color: "text-red-400",
          action: onCreateCampaign,
          actionLabel: "Win back",
        });
      }

      if (newThisWeek > 0) {
        items.push({
          icon: UserPlus,
          text: `${newThisWeek} new contact${newThisWeek > 1 ? "s" : ""} this week — welcome them with targeted content`,
          color: "text-emerald-400",
          action: onCreateCampaign,
          actionLabel: "Welcome",
        });
      }

      if (leads > 0 && totalContacts > 0) {
        const leadPct = Math.round((leads / totalContacts) * 100);
        if (leadPct > 40) {
          items.push({
            icon: Target,
            text: `${leadPct}% of contacts are still leads — nurture them toward conversion`,
            color: "text-amber-400",
            action: onCreateCampaign,
            actionLabel: "Nurture",
          });
        }
      }
    }

    if (pulse.financial) {
      const { revenueGrowthPct, topServices, revenueAtRisk } = pulse.financial;

      if (revenueGrowthPct > 10) {
        items.push({
          icon: TrendingUp,
          text: `Revenue up ${Math.round(revenueGrowthPct)}% — promote your momentum with a success story`,
          color: "text-emerald-400",
          action: onCreatePost,
          actionLabel: "Share win",
        });
      } else if (revenueGrowthPct < -5) {
        items.push({
          icon: DollarSign,
          text: `Revenue down ${Math.abs(Math.round(revenueGrowthPct))}% — consider a promotional campaign`,
          color: "text-red-400",
          action: onCreateCampaign,
          actionLabel: "Promote",
        });
      }

      if (revenueAtRisk > 0) {
        items.push({
          icon: AlertTriangle,
          text: `TTD ${revenueAtRisk.toLocaleString()} revenue at risk from overdue invoices`,
          color: "text-amber-400",
          action: onCreateCampaign,
          actionLabel: "Follow up",
        });
      }

      if (topServices.length > 0) {
        const topService = topServices[0];
        items.push({
          icon: Activity,
          text: `"${topService.name}" is your top earner — create content around it`,
          color: "text-blue-400",
          action: onCreatePost,
          actionLabel: "Promote",
        });
      }
    }

    // eslint-disable-next-line react-hooks/purity -- audited: time-relative recent-signal filter
    const recentSignals = crossModuleSignals.filter((s) => Date.now() - s.timestamp < 600_000);
    for (const signal of recentSignals.slice(0, 2)) {
      items.push({
        icon: Zap,
        text: signal.message,
        color: "text-purple-400",
        action: signal.type === "invoice_paid" || signal.type === "contacts_imported" ? onCreateCampaign : onCreatePost,
        actionLabel: "Act now",
      });
    }

    return items.slice(0, 4);
  }, [pulse, crossModuleSignals, onCreateCampaign, onCreatePost]);

  if (insights.length === 0) return null;

  return (
    <div className="rounded-xl border border-border/30 bg-card p-2.5 space-y-1.5">
      <div className="flex items-center gap-2">
        <Activity className="w-3.5 h-3.5 text-purple-400" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/50">Business Pulse</span>
      </div>
      <div className="space-y-1">
        {insights.map((insight, i) => (
          <div key={i} className="flex items-center justify-between gap-2 group">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <insight.icon className={`w-3 h-3 shrink-0 ${insight.color}`} />
              <span className="text-[11px] text-muted-foreground truncate">{insight.text}</span>
            </div>
            {insight.action && insight.actionLabel && (
              <button
                onClick={insight.action}
                className="text-[10px] font-medium text-purple-400 hover:underline shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
              >
                {insight.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CalendarInsightStrip({ campaigns, socialPosts }: { campaigns: EmailCampaign[]; socialPosts: SocialPost[] }) {
  const insights = useMemo(() => {
    const items: { text: string; color?: string }[] = [];
    const now = new Date();
    const thisWeekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const scheduledThisWeek = [
      ...campaigns.filter((c) => c.status === "SCHEDULED" && c.scheduledAt && new Date(c.scheduledAt) <= thisWeekEnd),
      ...socialPosts.filter((p) => p.status === "SCHEDULED" && p.scheduledFor && new Date(p.scheduledFor) <= thisWeekEnd),
    ];

    if (scheduledThisWeek.length === 0) {
      items.push({ text: "No content scheduled this week — consider adding posts or campaigns", color: "text-amber-400" });
    } else {
      items.push({ text: `${scheduledThisWeek.length} item${scheduledThisWeek.length > 1 ? "s" : ""} scheduled this week` });
    }

    const draftCount = campaigns.filter((c) => c.status === "DRAFT").length + socialPosts.filter((p) => p.status === "DRAFT").length;
    if (draftCount > 0) {
      items.push({ text: `${draftCount} draft${draftCount > 1 ? "s" : ""} awaiting scheduling` });
    }

    const sentCount = campaigns.filter((c) => c.status === "SENT").length + socialPosts.filter((p) => p.status === "POSTED").length;
    if (sentCount > 0) {
      items.push({ text: `${sentCount} sent/posted` });
    }

    return items;
  }, [campaigns, socialPosts]);

  if (insights.length === 0) return null;

  return (
    <div className="flex items-center gap-3 flex-wrap text-[10px] px-1">
      <CalendarDays className="w-3 h-3 text-[hsl(var(--kf-accent2))]" />
      {insights.map((item, i) => (
        <span key={i} className={`font-medium ${item.color || "text-muted-foreground"}`}>{i > 0 && <span className="text-muted-foreground/30 mr-3">|</span>}{item.text}</span>
      ))}
    </div>
  );
}
