"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, PhoneOff, Radio } from "lucide-react";
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from "livekit-client";
import { createVoiceSession, endVoiceSession } from "@/lib/api/livekit";
import { cn } from "@/lib/utils";

type LiveKitAgentState = "initializing" | "listening" | "thinking" | "speaking" | "unknown";

function readLiveKitAgentState(participants: Participant[]): LiveKitAgentState {
  const agent = participants.find((p) => p.identity.startsWith("agent-"));
  if (!agent) return "initializing";
  const raw = agent.attributes?.["lk.agent.state"];
  if (raw === "listening" || raw === "thinking" || raw === "speaking" || raw === "initializing") return raw;
  return "unknown";
}

/**
 * 1-Tap Hybrid Full-Duplex LiveKit WebRTC Voice Escalation for KEY Center.
 * Pipes remote LiveKit agent audio directly into KEY's 60fps audio-reactive 3D orb
 * and degrades cleanly with status feedback when LiveKit is offline.
 */
export function KeyVoidLiveKitButton({
  businessId,
  onAgentStateChange,
  onAttachRemoteAudio,
  onError,
}: {
  businessId: string | null;
  onAgentStateChange?: (active: boolean, state: LiveKitAgentState) => void;
  onAttachRemoteAudio?: (audioEl: HTMLAudioElement) => void;
  onError?: (message: string) => void;
}) {
  const [phase, setPhase] = useState<"idle" | "connecting" | "live">("idle");
  const roomRef = useRef<Room | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const audioElsRef = useRef<HTMLAudioElement[]>([]);

  const teardown = useCallback(() => {
    for (const el of audioElsRef.current) el.remove();
    audioElsRef.current = [];
    roomRef.current?.disconnect();
    roomRef.current = null;
    onAgentStateChange?.(false, "initializing");
  }, [onAgentStateChange]);

  useEffect(() => teardown, [teardown]);

  const stop = useCallback(async () => {
    const sid = sessionIdRef.current;
    teardown();
    sessionIdRef.current = null;
    setPhase("idle");
    if (businessId && sid) {
      await endVoiceSession(businessId, sid).catch(() => {});
    }
  }, [businessId, teardown]);

  const start = useCallback(async () => {
    if (!businessId) {
      onError?.("Sign in to a workspace to use LiveKit Full-Duplex Voice (Local $0 mic works right now!).");
      return;
    }
    setPhase("connecting");
    try {
      const { data, error } = await createVoiceSession(businessId);
      if (error || !data) {
        setPhase("idle");
        onError?.(error || "LiveKit Full-Duplex server offline — continuing on Local $0 Neural Voice.");
        return;
      }

      const room = new Room();
      roomRef.current = room;
      sessionIdRef.current = data.sessionId;

      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach() as HTMLAudioElement;
          el.autoplay = true;
          el.crossOrigin = "anonymous";
          document.body.appendChild(el);
          audioElsRef.current.push(el);
          onAttachRemoteAudio?.(el);
        }
      });

      const syncAgent = () => {
        const next = readLiveKitAgentState(Array.from(room.remoteParticipants.values()));
        onAgentStateChange?.(true, next);
      };
      room.on(RoomEvent.ParticipantConnected, syncAgent);
      room.on(RoomEvent.ParticipantAttributesChanged, syncAgent);
      room.on(RoomEvent.Disconnected, () => {
        teardown();
        setPhase("idle");
      });

      await room.connect(data.wsUrl, data.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      setPhase("live");
      syncAgent();
    } catch (err) {
      teardown();
      setPhase("idle");
      onError?.(
        err instanceof Error
          ? `LiveKit offline (${err.message}) — staying on Local $0 Neural Voice.`
          : "LiveKit Full-Duplex unavailable — staying on Local $0 Neural Voice.",
      );
    }
  }, [businessId, onAgentStateChange, onAttachRemoteAudio, onError, teardown]);

  const toggle = () => {
    if (phase === "live") void stop();
    else if (phase === "idle") void start();
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={phase === "connecting"}
      title={
        phase === "live"
          ? "End LiveKit Full-Duplex WebRTC call"
          : "Escalate to LiveKit Full-Duplex WebRTC Voice"
      }
      aria-label={phase === "live" ? "End LiveKit full-duplex voice" : "Start LiveKit full-duplex voice"}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors shrink-0",
        phase === "live"
          ? "border-rose-400/55 bg-rose-500/20 text-rose-200 animate-pulse"
          : "border-white/[0.1] bg-white/[0.03] text-neutral-300 hover:border-teal-400/40 hover:text-white",
      )}
    >
      {phase === "connecting" ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-300" aria-hidden="true" />
      ) : phase === "live" ? (
        <PhoneOff className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
      ) : (
        <Radio className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
      )}
      <span className="hidden md:inline">{phase === "live" ? "End Live" : "Full-Duplex"}</span>
    </button>
  );
}
