import type { PersistedTurn } from "@/lib/key-void/key-interaction-journal";
import { pickNaturalVoice, stripStreamControlTags } from "@/lib/key-void/voice-tts-queue";

export type LyricTurn = PersistedTurn;

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const INITIAL_TURNS: LyricTurn[] = [
  {
    id: "welcome-1",
    role: "key",
    text: "I’m KEY. Talk to me or type anything — I’ll set up your brand, logo, socials & website, fill forms live, answer your real numbers, or open any tool in KEYFLOWOS.",
    tier: "code",
    latencyMs: 0.4,
    portalLinks: [
      { label: "Setup Brand & Socials", href: "/app/brand-setup", tone: "amber" },
      { label: "Store & Website", href: "/app/store", tone: "teal" },
      { label: "Money & Runway", href: "/app/ceo-ops", tone: "amber" },
      { label: "Launch Scoreboard", href: "/app/launch-os", tone: "teal" },
    ],
    timestamp: Date.now(),
  },
];

export function speakWithBargeIn(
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
