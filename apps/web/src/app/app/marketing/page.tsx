"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Megaphone, Mail, PenSquare, Search, X, Clock, Sparkles, AlertTriangle, Layers } from "lucide-react";
import { toast } from "sonner";
import { WorkspaceShell } from "@/components/ui/workspace-shell";
import { useReturnNavigation } from "@/lib/use-return-navigation";
import { ProgressivePrompts } from "../profile/components/progressive-prompts";
import { useKeyboardShortcuts, type ShortcutGroup } from "@/hooks/use-keyboard-shortcuts";
import { useSearchParams, useRouter } from "next/navigation";
import { useModuleEvent } from "@/hooks/use-module-events";
import { useMarketingAiHub } from "./hooks/use-marketing-ai-hub";
import { useMarketing } from "./hooks/use-marketing";
import { ResumePrompt } from "@/components/ui/resume-task-system";
import { registerInterruptedTask, markTaskCompleted } from "@/lib/resume-task-registry";
import { MarketingSkeleton } from "./components/marketing-skeleton";
import { NotesTrigger } from "@/components/keyflow/notes-trigger";
import { PageNotesMount } from "@/components/keyflow/page-notes-mount";
import { AiBadge } from "@/components/ui/ai-badge";
import { CampaignsPanel } from "./components/campaigns-panel";
import { LeadFormsPanel } from "./components/lead-forms-panel";
import { CampaignActionQueue } from "./components/campaign-action-queue";
import { FormOptimizationQueue } from "./components/form-optimization-queue";
import { SocialTabContent } from "./components/social-tab-content";
import { featureFlags } from "@/lib/feature-flags";
import { MasterCalendar } from "../calendar/master-calendar";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { AudienceHealthSection } from "./components/campaign-intelligence-cards";
import { AudienceSegmentsPanel } from "./components/audience-segments-panel";
import { AudienceHealthDashboard } from "./components/audience-health-dashboard";
import { UnifiedComposer } from "./components/unified/unified-composer";
import { ContentStudioTab } from "./components/content-studio-tab";
import { OutboundHistory } from "./components/outbound-history";
import { useChannelHealth } from "@/hooks/use-channel-health";
import { GraphInsightsPanel } from "@/components/ai/graph-insights-panel";
import { AutomationCoverageIndicator } from "@/components/ai/automation-coverage-indicator";
import { useGraphIntelligence } from "@/hooks/use-graph-intelligence";
import { listOutboundContent } from "@/lib/client";
import type { EmailCampaign, LeadForm, OutboundContent } from "@/lib/client";
import { LEGACY_TAB_MAP, TAB_KEYS, TABS, ContentKpiStrip, ContentIntelligenceStrip, BusinessPulseStrip, ChannelHealthSummaryStrip, CREATE_SUBMODES, CalendarInsightStrip, type ContentTab, type CreateSubmode } from "./components/marketing-page-strips";

