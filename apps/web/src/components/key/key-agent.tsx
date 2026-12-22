"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Mic, MicOff } from "lucide-react";
import { toast } from "sonner";
import { CommandPalette } from "@/components/command-palette";
import { getStoredBusinessId } from "@/lib/workspace";
import { transcribeKeyflowSpeech } from "@/lib/client";
import { useKeyChat, KeyChatPanel, useKeyChatActions, type CopilotModule } from "@/components/key/chat";
import { useKeyEnabled } from "@/hooks/use-key-enabled";
import { modalDialogOpen, spaceBelongsToControl } from "./space-key-target";
import { useLatestRef } from "@/hooks/use-latest-ref";
import { useTts } from "@/components/tts";
import { pickRecorderMimeType, createSilenceMonitor } from "@/components/key/chat/voice-utils";
import { VoiceConversation } from "@/components/key/chat/voice-conversation";
import { openGenomeConversation } from "@/components/key/chat/open-genome-conversation";
import { isComposingKey, useOverlayLayer } from "@/components/ui/overlay-stack";

export type KeyMode = "chat" | "voice" | "palette" | "onboarding";

export interface OpenKeyDetail {
  mode?: KeyMode;
  prompt?: string;
  module?: CopilotModule;
  context?: Record<string, unknown>;
}

export const KEY_OPEN_EVENT = "kf:open-key";

export function openKey(detail: OpenKeyDetail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(KEY_OPEN_EVENT, { detail }));
}

