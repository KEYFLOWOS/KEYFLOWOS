"use client";

import { useEffect, useState } from "react";
import {
  Volume2,
  VolumeX,
  Play,
  Pause,
  Square,
  Radio,
  RadioTower,
  Gauge,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTts, type TtsProviderName } from "@/components/tts";
import { getStoredBusinessId } from "@/lib/workspace";

export function KeyChatVoiceBar() {
  const { engine, state } = useTts();
  const businessId = getStoredBusinessId();
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    void engine.refreshProviders(businessId);
  }, [engine, businessId]);

  const providerOptions = (state.availableProviders.length
    ? state.availableProviders
    : [
        { name: "browser", displayName: "Device Voice", defaultVoice: "default", voices: [], available: true },
        { name: "openai", displayName: "KEY Neural Voice", defaultVoice: "alloy", voices: [], available: false },
        { name: "elevenlabs", displayName: "Studio Voice", defaultVoice: "21m00Tcm4TlvDq8ikWAM", voices: [], available: false },
      ]
  ).filter((p) => p.available || p.name === state.provider);

  const currentProvider = providerOptions.find((p) => p.name === state.provider);
  const voiceOptions = currentProvider?.voices || [];

  return (
    <div className="border-t border-border/50 bg-background/80 px-3 py-1.5 backdrop-blur-sm">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => engine.toggleMuted()}
          title={state.muted ? "Unmute" : "Mute"}
          aria-label={state.muted ? "Unmute KEY voice" : "Mute KEY voice"}
          aria-pressed={state.muted}
          className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {state.muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
        </button>

        {state.playing && (
          <>
            <button
              type="button"
              onClick={() => engine.togglePlay()}
              title={state.paused ? "Resume" : "Pause"}
              aria-label={state.paused ? "Resume speaking" : "Pause speaking"}
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {state.paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            </button>

            <button
              type="button"
              onClick={() => engine.cancel()}
              title="Stop"
              aria-label="Stop speaking"
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => engine.toggleAutoSpeak()}
          title={state.autoSpeak ? "Auto-speak on" : "Auto-speak off"}
          aria-label={state.autoSpeak ? "Disable auto-speak" : "Enable auto-speak"}
          aria-pressed={state.autoSpeak}
          className={cn(
            "min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            state.autoSpeak
              ? "bg-[hsl(var(--kf-accent1)/0.12)] text-[hsl(var(--kf-accent1))]"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {state.autoSpeak ? <RadioTower className="h-4 w-4" aria-hidden="true" /> : <Radio className="h-4 w-4" aria-hidden="true" />}
        </button>

        <button
          type="button"
          onClick={() => setShowSettings((prev) => !prev)}
          aria-label="Voice settings"
          aria-expanded={showSettings}
          title="Voice settings"
          className={cn(
            "min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            showSettings
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="ml-auto text-xs text-muted-foreground">
          {state.playing ? (state.paused ? "Paused" : "Speaking…") : "KEY voice ready"}
        </div>
      </div>

      {showSettings && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border/40 pt-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Speed {state.speed.toFixed(1)}x</span>
            <input
              type="range"
              aria-label="Voice speaking speed"
              min={0.5}
              max={2}
              step={0.1}
              value={state.speed}
              onChange={(e) => engine.setSpeed(parseFloat(e.target.value))}
              className="w-20 accent-[hsl(var(--kf-accent1))]"
            />
          </label>

          {providerOptions.length > 1 && (
            <select
              aria-label="Voice provider"
              value={state.provider}
              onChange={(e) => engine.setProvider(e.target.value as TtsProviderName)}
              className="min-h-[36px] rounded-lg border border-border/60 bg-background px-2 py-1 text-xs text-foreground outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]"
            >
              {providerOptions.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.displayName}
                </option>
              ))}
            </select>
          )}

          {voiceOptions.length > 0 && (
            <select
              aria-label="Voice selection"
              value={state.voice}
              onChange={(e) => engine.setVoice(e.target.value)}
              className="min-h-[36px] max-w-[160px] rounded-lg border border-border/60 bg-background px-2 py-1 text-xs text-foreground outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]"
            >
              {voiceOptions.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}
