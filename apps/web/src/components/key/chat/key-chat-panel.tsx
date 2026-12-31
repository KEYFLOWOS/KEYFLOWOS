"use client";

import { useRef } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Maximize2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import { useKeyChat } from "./key-chat-store";

const KeyVoidLyricsOSDrawer = dynamic(
  () => import("@/components/key/void/key-void-lyrics-os").then((m) => m.KeyVoidLyricsOS),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center bg-black text-xs font-mono tracking-wider text-neutral-400">
        Waking KEY…
      </div>
    ),
  },
);

interface KeyChatPanelProps {
  className?: string;
}

export function KeyChatPanel({ className }: KeyChatPanelProps) {
  const router = useRouter();
  const { open, setOpen, input, setInput } = useKeyChat();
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
            className="fixed inset-0 z-[var(--kf-z-key-panel)] bg-black/45 backdrop-blur-sm"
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
              "fixed inset-y-0 right-0 z-[var(--kf-z-key-panel)] flex h-dvh w-full flex-col bg-black text-[#faf8f5] border-l border-white/[0.09] backdrop-blur-2xl shadow-2xl pt-safe pb-safe",
              "sm:w-[520px] md:w-[600px] lg:w-[680px]",
              className,
            )}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-400/55 to-teal-400/45"
            />
            <div className="flex h-full min-h-0 flex-col">
              <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-black/95 px-3 py-2 sm:px-4">
                <div className="flex items-center gap-2.5">
                  <KeyHologramEntity size={26} state="idle" mood="amber" interactive={false} className="shrink-0" />
                  <div>
                    <h2 className="text-sm font-semibold tracking-wide text-[#faf8f5]">KEY</h2>
                    <p className="text-[11px] text-neutral-400">Talk, type, or run anything in KEYFLOWOS</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      router.push("/app/key/void");
                    }}
                    className="flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Open KEY full screen"
                    title="Open KEY full screen"
                  >
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Close chat"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </header>

              <div className="relative flex min-h-0 flex-1 overflow-hidden">
                <KeyVoidLyricsOSDrawer
                  variant="drawer"
                  prefillPrompt={input}
                  onPrefillConsumed={() => setInput("")}
                  onNavigate={(href) => {
                    setOpen(false);
                    router.push(href);
                  }}
                />
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