function teardownRecorder(mr: MediaRecorder | null) {
  if (!mr) return;
  mr.onstop = null;
  if (mr.state !== "inactive") {
    try {
      mr.stop();
    } catch (__nfErr) { console.warn(`[key-agent] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // ignore recorder teardown failure
    }
  }
}

interface KeyAgentProps {
  currentModule?: CopilotModule;
}

export function KeyAgent({ currentModule }: KeyAgentProps) {
  const { messages, open, status, setOpen, setInput, setCurrentModule, setPageContext, setActiveSessionId, appendMessage } = useKeyChat();
  const { sendMessage } = useKeyChatActions();
  const { state: ttsState } = useTts();
  const [paletteOpen, setPaletteOpen] = useState(false);
  // SWP-KEY-SHELL-SMOKE: under the server's KEY_DISABLED (or until /identity/me has said otherwise) no door opens KEY:
  // not an open event, not Cmd/Ctrl+J, not push-to-talk, and the drawer is not rendered. The command palette stays.
  const { enabled: keyEnabled } = useKeyEnabled();
  const keyEnabledRef = useLatestRef(keyEnabled);

  // Push-to-talk state
  const [pttActive, setPttActive] = useState(false);
  const [pttRecording, setPttRecording] = useState(false);
  const [pttThinking, setPttThinking] = useState(false);
  const holdStartRef = useRef<number>(0);
  const pttActiveRef = useRef(false);
  const pttTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const monitorStopRef = useRef<(() => void) | null>(null);
  const pttSessionRef = useRef(0);
  const voiceConvSessionRef = useRef(false);
  const unmountedRef = useRef(false);

  const businessId = getStoredBusinessId() ?? "";

  // Open the built-in Business Genome onboarding conversation inside the
  // native chat panel — the one continuous genome thread, shared with every
  // other surface via openGenomeConversation.
  const openGenomeOnboardingConversation = useCallback(() => {
    openGenomeConversation(
      { messages, setCurrentModule, setPageContext, setActiveSessionId, appendMessage, setOpen },
      sendMessage,
      { surface: "drawer" },
    );
  }, [appendMessage, messages, sendMessage, setActiveSessionId, setCurrentModule, setOpen, setPageContext]);

  // Handle global open-key events
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<OpenKeyDetail>).detail || {};
      if (detail.mode === "palette") {
        setPaletteOpen(true);
        return;
      }
      if (!keyEnabledRef.current) return;
      if (detail.mode === "onboarding") {
        openGenomeOnboardingConversation();
        return;
      }
      setOpen(true);
      if (detail.prompt) setInput(detail.prompt);
      setCurrentModule(detail.module ?? currentModule);
      setPageContext(detail.context ? { ...detail.context } : undefined);
    };
    window.addEventListener(KEY_OPEN_EVENT, handler);
    return () => window.removeEventListener(KEY_OPEN_EVENT, handler);
  }, [currentModule, keyEnabledRef, openGenomeOnboardingConversation, setCurrentModule, setInput, setOpen, setPageContext]);

  // Push-to-talk & hands-free voice recording handlers — voice turns end on silence and send immediately.
  const clearActiveMediaRefs = useCallback(() => {
    monitorStopRef.current?.();
    monitorStopRef.current = null;
    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    teardownRecorder(mr);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const abortRecordingMedia = useCallback(() => {
    pttSessionRef.current += 1;
    voiceConvSessionRef.current = false;
    clearActiveMediaRefs();
  }, [clearActiveMediaRefs]);

  const abortPttRecording = useCallback(() => {
    abortRecordingMedia();
    setPttRecording(false);
  }, [abortRecordingMedia]);

  const stopPttRecording = useCallback(() => {
    voiceConvSessionRef.current = false;
    monitorStopRef.current?.();
    monitorStopRef.current = null;
    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (mr && mr.state !== "inactive") {
      mr.stop();
    } else {
      // No active recorder yet (e.g. released while getUserMedia is pending):
      // invalidate the in-flight session and stop any lingering tracks.
      pttSessionRef.current += 1;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setPttRecording(false);
  }, []);

  const pttOverlayRef = useRef<HTMLDivElement>(null);
  const cancelVoiceAndPtt = useCallback(() => {
    VoiceConversation.stop();
    if (pttActiveRef.current) {
      pttActiveRef.current = false;
      if (pttTimerRef.current) {
        clearTimeout(pttTimerRef.current);
        pttTimerRef.current = null;
      }
      setPttActive(false);
    }
    abortPttRecording();
  }, [abortPttRecording]);

  useOverlayLayer(pttActive, pttOverlayRef, cancelVoiceAndPtt);

  // Keyboard shortcuts. KeyAgent is the one owner of Cmd/Ctrl+K (the palette) and Cmd/Ctrl+J (KEY's drawer): the
  // shell's useKeyboardShortcuts lists both for the shortcuts help but leaves the keypress here (ownedBy "KeyAgent";
  // FU-C4-CMDK-SEARCH, FU-KEY-CTRLJ-OWNERS).
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.key) return;
      const isMod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (isMod && k === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (isMod && k === "j") {
        e.preventDefault();
        if (keyEnabledRef.current) setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        if (e.defaultPrevented || isComposingKey(e) || modalDialogOpen()) return;
        cancelVoiceAndPtt();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [cancelVoiceAndPtt, keyEnabledRef, setOpen]);

  // Legacy event names from existing code paths still open KEY
  useEffect(() => {
    const legacyOpenCopilot = (e: Event) => {
      if (!keyEnabledRef.current) return;
      const detail = (e as CustomEvent).detail;
      setOpen(true);
      if (detail?.prompt) setInput(detail.prompt);
      setCurrentModule(undefined);
      setPageContext(undefined);
    };
    window.addEventListener("kf:open-copilot", legacyOpenCopilot);
    return () => window.removeEventListener("kf:open-copilot", legacyOpenCopilot);
  }, [keyEnabledRef, setCurrentModule, setInput, setOpen, setPageContext]);

  // The drawer never opens by itself (SWP-KEY-SHELL-SMOKE kept scope; journey K: "KEY opens only from the header
  // button or Cmd/Ctrl+J, never by itself"). The once-per-session Genome nudge that opened it on Today 2 s after load
  // for a new owner is gone; the Genome's own cards on Today still open the Genome conversation when pressed.

  const startPttRecording = useCallback(async (fromPtt = false) => {
    if (!businessId) return;
    // Tear down any pre-existing active session before opening a new mic stream.
    clearActiveMediaRefs();

    const sessionId = ++pttSessionRef.current;
    voiceConvSessionRef.current = !fromPtt;
    let stream: MediaStream | null = null;
    let mr: MediaRecorder | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (unmountedRef.current || sessionId !== pttSessionRef.current || (fromPtt && !pttActiveRef.current)) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      // Re-verify no other session installed refs while awaiting getUserMedia.
      clearActiveMediaRefs();

      const sessionStream = stream;
      const sessionChunks: Blob[] = [];
      let sessionMonitorStop: (() => void) | null = null;

      streamRef.current = sessionStream;
      const mimeType = pickRecorderMimeType();
      mr = mimeType
        ? new MediaRecorder(sessionStream, { mimeType })
        : new MediaRecorder(sessionStream);
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) sessionChunks.push(e.data);
      };
      mr.onstop = async () => {
        sessionMonitorStop?.();
        if (monitorStopRef.current === sessionMonitorStop) {
          monitorStopRef.current = null;
        }
        const audioBlob = new Blob(sessionChunks, { type: mimeType ?? "audio/webm" });
        sessionStream.getTracks().forEach((t) => t.stop());
        if (streamRef.current === sessionStream) {
          streamRef.current = null;
        }
        if (sessionId === pttSessionRef.current) {
          voiceConvSessionRef.current = false;
        }
        if (unmountedRef.current) return;
        if (audioBlob.size < 200) {
          setPttThinking(false);
          return;
        }
        setPttThinking(true);
        const tx = await transcribeKeyflowSpeech(businessId, audioBlob);
        if (unmountedRef.current) return;
        setPttThinking(false);
        setPttActive(false);
        if (tx.error) {
          toast.error(tx.error);
          VoiceConversation.stop();
          return;
        }
        const text = tx.data?.text?.trim();
        if (!text) {
          toast.info("Didn't catch that. Try again.");
          return;
        }
        // Voice-first: send now, keep the conversation loop alive.
        VoiceConversation.start();
        setOpen(true);
        void sendMessage(text);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setPttRecording(true);
      sessionMonitorStop = createSilenceMonitor(sessionStream, {
        onSilence: () => {
          if (sessionId === pttSessionRef.current) {
            stopPttRecording();
          }
        },
        onNoSpeech: () => {
          if (sessionId !== pttSessionRef.current) return;
          toast.info("Didn't hear anything — try again.");
          VoiceConversation.stop();
          stopPttRecording();
        },
      });
      monitorStopRef.current = sessionMonitorStop;
    } catch (err) {
      teardownRecorder(mr);
      stream?.getTracks().forEach((t) => t.stop());
      if (sessionId !== pttSessionRef.current) {
        return;
      }
      monitorStopRef.current?.();
      monitorStopRef.current = null;
      if (mediaRecorderRef.current === mr) {
        mediaRecorderRef.current = null;
      }
      if (streamRef.current === stream) {
        streamRef.current = null;
      }
      voiceConvSessionRef.current = false;
      if (!unmountedRef.current) {
        setPttRecording(false);
        if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
          toast.error("Microphone access denied");
        } else {
          toast.error("Voice recording isn't supported in this browser");
        }
        setPttActive(false);
        pttActiveRef.current = false;
      }
    }
  }, [businessId, clearActiveMediaRefs, sendMessage, setOpen, stopPttRecording]);

  // Hands-free conversation loop: when KEY finishes speaking (or the turn
  // ends, if auto-speak is off), re-open the mic while voice mode is active.
  const prevTtsPlayingRef = useRef(false);
  const prevChatStatusRef = useRef(status);

  useEffect(() => {
    if (ttsState.muted || !open) {
      VoiceConversation.stop();
      if (!pttActiveRef.current && (mediaRecorderRef.current || streamRef.current || voiceConvSessionRef.current)) {
        abortRecordingMedia();
        queueMicrotask(() => {
          if (!unmountedRef.current) setPttRecording(false);
        });
      }
    }
  }, [abortRecordingMedia, ttsState.muted, open]);

  useEffect(() => {
    const wasPlaying = prevTtsPlayingRef.current;
    prevTtsPlayingRef.current = ttsState.playing;
    const prevStatus = prevChatStatusRef.current;
    prevChatStatusRef.current = status;

    const ttsFinished = wasPlaying && !ttsState.playing;
    const silentTurnFinished = !ttsState.autoSpeak && prevStatus === "streaming" && status === "idle";
    if (!ttsFinished && !silentTurnFinished) return;
    if (!VoiceConversation.isActive()) return;
    if (ttsState.muted || !open || status !== "idle") {
      VoiceConversation.stop();
      return;
    }
    const timer = setTimeout(() => {
      if (VoiceConversation.isActive() && !mediaRecorderRef.current) {
        void startPttRecording(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [ttsState.playing, ttsState.muted, ttsState.autoSpeak, open, status, startPttRecording]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== " ") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!keyEnabledRef.current) return;
      // While push-to-talk is on, Space is its key: its repeats do not scroll the page under the overlay.
      if (pttActiveRef.current) {
        e.preventDefault();
        return;
      }
      if (e.repeat) return;
      // FU-KEY-PTT-SPACE-SWALLOWED (P398, WCAG 2.1.1): a Space on a control (a button, a link, a tab, a switch, a
      // field, anything inside one) is the control's, and so is one a handler has already taken (a table row that
      // opens on Space). Push-to-talk starts only from somewhere that does nothing with Space; it never cancels a
      // key that is somebody else's.
      if (e.defaultPrevented || spaceBelongsToControl(e.target)) return;
      // R1/R2: nor while a modal dialog ([aria-modal="true"] or native <dialog open>) is open: the page behind it is inert.
      if (modalDialogOpen()) return;
      e.preventDefault();
      pttActiveRef.current = true;
      holdStartRef.current = Date.now();
      setPttActive(true);
      pttTimerRef.current = setTimeout(() => {
        if (pttActiveRef.current) {
          void startPttRecording(true);
        }
      }, 300);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key !== " ") return;
      if (!pttActiveRef.current) return;
      e.preventDefault();
      pttActiveRef.current = false;
      if (pttTimerRef.current) {
        clearTimeout(pttTimerRef.current);
        pttTimerRef.current = null;
      }
      const heldFor = Date.now() - holdStartRef.current;
      setPttActive(false);
      if (heldFor >= 300 || mediaRecorderRef.current) {
        stopPttRecording();
      } else {
        abortPttRecording();
      }
    };

    // R1/R2/R3: the key's release is never seen when the window loses focus or the tab is hidden while Space is held:
    // abort any active or pending getUserMedia session and clear the overlay.
    const endPushToTalk = () => {
      if (!pttActiveRef.current) return;
      pttActiveRef.current = false;
      if (pttTimerRef.current) {
        clearTimeout(pttTimerRef.current);
        pttTimerRef.current = null;
      }
      setPttActive(false);
      abortPttRecording();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        VoiceConversation.stop();
        if (pttActiveRef.current) {
          endPushToTalk();
        } else {
          abortPttRecording();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", endPushToTalk);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", endPushToTalk);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (pttTimerRef.current) clearTimeout(pttTimerRef.current);
    };
  }, [abortPttRecording, keyEnabledRef, startPttRecording, stopPttRecording]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      abortPttRecording();
    };
  }, [abortPttRecording]);

  return (
    <>
      {keyEnabled && <KeyChatPanel />}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {/* Push-to-talk overlay */}
      <AnimatePresence>
        {pttActive && (
          <motion.div
            ref={pttOverlayRef}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[var(--kf-z-stacked)] flex items-center justify-center bg-black/50 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.8 }}
              className="flex flex-col items-center gap-4"
            >
              <div
                className={`flex h-20 w-20 items-center justify-center rounded-full transition-all ${
                  pttRecording
                    ? "animate-pulse bg-red-500"
                    : pttThinking
                    ? "bg-amber-500"
                    : "bg-gradient-to-br from-[hsl(var(--kf-accent1))] to-[hsl(var(--kf-accent2))]"
                }`}
              >
                {pttRecording ? (
                  <MicOff className="h-8 w-8 text-white" />
                ) : pttThinking ? (
                  <span className="text-2xl text-white">⋯</span>
                ) : (
                  <Mic className="h-8 w-8 text-white" />
                )}
              </div>
              <p className="text-lg font-medium text-white">
                {pttRecording
                  ? "Listening..."
                  : pttThinking
                  ? "Thinking..."
                  : "Hold Space to speak"}
              </p>
              <p className="text-xs text-white/60">Release to send</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
