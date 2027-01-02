"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  ArrowUp,
  Clock,
  Grid2X2,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Rocket,
  Volume2,
  VolumeX,
} from "lucide-react";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import {
  createInitialAudioTelemetry,
  KeyDuplexAudioController,
  type KeyAudioTelemetry,
} from "@/lib/key-void/audio-duplex-engine";
import { KeyLiveAudioEqualizer } from "@/components/key/void/key-void-micro-apps";
import { KeyLaunchStudioCard } from "@/components/key/void/key-launch-studio-card";
import { KeyVoidLiveKitButton } from "@/components/key/void/key-void-livekit-button";
import { KeyVoidDraftCard } from "@/components/key/void/key-void-draft-card";
import {
  KeyVoidAppsModal,
  KeyVoidHistoryModal,
  KeyVoidWorkspaceSheet,
} from "@/components/key/void/key-void-overlays";
import {
  buildVoidDraftFromAiAction,
  evaluateVoidUtterance,
  VOID_VERIFIED_ROUTES,
  type VoidDraftActionPayload,
  type VoidDraftCard,
  type VoidLiveQueryRequest,
  type VoidPortalLink,
} from "@/lib/key-void/void-command-engine";
import {
  computeEndOfTurnDebounceMs,
  isAcousticEcho,
  mergeTranscriptChunk,
} from "@/lib/key-void/voice-turn-controller";
import {
  extractSpeakableSentences,
  stripStreamControlTags,
} from "@/lib/key-void/voice-tts-queue";
import {
  appendActionRecord,
  createFreshThread,
  loadLocalJournal,
  logInteractionToServer,
  mergeJournalStates,
  saveLocalJournal,
  syncJournalFromPostgres,
  syncJournalToPostgres,
  upsertThreadTurns,
  type KeyJournalState,
  type LoggedActionRecord,
} from "@/lib/key-void/key-interaction-journal";
import { ensureTokenCookieMirror, getStoredBusinessId, getStoredToken } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import {
  INITIAL_TURNS,
  speakWithBargeIn,
  type LyricTurn,
  type SpeechRecognitionLike,
} from "./void-speech.helpers";
import { executeVoidDraftCommit } from "./void-workspace-mutations";
import { executeVoidLiveQuery, fetchVoidWorkspaceSnapshot } from "./void-workspace-queries";
import { VoidLyricsTurnItem } from "./void-lyrics-turn-item";

export interface KeyVoidLyricsOSProps {
  fullViewport?: boolean;
  variant?: "page" | "drawer";
  prefillPrompt?: string;
  onPrefillConsumed?: () => void;
  onNavigate?: (href: string) => void;
}

