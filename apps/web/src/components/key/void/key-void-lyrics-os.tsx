"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Grid2X2,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Rocket,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import {
  createInitialAudioTelemetry,
  KeyDuplexAudioController,
  type KeyAudioTelemetry,
} from "@/lib/key-void/audio-duplex-engine";
import {
  InlineCashflowPulseCard,
  InlineContactDeckCard,
  KeyLiveAudioEqualizer,
} from "@/components/key/void/key-void-micro-apps";
import { KeyLaunchStudioCard } from "@/components/key/void/key-launch-studio-card";
import {
  buildVoidDraftFromAiAction,
  evaluateVoidUtterance,
  parseVoidAmount,
  resolveVoidDueDateIso,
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
  pickNaturalVoice,
  stripStreamControlTags,
} from "@/lib/key-void/voice-tts-queue";
import {
  appendActionRecord,
  createFreshThread,
  loadLocalJournal,
  logInteractionToServer,
  saveLocalJournal,
  upsertThreadTurns,
  type KeyJournalState,
  type LoggedActionRecord,
  type PersistedTurn,
} from "@/lib/key-void/key-interaction-journal";
import { apiPost } from "@/lib/client/transport";
import { createInvoice, createProduct } from "@/lib/client/crm-custom-fields-bookings";
import { createQuote } from "@/lib/client/quotes-identity-services";
import { createExpense, fetchExpenseSummary } from "@/lib/client/expenses-ai-chat";
import { addContactNote, createContact, fetchBookings, fetchContacts, fetchInvoices, fetchProducts } from "@/lib/client/crm-contacts";
import { ensureTokenCookieMirror, ensureWorkspace, getStoredBusinessId, getStoredToken } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { fireSensory } from "@/lib/sensory/sensory-engine";

type LyricTurn = PersistedTurn;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const VOID_RUN_ACTIONS = [
  { label: "Create Invoice", prompt: "Invoice Marcus Grant $3,400 for brand strategy due Friday" },
  { label: "Create Quote", prompt: "Quote Sarah Chen $5,200 for website launch" },
  { label: "Remind Unpaid", prompt: "Who owes me money and draft a WhatsApp reminder" },
  { label: "Mark Invoice Paid", prompt: "Mark unpaid invoice paid" },
  { label: "Add Product", prompt: "Add product Brand Audit for $1,200" },
  { label: "Log Expense", prompt: "Log $450 fuel expense" },
  { label: "Add Customer", prompt: "Add customer Maya Singh maya@brand.co 868-555-0192" },
  { label: "Log CRM Note", prompt: "Note on Marcus Grant: confirmed Friday delivery" },
  { label: "Money Snapshot", prompt: "How's my money?" },
  { label: "Unpaid Invoices", prompt: "Show my unpaid invoices" },
  { label: "My Customers", prompt: "Show my customers" },
  { label: "Business Pulse", prompt: "Give me a business overview" },
] as const;

const INITIAL_TURNS: LyricTurn[] = [
  {
    id: "welcome-1",
    role: "key",
    text: "I’m KEY. Talk to me or type anything — I’ll fill forms live, adapt if you interrupt, or take you straight to any tool in KEYFLOWOS.",
    tier: "code",
    latencyMs: 0.4,
    portalLinks: [
      { label: "Today", href: "/app/command-center", tone: "amber" },
      { label: "Store & Website", href: "/app/store", tone: "teal" },
      { label: "Money", href: "/app/money", tone: "amber" },
    ],
    timestamp: Date.now(),
  },
];


function speakWithBargeIn(
  text: string,
  enabled: boolean,
  onStart: () => void,
  onEnd: () => void,
  queueMode = false,
) {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const clean = stripStreamControlTags(text);
  if (!clean) return;
  try {
    if (!queueMode) {
      window.speechSynthesis.cancel();
    }
    const utter = new SpeechSynthesisUtterance(clean);
    const voice = pickNaturalVoice(window.speechSynthesis.getVoices());
    if (voice) utter.voice = voice;
    utter.rate = 1.04;
    utter.pitch = 1.0;
    utter.onstart = onStart;
    utter.onend = onEnd;
    utter.onerror = onEnd;
    window.speechSynthesis.speak(utter);
  } catch {
    onEnd();
  }
}

