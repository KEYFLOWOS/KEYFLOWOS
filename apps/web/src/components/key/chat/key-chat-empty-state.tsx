"use client";

import { useMemo } from "react";
import { Sparkles, ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { useKeyChat } from "./key-chat-store";
import { KeyChatModeTabs } from "./key-chat-mode-tabs";
import { KeyActionGrid } from "./key-action-grid";
import { KeyChatSuggestions } from "./key-chat-suggestions";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import type { KeyChatMode } from "./types";

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

interface KeyChatEmptyStateProps {
  onModeChange?: (mode: KeyChatMode) => void;
  onSuggestion: (prompt: string) => void;
}

export function KeyChatEmptyState({ onModeChange, onSuggestion }: KeyChatEmptyStateProps) {
  const { chatMode, setChatMode } = useKeyChat();

  const greeting = useMemo(() => getGreeting(), []);

  const handleModeChange = (mode: KeyChatMode) => {
    setChatMode(mode);
    onModeChange?.(mode);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="flex w-full max-w-xl flex-col items-center gap-5 text-center px-4"
    >
      {/* Suspended Borderless Option A × Sovereign Aurora 3D KEY */}
      <div className="relative flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-44 w-44 rounded-full bg-[radial-gradient(circle_at_38%_38%,rgba(249,115,22,0.26),transparent_60%),radial-gradient(circle_at_68%_56%,rgba(20,184,166,0.2),transparent_64%)] blur-2xl"
        />
        <KeyHologram3DLazy
          size={164}
          state="idle"
          mood="amber"
          preset="obsidian-void-keyhole"
          enableZoom={false}
        />
      </div>

      {/* Greeting */}
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-foreground">
          {greeting}, I&apos;m KEY.
        </h1>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          Pick a mode, try a quick action, or just tell me what you need.
        </p>
      </div>

      {/* Mode tabs */}
      <KeyChatModeTabs mode={chatMode ?? "general"} onChange={handleModeChange} />

      {/* Suggestions */}
      <KeyChatSuggestions onSelect={onSuggestion} />

      {/* Action grid */}
      <div className="w-full">
        <KeyActionGrid />
      </div>

      {/* Hint */}
      <motion.button
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
        onClick={() => onSuggestion("What can you do?")}
        className="group flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
      >
        <Sparkles className="h-3 w-3 text-orange-400" />
        <span>Ask what KEY can do</span>
        <ArrowRight className="h-3 w-3 opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0" />
      </motion.button>
    </motion.div>
  );
}