export function KeyVoidLyricsOS({
  fullViewport = false,
  variant = "page",
  prefillPrompt,
  onPrefillConsumed,
  onNavigate,
}: KeyVoidLyricsOSProps) {
  const isDrawer = variant === "drawer";
  const [turns, setTurns] = useState<LyricTurn[]>(INITIAL_TURNS);
  const [input, setInput] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [streamingEngine, setStreamingEngine] = useState("local AI · $0");
  const [activeDraft, setActiveDraft] = useState<VoidDraftCard | null>(null);
  const [undoStack, setUndoStack] = useState<Array<VoidDraftCard | null>>([]);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinkingLocal, setThinkingLocal] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [navigatingHref, setNavigatingHref] = useState<string | null>(null);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [appsQuery, setAppsQuery] = useState("");
  const [launchStudioOpen, setLaunchStudioOpen] = useState(false);
  const [bargeInArmed, setBargeInArmed] = useState(false);
  const [cloudJournalSynced, setCloudJournalSynced] = useState(false);
  const [liveKitActive, setLiveKitActive] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState<"threads" | "actions">("threads");
  const [sheetTarget, setSheetTarget] = useState<{ href: string; label: string } | null>(null);
  const [sheetLoaded, setSheetLoaded] = useState(false);
  const [transcribingLocal, setTranscribingLocal] = useState(false);
  const audioTelemetryRef = useRef<KeyAudioTelemetry>(createInitialAudioTelemetry());
  const duplexAudioRef = useRef<KeyDuplexAudioController | null>(null);
  const [journal, setJournal] = useState<KeyJournalState>(() => {
    const initialThread = createFreshThread(INITIAL_TURNS[0]);
    return { activeThreadId: initialThread.id, threads: [initialThread], actions: [] };
  });
  const [viewport, setViewport] = useState<{ width: number; height: number }>({ width: 1024, height: 800 });
  const hydratedSessionRef = useRef(false);
  const loggedTurnIdsRef = useRef<Set<string>>(new Set(["welcome-1"]));
  const activeThreadIdRef = useRef<string>(journal.activeThreadId);

  useEffect(() => {
    activeThreadIdRef.current = journal.activeThreadId;
  }, [journal.activeThreadId]);

  const recordExecutedAction = useCallback((record: LoggedActionRecord) => {
    setJournal((prev) => {
      const next = appendActionRecord(prev, record);
      saveLocalJournal(getStoredBusinessId(), next);
      return next;
    });
    logInteractionToServer({
      id: `actlog-${record.id}`,
      threadId: activeThreadIdRef.current,
      businessId: getStoredBusinessId(),
      role: "key",
      inputMode: "action",
      text: `${record.title}: ${record.summary}`,
      tier: "postgres",
      actionExecuted: record,
    });
  }, []);

  // Gold-Standard Tier-1 Write-Ahead Log Hydration (localStorage — survives refreshes, HMR, tab close & eviction!)
  useEffect(() => {
    if (typeof window === "undefined" || hydratedSessionRef.current) return;
    queueMicrotask(() => {
      if (hydratedSessionRef.current) return;
      const scopeId = getStoredBusinessId();
      const loaded = loadLocalJournal(scopeId, INITIAL_TURNS[0]);
      const activeThread = loaded.threads.find((t) => t.id === loaded.activeThreadId) ?? loaded.threads[0];
      for (const t of activeThread.turns) {
        loggedTurnIdsRef.current.add(t.id);
      }
      hydratedSessionRef.current = true;
      setJournal(loaded);
      setTurns(activeThread.turns);
      try {
        const savedDraftRaw = window.localStorage.getItem("kf_void_draft_v1");
        if (savedDraftRaw) {
          const parsedMap = JSON.parse(savedDraftRaw) as Record<string, VoidDraftCard | null> | null;
          const parsedDraft = parsedMap?.[scopeId || "preview"] ?? null;
          if (parsedDraft && parsedDraft.status !== "cancelled") {
            setActiveDraft(parsedDraft);
          }
        }
      } catch {
        // Ignore malformed draft cache
      }
      // Tier-3 Cross-Device Postgres Journal Hydration (phone <-> laptop seamless sync)
      if (scopeId) {
        void syncJournalFromPostgres(scopeId).then((remote) => {
          if (!remote) return;
          setCloudJournalSynced(true);
          setJournal((curr) => {
            const merged = mergeJournalStates(curr, remote);
            saveLocalJournal(scopeId, merged);
            return merged;
          });
        });
      }
    });
  }, []);

  // Debounced Tier-3 Postgres Journal Sync so phone & laptop stay identical
  useEffect(() => {
    if (typeof window === "undefined" || !hydratedSessionRef.current) return;
    const scopeId = getStoredBusinessId();
    if (!scopeId) return;
    const timer = window.setTimeout(() => {
      void syncJournalToPostgres(scopeId, journal).then((ok) => {
        if (ok) setCloudJournalSynced(true);
      });
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [journal]);

  // Persist every new turn immediately to localStorage AND append to durable server NDJSON journal!
  useEffect(() => {
    if (typeof window === "undefined" || !hydratedSessionRef.current) return;
    const scopeId = getStoredBusinessId();
    setJournal((prev) => {
      const next = upsertThreadTurns(prev, prev.activeThreadId, turns);
      saveLocalJournal(scopeId, next);
      return next;
    });
    for (const t of turns) {
      if (loggedTurnIdsRef.current.has(t.id)) continue;
      loggedTurnIdsRef.current.add(t.id);
      logInteractionToServer({
        id: t.id,
        threadId: activeThreadIdRef.current,
        businessId: scopeId,
        role: t.role,
        inputMode: t.inputMode ?? (t.role === "user" ? "text" : "system"),
        text: t.text,
        tier: t.tier,
        engineLabel: t.engineLabel,
        latencyMs: t.latencyMs,
      });
    }
  }, [turns]);

  useEffect(() => {
    if (typeof window === "undefined" || !hydratedSessionRef.current) return;
    const scopeId = getStoredBusinessId() || "preview";
    try {
      const existingRaw = window.localStorage.getItem("kf_void_draft_v1");
      const map: Record<string, VoidDraftCard> =
        existingRaw ? (JSON.parse(existingRaw) as Record<string, VoidDraftCard>) : {};
      if (activeDraft && activeDraft.status !== "cancelled") {
        map[scopeId] = activeDraft;
        window.localStorage.setItem("kf_void_draft_v1", JSON.stringify(map));
      } else {
        delete map[scopeId];
        if (Object.keys(map).length === 0) {
          window.localStorage.removeItem("kf_void_draft_v1");
        } else {
          window.localStorage.setItem("kf_void_draft_v1", JSON.stringify(map));
        }
      }
    } catch {
      // Ignore storage quota
    }
  }, [activeDraft]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      const vv = window.visualViewport;
      setViewport({
        width: Math.round(vv?.width ?? window.innerWidth),
        height: Math.round(vv?.height ?? window.innerHeight),
      });
    };
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    window.visualViewport?.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      window.visualViewport?.removeEventListener("resize", sync);
    };
  }, []);

  // Sync prefill prompt passed from Ask KEY buttons / page context into the unified KEY composer
  useEffect(() => {
    const trimmed = prefillPrompt?.trim();
    if (!trimmed) return;
    queueMicrotask(() => {
      setInput(trimmed);
      onPrefillConsumed?.();
    });
  }, [onPrefillConsumed, prefillPrompt]);

  // Viewport + orientation + mobile virtual-keyboard aware sizing
  const effectiveHeight = fullViewport ? viewport.height : Math.max(260, viewport.height - 56);
  const isLandscapeShort = !isDrawer && viewport.width >= 560 && effectiveHeight < 500;
  const isCompactHeight = effectiveHeight < 500;
  const isNarrow = viewport.width < 640;
  const baseOrbSize = isLandscapeShort
    ? Math.min(120, Math.max(82, Math.floor(effectiveHeight * 0.34)))
    : isCompactHeight
      ? 60
      : isNarrow
        ? Math.min(124, Math.max(80, Math.floor(effectiveHeight * 0.16)))
        : Math.min(168, Math.max(108, Math.floor(effectiveHeight * 0.19)));
  const orbSize = isDrawer ? Math.min(104, baseOrbSize) : baseOrbSize;
  const ringInnerPx = orbSize + 18;
  const ringOuterPx = orbSize + 44;

  const lyricsEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeDraftRef = useRef<VoidDraftCard | null>(null);
  const turnsRef = useRef<LyricTurn[]>(INITIAL_TURNS);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const speechFinalRef = useRef<string>("");
  const speechLiveRef = useRef<string>("");
  const speechCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isKeySpeakingRef = useRef<boolean>(false);
  const lastKeySpokenTextRef = useRef<string>("");
  const keySpokeEndedAtRef = useRef<number>(0);
  const ollamaAbortRef = useRef<AbortController | null>(null);
  const handleUtteranceRef = useRef<(rawText: string) => void>(() => {});
  const snapshotCacheRef = useRef<{ at: number; data: Record<string, unknown> } | null>(null);
  const neuralQueueRef = useRef<string[]>([]);
  const neuralPlayingRef = useRef<boolean>(false);
  const neuralAudioRef = useRef<HTMLAudioElement | null>(null);
  const neuralAbortRef = useRef<AbortController | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    activeDraftRef.current = activeDraft;
  }, [activeDraft]);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    lyricsEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, interimTranscript, streamingText, activeDraft, thinkingLocal, savingDraft]);

  const interruptKeySpeech = useCallback(() => {
    neuralQueueRef.current = [];
    neuralPlayingRef.current = false;
    neuralAbortRef.current?.abort();
    neuralAbortRef.current = null;
    if (neuralAudioRef.current) {
      try {
        neuralAudioRef.current.pause();
        neuralAudioRef.current.src = "";
      } catch {
        // Ignore audio teardown errors
      }
      neuralAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (isKeySpeakingRef.current) {
      keySpokeEndedAtRef.current = Date.now();
    }
    isKeySpeakingRef.current = false;
    setSpeaking(false);
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const stopListening = useCallback(
    (commitPending = false) => {
      if (speechCommitTimerRef.current !== null) {
        clearTimeout(speechCommitTimerRef.current);
        speechCommitTimerRef.current = null;
      }
      const pending = speechLiveRef.current.trim();
      speechFinalRef.current = "";
      speechLiveRef.current = "";
      setInterimTranscript("");

      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.stop();
        } catch {
          // Ignore double-stop
        }
      }
      const mr = mediaRecorderRef.current;
      if (mr && mr.state !== "inactive") {
        try {
          mr.stop();
        } catch {
          // Ignore
        }
      }
      stopAudioMeter();
      setListening(false);

      if (commitPending && pending) {
        handleUtteranceRef.current(pending);
      }
    },
    [stopAudioMeter],
  );

  const drainNeuralTtsQueue = useCallback(async () => {
    if (neuralPlayingRef.current) return;
    neuralPlayingRef.current = true;
    try {
      while (neuralQueueRef.current.length > 0) {
        const nextText = neuralQueueRef.current.shift();
        if (!nextText) continue;
        const clean = stripStreamControlTags(nextText);
        if (!clean) continue;

        const ctrl = new AbortController();
        neuralAbortRef.current = ctrl;
        try {
          const authToken = getStoredToken();
          const res = await fetch("/api/key/void-tts", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            signal: ctrl.signal,
            body: JSON.stringify({ text: clean }),
          });
          if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
          const blob = await res.blob();
          if (ctrl.signal.aborted) break;
          const url = URL.createObjectURL(blob);
          await new Promise<void>((resolve) => {
            const audio = new Audio(url);
            audio.crossOrigin = "anonymous";
            duplexAudioRef.current?.attachOutputAudio(audio);
            neuralAudioRef.current = audio;
            isKeySpeakingRef.current = true;
            setSpeaking(true);
            const cleanup = () => {
              URL.revokeObjectURL(url);
              if (neuralAudioRef.current === audio) neuralAudioRef.current = null;
              resolve();
            };
            audio.onended = cleanup;
            audio.onerror = cleanup;
            void audio.play().catch(() => {
              cleanup();
              // Fallback to browser voice if mobile autoplay gate blocked <audio>
              speakWithBargeIn(clean, true, () => setSpeaking(true), () => setSpeaking(false));
            });
          });
        } catch (err) {
          if (ctrl.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
            break;
          }
          // Seamless offline fallback to natural browser TTS
          await new Promise<void>((resolve) => {
            speakWithBargeIn(
              clean,
              true,
              () => {
                isKeySpeakingRef.current = true;
                setSpeaking(true);
              },
              () => resolve(),
            );
          });
        }
      }
    } finally {
      neuralPlayingRef.current = false;
      neuralAbortRef.current = null;
      isKeySpeakingRef.current = false;
      keySpokeEndedAtRef.current = Date.now();
      setSpeaking(false);
    }
  }, []);

  const speakKeyReply = useCallback(
    (text: string) => {
      // Hard half-duplex acoustic echo guard: NEVER keep the mic open while KEY speaks
      stopListening(false);
      lastKeySpokenTextRef.current = text;
      if (!voiceReplyEnabled) return;
      interruptKeySpeech();
      neuralQueueRef.current = [text];
      void drainNeuralTtsQueue();
    },
    [drainNeuralTtsQueue, interruptKeySpeech, stopListening, voiceReplyEnabled],
  );

  const startAudioMeter = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.min(1, Math.sqrt(sum / data.length) * 3.8);
        setMicLevel(rms);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Mic meter optional if browser denies audio device
    }
  }, []);

  useEffect(() => {
    const controller = new KeyDuplexAudioController(audioTelemetryRef);
    controller.configureCallbacks({
      isAgentSpeaking: () => isKeySpeakingRef.current,
      onBargeIn: () => {
        interruptKeySpeech();
        ollamaAbortRef.current?.abort();
        fireSensory("tick");
      },
    });
    duplexAudioRef.current = controller;
    return () => {
      controller.dispose();
      duplexAudioRef.current = null;
      interruptKeySpeech();
      ollamaAbortRef.current?.abort();
      stopListening(false);
    };
  }, [interruptKeySpeech, stopListening]);

  useEffect(() => {
    duplexAudioRef.current?.setDisallowInterruptions(savingDraft);
  }, [savingDraft]);

  const commitDraftToWorkspace = useCallback(
    async (draft: VoidDraftCard) => {
      if (savingDraft) return;
      await executeVoidDraftCommit(draft, {
        onCopiedEmbed: () => {
          setCopiedEmbed(true);
          setTimeout(() => setCopiedEmbed(false), 1800);
        },
        onUpdateDraft: (updated) => setActiveDraft(updated),
        onAppendTurn: (turn) => setTurns((prev) => [...prev, turn]),
        onSpeak: speakKeyReply,
        onRecordAction: recordExecutedAction,
        onSavingChange: setSavingDraft,
      });
    },
    [recordExecutedAction, savingDraft, speakKeyReply],
  );

  const runLiveWorkspaceQuery = useCallback(
    async (query: VoidLiveQueryRequest) => {
      await executeVoidLiveQuery(query, {
        onAppendTurn: (turn) => setTurns((prev) => [...prev, turn]),
        onSpeak: speakKeyReply,
        onPushDraft: (draft) => {
          setUndoStack((prev) => [...prev.slice(-12), activeDraftRef.current]);
          setActiveDraft(draft);
        },
      });
    },
    [speakKeyReply],
  );

  const loadLiveWorkspaceSnapshot = useCallback(async (): Promise<Record<string, unknown>> => {
    const cached = snapshotCacheRef.current;
    if (cached && Date.now() - cached.at < 15_000) {
      return cached.data;
    }
    const snapshot = await fetchVoidWorkspaceSnapshot();
    if (snapshot.signedIn) {
      snapshotCacheRef.current = { at: Date.now(), data: snapshot };
    }
    return snapshot;
  }, []);

  const enqueueSpokenClause = useCallback(
    (clause: string, isFirstClause: boolean) => {
      if (isFirstClause) {
        stopListening(false);
        lastKeySpokenTextRef.current = clause;
        interruptKeySpeech();
      } else {
        lastKeySpokenTextRef.current = `${lastKeySpokenTextRef.current} ${clause}`.trim();
      }
      if (!voiceReplyEnabled) return;
      neuralQueueRef.current.push(clause);
      void drainNeuralTtsQueue();
    },
    [drainNeuralTtsQueue, interruptKeySpeech, stopListening, voiceReplyEnabled],
  );

  // Speculative prefetch: warm Postgres workspace snapshot silently on full-page mount for 0ms Q&A cache hit
  // (drawer mode loads the snapshot lazily on first question so opening KEY over any page fires zero extra network requests)
  useEffect(() => {
    if (isDrawer || !getStoredToken()) return;
    const t = setTimeout(() => {
      void loadLiveWorkspaceSnapshot();
    }, 180);
    return () => clearTimeout(t);
  }, [isDrawer, loadLiveWorkspaceSnapshot]);

  const askLocalOllama = useCallback(
    async (clean: string) => {
      // Single-flight guarantee: cancel any older local AI request so responses never pile up or time out
      ollamaAbortRef.current?.abort();
      const controller = new AbortController();
      ollamaAbortRef.current = controller;

      setThinkingLocal(true);
      setStreamingText("");
      setStreamingEngine("local AI · $0");
      try {
        const workspaceSnapshot = await loadLiveWorkspaceSnapshot();
        if (controller.signal.aborted) return;

        const currentDraft = activeDraftRef.current;
        const authToken = getStoredToken();
        const res = await fetch("/api/key/void-local", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          signal: controller.signal,
          body: JSON.stringify({
            message: clean,
            stream: true,
            businessId: getStoredBusinessId() || undefined,
            workspaceSnapshot,
            activeDraft: currentDraft
              ? {
                  kind: currentDraft.kind,
                  title: currentDraft.title,
                  fields: currentDraft.fields.map((f) => ({ key: f.key, value: f.value })),
                }
              : null,
            recentTurns: turnsRef.current.slice(-4).map((t) => ({ role: t.role, text: t.text })),
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuf = "";
        let visibleAccum = "";
        let ttsPendingBuf = "";
        let spokeAnyClause = false;
        let finalPayload: {
          engine?: string;
          ttftMs?: number;
          latencyMs?: number;
          reply?: string;
          portalLinks?: VoidPortalLink[];
          draftAction?: VoidDraftActionPayload | null;
        } | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done || controller.signal.aborted) break;
          sseBuf += decoder.decode(value, { stream: true });
          const events = sseBuf.split("\n\n");
          sseBuf = events.pop() ?? "";

          for (const rawEv of events) {
            const line = rawEv.trim();
            if (!line.startsWith("data:")) continue;
            try {
              const ev = JSON.parse(line.slice(5).trim()) as {
                type?: string;
                text?: string;
                engine?: string;
                ttftMs?: number;
                latencyMs?: number;
                reply?: string;
                portalLinks?: VoidPortalLink[];
                draftAction?: VoidDraftActionPayload | null;
              };

              if (ev.type === "meta" && ev.engine) {
                setStreamingEngine(`${ev.engine} · $0`);
              } else if (ev.type === "token" && ev.text) {
                visibleAccum += ev.text;
                // Hide incomplete trailing [[LINK:... tags from live lyrics while streaming
                const cleanVisible = stripStreamControlTags(visibleAccum.split("[[LINK")[0]);
                setStreamingText(cleanVisible);

                // Sentence-chunked TTS: start speaking Clause 1 while Clause 2 streams!
                if (!visibleAccum.includes("[[LINK")) {
                  ttsPendingBuf += ev.text;
                  const split = extractSpeakableSentences(ttsPendingBuf, false);
                  if (split.readySentences.length > 0) {
                    ttsPendingBuf = split.remainder;
                    for (const sentence of split.readySentences) {
                      enqueueSpokenClause(sentence, !spokeAnyClause);
                      spokeAnyClause = true;
                    }
                  }
                }
              } else if (ev.type === "done") {
                finalPayload = ev;
              }
            } catch {
              // Ignore malformed SSE event
            }
          }
        }

        if (controller.signal.aborted) return;

        // Flush any final unspoken sentence tail cleanly
        const remainingTts = extractSpeakableSentences(stripStreamControlTags(ttsPendingBuf.split("[[LINK")[0]), true);
        for (const sentence of remainingTts.readySentences) {
          enqueueSpokenClause(sentence, !spokeAnyClause);
          spokeAnyClause = true;
        }

        if (finalPayload?.draftAction) {
          const built = buildVoidDraftFromAiAction(finalPayload.draftAction);
          if (built) {
            setUndoStack((prev) => [...prev.slice(-12), activeDraftRef.current]);
            setActiveDraft(built);
          }
        }

        const replyText =
          finalPayload?.reply ||
          stripStreamControlTags(visibleAccum) ||
          `Heard you on "${clean}". Tell me what you'd like to check or run next.`;
        const engineRaw = finalPayload?.engine && finalPayload.engine !== "offline" ? finalPayload.engine : "local";
        const ttftTag =
          typeof finalPayload?.ttftMs === "number" ? ` · ${(finalPayload.ttftMs / 1000).toFixed(1)}s first word` : "";
        const costTag = engineRaw.startsWith("ollama:") || engineRaw === "local" ? " · $0" : "";
        const engineLabel = `${engineRaw}${ttftTag}${costTag}`;

        const keyTurn: LyricTurn = {
          id: `k-ol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "key",
          text: replyText,
          tier: "ollama",
          engineLabel,
          latencyMs: finalPayload?.latencyMs,
          portalLinks:
            Array.isArray(finalPayload?.portalLinks) && finalPayload.portalLinks.length > 0
              ? finalPayload.portalLinks
              : [{ label: "Open Today", href: "/app/command-center", tone: "amber" }],
          timestamp: Date.now(),
        };

        setStreamingText("");
        setTurns((prev) => [...prev, keyTurn]);
        if (!spokeAnyClause) {
          speakKeyReply(replyText);
        }
      } catch (err) {
        // Silently ignore intentionally aborted stale turns when the user interrupted
        if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        const isUnauthorized = err instanceof Error && err.message === "HTTP 401";
        const isUnavailable = err instanceof Error && /^HTTP 50[234]$/.test(err.message);
        const fallback = isUnauthorized
          ? "Sign in to your KEYFLOWOS workspace to unlock AI answers — or use instant commands like 'setup my business', 'how many contacts', or 'invoice Marcus $3,400'."
          : isUnavailable
            ? "KEY AI service is reconnecting — try again in a moment, or use instant commands like 'how many contacts', 'how's my money?', or 'Invoice Marcus $3,400'."
            : "Local AI took a bit too long — try again or use a direct command like 'setup my business', 'how many contacts', 'how's my money?', or 'Invoice Marcus $3,400'.";
        setStreamingText("");
        setTurns((prev) => [
          ...prev,
          {
            id: `k-off-${Date.now()}`,
            role: "key",
            text: fallback,
            tier: "code",
            portalLinks: isUnauthorized
              ? [
                  { label: "Sign In to KEYFLOWOS", href: "/auth/login", tone: "amber" },
                  { label: "Start Brand & Socials", href: "/app/brand-setup", tone: "teal" },
                ]
              : [
                  { label: "Start Brand & Socials", href: "/app/brand-setup", tone: "amber" },
                  { label: "Open Store & Website", href: "/app/store", tone: "teal" },
                  { label: "Open Today", href: "/app/command-center", tone: "amber" },
                ],
            timestamp: Date.now(),
          },
        ]);
      } finally {
        if (ollamaAbortRef.current === controller) {
          ollamaAbortRef.current = null;
          setThinkingLocal(false);
          setStreamingText("");
        }
      }
    },
    [enqueueSpokenClause, loadLiveWorkspaceSnapshot, speakKeyReply],
  );

  const handleUtterance = useCallback(
    (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;
      // Instant barge-in cancellation on any new turn
      interruptKeySpeech();
      fireSensory("tap");

      const userTurn: LyricTurn = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        text: clean,
        timestamp: Date.now(),
      };

      const currentDraft = activeDraftRef.current;

      // If approving an active draft via voice/text, run the REAL Postgres save handler!
      if (
        currentDraft &&
        currentDraft.status !== "approved" &&
        currentDraft.status !== "cancelled" &&
        /^(approve|send it|looks good|confirm|publish|launch it|save it|do it)\b/i.test(clean)
      ) {
        setTurns((prev) => [...prev, userTurn]);
        void commitDraftToWorkspace(currentDraft);
        return;
      }

      // Instant Zero-to-Live Brand / Website / Plug-In / SEO / Campaign Launch Studio trigger
      const wantsBusinessSetup =
        /\b(launch studio|launch my business|launch a business|build my website|build a website|plug ?in my website|connect my website|create my logo|brand identity|set ?up my marketing|start seo|set ?up my brand|set ?up my business|start my business)\b/i.test(
          clean,
        ) ||
        (/\bset ?up\b/i.test(clean) && /\b(business|company|brand|store|website)\b/i.test(clean));
      if (wantsBusinessSetup) {
        setLaunchStudioOpen(true);
        const reply =
          "Opening your Zero-to-Live Launch Studio right here — pick your business mode, brand mark, build or plug in your website, configure SEO & socials, and launch your first campaign in 60 seconds.";
        setTurns((prev) => [
          ...prev,
          userTurn,
          {
            id: `k-launch-${Date.now()}`,
            role: "key",
            text: reply,
            tier: "code",
            latencyMs: 1,
            portalLinks: [
              { label: "Full Brand, Google & Socials Studio", href: "/app/brand-setup", tone: "amber" },
              { label: "30-Day Content & Ads ROI", href: "/app/brand-setup?step=campaigns", tone: "teal" },
              { label: "Phone Books, Runway & SaaS Savings", href: "/app/ceo-ops", tone: "amber" },
            ],
            timestamp: Date.now(),
          },
        ]);
        speakKeyReply(reply);
        return;
      }

      const res = evaluateVoidUtterance(clean, currentDraft);

      if (res.liveQuery) {
        setTurns((prev) => [...prev, userTurn]);
        void runLiveWorkspaceQuery(res.liveQuery);
        return;
      }

      if (res.handledBy === "needs-ai") {
        setTurns((prev) => [...prev, userTurn]);
        void askLocalOllama(clean);
        return;
      }

      if (res.shouldUndo) {
        setUndoStack((prev) => {
          if (prev.length === 0) return prev;
          const restored = prev[prev.length - 1];
          setActiveDraft(restored);
          return prev.slice(0, -1);
        });
      } else if (res.draftMutated) {
        if (res.shouldPushUndo) {
          setUndoStack((prev) => [...prev.slice(-12), currentDraft]);
        }
        setActiveDraft(res.nextDraft);
      }

      const keyTurn: LyricTurn = {
        id: `k-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "key",
        text: res.reply,
        tier: "code",
        latencyMs: res.latencyMs,
        portalLinks: res.portalLinks,
        timestamp: Date.now(),
      };

      setTurns((prev) => [...prev, userTurn, keyTurn]);
      speakKeyReply(res.reply);
    },
    [askLocalOllama, commitDraftToWorkspace, interruptKeySpeech, runLiveWorkspaceQuery, speakKeyReply],
  );

  useEffect(() => {
    handleUtteranceRef.current = handleUtterance;
  }, [handleUtterance]);

  const toggleListening = useCallback(() => {
    if (listening) {
      // Tapping Mic while speaking immediately commits the single stitched sentence!
      stopListening(true);
      return;
    }

    interruptKeySpeech();
    fireSensory("tick");

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      // Local Neural Whisper STT via MediaRecorder (works cleanly when browser SpeechRecognition is unavailable!)
      if (
        typeof navigator !== "undefined" &&
        navigator.mediaDevices?.getUserMedia &&
        typeof MediaRecorder !== "undefined"
      ) {
        void (async () => {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            streamRef.current = stream;
            recordedChunksRef.current = [];
            const mr = new MediaRecorder(stream);
            mediaRecorderRef.current = mr;
            mr.ondataavailable = (ev) => {
              if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
            };
            mr.onstop = () => {
              const chunks = recordedChunksRef.current;
              recordedChunksRef.current = [];
              mediaRecorderRef.current = null;
              stopAudioMeter();
              setListening(false);
              if (chunks.length === 0) return;
              const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
              setTranscribingLocal(true);
              const authToken = getStoredToken();
              void fetch("/api/key/void-stt", {
                method: "POST",
                headers: {
                  "Content-Type": blob.type || "audio/webm",
                  ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
                },
                body: blob,
              })
                .then((r) => r.json())
                .then((d: { ok?: boolean; text?: string }) => {
                  const text = (d.text ?? "").trim();
                  if (text) handleUtteranceRef.current(text);
                })
                .catch(() => {
                  // Ignore transient STT error
                })
                .finally(() => setTranscribingLocal(false));
            };
            mr.start();
            setListening(true);
            setInterimTranscript("Recording locally (tap mic again to send)…");
          } catch {
            setTurns((prev) => [
              ...prev,
              {
                id: `sys-${Date.now()}`,
                role: "key",
                text: "Microphone access requires HTTPS on mobile browsers (use Tailscale HTTPS) or type below.",
                tier: "code",
                timestamp: Date.now(),
              },
            ]);
          }
        })();
        return;
      }

      setTurns((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: "key",
          text: "Browser live speech recognition isn’t available on plain HTTP — type below or switch on Tailscale HTTPS for hands-free voice.",
          tier: "code",
          timestamp: Date.now(),
        },
      ]);
      return;
    }

    try {
      void duplexAudioRef.current?.startMicMonitor().then((armed) => setBargeInArmed(armed));
      speechFinalRef.current = "";
      speechLiveRef.current = "";
      setInterimTranscript("");

      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      rec.onresult = (ev) => {
        // Stitch ALL chunks across the turn into ONE single message (fixes Android Chrome word-splitting)
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const r = ev.results[i];
          const piece = r[0]?.transcript?.trim() ?? "";
          if (!piece) continue;
          if (r.isFinal) {
            speechFinalRef.current = mergeTranscriptChunk(speechFinalRef.current, piece);
          } else {
            interim = mergeTranscriptChunk(interim, piece);
          }
        }

        const combined = mergeTranscriptChunk(speechFinalRef.current, interim);
        if (!combined) return;

        // Hardware + lexical echo cancellation: drop KEY's own spoken audio if any leaked in
        if (
          isAcousticEcho({
            transcript: combined,
            lastKeySpokenText: lastKeySpokenTextRef.current,
            msSinceKeyFinishedSpeaking:
              keySpokeEndedAtRef.current > 0 ? Date.now() - keySpokeEndedAtRef.current : 99_999,
            isKeyCurrentlySpeaking: isKeySpeakingRef.current,
          })
        ) {
          speechFinalRef.current = "";
          speechLiveRef.current = "";
          setInterimTranscript("");
          return;
        }

        speechLiveRef.current = combined;
        setInterimTranscript(combined);

        // Reset smart silence timer so the entire multi-word sentence commits as ONE single turn
        if (speechCommitTimerRef.current !== null) {
          clearTimeout(speechCommitTimerRef.current);
        }
        const waitMs = computeEndOfTurnDebounceMs(combined);
        speechCommitTimerRef.current = setTimeout(() => {
          stopListening(true);
        }, waitMs);
      };
      rec.onerror = () => {
        stopListening(false);
      };
      rec.onend = () => {
        // If browser ended speech recognition after a natural pause, commit whatever was spoken ONCE
        const hasPending = Boolean(speechLiveRef.current.trim());
        stopListening(hasPending);
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
      void startAudioMeter();
    } catch {
      stopListening(false);
    }
  }, [interruptKeySpeech, listening, startAudioMeter, stopAudioMeter, stopListening]);

  const navigateTo = useCallback(
    (href: string, label?: string, forceFullPage = false) => {
      fireSensory("tap");
      interruptKeySpeech();
      stopListening(false);
      setAppsOpen(false);
      ensureTokenCookieMirror();

      // In slide-out drawer mode, close the drawer and navigate directly to the target page
      if (isDrawer && onNavigate) {
        onNavigate(href);
        return;
      }

      // Phase D Zero-Reload In-Place Workspace Sheet: inside authenticated /app/key/void,
      // open any /app/* tool in a live obsidian slide-over sheet so KEY's 3D canvas & chat never reload!
      if (!fullViewport && !forceFullPage && href.startsWith("/app/") && !href.startsWith("/app/key/void")) {
        const matchedRoute = VOID_VERIFIED_ROUTES.find((r) => r.href === href);
        setSheetLoaded(false);
        setSheetTarget({
          href,
          label: label || matchedRoute?.label?.replace(/^Open\s+/i, "") || "Workspace",
        });
        return;
      }

      if (navigatingHref === href) return;
      setNavigatingHref(href);
      if (typeof window !== "undefined") {
        window.location.assign(href);
        setTimeout(() => setNavigatingHref((curr) => (curr === href ? null : curr)), 12_000);
      }
    },
    [fullViewport, interruptKeySpeech, isDrawer, navigatingHref, onNavigate, stopListening],
  );
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const text = input;
    setInput("");
    handleUtterance(text);
  };

  const npcState: KeyNpcState = listening
    ? "listening"
    : thinkingLocal || savingDraft || transcribingLocal
      ? "thinking"
      : speaking
        ? "speaking"
        : activeDraft?.status === "approved"
          ? "confirmed"
          : "idle";

  return (
    <div
      className={cn(
        "relative flex flex-col w-full h-full max-w-full overflow-hidden bg-black text-[#faf8f5]",
        fullViewport
          ? "rounded-none sm:rounded-3xl sm:border sm:border-white/[0.08]"
          : "rounded-none border-0",
      )}
    >
      {/* Living Sovereign Aurora Void Atmosphere */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          animate={{
            opacity: listening ? 0.95 : speaking ? 0.85 : 0.65,
            scale: listening ? 1.08 : 1,
          }}
          transition={{ duration: 0.7, ease: "easeOut" }}
          className="absolute -top-36 right-[-14%] h-[480px] w-[620px] rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 48% at 55% 42%, rgba(20, 184, 166, 0.25) 0%, rgba(13, 148, 136, 0.08) 48%, transparent 74%)",
            transform: "rotate(-16deg)",
          }}
        />
        <motion.div
          animate={{
            opacity: speaking ? 0.95 : 0.72,
            scale: speaking ? 1.08 : 1,
          }}
          transition={{ duration: 0.7, ease: "easeOut" }}
          className="absolute -bottom-36 left-[-16%] h-[500px] w-[640px] rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 70% 46% at 46% 52%, rgba(249, 115, 22, 0.24) 0%, rgba(234, 88, 12, 0.08) 48%, transparent 74%)",
            transform: "rotate(-12deg)",
          }}
        />
      </div>

      {/* Minimal Floating Top Bar (ultra-slim inside AppShell so there are never double heavy headers) */}
      <div
        className={cn(
          "relative z-20 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-6",
          fullViewport ? "pt-3 pb-1.5" : "pt-1.5 pb-1",
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          {fullViewport && (
            <span className="text-xs sm:text-sm font-bold tracking-[0.16em] text-[#faf8f5] shrink-0">KEYFLOWOS</span>
          )}
          <span
            className={cn(
              "items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-500/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-teal-300 truncate",
              fullViewport && !listening && !speaking && !thinkingLocal && !savingDraft && !transcribingLocal
                ? "hidden sm:inline-flex"
                : "inline-flex",
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full shrink-0",
                listening ? "bg-teal-300 animate-ping" : speaking ? "bg-orange-400 animate-pulse" : "bg-teal-400",
              )}
            />
            {liveKitActive
              ? "LiveKit"
              : listening
                ? "Listening"
                : transcribingLocal
                  ? "Whisper"
                  : thinkingLocal
                    ? "Local AI"
                    : savingDraft
                      ? "Saving"
                      : speaking
                        ? "Speaking"
                        : "KEY"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-label="Interaction history and log"
            title="Interaction History & Action Log"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-neutral-300 hover:border-teal-400/40 hover:text-white transition-colors"
          >
            <Clock className="h-3.5 w-3.5 text-teal-300" />
          </button>
          {turns.length > 1 && (
            <button
              type="button"
              onClick={() => {
                interruptKeySpeech();
                ollamaAbortRef.current?.abort();
                const fresh = createFreshThread(INITIAL_TURNS[0]);
                setJournal((prev) => {
                  const next: KeyJournalState = {
                    ...prev,
                    activeThreadId: fresh.id,
                    threads: [fresh, ...prev.threads].slice(0, 25),
                  };
                  saveLocalJournal(getStoredBusinessId(), next);
                  return next;
                });
                setTurns(fresh.turns);
                setActiveDraft(null);
                setUndoStack([]);
                setStreamingText("");
              }}
              aria-label="Start new conversation"
              title="New chat (saves current thread in History)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-neutral-300 hover:text-white transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !voiceReplyEnabled;
              setVoiceReplyEnabled(next);
              if (!next) interruptKeySpeech();
            }}
            aria-label={voiceReplyEnabled ? "Mute KEY voice" : "Unmute KEY voice"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03] text-neutral-300 hover:text-white transition-colors"
          >
            {voiceReplyEnabled ? <Volume2 className="h-3.5 w-3.5 text-orange-400" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          <KeyVoidLiveKitButton
            businessId={getStoredBusinessId()}
            onAgentStateChange={(active, lkState) => {
              setLiveKitActive(active);
              setSpeaking(active && lkState === "speaking");
              setListening(active && lkState === "listening");
            }}
            onAttachRemoteAudio={(el) => duplexAudioRef.current?.attachOutputAudio(el)}
            onError={(msg) => {
              setTurns((prev) => [
                ...prev,
                {
                  id: `k-lk-${Date.now()}`,
                  role: "key",
                  text: msg,
                  tier: "code",
                  timestamp: Date.now(),
                },
              ]);
            }}
          />
          <button
            type="button"
            onClick={() => setLaunchStudioOpen((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors",
              launchStudioOpen
                ? "border-orange-400/55 bg-orange-500/18 text-orange-200"
                : "border-teal-400/30 bg-teal-500/10 text-teal-200 hover:border-orange-400/40",
            )}
            title="Zero-to-Live Brand, Website, SEO & Campaign Studio"
          >
            <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Launch</span>
          </button>
          <button
            type="button"
            onClick={() => setAppsOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-orange-400/35 hover:text-white transition-colors"
          >
            <Grid2X2 className="h-3.5 w-3.5 text-orange-400" />
            <span>Apps</span>
          </button>
        </div>
      </div>

      {/* Adaptive Stage: stacked vertically in portrait/desktop, 2-column side-by-side in Phone Landscape! */}
      <div
        className={cn(
          "relative z-10 flex-1 min-h-0 min-w-0 flex overflow-hidden",
          isLandscapeShort ? "flex-row" : "flex-col",
        )}
      >
        {/* Living Animated 3D Option A KEY with Height-Proportional Voice Rings */}
        <div
          className={cn(
            "relative flex flex-col items-center justify-center shrink-0 overflow-hidden",
            isLandscapeShort ? "w-[172px] sm:w-[212px] px-2 border-r border-white/[0.06]" : "py-5",
          )}
        >
          <div className="relative flex items-center justify-center">
            {/* Reactive sound-wave pulse rings */}
            <motion.div
              aria-hidden="true"
              animate={{
                scale: listening ? 1.12 + micLevel * 0.35 : speaking ? [1, 1.12, 1] : [1, 1.03, 1],
                opacity: listening ? 0.55 : speaking ? [0.22, 0.45, 0.22] : [0.1, 0.2, 0.1],
              }}
              transition={
                listening
                  ? { duration: 0.1 }
                  : { duration: speaking ? 1.4 : 4.2, repeat: Infinity, ease: "easeInOut" }
              }
              style={{ width: ringInnerPx, height: ringInnerPx }}
              className={cn(
                "pointer-events-none absolute rounded-full border",
                listening ? "border-teal-400/45" : "border-orange-400/30",
              )}
            />
            <motion.div
              aria-hidden="true"
              animate={{
                scale: listening ? 1.2 + micLevel * 0.45 : speaking ? [1.06, 1.2, 1.06] : [1.04, 1.1, 1.04],
                opacity: listening ? 0.28 : speaking ? [0.1, 0.22, 0.1] : [0.05, 0.12, 0.05],
              }}
              transition={
                listening
                  ? { duration: 0.12 }
                  : { duration: speaking ? 1.8 : 5.2, repeat: Infinity, ease: "easeInOut" }
              }
              style={{ width: ringOuterPx, height: ringOuterPx }}
              className="pointer-events-none absolute rounded-full border border-teal-400/20"
            />
            <div
              aria-hidden="true"
              style={{ width: orbSize + 24, height: orbSize + 24 }}
              className="pointer-events-none absolute rounded-full bg-[radial-gradient(circle_at_38%_38%,rgba(249,115,22,0.26),transparent_60%),radial-gradient(circle_at_68%_56%,rgba(20,184,166,0.22),transparent_64%)] blur-2xl"
            />
            <KeyHologram3DLazy
              size={orbSize}
              state={npcState}
              mood={listening ? "teal" : "amber"}
              preset="obsidian-void-keyhole"
              voiceLevel={micLevel}
              outputLevel={speaking ? 0.7 : 0}
              audioTelemetryRef={audioTelemetryRef}
              enableZoom={false}
            />
          </div>
          {(listening || speaking) && (
            <div className="mt-1">
              <KeyLiveAudioEqualizer
                telemetryRef={audioTelemetryRef}
                isListening={listening}
                isSpeaking={speaking}
                bargeInArmed={bargeInArmed}
              />
            </div>
          )}
        </div>

        {/* Right / Lower Column: Rising Lyrics Stream + Bounded Bottom Dock */}
        <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
          {/* Synced-Lyrics Rising Dialogue Stream (Fades Cleanly Into the Top, 100% Scrollable!) */}
          <div
            data-void-stream="true"
            className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 pb-2"
            style={{
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.4) 7%, black 18%, black 100%)",
              maskImage:
                "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.4) 7%, black 18%, black 100%)",
            }}
          >
            <div className="mx-auto max-w-2xl flex flex-col justify-end min-h-full gap-2.5 pt-5">
          {turns.map((turn, idx) => (
            <VoidLyricsTurnItem
              key={turn.id}
              turn={turn}
              distFromEnd={turns.length - 1 - idx}
              isCompactHeight={isCompactHeight}
              navigatingHref={navigatingHref}
              onRunPrompt={handleUtterance}
              onNavigate={navigateTo}
            />
          ))}

          {/* Zero-to-Live Brand, Website / Plug-In, SEO, Social & Campaign Launch Studio */}
          {launchStudioOpen && (
            <KeyLaunchStudioCard
              businessId={getStoredBusinessId()}
              onClose={() => setLaunchStudioOpen(false)}
              onOpenRoute={(href) => {
                setLaunchStudioOpen(false);
                navigateTo(href);
              }}
              onSaved={(summary) => {
                recordExecutedAction({
                  id: `launch-${Date.now()}`,
                  at: Date.now(),
                  kind: "launch_studio",
                  title: "Zero-to-Live Brand & Web Setup",
                  summary,
                  href: "/app/presence",
                });
                setTurns((prev) => [
                  ...prev,
                  {
                    id: `k-launch-saved-${Date.now()}`,
                    role: "key",
                    text: summary,
                    tier: "postgres",
                    engineLabel: "Postgres · live · $0",
                    portalLinks: [
                      { label: "Open Site & Store", href: "/app/presence", tone: "teal" },
                      { label: "Open Marketing", href: "/app/marketing", tone: "amber" },
                    ],
                    timestamp: Date.now(),
                  },
                ]);
              }}
            />
          )}

          {/* Live Streaming Single-Turn Voice Caption (all spoken words combine into ONE message) */}
          {interimTranscript && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-end text-right gap-1.5"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-teal-300">
                  You · speaking
                </span>
                <button
                  type="button"
                  onClick={() => stopListening(true)}
                  className="rounded-full border border-teal-400/40 bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-teal-200 hover:bg-teal-500/25 transition-colors"
                >
                  Send now
                </button>
              </div>
              <p className="max-w-[92%] text-lg sm:text-xl font-medium text-teal-200/95">
                “{interimTranscript}”
              </p>
            </motion.div>
          )}

          {/* Live Word-by-Word Streaming KEY Lyrics ($0 Local Ollama) */}
          {thinkingLocal && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-start text-left gap-1"
            >
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-teal-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                KEY · {streamingEngine}
              </span>
              {streamingText ? (
                <p
                  className={cn(
                    "max-w-full sm:max-w-[92%] break-words leading-snug tracking-[-0.015em] font-semibold text-[#faf8f5]",
                    isCompactHeight ? "text-sm sm:text-lg" : "text-base sm:text-2xl",
                  )}
                >
                  {streamingText}
                  <span
                    aria-hidden="true"
                    className="inline-block ml-1 h-4 w-1.5 align-middle rounded-full bg-orange-400 animate-pulse"
                  />
                </p>
              ) : (
                <p className="text-base sm:text-lg font-medium text-neutral-400 animate-pulse">
                  Listening to your workspace…
                </p>
              )}
            </motion.div>
          )}

          {/* Real-Time Live-Filling Patchable Draft Card */}
          <KeyVoidDraftCard
            draft={activeDraft}
            savingDraft={savingDraft}
            canUndo={undoStack.length > 0}
            copiedEmbed={copiedEmbed}
            onCopyEmbed={(snippet) => {
              void navigator.clipboard.writeText(snippet).catch(() => {});
              setCopiedEmbed(true);
              setTimeout(() => setCopiedEmbed(false), 1800);
            }}
            onApprove={(d) => void commitDraftToWorkspace(d)}
            onUndo={() => handleUtterance("Undo")}
            onDiscard={() => handleUtterance("Cancel")}
            onOpenPortal={(href) => navigateTo(href)}
          />

          <div ref={lyricsEndRef} />
        </div>
      </div>

      {/* Bottom Voice/Type Dock */}
      <div className="relative z-20 shrink-0 px-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-1.5 bg-gradient-to-t from-black via-black/90 to-transparent">
        <form
          onSubmit={handleSubmit}
          className="mx-auto max-w-2xl w-full flex items-center gap-1.5 sm:gap-2 rounded-full border border-white/[0.12] bg-[#08090d]/95 p-1.5 shadow-[0_20px_50px_-14px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
        >
          {/* Glowing Voice / Barge-In Mic Orb */}
          <button
            type="button"
            onClick={toggleListening}
            aria-label={listening ? "Stop listening" : "Talk to KEY"}
            className={cn(
              "relative flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full text-white transition-all active:scale-95",
              listening
                ? "bg-gradient-to-br from-teal-400 to-emerald-500 shadow-[0_0_28px_-2px_rgba(45,212,191,0.85)]"
                : "bg-gradient-to-br from-[#f97316] via-[#ea580c] to-teal-500 shadow-[0_0_24px_-4px_rgba(249,115,22,0.65)] hover:brightness-110",
            )}
          >
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => {
              if (speaking) interruptKeySpeech();
              setInput(e.target.value);
            }}
            placeholder={listening ? "Listening… speak naturally" : "Talk or type anything to KEY…"}
            className="flex-1 min-w-0 bg-transparent px-2 text-base sm:text-sm text-[#faf8f5] placeholder:text-neutral-500 outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send to KEY"
            className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-white text-black hover:bg-neutral-200 disabled:opacity-30 transition-all active:scale-95"
          >
            <ArrowUp className="h-4.5 w-4.5" />
          </button>
        </form>
      </div>
        </div>
      </div>
      {/* Extracted Overlays: Zero-Reload Workspace Sheet, Cross-Device History Log & All-Apps Portal */}
      <KeyVoidWorkspaceSheet
        target={sheetTarget}
        loaded={sheetLoaded}
        onLoaded={() => setSheetLoaded(true)}
        onClose={() => setSheetTarget(null)}
        onOpenFullScreen={(href, label) => navigateTo(href, label, true)}
      />
      <KeyVoidHistoryModal
        open={historyOpen}
        tab={historyTab}
        journal={journal}
        cloudSynced={cloudJournalSynced}
        onTabChange={setHistoryTab}
        onClose={() => setHistoryOpen(false)}
        onSelectThread={(thread) => {
          setJournal((prev) => {
            const next = { ...prev, activeThreadId: thread.id };
            saveLocalJournal(getStoredBusinessId(), next);
            return next;
          });
          setTurns(thread.turns);
          setHistoryOpen(false);
        }}
        onOpenRoute={(href) => navigateTo(href)}
      />
      <KeyVoidAppsModal
        open={appsOpen}
        query={appsQuery}
        onQueryChange={setAppsQuery}
        onClose={() => setAppsOpen(false)}
        onRunPrompt={(prompt) => handleUtterance(prompt)}
        onNavigate={(href) => navigateTo(href)}
      />
    </div>
  );
}