export function KeyVoidLyricsOS({ fullViewport = false }: { fullViewport?: boolean }) {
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
    });
  }, []);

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

  // Viewport + orientation + mobile virtual-keyboard aware sizing
  const effectiveHeight = fullViewport ? viewport.height : Math.max(260, viewport.height - 56);
  const isLandscapeShort = viewport.width >= 560 && effectiveHeight < 500;
  const isCompactHeight = effectiveHeight < 500;
  const isNarrow = viewport.width < 640;
  const orbSize = isLandscapeShort
    ? Math.min(120, Math.max(82, Math.floor(effectiveHeight * 0.34)))
    : isCompactHeight
      ? 60
      : isNarrow
        ? Math.min(124, Math.max(80, Math.floor(effectiveHeight * 0.16)))
        : Math.min(168, Math.max(108, Math.floor(effectiveHeight * 0.19)));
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
          const res = await fetch("/api/key/void-tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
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
      const getField = (key: string) => draft.fields.find((f) => f.key === key)?.value ?? "";

      // Website plug-in & growth drafts don't need a DB write first
      if (draft.kind === "website_plugin") {
        if (draft.embedSnippet && typeof navigator !== "undefined" && navigator.clipboard) {
          void navigator.clipboard.writeText(draft.embedSnippet).catch(() => {});
          setCopiedEmbed(true);
          setTimeout(() => setCopiedEmbed(false), 1800);
        }
        setActiveDraft({ ...draft, status: "approved" });
        const reply = draft.embedSnippet
          ? "Copied your 1-line website plug-in snippet. Drop it on your site or open Store & Website studio below."
          : "Website & Store studio is ready to launch — tap below to open it.";
        setTurns((prev) => [
          ...prev,
          {
            id: `k-save-${Date.now()}`,
            role: "key",
            text: reply,
            tier: "code",
            portalLinks: [{ label: "Open Store & Website", href: "/app/store", tone: "teal" }],
            timestamp: Date.now(),
          },
        ]);
        speakKeyReply(reply);
        return;
      }

      if (draft.kind === "campaign" || draft.kind === "outreach") {
        setActiveDraft({ ...draft, status: "approved" });
        const target = draft.portalLink ?? { label: "Open Marketing & Socials", href: "/app/communicate/campaigns", tone: "teal" as const };
        const reply = `Staged "${draft.title}". Tap below to launch it in your workspace.`;
        setTurns((prev) => [
          ...prev,
          {
            id: `k-save-${Date.now()}`,
            role: "key",
            text: reply,
            tier: "code",
            portalLinks: [target],
            timestamp: Date.now(),
          },
        ]);
        speakKeyReply(reply);
        return;
      }

      // Invoice & Expense drafts write REAL records to Postgres via the authenticated NestJS API!
      const token = getStoredToken();
      if (!token) {
        const reply = "You’re in public preview mode — sign in once so I can save this directly into your live Postgres database.";
        setTurns((prev) => [
          ...prev,
          {
            id: `k-auth-${Date.now()}`,
            role: "key",
            text: reply,
            tier: "code",
            portalLinks: [{ label: "Sign In to KEYFLOWOS", href: "/auth/login?from=%2Fapp%2Fkey%2Fvoid", tone: "amber" }],
            timestamp: Date.now(),
          },
        ]);
        speakKeyReply(reply);
        return;
      }

      setSavingDraft(true);
      const t0 = Date.now();
      try {
        let businessId = getStoredBusinessId();
        if (!businessId) {
          businessId = await ensureWorkspace();
        }
        if (!businessId) {
          throw new Error("No active workspace found — open Today once to select your business.");
        }

        if (draft.kind === "invoice") {
          const clientName = getField("client") || "Client";
          const itemDesc = getField("item") || "Services";
          const amount = parseVoidAmount(getField("amount")) ?? 0;
          if (amount <= 0) {
            throw new Error("Invoice amount must be greater than 0.");
          }
          const dueIso = resolveVoidDueDateIso(getField("due") || "Friday");
          const hasVat = draft.fields.some((f) => f.key === "tax");
          const channel = getField("channel") || "Email";

          // Resolve or create a real Contact in Postgres so the invoice links cleanly
          let contactId: string | undefined;
          const existing = await fetchContacts(businessId, { search: clientName });
          const matched = existing.data?.contacts?.find((c) => {
            const full = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim().toLowerCase();
            return full === clientName.toLowerCase() || (c.displayName ?? "").toLowerCase() === clientName.toLowerCase();
          });
          if (matched?.id) {
            contactId = matched.id;
          } else {
            const parts = clientName.trim().split(/\s+/);
            const firstName = parts[0] || clientName;
            const lastName = parts.slice(1).join(" ") || undefined;
            const createdContact = await createContact({
              businessId,
              firstName,
              lastName,
              source: "key-void",
            });
            contactId = createdContact.data?.id;
          }

          const invRes = await createInvoice({
            businessId,
            contactId,
            items: [{ description: itemDesc, quantity: 1, unitPrice: amount }],
            dueDate: dueIso,
            taxRate: hasVat ? 12.5 : undefined,
            notes: `Created via KEYFLOWOS KEY (preferred delivery: ${channel})`,
            idempotencyKey: draft.id,
          });

          if (invRes.error || !invRes.data) {
            throw new Error(invRes.error || "Could not create invoice.");
          }

          const inv = invRes.data;
          const invHref = `/app/commerce/invoices/${encodeURIComponent(inv.id)}`;
          const invLabel = inv.invoiceNumber ? `Open Invoice #${inv.invoiceNumber}` : "Open Saved Invoice";
          const reply = `Saved real invoice ${inv.invoiceNumber ? `#${inv.invoiceNumber} ` : ""}for ${clientName} in your database ($0 AI spend).`;

          recordExecutedAction({
            id: draft.id,
            at: Date.now(),
            kind: "invoice",
            title: inv.invoiceNumber ? `Invoice #${inv.invoiceNumber}` : `Invoice · ${clientName}`,
            summary: `${getField("amount")} for ${clientName}`,
            recordId: inv.id,
            href: invHref,
          });

          setActiveDraft({
            ...draft,
            status: "approved",
            portalLink: { label: invLabel, href: invHref, tone: "amber" },
          });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · saved · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [
                { label: invLabel, href: invHref, tone: "amber" },
                { label: "All Invoices", href: "/app/commerce/invoices", tone: "teal" },
              ],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (draft.kind === "quote") {
          const clientName = getField("client") || "Client";
          const itemDesc = getField("item") || "Project Scope";
          const amount = parseVoidAmount(getField("amount")) ?? 0;
          if (amount <= 0) throw new Error("Quote amount must be greater than 0.");
          const expiryIso = resolveVoidDueDateIso(getField("due") || "Next week");
          const hasVat = draft.fields.some((f) => f.key === "tax");
          const channel = getField("channel") || "WhatsApp";

          let contactId: string | undefined;
          const existing = await fetchContacts(businessId, { search: clientName });
          const matched = existing.data?.contacts?.find((c) => {
            const full = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim().toLowerCase();
            return full === clientName.toLowerCase() || (c.displayName ?? "").toLowerCase() === clientName.toLowerCase();
          });
          if (matched?.id) {
            contactId = matched.id;
          } else {
            const parts = clientName.trim().split(/\s+/);
            const createdContact = await createContact({
              businessId,
              firstName: parts[0] || clientName,
              lastName: parts.slice(1).join(" ") || undefined,
              source: "key-void",
            });
            contactId = createdContact.data?.id;
          }
          if (!contactId) throw new Error("Could not resolve or create a customer for this quote.");

          const qtRes = await createQuote({
            businessId,
            contactId,
            items: [{ description: itemDesc, quantity: 1, unitPrice: amount }],
            expiryDate: expiryIso,
            taxRate: hasVat ? 12.5 : undefined,
            notes: `Created via KEYFLOWOS KEY (preferred delivery: ${channel})`,
            idempotencyKey: draft.id,
          });
          if (qtRes.error || !qtRes.data) {
            throw new Error(qtRes.error || "Could not create quote.");
          }

          const reply = `Saved real quote ${qtRes.data.quoteNumber ? `#${qtRes.data.quoteNumber} ` : ""}for ${clientName} in Postgres ($0 AI spend).`;
          setActiveDraft({
            ...draft,
            status: "approved",
            portalLink: { label: "Open Sales & Quotes", href: "/app/commerce", tone: "amber" },
          });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · saved · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [{ label: "Open Sales & Quotes", href: "/app/commerce", tone: "amber" }],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (draft.kind === "contact") {
          const clientName = getField("client") || "New Customer";
          const rawEmail = getField("email");
          const rawPhone = getField("phone");
          const email = rawEmail.includes("@") ? rawEmail : undefined;
          const phone = /\d{7}/.test(rawPhone.replace(/\D/g, "")) ? rawPhone : undefined;
          const channel = getField("channel") || undefined;
          const parts = clientName.trim().split(/\s+/);
          const ctRes = await createContact({
            businessId,
            firstName: parts[0] || clientName,
            lastName: parts.slice(1).join(" ") || undefined,
            email,
            phone,
            preferredChannel: channel,
            source: "key-void",
          });
          if (ctRes.error || !ctRes.data) {
            throw new Error(ctRes.error || "Could not save customer.");
          }
          const contactHref = `/app/crm/contacts/${encodeURIComponent(ctRes.data.id)}`;
          const reply = `Saved ${clientName} into your live Postgres CRM ($0 AI spend).`;
          setActiveDraft({
            ...draft,
            status: "approved",
            portalLink: { label: `Open ${clientName}`, href: contactHref, tone: "teal" },
          });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · saved · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [
                { label: `Open ${clientName}`, href: contactHref, tone: "teal" },
                { label: "All Customers", href: "/app/crm/contacts", tone: "amber" },
              ],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (draft.kind === "mark_paid") {
          const invoiceId = draft.meta?.invoiceId;
          const invoiceLabel = getField("invoice") || "Invoice";
          const amount = parseVoidAmount(getField("amount")) ?? 0;
          const method = getField("method") || "Bank Transfer";
          if (!invoiceId || amount <= 0) {
            throw new Error("Missing invoice ID or valid payment amount.");
          }
          const payRes = await apiPost({
            path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/payments`,
            body: {
              amount,
              method,
              notes: "Recorded via KEYFLOWOS KEY",
              idempotencyKey: draft.id,
            },
          });
          if (payRes.error) {
            throw new Error(payRes.error);
          }
          const invHref = `/app/commerce/invoices/${encodeURIComponent(invoiceId)}`;
          const reply = `Payment recorded — ${invoiceLabel} (${getField("amount")} via ${method}) is now logged in Postgres ($0 AI spend).`;
          recordExecutedAction({
            id: draft.id,
            at: Date.now(),
            kind: "mark_paid",
            title: `Paid · ${invoiceLabel}`,
            summary: `${getField("amount")} via ${method}`,
            recordId: invoiceId,
            href: invHref,
          });
          setActiveDraft({ ...draft, status: "approved", portalLink: { label: `Open ${invoiceLabel}`, href: invHref, tone: "amber" } });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · paid · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [{ label: `Open ${invoiceLabel}`, href: invHref, tone: "amber" }],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (draft.kind === "whatsapp_reminder") {
          const clientName = getField("client") || "Customer";
          const message = getField("message") || "Friendly reminder about your open invoice.";
          const phoneDigits = (draft.meta?.phone || getField("phone") || "").replace(/\D/g, "");
          const contactId = draft.meta?.contactId;

          if (contactId) {
            await addContactNote(contactId, `WhatsApp payment reminder staged via KEY: "${message}"`, businessId, "key-void");
          }
          if (typeof navigator !== "undefined" && navigator.clipboard) {
            void navigator.clipboard.writeText(message).catch(() => {});
          }
          const waHref = buildWhatsAppLink({
            to: phoneDigits || undefined,
            text: message,
            country: ownBusinessCountry(),
          });

          recordExecutedAction({
            id: draft.id,
            at: Date.now(),
            kind: "whatsapp_reminder",
            title: `WhatsApp Reminder · ${clientName}`,
            summary: `${getField("invoice")} (${getField("amount")}) logged to CRM`,
            recordId: contactId,
            href: contactId ? `/app/crm/contacts/${encodeURIComponent(contactId)}` : "/app/commerce/invoices",
          });
          if (typeof window !== "undefined") {
            window.open(waHref, "_blank", "noopener,noreferrer");
          }
          const reply = `Copied reminder for ${clientName}, logged it to your CRM timeline, and opened WhatsApp ready to send.`;
          setActiveDraft({ ...draft, status: "approved" });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "CRM logged · WhatsApp ready · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [
                { label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" },
                { label: "Open Customers", href: "/app/crm/contacts", tone: "teal" },
              ],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (draft.kind === "product") {
          const name = getField("name") || "New Offering";
          const price = parseVoidAmount(getField("amount")) ?? 0;
          const category = getField("category") || "PRODUCT";
          if (price <= 0) throw new Error("Product price must be greater than 0.");
          const prodRes = await createProduct({
            businessId,
            name,
            price,
            category,
            isActive: true,
          });
          if (prodRes.error || !prodRes.data) {
            throw new Error(prodRes.error || "Could not create product.");
          }
          recordExecutedAction({
            id: draft.id,
            at: Date.now(),
            kind: "product",
            title: `Added ${name}`,
            summary: `${getField("amount")} (${category})`,
            recordId: prodRes.data.id,
            href: "/app/store?tab=catalog",
          });
          const reply = `Added "${name}" (${getField("amount")}) to your live Postgres catalog ($0 AI spend).`;
          setActiveDraft({ ...draft, status: "approved" });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · saved · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [{ label: "Open Products & Catalog", href: "/app/store?tab=catalog", tone: "amber" }],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (draft.kind === "contact_note") {
          const clientName = getField("client") || "Customer";
          const noteBody = getField("note") || "Logged via KEY";
          const existing = await fetchContacts(businessId, { search: clientName });
          const matched = existing.data?.contacts?.[0];
          if (!matched?.id) {
            throw new Error(`Could not find "${clientName}" in your CRM — add them first or check the spelling.`);
          }
          const noteRes = await addContactNote(matched.id, noteBody, businessId, "key-void");
          if (noteRes.error) {
            throw new Error(noteRes.error);
          }
          const contactHref = `/app/crm/contacts/${encodeURIComponent(matched.id)}`;
          recordExecutedAction({
            id: draft.id,
            at: Date.now(),
            kind: "contact_note",
            title: `CRM Note · ${clientName}`,
            summary: noteBody.slice(0, 80),
            recordId: matched.id,
            href: contactHref,
          });
          const reply = `Saved that note onto ${clientName}’s live CRM timeline ($0 AI spend).`;
          setActiveDraft({ ...draft, status: "approved", portalLink: { label: `Open ${clientName}`, href: contactHref, tone: "teal" } });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · saved · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [{ label: `Open ${clientName}`, href: contactHref, tone: "teal" }],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (draft.kind === "expense") {
          const category = getField("category") || "Operating Expense";
          const amount = parseVoidAmount(getField("amount")) ?? 0;
          if (amount <= 0) {
            throw new Error("Expense amount must be greater than 0.");
          }
          const expRes = await createExpense(businessId, {
            description: category,
            amount,
            date: new Date().toISOString().slice(0, 10),
            notes: "Logged via KEYFLOWOS KEY",
          });

          if (expRes.error || !expRes.data) {
            throw new Error(expRes.error || "Could not log expense.");
          }

          const reply = `Logged real ${getField("amount")} expense (${category}) in Postgres ($0 AI spend).`;
          recordExecutedAction({
            id: draft.id,
            at: Date.now(),
            kind: "expense",
            title: `Expense · ${category}`,
            summary: getField("amount"),
            recordId: expRes.data.id,
            href: "/app/money/expenses",
          });
          setActiveDraft({
            ...draft,
            status: "approved",
            portalLink: { label: "Open Expenses", href: "/app/money/expenses", tone: "amber" },
          });
          setTurns((prev) => [
            ...prev,
            {
              id: `k-pg-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · saved · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [{ label: "Open Expenses", href: "/app/money/expenses", tone: "amber" }],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Save failed";
        const reply = `Couldn’t save yet: ${msg}`;
        setTurns((prev) => [
          ...prev,
          {
            id: `k-err-${Date.now()}`,
            role: "key",
            text: reply,
            tier: "code",
            portalLinks: [{ label: "Sign In", href: "/auth/login?from=%2Fapp%2Fkey%2Fvoid", tone: "amber" }],
            timestamp: Date.now(),
          },
        ]);
      } finally {
        setSavingDraft(false);
      }
    },
    [recordExecutedAction, savingDraft, speakKeyReply],
  );

  const runLiveWorkspaceQuery = useCallback(
    async (query: VoidLiveQueryRequest) => {
      const token = getStoredToken();
      if (!token) {
        const reply = "Sign in once to pull your live Postgres numbers right here with KEY.";
        setTurns((prev) => [
          ...prev,
          {
            id: `k-q-auth-${Date.now()}`,
            role: "key",
            text: reply,
            tier: "code",
            portalLinks: [{ label: "Sign In to KEYFLOWOS", href: "/auth/login?from=%2Fapp%2Fkey%2Fvoid", tone: "amber" }],
            timestamp: Date.now(),
          },
        ]);
        return;
      }

      const t0 = Date.now();
      try {
        let businessId = getStoredBusinessId();
        if (!businessId) businessId = await ensureWorkspace();
        if (!businessId) throw new Error("No active workspace selected.");

        const fmtMoney = (n: number) => `TT$${Math.round(n).toLocaleString("en-TT")}`;

        if (query.kind === "mark_invoice_paid_lookup" || query.kind === "overdue_reminder_chain") {
          const [invRes, ctRes] = await Promise.all([
            fetchInvoices(businessId),
            fetchContacts(businessId),
          ]);
          const all = invRes.data ?? [];
          const unpaid = all.filter((inv) => {
            const s = (inv.status ?? "").toUpperCase();
            return s !== "PAID" && s !== "VOID" && s !== "CANCELLED";
          });
          if (unpaid.length === 0) {
            const reply = "Great news — you have zero unpaid invoices right now.";
            setTurns((prev) => [
              ...prev,
              {
                id: `k-q-none-${Date.now()}`,
                role: "key",
                text: reply,
                tier: "postgres",
                engineLabel: "Postgres · live · $0",
                latencyMs: Date.now() - t0,
                portalLinks: [{ label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" }],
                timestamp: Date.now(),
              },
            ]);
            speakKeyReply(reply);
            return;
          }

          const contacts = ctRes.data?.contacts ?? [];
          const needle = (query.search ?? "").toLowerCase();
          const chosen =
            (needle
              ? unpaid.find((inv) => {
                  const num = (inv.invoiceNumber ?? "").toLowerCase();
                  const ct = contacts.find((c) => c.id === inv.contactId);
                  const cname = `${ct?.firstName ?? ""} ${ct?.lastName ?? ""} ${ct?.displayName ?? ""}`.toLowerCase();
                  return num.includes(needle) || inv.id.toLowerCase().includes(needle) || cname.includes(needle);
                })
              : null) ?? unpaid.sort((a, b) => Number(b.total ?? 0) - Number(a.total ?? 0))[0];

          const ct = contacts.find((c) => c.id === chosen.contactId);
          const clientName =
            (`${ct?.firstName ?? ""} ${ct?.lastName ?? ""}`.trim() || ct?.displayName || ct?.email || "Customer");
          const invLabel = chosen.invoiceNumber ? `Invoice #${chosen.invoiceNumber}` : `Invoice ${chosen.id.slice(0, 6)}`;
          const amtNum = query.amount ?? Number(chosen.total ?? 0);

          if (query.kind === "mark_invoice_paid_lookup") {
            const method = query.method
              ? query.method.charAt(0).toUpperCase() + query.method.slice(1).toLowerCase()
              : "Bank Transfer";
            const draft: VoidDraftCard = {
              id: `draft-paid-${chosen.id}-${Date.now()}`,
              kind: "mark_paid",
              title: `Record Payment · ${invLabel}`,
              subtitle: "Interrupt to change method (cash, card, WiPay) or tap Approve to mark paid in Postgres",
              status: "ready",
              fields: [
                { key: "invoice", label: "Invoice", value: invLabel, justUpdated: true },
                { key: "client", label: "Customer", value: clientName, justUpdated: true },
                { key: "amount", label: "Amount", value: fmtMoney(amtNum), justUpdated: true },
                { key: "method", label: "Payment Method", value: method, justUpdated: true },
              ],
              primaryActionLabel: "Approve & Mark Paid",
              portalLink: { label: `Open ${invLabel}`, href: `/app/commerce/invoices/${encodeURIComponent(chosen.id)}`, tone: "amber" },
              meta: { invoiceId: chosen.id },
            };
            setUndoStack((prev) => [...prev.slice(-12), activeDraftRef.current]);
            setActiveDraft(draft);
            const reply = `Found ${invLabel} for ${clientName} (${fmtMoney(amtNum)}). Say a different payment method or tap Approve to record payment.`;
            setTurns((prev) => [
              ...prev,
              {
                id: `k-q-mp-${Date.now()}`,
                role: "key",
                text: reply,
                tier: "postgres",
                engineLabel: "Postgres · chained · $0",
                latencyMs: Date.now() - t0,
                portalLinks: [draft.portalLink!],
                timestamp: Date.now(),
              },
            ]);
            speakKeyReply(reply);
            return;
          }

          // Multi-step chain: Overdue invoice + customer phone -> editable WhatsApp reminder
          const phone = ct?.phone || "No phone on file (will open WhatsApp picker)";
          const msg = `Hi ${clientName}, just a quick reminder regarding ${invLabel} for ${fmtMoney(amtNum)}. Let me know if you need any details to settle it — thank you!`;
          const draft: VoidDraftCard = {
            id: `draft-wa-${chosen.id}-${Date.now()}`,
            kind: "whatsapp_reminder",
            title: `WhatsApp Reminder · ${clientName}`,
            subtitle: "Chained from Postgres — say 'make it friendlier' or 'make it firmer', or tap Approve to log & open WhatsApp",
            status: "ready",
            fields: [
              { key: "client", label: "Customer", value: clientName, justUpdated: true },
              { key: "invoice", label: "Invoice", value: invLabel, justUpdated: true },
              { key: "amount", label: "Balance", value: fmtMoney(amtNum), justUpdated: true },
              { key: "phone", label: "WhatsApp", value: phone, justUpdated: true },
              { key: "message", label: "Message", value: msg, justUpdated: true },
            ],
            primaryActionLabel: "Approve, Log CRM & Open WhatsApp",
            portalLink: { label: `Open ${invLabel}`, href: `/app/commerce/invoices/${encodeURIComponent(chosen.id)}`, tone: "teal" },
            meta: {
              invoiceId: chosen.id,
              contactId: ct?.id ?? "",
              phone: ct?.phone ?? "",
            },
          };
          setUndoStack((prev) => [...prev.slice(-12), activeDraftRef.current]);
          setActiveDraft(draft);
          const reply = `Chained ${invLabel} for ${clientName} (${fmtMoney(amtNum)}) and drafted your WhatsApp reminder. Say 'make it friendlier' or tap Approve to send.`;
          setTurns((prev) => [
            ...prev,
            {
              id: `k-q-wa-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · 2-step chain · $0",
              latencyMs: Date.now() - t0,
              portalLinks: [draft.portalLink!],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (query.kind === "unpaid_invoices") {
          const invRes = await fetchInvoices(businessId);
          const all = invRes.data ?? [];
          const unpaid = all.filter((inv) => {
            const s = (inv.status ?? "").toUpperCase();
            return s !== "PAID" && s !== "VOID" && s !== "CANCELLED";
          });
          const totalDue = unpaid.reduce((sum, inv) => sum + Number(inv.total ?? 0), 0);
          const reply =
            unpaid.length > 0
              ? `You have ${unpaid.length} unpaid invoice${unpaid.length === 1 ? "" : "s"} totaling ${fmtMoney(totalDue)}. Tap Mark Paid or Remind right below.`
              : "You have zero unpaid invoices right now — everything is settled.";
          setTurns((prev) => [
            ...prev,
            {
              id: `k-q-inv-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · live · $0",
              latencyMs: Date.now() - t0,
              liveCard: {
                title: "Unpaid Invoices",
                badge: `${unpaid.length} open`,
                stats: [
                  { label: "Outstanding", value: fmtMoney(totalDue), tone: "amber" },
                  { label: "Total Invoices", value: String(all.length), tone: "teal" },
                ],
                rows: unpaid.slice(0, 4).map((inv) => {
                  const ref = inv.invoiceNumber || inv.id.slice(0, 6);
                  return {
                    title: inv.invoiceNumber ? `Invoice #${inv.invoiceNumber}` : `Invoice ${inv.id.slice(0, 6)}`,
                    subtitle: `${inv.status ?? "OPEN"}${inv.dueDate ? ` · Due ${inv.dueDate.slice(0, 10)}` : ""}`,
                    value: fmtMoney(Number(inv.total ?? 0)),
                    href: `/app/commerce/invoices/${encodeURIComponent(inv.id)}`,
                    runPrompt: `Mark invoice #${ref} paid`,
                    runLabel: "Mark Paid",
                    secondaryPrompt: `Remind unpaid invoice #${ref} on WhatsApp`,
                    secondaryLabel: "Remind",
                  };
                }),
              },
              portalLinks: [{ label: "Open All Invoices", href: "/app/commerce/invoices", tone: "amber" }],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (query.kind === "money_summary") {
          const [invRes, expRes] = await Promise.all([
            fetchInvoices(businessId),
            fetchExpenseSummary(businessId, "30d"),
          ]);
          const all = invRes.data ?? [];
          const paid = all.filter((i) => (i.status ?? "").toUpperCase() === "PAID").reduce((s, i) => s + Number(i.total ?? 0), 0);
          const unpaidRows = all.filter((i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()));
          const unpaid = unpaidRows.reduce((s, i) => s + Number(i.total ?? 0), 0);
          const exp30 = Number(expRes.data?.total ?? 0);
          const reply = `Live pulse: ${fmtMoney(paid)} collected, ${fmtMoney(unpaid)} unpaid, and ${fmtMoney(exp30)} in 30-day expenses.`;
          setTurns((prev) => [
            ...prev,
            {
              id: `k-q-mon-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · live · $0",
              latencyMs: Date.now() - t0,
              cashflowMicroApp: {
                paidTotal: paid,
                unpaidTotal: unpaid,
                expenses30d: exp30,
                unpaidCount: unpaidRows.length,
                currency: "TT$",
              },
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (query.kind === "customers") {
          const ctRes = await fetchContacts(businessId, query.search ? { search: query.search } : undefined);
          const contacts = ctRes.data?.contacts ?? [];
          const totalCount =
            ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
              ? (ctRes.data as { total: number }).total
              : contacts.length;
          const reply =
            totalCount > 0
              ? query.search
                ? `Found ${totalCount} contact${totalCount === 1 ? "" : "s"} matching "${query.search}".`
                : `You have ${totalCount} contact${totalCount === 1 ? "" : "s"} in your CRM. Tap Invoice or WhatsApp next to anyone right here.`
              : query.search
                ? `No contacts matched "${query.search}" in your CRM.`
                : "You currently have 0 contacts in your CRM — say 'Add customer Maya Singh' to create your first one right here.";
          setTurns((prev) => [
            ...prev,
            {
              id: `k-q-ct-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · live · $0",
              latencyMs: Date.now() - t0,
              contactDeckMicroApp: {
                totalCount,
                contacts: contacts.slice(0, 5).map((c) => ({
                  id: c.id,
                  name: `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.displayName || c.email || "Customer",
                  subtitle: c.email || c.phone || c.status || "Contact",
                  phone: c.phone ?? undefined,
                })),
              },
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (query.kind === "products") {
          const prodRes = await fetchProducts(businessId);
          const products = prodRes.data ?? [];
          const reply =
            products.length > 0
              ? `You have ${products.length} product${products.length === 1 ? "" : "s"} and service${products.length === 1 ? "" : "s"} in your catalog.`
              : "You currently have 0 products or services in your catalog — open Products & Catalog to add your first offering.";
          setTurns((prev) => [
            ...prev,
            {
              id: `k-q-pr-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · live · $0",
              latencyMs: Date.now() - t0,
              liveCard: {
                title: "Products & Services",
                badge: `${products.length} listed`,
                rows: products.slice(0, 4).map((p) => ({
                  title: p.name,
                  subtitle: p.category || "Offering",
                  value: typeof p.price === "number" ? fmtMoney(p.price) : undefined,
                  href: "/app/store?tab=catalog",
                })),
              },
              portalLinks: [{ label: "Open Products & Catalog", href: "/app/store?tab=catalog", tone: "amber" }],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (query.kind === "business_overview") {
          const [ctRes, invRes, expRes, bkRes, prodRes] = await Promise.all([
            fetchContacts(businessId),
            fetchInvoices(businessId),
            fetchExpenseSummary(businessId, "30d"),
            fetchBookings(businessId),
            fetchProducts(businessId),
          ]);
          const contacts = ctRes.data?.contacts ?? [];
          const contactCount =
            ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
              ? (ctRes.data as { total: number }).total
              : contacts.length;
          const invoices = invRes.data ?? [];
          const unpaidCount = invoices.filter((i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase())).length;
          const unpaidTotal = invoices
            .filter((i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()))
            .reduce((s, i) => s + Number(i.total ?? 0), 0);
          const exp30 = Number(expRes.data?.total ?? 0);
          const bookingCount = (bkRes.data ?? []).length;
          const productCount = (prodRes.data ?? []).length;

          const reply = `Live business pulse: ${contactCount} contact${contactCount === 1 ? "" : "s"}, ${unpaidCount} unpaid invoice${unpaidCount === 1 ? "" : "s"} (${fmtMoney(unpaidTotal)}), ${fmtMoney(exp30)} in 30-day expenses, ${bookingCount} booking${bookingCount === 1 ? "" : "s"}, and ${productCount} product${productCount === 1 ? "" : "s"}.`;
          setTurns((prev) => [
            ...prev,
            {
              id: `k-q-ov-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · live · $0",
              latencyMs: Date.now() - t0,
              liveCard: {
                title: "Live Business Overview",
                badge: "Real-time Postgres",
                stats: [
                  { label: "Contacts", value: String(contactCount), tone: "teal" },
                  { label: "Unpaid", value: fmtMoney(unpaidTotal), tone: "amber" },
                  { label: "30d Expenses", value: fmtMoney(exp30), tone: "amber" },
                ],
              },
              portalLinks: [
                { label: "Open Today", href: "/app/command-center", tone: "amber" },
                { label: "Open Customers", href: "/app/crm/contacts", tone: "teal" },
                { label: "Open Money", href: "/app/money", tone: "amber" },
              ],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
          return;
        }

        if (query.kind === "bookings") {
          const bkRes = await fetchBookings(businessId);
          const bookings = bkRes.data ?? [];
          const reply =
            bookings.length > 0
              ? `You have ${bookings.length} booking${bookings.length === 1 ? "" : "s"} in your schedule.`
              : "No bookings on the calendar yet — open Bookings or share your storefront link to accept bookings.";
          setTurns((prev) => [
            ...prev,
            {
              id: `k-q-bk-${Date.now()}`,
              role: "key",
              text: reply,
              tier: "postgres",
              engineLabel: "Postgres · live · $0",
              latencyMs: Date.now() - t0,
              liveCard: {
                title: "Bookings & Schedule",
                badge: `${bookings.length} scheduled`,
                rows: bookings.slice(0, 4).map((b) => ({
                  title: b.service?.name || "Appointment",
                  subtitle: `${b.status ?? "BOOKED"}${b.startTime ? ` · ${b.startTime.slice(0, 16).replace("T", " ")}` : ""}`,
                  href: "/app/bookings",
                })),
              },
              portalLinks: [
                { label: "Open Bookings", href: "/app/bookings", tone: "teal" },
                { label: "Open Calendar", href: "/app/schedule/calendar", tone: "amber" },
              ],
              timestamp: Date.now(),
            },
          ]);
          speakKeyReply(reply);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not read workspace data";
        setTurns((prev) => [
          ...prev,
          {
            id: `k-q-err-${Date.now()}`,
            role: "key",
            text: `Couldn’t pull live data yet: ${msg}`,
            tier: "code",
            portalLinks: [{ label: "Open Today", href: "/app/command-center", tone: "amber" }],
            timestamp: Date.now(),
          },
        ]);
      }
    },
    [speakKeyReply],
  );

  const loadLiveWorkspaceSnapshot = useCallback(async (): Promise<Record<string, unknown>> => {
    const token = getStoredToken();
    if (!token) return { signedIn: false };
    const cached = snapshotCacheRef.current;
    if (cached && Date.now() - cached.at < 15_000) {
      return cached.data;
    }
    try {
      let businessId = getStoredBusinessId();
      if (!businessId) businessId = await ensureWorkspace();
      if (!businessId) return { signedIn: false };

      const [ctRes, invRes, expRes, bkRes, prodRes] = await Promise.all([
        fetchContacts(businessId).catch(() => ({ data: null })),
        fetchInvoices(businessId).catch(() => ({ data: null })),
        fetchExpenseSummary(businessId, "30d").catch(() => ({ data: null })),
        fetchBookings(businessId).catch(() => ({ data: null })),
        fetchProducts(businessId).catch(() => ({ data: null })),
      ]);

      const contacts = ctRes.data?.contacts ?? [];
      const contactCount =
        ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
          ? (ctRes.data as { total: number }).total
          : contacts.length;
      const recentContacts = contacts
        .slice(0, 5)
        .map((c) => `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.displayName || c.email || "Contact");

      const invoices = invRes.data ?? [];
      const unpaidList = invoices.filter((i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()));
      const paidTotal = invoices
        .filter((i) => (i.status ?? "").toUpperCase() === "PAID")
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      const unpaidTotal = unpaidList.reduce((s, i) => s + Number(i.total ?? 0), 0);

      const snapshot: Record<string, unknown> = {
        signedIn: true,
        contactCount,
        recentContacts,
        invoiceCount: invoices.length,
        unpaidInvoiceCount: unpaidList.length,
        unpaidTotal,
        paidTotal,
        expense30dTotal: Number(expRes.data?.total ?? 0),
        bookingCount: (bkRes.data ?? []).length,
        productCount: (prodRes.data ?? []).length,
      };
      snapshotCacheRef.current = { at: Date.now(), data: snapshot };
      return snapshot;
    } catch {
      return { signedIn: false };
    }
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

  // Speculative prefetch: warm Postgres workspace snapshot silently on mount for 0ms Q&A cache hit
  useEffect(() => {
    if (!getStoredToken()) return;
    const t = setTimeout(() => {
      void loadLiveWorkspaceSnapshot();
    }, 180);
    return () => clearTimeout(t);
  }, [loadLiveWorkspaceSnapshot]);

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
        const res = await fetch("/api/key/void-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: clean,
            stream: true,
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
        const engineLabel = `${engineRaw}${ttftTag} · $0`;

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
        const fallback =
          "Local AI took a bit too long — try again or use a direct command like 'how many contacts', 'how's my money?', or 'Invoice Marcus $3,400'.";
        setStreamingText("");
        setTurns((prev) => [
          ...prev,
          {
            id: `k-off-${Date.now()}`,
            role: "key",
            text: fallback,
            tier: "code",
            portalLinks: [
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
      if (
        /\b(launch studio|launch my business|build my website|build a website|plug ?in my website|connect my website|create my logo|brand identity|set ?up my marketing|start seo|set ?up my brand)\b/i.test(
          clean,
        )
      ) {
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
              void fetch("/api/key/void-stt", {
                method: "POST",
                headers: { "Content-Type": blob.type || "audio/webm" },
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
    [fullViewport, interruptKeySpeech, navigatingHref, stopListening],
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
            {listening
              ? "Listening"
              : transcribingLocal
                ? "Whisper · $0"
                : thinkingLocal
                  ? "KEY · Local $0"
                  : savingDraft
                    ? "Saving to DB"
                    : speaking
                      ? "KEY · Speaking"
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
            isLandscapeShort ? "w-[172px] sm:w-[212px] px-2 border-r border-white/[0.06]" : "py-1",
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
          {turns.map((turn, idx) => {
            const distFromEnd = turns.length - 1 - idx;
            const isRecent = distFromEnd <= 1;
            const isMid = distFromEnd === 2 || distFromEnd === 3;

            return (
              <motion.div
                key={turn.id}
                initial={{ opacity: 0, y: 18 }}
                animate={{
                  opacity: isRecent ? 1 : isMid ? 0.56 : 0.3,
                  y: 0,
                }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className={cn(
                  "flex flex-col gap-1.5 transition-opacity",
                  turn.role === "user" ? "items-end text-right" : "items-start text-left",
                )}
              >
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-500">
                  <span className={turn.role === "user" ? "text-teal-300/90" : "text-orange-400/90"}>
                    {turn.role === "user" ? "You" : "KEY"}
                  </span>
                  {turn.tier === "code" && typeof turn.latencyMs === "number" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[9px] text-neutral-400">
                      <Zap className="h-2.5 w-2.5 text-teal-400" />
                      {turn.latencyMs}ms · $0
                    </span>
                  )}
                  {turn.tier === "ollama" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/25 bg-teal-500/10 px-1.5 py-0.5 text-[9px] text-teal-300">
                      <Sparkles className="h-2.5 w-2.5 text-teal-300" />
                      {turn.engineLabel ?? "ollama · $0"}
                      {typeof turn.latencyMs === "number" ? ` · ${(turn.latencyMs / 1000).toFixed(1)}s` : ""}
                    </span>
                  )}
                  {turn.tier === "postgres" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-300">
                      <Check className="h-2.5 w-2.5 text-emerald-300" />
                      {turn.engineLabel ?? "Postgres · saved · $0"}
                    </span>
                  )}
                </div>

                <p
                  className={cn(
                    "max-w-full sm:max-w-[92%] break-words leading-snug tracking-[-0.015em]",
                    isRecent
                      ? turn.role === "key"
                        ? isCompactHeight
                          ? "text-sm sm:text-lg font-semibold text-[#faf8f5]"
                          : "text-base sm:text-2xl font-semibold text-[#faf8f5]"
                        : isCompactHeight
                          ? "text-sm sm:text-base font-medium text-teal-200"
                          : "text-base sm:text-xl font-medium text-teal-200"
                      : "text-xs sm:text-base font-normal text-neutral-300",
                  )}
                >
                  {turn.text}
                </p>

                {/* Live End-to-End Postgres Snapshot Card */}
                {turn.liveCard && (
                  <div className="w-full mt-1.5 relative overflow-hidden rounded-2xl border border-white/[0.11] bg-[#08090d]/92 p-3.5 backdrop-blur-2xl text-left">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-teal-400/55 to-orange-400/55"
                    />
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="text-xs font-semibold text-[#faf8f5]">{turn.liveCard.title}</span>
                      {turn.liveCard.badge && (
                        <span className="rounded-full border border-teal-400/30 bg-teal-500/10 px-2 py-0.5 font-mono text-[10px] text-teal-300">
                          {turn.liveCard.badge}
                        </span>
                      )}
                    </div>
                    {turn.liveCard.stats && turn.liveCard.stats.length > 0 && (
                      <div className={cn("grid gap-2 mb-2.5", turn.liveCard.stats.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
                        {turn.liveCard.stats.map((st) => (
                          <div key={st.label} className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-2.5 py-2">
                            <p className="font-mono text-[9px] uppercase tracking-wider text-neutral-400">{st.label}</p>
                            <p
                              className={cn(
                                "mt-0.5 text-sm sm:text-base font-bold tabular-nums",
                                st.tone === "teal" ? "text-teal-300" : "text-orange-300",
                              )}
                            >
                              {st.value}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                    {turn.liveCard.rows && turn.liveCard.rows.length > 0 && (
                      <div className="space-y-1.5">
                        {turn.liveCard.rows.map((row, rIdx) => (
                          <div
                            key={`${row.title}-${rIdx}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#faf8f5] truncate">{row.title}</p>
                              {row.subtitle && <p className="text-[11px] text-neutral-400 truncate">{row.subtitle}</p>}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {row.value && <span className="text-xs font-semibold text-orange-300 tabular-nums">{row.value}</span>}
                              {row.runPrompt && (
                                <button
                                  type="button"
                                  onClick={() => handleUtterance(row.runPrompt!)}
                                  className="rounded-lg border border-orange-400/35 bg-orange-500/12 px-2 py-1 text-[11px] font-medium text-orange-200 hover:bg-orange-500/20"
                                >
                                  {row.runLabel ?? "Run"}
                                </button>
                              )}
                              {row.secondaryPrompt && (
                                <button
                                  type="button"
                                  onClick={() => handleUtterance(row.secondaryPrompt!)}
                                  className="rounded-lg border border-teal-400/35 bg-teal-500/12 px-2 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
                                >
                                  {row.secondaryLabel ?? "Action"}
                                </button>
                              )}
                              {row.href && (
                                <button
                                  type="button"
                                  disabled={navigatingHref !== null}
                                  onClick={() => navigateTo(row.href!)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-neutral-200 hover:text-white disabled:opacity-60"
                                >
                                  {navigatingHref === row.href && <Loader2 className="h-3 w-3 animate-spin" />}
                                  <span>{navigatingHref === row.href ? "Opening…" : "Open"}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Native Zero-Chrome Generative Micro-Apps */}
                {turn.cashflowMicroApp && (
                  <InlineCashflowPulseCard
                    data={turn.cashflowMicroApp}
                    onRunPrompt={(prompt) => handleUtterance(prompt)}
                    onOpenRoute={(href) => navigateTo(href)}
                  />
                )}
                {turn.contactDeckMicroApp && (
                  <InlineContactDeckCard
                    totalCount={turn.contactDeckMicroApp.totalCount}
                    contacts={turn.contactDeckMicroApp.contacts}
                    onRunPrompt={(prompt) => handleUtterance(prompt)}
                    onOpenRoute={(href) => navigateTo(href)}
                  />
                )}

                {/* Inline Clickable Deep-Link Portal Pills */}
                {turn.portalLinks && turn.portalLinks.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {turn.portalLinks.map((link) => {
                      const isOpening = navigatingHref === link.href;
                      return (
                        <button
                          key={`${turn.id}-${link.href}-${link.label}`}
                          type="button"
                          disabled={navigatingHref !== null}
                          onClick={() => navigateTo(link.href)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:opacity-65",
                            link.tone === "teal"
                              ? "border-teal-400/35 bg-teal-500/12 text-teal-200 hover:bg-teal-500/20"
                              : "border-orange-400/35 bg-orange-500/12 text-orange-200 hover:bg-orange-500/20",
                          )}
                        >
                          <span>{isOpening ? "Opening…" : link.label}</span>
                          {isOpening ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <ArrowRight className="h-3 w-3" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            );
          })}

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
          <AnimatePresence>
            {activeDraft && activeDraft.status !== "cancelled" && (
              <motion.div
                key={activeDraft.id}
                initial={{ opacity: 0, y: 20, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.97 }}
                className="relative overflow-hidden rounded-2xl border border-white/[0.11] bg-[#08090d]/92 p-4 sm:p-5 backdrop-blur-2xl shadow-[0_24px_64px_-20px_rgba(0,0,0,0.95)]"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-400/60 to-teal-400/55"
                />

                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-semibold text-[#faf8f5]">
                      {activeDraft.title}
                    </h3>
                    <p className="text-xs text-neutral-400 mt-0.5">{activeDraft.subtitle}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider",
                      activeDraft.status === "approved"
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-orange-400/35 bg-orange-500/12 text-orange-300",
                    )}
                  >
                    {activeDraft.status === "approved" ? "Confirmed" : "Live Draft"}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-2 mb-3.5">
                  {activeDraft.fields.map((f) => (
                    <div
                      key={f.key}
                      className={cn(
                        "rounded-xl border px-2.5 py-2 transition-all duration-300",
                        f.justUpdated
                          ? "border-orange-400/55 bg-orange-500/10 shadow-[0_0_20px_-8px_rgba(249,115,22,0.5)]"
                          : "border-white/[0.08] bg-white/[0.025]",
                      )}
                    >
                      <dt className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                        <span className="truncate">{f.label}</span>
                        {f.justUpdated && <span className="text-orange-300 shrink-0">Updated</span>}
                      </dt>
                      <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[#faf8f5] tabular-nums truncate">
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {activeDraft.embedSnippet && (
                  <div className="mb-4 rounded-xl border border-teal-400/25 bg-black/70 p-3">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
                        1-Line Universal Website Plug-In
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(activeDraft.embedSnippet ?? "");
                          setCopiedEmbed(true);
                          setTimeout(() => setCopiedEmbed(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-300 hover:text-white"
                      >
                        {copiedEmbed ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedEmbed ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                    <code className="block font-mono text-[11px] text-neutral-200 break-all">
                      {activeDraft.embedSnippet}
                    </code>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {activeDraft.status !== "approved" ? (
                    <>
                      <button
                        type="button"
                        disabled={savingDraft}
                        onClick={() => void commitDraftToWorkspace(activeDraft)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 shadow-[0_0_24px_-6px_rgba(249,115,22,0.6)] active:scale-95 disabled:opacity-60 transition-all"
                      >
                        {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        <span>{savingDraft ? "Saving to Postgres…" : activeDraft.primaryActionLabel}</span>
                      </button>
                      {undoStack.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleUtterance("Undo")}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-neutral-300 hover:text-white transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Undo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleUtterance("Cancel")}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] px-3 py-2 text-xs text-neutral-400 hover:text-white transition-colors"
                      >
                        Discard
                      </button>
                    </>
                  ) : (
                    activeDraft.portalLink && (
                      <button
                        type="button"
                        onClick={() => navigateTo(activeDraft.portalLink!.href)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors"
                      >
                        <span>{activeDraft.portalLink.label}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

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
      {/* Phase D: Zero-Reload In-Place Workspace Slide-Over Sheet (keeps KEY alive underneath!) */}
      <AnimatePresence>
        {sheetTarget && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="absolute inset-0 z-30 flex flex-col bg-[#050609]/98 backdrop-blur-2xl overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-white/[0.09] bg-black/90">
              <button
                type="button"
                onClick={() => setSheetTarget(null)}
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/35 bg-teal-500/12 px-3 py-1.5 text-xs font-semibold text-teal-200 hover:border-orange-400/45 hover:bg-orange-500/15 transition-all"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to KEY</span>
              </button>
              <span className="text-xs font-semibold text-[#faf8f5] truncate">{sheetTarget.label}</span>
              <button
                type="button"
                onClick={() => navigateTo(sheetTarget.href, sheetTarget.label, true)}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-neutral-300 hover:text-white transition-colors shrink-0"
                title="Open full screen"
              >
                <span className="hidden sm:inline">Full Screen</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
            <div className="relative flex-1 min-h-0 w-full bg-black">
              {!sheetLoaded && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/90 text-neutral-300">
                  <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
                  <p className="text-xs font-mono uppercase tracking-wider text-neutral-400">
                    Opening {sheetTarget.label}…
                  </p>
                </div>
              )}
              <iframe
                src={sheetTarget.href}
                title={sheetTarget.label}
                onLoad={() => setSheetLoaded(true)}
                className="h-full w-full border-0 bg-black"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Durable Interaction History & Action Audit Log Overlay */}
      <AnimatePresence>
        {historyOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setHistoryOpen(false)}
            className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[82dvh] flex flex-col rounded-3xl border border-white/[0.11] bg-[#07080c]/96 p-4 sm:p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#faf8f5]">Interaction History & Audit Log</h3>
                  <p className="text-xs text-neutral-400">Every spoken & typed turn + executed action is permanently logged</p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  className="rounded-full border border-white/[0.1] px-2.5 py-1 text-xs text-neutral-300 hover:text-white"
                >
                  Done
                </button>
              </div>

              <div className="flex items-center gap-1.5 mb-3">
                <button
                  type="button"
                  onClick={() => setHistoryTab("threads")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium border transition-colors",
                    historyTab === "threads"
                      ? "border-orange-400/45 bg-orange-500/15 text-orange-200"
                      : "border-white/[0.08] bg-white/[0.03] text-neutral-400 hover:text-white",
                  )}
                >
                  Conversations ({journal.threads.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab("actions")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium border transition-colors",
                    historyTab === "actions"
                      ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                      : "border-white/[0.08] bg-white/[0.03] text-neutral-400 hover:text-white",
                  )}
                >
                  Action Log ({journal.actions.length})
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
                {historyTab === "threads" ? (
                  journal.threads.map((thread) => {
                    const active = thread.id === journal.activeThreadId;
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => {
                          setJournal((prev) => {
                            const next = { ...prev, activeThreadId: thread.id };
                            saveLocalJournal(getStoredBusinessId(), next);
                            return next;
                          });
                          setTurns(thread.turns);
                          setHistoryOpen(false);
                        }}
                        className={cn(
                          "w-full text-left rounded-2xl border p-3 transition-all",
                          active
                            ? "border-orange-400/45 bg-orange-500/10"
                            : "border-white/[0.08] bg-white/[0.03] hover:border-teal-400/35",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#faf8f5] truncate">{thread.title}</p>
                          <span className="font-mono text-[10px] text-neutral-400 shrink-0">
                            {thread.turns.length} turns
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                          {thread.turns[thread.turns.length - 1]?.text ?? ""}
                        </p>
                      </button>
                    );
                  })
                ) : journal.actions.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-6 text-center">
                    No executed Postgres actions logged yet. Approve an invoice, payment, expense, product, or reminder to see it recorded here.
                  </p>
                ) : (
                  journal.actions.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#faf8f5] truncate">{act.title}</p>
                        <p className="text-[11px] text-neutral-400 truncate mt-0.5">{act.summary}</p>
                      </div>
                      {act.href && (
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryOpen(false);
                            navigateTo(act.href!);
                          }}
                          className="shrink-0 rounded-lg border border-teal-400/35 bg-teal-500/12 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
                        >
                          Open
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full All-31-Tools & End-to-End In-Void Actions Portal Overlay */}
      <AnimatePresence>
        {appsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setAppsOpen(false)}
            className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[82dvh] flex flex-col rounded-3xl border border-white/[0.11] bg-[#07080c]/96 p-4 sm:p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#faf8f5]">Run with KEY or Jump Anywhere</h3>
                  <p className="text-xs text-neutral-400">Every business action & all {VOID_VERIFIED_ROUTES.length} KEYFLOWOS screens</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAppsOpen(false)}
                  className="rounded-full border border-white/[0.1] px-2.5 py-1 text-xs text-neutral-300 hover:text-white"
                >
                  Done
                </button>
              </div>

              <input
                type="text"
                value={appsQuery}
                onChange={(e) => setAppsQuery(e.target.value)}
                placeholder="Search any tool (invoices, store, seo, payroll, crm…)"
                className="w-full mb-3 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs text-[#faf8f5] placeholder:text-neutral-500 outline-none focus:border-orange-400/50"
              />

              <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-0.5">
                {!appsQuery.trim() && (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-300 mb-2">
                      Run End-to-End With KEY
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {VOID_RUN_ACTIONS.map((act) => (
                        <button
                          key={act.label}
                          type="button"
                          onClick={() => {
                            setAppsOpen(false);
                            handleUtterance(act.prompt);
                          }}
                          className="rounded-full border border-orange-400/30 bg-orange-500/10 px-3 py-1.5 text-xs font-medium text-orange-200 hover:bg-orange-500/20 active:scale-95 transition-all"
                        >
                          {act.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-teal-300 mb-2">
                    Open Any Workspace Screen ({VOID_VERIFIED_ROUTES.length})
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {VOID_VERIFIED_ROUTES.filter((r) => {
                      const q = appsQuery.trim().toLowerCase();
                      if (!q) return true;
                      return r.label.toLowerCase().includes(q) || r.href.toLowerCase().includes(q);
                    }).map((route) => (
                      <button
                        key={route.href}
                        type="button"
                        onClick={() => navigateTo(route.href)}
                        className="text-left rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 hover:border-teal-400/40 hover:bg-white/[0.06] transition-all"
                      >
                        <p className="text-xs font-semibold text-[#faf8f5] truncate">
                          {route.label.replace(/^Open\s+/i, "")}
                        </p>
                        <p className="font-mono text-[10px] text-neutral-500 truncate mt-0.5">{route.href}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
