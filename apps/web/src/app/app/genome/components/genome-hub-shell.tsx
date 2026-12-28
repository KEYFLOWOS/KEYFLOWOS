"use client";

import { useState, useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Dna, Grid3X3, Zap, Brain, MessageSquare, ChevronLeft } from "lucide-react";
import { useGenome } from "@/contexts/genome-context";
import { TabNav } from "@/components/ui/tab-nav";
import { Button } from "@/components/ui/button";
import { GenomeOrb } from "@/components/genome/genome-orb";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import { GenomeQuickLauncher } from "./genome-quick-launcher";
import { GenomeHero } from "./genome-hero";
import { DnaConstellation } from "./dna-constellation";
import { GenomeActionFeed } from "./genome-action-feed";
import { GenomeMemoryStrip } from "./genome-memory-strip";
import { GenomeChatFloat } from "./genome-chat-float";
import { LearnedProposalsCard } from "@/components/intelligence/learned-proposals-card";
import { useSwipeTabs } from "@/hooks/use-swipe-tabs";

const TABS = [
  { key: "overview", label: "Overview", icon: Dna },
  { key: "dna", label: "DNA", icon: Grid3X3 },
  { key: "actions", label: "Actions", icon: Zap },
  { key: "memory", label: "Memory", icon: Brain },
  { key: "chat", label: "Chat", icon: MessageSquare },
];

type GenomeTab = (typeof TABS)[number]["key"];

export function GenomeHubShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { genome, loading, error, refresh } = useGenome();

  const initialTab = useMemo(() => {
    const raw = searchParams.get("tab");
    return TABS.some((t) => t.key === raw) ? (raw as GenomeTab) : "overview";
  }, [searchParams]);

  const [activeTab, setActiveTab] = useState<GenomeTab>(initialTab);

  const handleTabChange = useCallback(
    (tab: GenomeTab) => {
      setActiveTab(tab);
      const url = tab === "overview" ? "/app/genome" : `/app/genome?tab=${tab}`;
      router.replace(url, { scroll: false });
    },
    [router],
  );

  const { swipeHandlers } = useSwipeTabs({
    tabs: TABS.map((t) => t.key),
    activeTab,
    onTabChange: handleTabChange,
  });

  if (loading || !genome) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        <div className="h-40 rounded-2xl bg-muted/50 animate-pulse" />
        <div className="h-64 rounded-2xl bg-muted/50 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 text-center">
        <p className="text-destructive">{error}</p>
        <Button onClick={refresh} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-4 md:pb-8 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            onClick={() => router.push("/app/command-center")}
            className="hidden sm:flex h-10 w-10 rounded-xl items-center justify-center border border-border/60 dark:border-white/[0.08] bg-muted/40 dark:bg-white/[0.03] hover:bg-muted dark:hover:bg-white/[0.07] transition-colors"
            aria-label="Back to Command Center"
          >
            <ChevronLeft className="w-5 h-5 text-muted-foreground" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.8)]" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                KEYFLOWOS · Business Genome
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] mt-0.5">Business Genome</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {genome.threePillarMinimumMet
                ? "Three-pillar minimum met — your genome is operational."
                : "Keep building your genome so KEY can operate at full capability."}
            </p>
          </div>
        </div>
        <GenomeQuickLauncher />
      </div>

      {/* Spatial 3D Option A KEY + Genome Integrity Stage */}
      <div className="relative overflow-hidden rounded-3xl border border-border/70 dark:border-white/[0.08] bg-card/85 dark:bg-[#07080b]/92 backdrop-blur-xl p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-400/55 to-teal-400/50"
        />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-4 relative flex items-center justify-center py-2">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-44 w-44 rounded-full bg-[radial-gradient(circle_at_38%_38%,rgba(249,115,22,0.24),transparent_60%),radial-gradient(circle_at_68%_56%,rgba(20,184,166,0.2),transparent_64%)] blur-2xl"
            />
            <KeyHologram3DLazy
              size={176}
              state="idle"
              mood="amber"
              preset="obsidian-void-keyhole"
              enableZoom={false}
            />
          </div>
          <div className="md:col-span-8 min-w-0">
            <GenomeOrb genome={genome} />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <TabNav tabs={TABS} activeTab={activeTab} onTabChange={handleTabChange} variant="pill" layoutId="genome-tab" />

      {/* Tab content with swipe support */}
      <div {...swipeHandlers} className="min-h-[300px]">
        <AnimatePresence mode="wait">
          {activeTab === "overview" && (
            <motion.div
              key="overview"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-5"
            >
              <GenomeHero genome={genome} onDnaClick={() => handleTabChange("dna")} />
              <LearnedProposalsCard />
              <GenomeActionFeed compact />
              <GenomeMemoryStrip compact />
            </motion.div>
          )}

          {activeTab === "dna" && (
            <motion.div
              key="dna"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <DnaConstellation genome={genome} />
            </motion.div>
          )}

          {activeTab === "actions" && (
            <motion.div
              key="actions"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-5"
            >
              <LearnedProposalsCard />
              <GenomeActionFeed />
            </motion.div>
          )}

          {activeTab === "memory" && (
            <motion.div
              key="memory"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-5"
            >
              <GenomeMemoryStrip />
            </motion.div>
          )}

          {activeTab === "chat" && (
            <motion.div
              key="chat"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <div className="kf-card p-0 overflow-hidden min-h-[500px]">
                <GenomeChatFloat inline />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
