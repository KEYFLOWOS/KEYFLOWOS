"use client";

import { useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, PanelLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import { useKeyChat } from "./key-chat-store";
import { useKeyChatActions } from "./use-key-chat-actions";
import { KeyChatMessages } from "./key-chat-messages";
import { KeyChatInput } from "./key-chat-input";
import { KeyChatHistory } from "./key-chat-history";
import { KeyChatVoiceBar } from "./key-chat-voice-bar";

interface KeyChatPanelProps {
  className?: string;
}

export function KeyChatPanel({ className }: KeyChatPanelProps) {
  const { open, setOpen, showHistory, setShowHistory } = useKeyChat();
  const { sendMessage, deepThink, stop, confirmAction } = useKeyChatActions();
  const panelRef = useRef<HTMLDivElement>(null);

  useOverlayLayer(open, panelRef, () => setOpen(false));

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 z-[var(--kf-z-key-panel)] bg-black/30 backdrop-blur-sm"
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-label="KEY Assistant"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className={cn(
              "fixed inset-y-0 right-0 z-[var(--kf-z-key-panel)] flex h-dvh w-full flex-col bg-background dark:bg-[#06070a]/96 dark:border-l dark:border-white/[0.09] backdrop-blur-2xl shadow-2xl pt-safe pb-safe",
              "sm:w-[520px] md:w-[600px] lg:w-[720px]",
              className,
            )}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-400/55 to-teal-400/45"
            />
            <div className="flex h-full flex-col">
              <header className="flex items-center justify-between border-b border-border/60 dark:border-white/[0.07] px-3 py-2.5 sm:px-4 sm:py-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowHistory((s) => !s)}
                    aria-expanded={showHistory}
                    className={cn(
                      "flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      showHistory
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                    aria-label="Toggle history"
                  >
                    <PanelLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <KeyHologramEntity size={28} state="idle" mood="amber" interactive={false} className="shrink-0" />
                  <div>
                    <h2 className="text-sm font-semibold tracking-wide">KEY</h2>
                    <p className="text-xs text-muted-foreground">Your AI business assistant</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Close chat"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </header>

              <div className="relative flex min-h-0 flex-1">
                {showHistory && (
                  <>
                    <div
                      className="absolute inset-0 z-10 bg-black/30 sm:hidden"
                      onClick={() => setShowHistory(false)}
                      aria-hidden="true"
                    />
                    <div className="absolute inset-y-0 left-0 z-20 w-64 shrink-0 border-r border-border/50 bg-background shadow-xl sm:static sm:z-auto sm:w-56 sm:shadow-none">
                      <KeyChatHistory />
                    </div>
                  </>
                )}
                <div className="flex min-w-0 flex-1 flex-col">
                  <KeyChatMessages onConfirmAction={confirmAction} />
                  <KeyChatVoiceBar />
                  <KeyChatInput onSend={sendMessage} onStop={stop} onDeepThink={deepThink} />
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