export default function ContentPage() {
  const { getReturnLabel, navigateBack, getOriginWorkspace } = useReturnNavigation({ skipScrollListener: true });
  const searchParams = useSearchParams();
  const marketingRouter = useRouter();
  const mk = useMarketing();
  const marketingAi = useMarketingAiHub();
  const channelHealth = useChannelHealth(mk.businessId || "");
  const intelligence = useGraphIntelligence({ businessId: mk.businessId, module: "marketing" });

  const tabParam = searchParams.get("tab");
  const contactIdParam = searchParams.get("contactId");
  const composeParam = searchParams.get("compose");
  const contentTypeParam = searchParams.get("contentType");

  const [activeTab, setActiveTab] = useState<ContentTab>(() => {
    if (composeParam === "true") return "create";
    if (!tabParam) return "create";
    if (["social", "campaigns", "posts", "scheduled"].includes(tabParam)) return "create";
    if (["studio", "connections", "channels"].includes(tabParam)) return "studio";
    const mapped = LEGACY_TAB_MAP[tabParam] || tabParam;
    return TAB_KEYS.includes(mapped as ContentTab) ? (mapped as ContentTab) : "create";
  });
  const [createSubmode, setCreateSubmode] = useState<CreateSubmode>(() => {
    if (composeParam === "true") return "compose";
    if (tabParam === "social") return "compose";
    if (tabParam === "campaigns") return "campaigns";
    if (tabParam === "posts") return "posts";
    if (tabParam === "scheduled") return "scheduled";
    return "compose";
  });
  const [composeType, setComposeType] = useState<"email" | "social" | "multi">(() => {
    if (composeParam === "true") {
      if (contentTypeParam === "email") return "email";
      if (contentTypeParam === "multi") return "multi";
      return "social";
    }
    return tabParam === "social" ? "social" : "email";
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [outboundContent, setOutboundContent] = useState<OutboundContent[]>([]);
  const [editingContentId, setEditingContentId] = useState<string | undefined>();
  const composeTaskIdRef = useRef<string | null>(null);
  const composeSessionIdRef = useRef<string | null>(null);
  const [prefillContactId] = useState<string | undefined>(() => contactIdParam ?? undefined);
  const [now] = useState(() => Date.now());

  const composeQueryKey = `${composeParam ?? ""}|${contentTypeParam ?? ""}`;
  const [prevComposeQueryKey, setPrevComposeQueryKey] = useState(composeQueryKey);
  if (composeQueryKey !== prevComposeQueryKey) {
    setPrevComposeQueryKey(composeQueryKey);
    if (composeParam === "true") {
      setActiveTab("create");
      setCreateSubmode("compose");
      if (contentTypeParam === "email") setComposeType("email");
      else if (contentTypeParam === "multi") setComposeType("multi");
      else setComposeType("social");
    }
  }

  const handleMarketingAiAction = useCallback((actionKey: string) => {
    if (actionKey.startsWith("switch_tab:")) {
      const tab = actionKey.replace("switch_tab:", "");
      if (["create", "calendar", "audience", "studio"].includes(tab)) setActiveTab(tab as ContentTab);
    } else if (actionKey === "filter_status:DRAFT") {
      setActiveTab("create");
      setCreateSubmode("campaigns");
    } else if (actionKey.startsWith("filter_status:")) {
      setActiveTab("create");
      setCreateSubmode("campaigns");
    }
  }, []);

  useEffect(() => {
    if (activeTab === "create" && createSubmode === "compose") {
      if (!composeSessionIdRef.current) {
        composeSessionIdRef.current = `marketing-compose-${composeType}-${Date.now()}`;
      }
      const sessionId = composeSessionIdRef.current;
      const typeLabel = composeType === "email" ? "Email draft" : "Social post";
      const taskId = registerInterruptedTask({
        id: sessionId,
        module: "marketing",
        label: typeLabel,
        description: `Resume composing ${composeType === "email" ? "email" : "social post"}`,
        route: `/app/marketing?tab=${composeType === "email" ? "create" : "social"}`,
        draftId: null,
        originRoute: "/app/marketing",
        originLabel: "Content",
        taskIntent: `compose-${composeType}`,
        formData: { composeType },
      });
      composeTaskIdRef.current = taskId;
    }
  }, [activeTab, createSubmode, composeType]);

  useEffect(() => {
    if (contactIdParam) {
      window.history.replaceState({}, "", "/app/marketing");
    }
  }, [contactIdParam]);

  useEffect(() => {
    if (mk.businessId) {
      marketingAi.updateMarketingContext({
        businessId: mk.businessId,
        activeView: activeTab,
        itemCount: activeTab === "create" ? mk.campaigns.length + mk.socialPosts.length : activeTab === "audience" ? mk.forms.length : mk.campaigns.length,
        campaigns: mk.campaigns,
        forms: mk.forms,
        socialPosts: mk.socialPosts,
        crossModuleSignals: mk.crossModuleSignals,
        businessPulse: mk.businessPulse,
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally excludes 'marketingAi' object as a whole; including it would re-create this hook on every AI hub state change. Only the specific method invoked is referenced.
  }, [mk.businessId, activeTab, mk.dataVersion, mk.campaigns, mk.forms, mk.socialPosts, mk.crossModuleSignals, mk.businessPulse, marketingAi.updateMarketingContext]);

  useEffect(() => {
    if (!mk.businessId) return;
    void (async () => {
      const res = await listOutboundContent(mk.businessId ?? undefined);
      if (res.data) setOutboundContent(res.data);
    })();
  }, [mk.businessId, mk.dataVersion]);

  const handleTabChange = useCallback((key: string) => {
    const resolved = LEGACY_TAB_MAP[key] || key;
    setActiveTab(resolved as ContentTab);
    const url = new URL(window.location.href);
    if (resolved === "create") url.searchParams.delete("tab");
    else url.searchParams.set("tab", resolved);
    window.history.replaceState({}, "", url.toString());
  }, []);

  useModuleEvent("marketing:create_campaign_for_segment", useCallback(() => {
    handleTabChange("create");
    setCreateSubmode("compose");
    setComposeType("email");
    document.querySelector<HTMLButtonElement>("[data-marketing-new-campaign]")?.click();
  }, [handleTabChange]));

  const handleNewItem = useCallback(() => {
    if (activeTab === "create") {
      if (createSubmode === "compose") {
        setEditingContentId(undefined);
        setCreateSubmode("compose");
      } else if (createSubmode === "campaigns") {
        document.querySelector<HTMLButtonElement>("[data-marketing-new-campaign]")?.click();
      } else if (createSubmode === "posts") {
        document.querySelector<HTMLButtonElement>("[data-social-new-post]")?.click();
      }
    } else if (activeTab === "audience") {
      document.querySelector<HTMLButtonElement>("[data-marketing-new-form]")?.click();
    }
  }, [activeTab, createSubmode]);

  const handleEditCampaign = useCallback((campaign: EmailCampaign) => {
    document.querySelector<HTMLButtonElement>(`[data-campaign-edit="${campaign.id}"]`)?.click();
  }, []);

  const handleSendCampaign = useCallback((id: string) => {
    document.querySelector<HTMLButtonElement>(`[data-campaign-send="${id}"]`)?.click();
  }, []);

  const handleCampaignSentWithCompletion = useCallback((campaign: Parameters<typeof mk.handleCampaignSent>[0]) => {
    if (composeTaskIdRef.current) {
      markTaskCompleted(composeTaskIdRef.current);
      composeTaskIdRef.current = null;
    }
    composeSessionIdRef.current = null;
    mk.handleCampaignSent(campaign);
  }, [mk]);

  const handleEditForm = useCallback((form: LeadForm) => {
    document.querySelector<HTMLButtonElement>(`[data-form-edit="${form.id}"]`)?.click();
  }, []);

  const handleAiAction = useCallback(async (toolId: string) => {
    const toolName = toolId.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    toast.info(`Running ${toolName}...`);
    try {
      await marketingAi.executeTool(toolId);
      toast.success(`${toolName} complete`);
    } catch (__nfErr) { console.warn(`[page] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      toast.error(`${toolName} failed. Try again.`);
    }
  }, [marketingAi]);

  const scheduledItems = useMemo(() => {
    const items: { id: string; type: "campaign" | "post" | "outbound"; title: string; scheduledFor: string; status: string; contentType?: string }[] = [];
    mk.campaigns
      .filter((c) => c.status === "SCHEDULED" && c.scheduledAt)
      .forEach((c) => items.push({ id: c.id, type: "campaign", title: c.name || "Untitled Campaign", scheduledFor: c.scheduledAt!, status: c.status }));
    mk.socialPosts
      .filter((p) => p.status === "SCHEDULED" && p.scheduledFor)
      .forEach((p) => items.push({ id: p.id, type: "post", title: (p.content ?? "").slice(0, 50) || "Untitled Post", scheduledFor: p.scheduledFor!, status: p.status }));
    outboundContent
      .filter((c) => (c.status === "SCHEDULED" || c.status === "Scheduled") && c.scheduledAt)
      .forEach((c) => items.push({ id: c.id, type: "outbound", title: c.subject || c.body?.slice(0, 50) || "Outbound Content", scheduledFor: c.scheduledAt!, status: c.status, contentType: c.contentType }));
    items.sort((a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime());
    return items;
  }, [mk.campaigns, mk.socialPosts, outboundContent]);

  const schedulingInsights = useMemo(() => {
    const warnings: { text: string; type: "conflict" | "gap" | "cadence" }[] = [];

    const dateCounts: Record<string, number> = {};
    scheduledItems.forEach((item) => {
      const day = new Date(item.scheduledFor).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
      dateCounts[day] = (dateCounts[day] || 0) + 1;
    });
    Object.entries(dateCounts).forEach(([day, count]) => {
      if (count >= 3) warnings.push({ text: `${count} items on ${day} — consider spreading content`, type: "conflict" });
    });

    if (scheduledItems.length > 0) {
      const dates = scheduledItems.map((i) => new Date(i.scheduledFor).getTime()).sort((a, b) => a - b);
      for (let i = 1; i < dates.length; i++) {
        const gap = (dates[i] - dates[i - 1]) / (1000 * 60 * 60 * 24);
        if (gap > 5) {
          const gapStart = new Date(dates[i - 1]).toLocaleDateString("en-TT", { month: "short", day: "numeric" });
          const gapEnd = new Date(dates[i]).toLocaleDateString("en-TT", { month: "short", day: "numeric" });
          warnings.push({ text: `${Math.round(gap)}-day gap between ${gapStart} and ${gapEnd}`, type: "gap" });
        }
      }
    }

    const thisWeekEnd = now + 7 * 24 * 60 * 60 * 1000;
    const thisWeekCount = scheduledItems.filter((i) => {
      const t = new Date(i.scheduledFor).getTime();
      return t >= now && t <= thisWeekEnd;
    }).length;
    if (thisWeekCount < 2 && scheduledItems.length > 0) {
      warnings.push({ text: `Only ${thisWeekCount} item${thisWeekCount === 1 ? "" : "s"} this week — consider increasing cadence`, type: "cadence" });
    }

    return warnings;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduledItems, mk.dataVersion, now]);

  const shortcuts = useMemo<ShortcutGroup[]>(() => [
    {
      groupName: "Content",
      shortcuts: [
        { key: "1", description: "Create & Schedule", action: () => handleTabChange("create") },
        { key: "2", description: "Calendar", action: () => handleTabChange("calendar") },
        { key: "3", description: "Audiences & Forms", action: () => handleTabChange("audience") },
        { key: "4", description: "Studio", action: () => handleTabChange("studio") },
        { key: "n", description: "New item", action: handleNewItem },
        { key: "r", description: "Refresh", action: () => { void mk.loadData(); } },
        { key: "/", description: "Search", action: () => setShowSearch(true) },
        { key: "Escape", description: "Close panels", action: () => {
          if (showSearch) { setShowSearch(false); setSearchQuery(""); }
        } },
      ],
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally narrowed deps to mk.loadData; including the full `mk` bag would re-create shortcuts on every marketing data refresh and re-bind keyboard handlers.
  ], [handleTabChange, handleNewItem, mk.loadData, showSearch]);

  useKeyboardShortcuts(shortcuts, !mk.loading);

  if (mk.loading) {
    return (
      <WorkspaceShell
        icon={Megaphone}
        title="Content"
        subtitle="Create, schedule, target, and grow"
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        tabLayoutId="content-tab-pill"
        ai={{ hook: marketingAi.aiHook, moduleName: "Content", onAction: handleMarketingAiAction }}
      >
        <MarketingSkeleton activeTab="social" />
      </WorkspaceShell>
    );
  }

  const actionLabel = activeTab === "create"
    ? (createSubmode === "compose"
        ? (composeType === "email" ? "New Campaign" : "New Post")
        : createSubmode === "campaigns" ? "New Campaign"
        : createSubmode === "posts" ? "New Post"
        : undefined)
    : activeTab === "audience" ? "New Form" : undefined;

  const originWorkspace = getOriginWorkspace();
  const showCrossModuleBanner = !!prefillContactId && !!originWorkspace && originWorkspace !== "Content";

  return (
    <WorkspaceShell
      icon={Megaphone}
      title="Content"
      subtitle="Create, schedule, target, and grow"
      tabs={TABS}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      tabLayoutId="content-tab-pill"
      ai={{ hook: marketingAi.aiHook, moduleName: "Content", onAction: handleMarketingAiAction }}
      actionLabel={actionLabel}
      onAction={actionLabel ? handleNewItem : undefined}
      enableSwipe
      enableSlideAnimation
      metricStrip={<ContentKpiStrip stats={mk.stats} outboundContent={outboundContent} campaigns={mk.campaigns} />}
      banners={
        <>
          <ResumePrompt module="marketing" />
          {showCrossModuleBanner && (
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-border/60 bg-card/60 backdrop-blur-sm">
              <button
                onClick={() => navigateBack()}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0 group"
                title={getReturnLabel()}
              >
                <span className="group-hover:-translate-x-0.5 transition-transform inline-flex items-center">&#8592;</span>
                <span className="max-w-[180px] truncate hidden sm:inline ml-1">{getReturnLabel()}</span>
              </button>
              <div className="w-px h-4 bg-border/60 shrink-0" />
              <span className="text-sm font-medium text-foreground truncate">
                Creating campaign for contact from {originWorkspace}
              </span>
            </div>
          )}
        </>
      }
      headerRight={
        <div className="flex items-center gap-1.5">
          <Link
            href="/app/marketing/studio"
            className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 px-2.5 py-1.5 text-xs font-medium text-orange-400 hover:bg-orange-500/20 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Viral Studio</span>
          </Link>
          <NotesTrigger pageKey="marketing" variant="header" />
          {showSearch ? (
            <div className="flex items-center gap-1 bg-muted/30 border border-border/30 rounded-md px-2 py-1">
              <Search className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search content..."
                className="bg-transparent text-xs w-36 focus:outline-none placeholder:text-muted-foreground/50"
              />
              <button onClick={() => { setShowSearch(false); setSearchQuery(""); }} className="p-0.5 hover:text-foreground text-muted-foreground">
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button onClick={() => setShowSearch(true)} className="p-2 rounded-lg hover:bg-muted/50 transition-colors" aria-label="Search content">
              <Search className="w-4 h-4 text-muted-foreground" />
            </button>
          )}
        </div>
      }
    >
            <div className="flex items-center justify-between gap-2 mb-2">
              {intelligence.moduleCoverage && (
                <AutomationCoverageIndicator
                  coveragePct={intelligence.moduleCoverage.coveragePct}
                  automatedCount={intelligence.moduleCoverage.automatedCount}
                  totalProcesses={intelligence.moduleCoverage.totalProcesses}
                />
              )}
            </div>

            <GraphInsightsPanel
              recommendations={intelligence.recommendations}
              loading={intelligence.loading}
              onDismiss={intelligence.dismiss}
              onNavigate={(route) => marketingRouter.push(route)}
              className="mb-4"
            />

            {activeTab === "create" && (
              <div className="space-y-4">
                <ContentIntelligenceStrip
                  campaigns={mk.campaigns}
                  socialPosts={mk.socialPosts}
                  onCreateCampaign={() => { setCreateSubmode("compose"); setComposeType("email"); setTimeout(() => document.querySelector<HTMLButtonElement>("[data-marketing-new-campaign]")?.click(), 100); }}
                  onCreatePost={() => { setCreateSubmode("compose"); setComposeType("social"); setTimeout(() => document.querySelector<HTMLButtonElement>("[data-social-new-post]")?.click(), 100); }}
                  onScheduleDraft={() => setCreateSubmode("scheduled")}
                />
                <BusinessPulseStrip
                  pulse={mk.businessPulse}
                  crossModuleSignals={mk.crossModuleSignals}
                  onCreateCampaign={() => { setCreateSubmode("compose"); setComposeType("email"); setTimeout(() => document.querySelector<HTMLButtonElement>("[data-marketing-new-campaign]")?.click(), 100); }}
                  onCreatePost={() => { setCreateSubmode("compose"); setComposeType("social"); setTimeout(() => document.querySelector<HTMLButtonElement>("[data-social-new-post]")?.click(), 100); }}
                />

                <ChannelHealthSummaryStrip healthData={channelHealth} onOpenStudio={() => handleTabChange("studio")} />

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-muted/20 border border-border/30" data-walkthrough="marketing-create">
                    {CREATE_SUBMODES.map((mode) => (
                      <button
                        key={mode.key}
                        onClick={() => setCreateSubmode(mode.key)}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-all ${
                          createSubmode === mode.key
                            ? "bg-[hsl(var(--kf-accent1))]/15 text-[hsl(var(--kf-accent1))] shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <mode.icon className="w-3 h-3" /> {mode.label}
                      </button>
                    ))}
                  </div>
                  <AiBadge label="AI Content" explanation="AI can generate email subject lines, body copy, and social posts based on your business context and audience." />
                </div>

                {createSubmode === "compose" && mk.businessId && (
                  <div className="space-y-4">
                    <UnifiedComposer
                      businessId={mk.businessId}
                      editContentId={editingContentId}
                      initialContentType={composeType === "email" ? "email" : composeType === "multi" ? "multi" : "social"}
                      onContentCreated={() => { setEditingContentId(undefined); void mk.loadData(); }}
                      onClose={() => { setEditingContentId(undefined); setCreateSubmode("posts"); void mk.loadData(); }}
                      healthData={channelHealth}
                    />
                  </div>
                )}

                {createSubmode === "campaigns" && (
                  <div className="space-y-4">
                    <CampaignActionQueue campaigns={mk.campaigns} onEdit={handleEditCampaign} onSend={handleSendCampaign} onAiWrite={() => handleAiAction("campaign-content-generator")} />
                    {mk.campaigns.length > 0 && (
                      <div className="flex items-center gap-3 flex-wrap text-[10px] px-1">
                        {(() => {
                          const draft = mk.campaigns.filter((c) => c.status === "DRAFT").length;
                          const scheduled = mk.campaigns.filter((c) => c.status === "SCHEDULED").length;
                          const sent = mk.campaigns.filter((c) => c.status === "SENT").length;
                          const totalRecipients = mk.campaigns.filter((c) => c.status === "SENT").reduce((s, c) => s + (c.totalRecipients ?? 0), 0);
                          return (
                            <>
                              <span className="text-muted-foreground font-medium">{draft} Draft</span>
                              <span className="text-blue-400 font-medium">{scheduled} Scheduled</span>
                              <span className="text-emerald-400 font-medium">{sent} Sent</span>
                              {totalRecipients > 0 && (
                                <>
                                  <span className="text-muted-foreground/30">|</span>
                                  <span className="text-amber-400 font-medium">{totalRecipients.toLocaleString()} total recipients</span>
                                </>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                    <CampaignsPanel businessId={mk.businessId} campaigns={mk.campaigns} setCampaigns={mk.setCampaigns} availableTags={mk.availableTags} onCampaignCreated={mk.handleCampaignCreated} onCampaignSent={handleCampaignSentWithCompletion} onViewContact={mk.handleViewContact} onAiWrite={() => handleAiAction("campaign-content-generator")} />
                  </div>
                )}

                {createSubmode === "posts" && (
                  <div className="space-y-4">
                    {mk.socialPosts.length > 0 && (
                      <div className="flex items-center gap-3 flex-wrap text-[10px] px-1">
                        {(() => {
                          const draft = mk.socialPosts.filter((p) => p.status === "DRAFT").length;
                          const scheduled = mk.socialPosts.filter((p) => p.status === "SCHEDULED").length;
                          const posted = mk.socialPosts.filter((p) => p.status === "POSTED").length;
                          const failed = mk.socialPosts.filter((p) => p.status === "FAILED").length;
                          return (
                            <>
                              <span className="text-muted-foreground font-medium">{draft} Draft</span>
                              <span className="text-blue-400 font-medium">{scheduled} Scheduled</span>
                              <span className="text-emerald-400 font-medium">{posted} Posted</span>
                              {failed > 0 && <span className="text-red-400 font-medium">{failed} Failed</span>}
                            </>
                          );
                        })()}
                      </div>
                    )}
                    {featureFlags.contentScheduler ? (
                      <SocialTabContent businessId={mk.businessId} onPostsLoaded={mk.handleSocialPostsLoaded} />
                    ) : (
                      <div className="rounded-xl border border-dashed border-border/60 bg-muted/20 p-6 text-center text-sm text-muted-foreground">
                        The standalone content scheduler is paused. Use the campaign tools above to send outbound updates in the meantime.
                      </div>
                    )}
                  </div>
                )}

                {createSubmode === "scheduled" && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 flex-wrap text-[10px] px-1">
                      <span className="text-blue-400 font-medium">{scheduledItems.length} upcoming</span>
                      {(() => {
                        const draftCampaigns = mk.campaigns.filter((c) => c.status === "DRAFT" && c.name?.trim() && c.subject?.trim() && c.body?.trim()).length;
                        const draftPosts = mk.socialPosts.filter((p) => p.status === "DRAFT").length;
                        const total = draftCampaigns + draftPosts;
                        return total > 0 ? (
                          <>
                            <span className="text-muted-foreground/30">|</span>
                            <span className="text-amber-400 font-medium">{total} draft{total > 1 ? "s" : ""} ready to schedule</span>
                          </>
                        ) : null;
                      })()}
                    </div>
                    {schedulingInsights.length > 0 && (
                      <div className="rounded-xl border border-border/30 bg-card p-2.5 space-y-1">
                        {schedulingInsights.map((insight, i) => (
                          <div key={i} className="flex items-center gap-2 text-[11px]">
                            <AlertTriangle className={`w-3 h-3 shrink-0 ${insight.type === "conflict" ? "text-red-400" : insight.type === "gap" ? "text-amber-400" : "text-blue-400"}`} />
                            <span className="text-muted-foreground">{insight.text}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {scheduledItems.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-16 text-center">
                        <div className="w-14 h-14 rounded-xl bg-muted/10 border border-border/50 flex items-center justify-center mb-4">
                          <Clock className="w-7 h-7 text-muted-foreground/50" />
                        </div>
                        <h3 className="text-lg font-semibold mb-1">No Scheduled Content</h3>
                        <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-4">
                          Schedule campaigns and social posts to maintain a consistent content cadence and keep your audience engaged.
                        </p>
                        <div className="flex gap-2">
                          <button
                            onClick={() => { setCreateSubmode("compose"); setComposeType("email"); }}
                            className="px-3 py-2 text-xs font-medium rounded-lg bg-[hsl(var(--kf-accent1))]/15 text-[hsl(var(--kf-accent1))] hover:bg-[hsl(var(--kf-accent1))]/25 transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5 inline mr-1.5" />Create Campaign
                          </button>
                          <button
                            onClick={() => { setCreateSubmode("compose"); setComposeType("social"); }}
                            className="px-3 py-2 text-xs font-medium rounded-lg bg-[hsl(var(--kf-accent2))]/15 text-[hsl(var(--kf-accent2))] hover:bg-[hsl(var(--kf-accent2))]/25 transition-colors"
                          >
                            <PenSquare className="w-3.5 h-3.5 inline mr-1.5" />Create Post
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {scheduledItems.map((item) => {
                          const scheduledDate = new Date(item.scheduledFor);
                          const isClose = scheduledDate.getTime() - now < 24 * 60 * 60 * 1000;
                          const hour = scheduledDate.getHours();
                          const dayOfWeek = scheduledDate.getDay();
                          const bestTimeHint = (() => {
                            if (item.type === "post" || item.type === "outbound") {
                              if (hour < 8 || hour > 20) return "Consider 9am-12pm for higher engagement";
                              if (dayOfWeek === 0 || dayOfWeek === 6) return "Weekday posts typically get 20% more reach";
                              if (hour >= 12 && hour <= 14) return "Lunch hours — good engagement window";
                              return null;
                            }
                            if (item.type === "campaign") {
                              if (hour < 7 || hour > 18) return "Emails sent 9-11am have higher open rates";
                              if (dayOfWeek === 1) return "Tuesdays have peak email open rates";
                              if (dayOfWeek === 5) return "Friday sends may see lower engagement";
                              return null;
                            }
                            return null;
                          })();
                          const iconMap = { campaign: { bg: "bg-blue-500/10", icon: <Mail className="w-3.5 h-3.5 text-blue-400" /> }, post: { bg: "bg-[hsl(var(--kf-accent2))]/10", icon: <PenSquare className="w-3.5 h-3.5 text-[hsl(var(--kf-accent2))]" /> }, outbound: { bg: "bg-[hsl(var(--kf-accent1))]/10", icon: <Layers className="w-3.5 h-3.5 text-[hsl(var(--kf-accent1))]" /> } };
                          const itemStyle = iconMap[item.type] || iconMap.post;
                          return (
                            <div key={item.id} className="rounded-xl border border-border/30 bg-card p-3 hover:bg-muted/10 transition-colors group">
                              <div className="flex items-center gap-3">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${itemStyle.bg}`}>
                                  {itemStyle.icon}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium truncate">{item.title}</p>
                                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                                    <span className="capitalize">{item.type}</span>
                                    <span className="text-muted-foreground/30">·</span>
                                    <span>{scheduledDate.toLocaleDateString("en-TT", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                                  </div>
                                </div>
                                {isClose && (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
                                    Soon
                                  </span>
                                )}
                                {item.type === "outbound" && (
                                  <button
                                    onClick={() => { setEditingContentId(item.id); setCreateSubmode("compose"); }}
                                    className="text-[10px] text-[hsl(var(--kf-accent1))] opacity-0 group-hover:opacity-100 transition-opacity hover:underline"
                                  >
                                    Edit
                                  </button>
                                )}
                              </div>
                              {bestTimeHint && (
                                <div className="flex items-center gap-1.5 mt-2 ml-11 text-[10px] text-purple-400/80">
                                  <Sparkles className="w-3 h-3 shrink-0" />
                                  <span>{bestTimeHint}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {createSubmode === "history" && mk.businessId && (
                  <OutboundHistory businessId={mk.businessId} refreshTrigger={mk.dataVersion} />
                )}
              </div>
            )}
            {activeTab === "calendar" && (
              <div className="space-y-4">
                <CalendarInsightStrip campaigns={mk.campaigns} socialPosts={mk.socialPosts} />
                <div className="flex items-center justify-end">
                  <Link
                    href="/app/calendar?modules=MARKETING"
                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Open in Master Calendar
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
                {mk.businessId && (
                  <MasterCalendar
                    businessId={mk.businessId}
                    scopeModule={["MARKETING"]}
                    scopeTypes={["CONTENT_POST", "EMAIL_CAMPAIGN"]}
                    compact
                    hideRail
                  />
                )}
              </div>
            )}
            {activeTab === "audience" && (
              <div className="space-y-6">
                <AudienceHealthDashboard
                  businessId={mk.businessId}
                  onCreateCampaign={() => { handleTabChange("create"); setCreateSubmode("compose"); setComposeType("email"); }}
                />
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <AudienceHealthSection businessId={mk.businessId} />
                  <AudienceSegmentsPanel
                    businessId={mk.businessId}
                    onCreateCampaign={() => { handleTabChange("create"); setCreateSubmode("compose"); setComposeType("email"); }}
                    onCreatePost={() => { handleTabChange("create"); setCreateSubmode("compose"); setComposeType("social"); }}
                  />
                </div>
                <div className="space-y-4" data-walkthrough="marketing-forms">
                  <FormOptimizationQueue forms={mk.forms} onAiOptimize={() => handleAiAction("lead-form-optimizer")} onEdit={handleEditForm} onToggle={mk.handleToggleForm} />
                  <LeadFormsPanel businessId={mk.businessId} forms={mk.forms} setForms={mk.setForms} onViewContact={mk.handleViewContact} onAiOptimize={() => handleAiAction("lead-form-optimizer")} />
                </div>
              </div>
            )}
            {activeTab === "studio" && (
              <ContentStudioTab businessId={mk.businessId || ""} sharedHealth={channelHealth} />
            )}
      <ProgressivePrompts moduleFilter={["marketingStrategy", "growth"]} />

      <PageNotesMount pageKey="marketing" />
    </WorkspaceShell>
  );
}
