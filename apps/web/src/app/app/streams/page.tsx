"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  LaptopVitals,
  StreamEvent,
  StreamHubHealth,
  StreamSource,
} from "@keyflow/shared";
import { apiGet, apiPost } from "@/lib/api";
import { getStoredBusinessId } from "@/lib/workspace";

interface BridgeEnvelope<T> {
  available: boolean;
  hubUrl: string;
  data?: T;
  reason?: string;
}

interface AskStreamsResult {
  available: boolean;
  answer: string;
  model: string;
  costUsd: number;
  latencyMs: number;
  sourceCount: number;
  eventCount: number;
  reason?: string;
}

const QUICK_PROMPTS = [
  "Summarize everything happening across my live streams right now",
  "Are there any errors, warnings, or offline services?",
  "What has Antigravity been doing in the last few minutes?",
  "Check my laptop health, Docker containers, and $0 Ollama status",
];

export default function StreamsPage() {
  const [status, setStatus] = useState<BridgeEnvelope<StreamHubHealth> | null>(null);
  const [vitals, setVitals] = useState<LaptopVitals | null>(null);
  const [sources, setSources] = useState<StreamSource[]>([]);
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [level, setLevel] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [hideHealthNoise, setHideHealthNoise] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);

  const [question, setQuestion] = useState<string>("");
  const [asking, setAsking] = useState<boolean>(false);
  const [keyReply, setKeyReply] = useState<AskStreamsResult | null>(null);

  const loadAll = useCallback(async () => {
    const businessId = getStoredBusinessId();
    if (!businessId) {
      setLoading(false);
      return;
    }
    const qs = new URLSearchParams({ limit: "100" });
    if (selectedSource) qs.set("sourceId", selectedSource);
    if (level) qs.set("level", level);
    if (search.trim()) qs.set("q", search.trim());

    const [stRes, vitRes, srcRes, evtRes] = await Promise.all([
      apiGet<BridgeEnvelope<StreamHubHealth>>(
        `/stream-hub/businesses/${encodeURIComponent(businessId)}/status`,
      ),
      apiGet<BridgeEnvelope<LaptopVitals>>(
        `/stream-hub/businesses/${encodeURIComponent(businessId)}/vitals`,
      ),
      apiGet<BridgeEnvelope<{ sources: StreamSource[] }>>(
        `/stream-hub/businesses/${encodeURIComponent(businessId)}/sources`,
      ),
      apiGet<BridgeEnvelope<{ events: StreamEvent[]; lastSeq: number }>>(
        `/stream-hub/businesses/${encodeURIComponent(businessId)}/events?${qs.toString()}`,
      ),
    ]);

    if (stRes.data) setStatus(stRes.data);
    if (vitRes.data?.available && vitRes.data.data) setVitals(vitRes.data.data);
    if (srcRes.data?.available && srcRes.data.data) setSources(srcRes.data.data.sources);
    if (evtRes.data?.available && evtRes.data.data) setEvents(evtRes.data.data.events);
    setLoading(false);
  }, [selectedSource, level, search]);

  useEffect(() => {
    const initial = setTimeout(() => {
      void loadAll();
    }, 0);
    const id = setInterval(() => {
      void loadAll();
    }, 5000);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, [loadAll]);

  const askKey = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    setAsking(true);
    setQuestion(trimmed);
    const res = await apiPost<AskStreamsResult>({
      path: `/stream-hub/businesses/${encodeURIComponent(businessId)}/ask`,
      body: {
        question: trimmed,
        sourceId: selectedSource || undefined,
        level: level || undefined,
      },
    });
    if (res.data) {
      setKeyReply(res.data);
    }
    setAsking(false);
    void loadAll();
  };

  const mediaSources = sources.filter(
    (s) => s.origin === "media" || Boolean(s.mediaRef),
  );

  const visibleEvents = hideHealthNoise
    ? events.filter((e) => !e.summary.includes('GET /health HTTP/1.1" 200'))
    : events;

  const standaloneUrl =
    typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.hostname}:4310`
      : "http://127.0.0.1:4310";

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            KEY Stream Convergence Hub
          </h1>
          <p className="text-sm text-muted-foreground">
            All local, cloud, Docker, browser, and AI agent streams — analyzed by local $0 KEY AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/key/chat"
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-sm font-medium text-emerald-400 hover:bg-emerald-500/20"
          >
            Open KEY Chat ($0)
          </Link>
          <a
            href={standaloneUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-accent"
          >
            Always-On Cockpit (:4310)
          </a>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Ask KEY ($0 Local AI) Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/30 bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Ask KEY About Your Live Streams
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-400">
              Local Ollama · $0.00
            </span>
          </div>
          {vitals?.ollamaModels?.length ? (
            <span className="text-xs text-muted-foreground">
              Models: {vitals.ollamaModels.join(", ")}
            </span>
          ) : null}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askKey(question);
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask KEY anything about your live streams, errors, Docker, Antigravity, or Ollama..."
            className="min-w-[220px] flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {asking ? "KEY thinking ($0)..." : "Ask KEY ($0)"}
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={asking}
              onClick={() => void askKey(chip)}
              className="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs hover:bg-muted"
            >
              {chip}
            </button>
          ))}
        </div>
        {keyReply && (
          <div className="rounded-lg border border-border bg-background/70 p-3 text-sm">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-emerald-400">
                {keyReply.model} · $0.00
              </span>
              <span>{keyReply.latencyMs}ms</span>
              <span>
                Analyzed {keyReply.sourceCount} sources · {keyReply.eventCount} events
              </span>
            </div>
            {keyReply.available ? (
              <div className="whitespace-pre-wrap leading-relaxed">{keyReply.answer}</div>
            ) : (
              <div className="text-rose-400">
                Local KEY unavailable: {keyReply.reason ?? "unknown error"}
              </div>
            )}
          </div>
        )}
      </div>

      {status && !status.available && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Local Stream Hub is currently unreachable ({status.reason ?? "offline"}). Start{" "}
          <code>apps/stream-hub</code> on port <code>4310</code> or open the standalone cockpit directly.
        </div>
      )}

      {vitals && (
        <div className="flex flex-wrap gap-2 rounded-xl border border-border bg-card p-3">
          {vitals.services.map((svc) => (
            <div
              key={svc.id}
              className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
                svc.ok
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-rose-500/40 bg-rose-500/10"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${svc.ok ? "bg-emerald-500" : "bg-rose-500"}`}
              />
              <span className="font-medium">{svc.name}</span>
              <span className="text-muted-foreground">
                {svc.ok ? `${svc.latencyMs}ms` : "offline"}
                {svc.detail ? ` · ${svc.detail}` : ""}
              </span>
            </div>
          ))}
        </div>
      )}

      {mediaSources.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-violet-500/30 bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-semibold">
              Live Media Streams ({mediaSources.length})
            </div>
            <Link
              href="/app/key/voice-sessions"
              className="rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-400 hover:bg-violet-500/20"
            >
              Open LiveKit Voice / Video →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mediaSources.map((src) => {
              const ref = src.mediaRef;
              return (
                <div
                  key={src.id}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-background/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{src.name}</span>
                    <span className="rounded-full bg-violet-500/15 px-2 py-0.5 font-mono uppercase text-violet-400">
                      {ref?.protocol ?? "media"}
                    </span>
                  </div>
                  {ref?.protocol === "mjpeg" && ref.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={ref.url}
                      alt={src.name}
                      className="h-36 w-full rounded-lg object-cover"
                    />
                  ) : ref?.protocol === "hls" && ref.url ? (
                    <video
                      src={ref.url}
                      controls
                      playsInline
                      muted
                      className="h-36 w-full rounded-lg bg-black"
                    />
                  ) : (
                    <div className="flex h-20 flex-col justify-center rounded-lg border border-dashed border-border px-3 text-muted-foreground">
                      <span className="truncate font-mono">{ref?.url ?? "LiveKit :7880"}</span>
                      {ref?.room ? <span>Room: {ref.room}</span> : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search streams (FTS5)..."
          className="min-w-[200px] flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
        />
        <select
          value={selectedSource}
          onChange={(e) => setSelectedSource(e.target.value)}
          className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
        >
          <option value="">All sources ({sources.length})</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.origin}) · {s.eventCount}
            </option>
          ))}
        </select>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
        >
          <option value="">All levels</option>
          <option value="debug">debug</option>
          <option value="info">info</option>
          <option value="warn">warn</option>
          <option value="error">error</option>
          <option value="fatal">fatal</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={hideHealthNoise}
            onChange={(e) => setHideHealthNoise(e.target.checked)}
          />
          Hide /health pings
        </label>
      </div>

      <div className="flex flex-col gap-2">
        {loading && (
          <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            Connecting to Stream Hub...
          </div>
        )}
        {!loading && visibleEvents.length === 0 && (
          <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            No matching stream events yet.
          </div>
        )}
        {[...visibleEvents].reverse().map((evt) => (
          <div
            key={evt.seq}
            className={`rounded-xl border border-border border-l-4 bg-card p-3 text-sm ${
              evt.level === "error" || evt.level === "fatal"
                ? "border-l-rose-500"
                : evt.level === "warn"
                  ? "border-l-amber-500"
                  : "border-l-sky-500"
            }`}
          >
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded bg-muted px-1.5 py-0.5 font-mono">#{evt.seq}</span>
              <span className="rounded bg-muted px-1.5 py-0.5 font-mono">{evt.sourceId}</span>
              <span className="rounded bg-muted px-1.5 py-0.5">
                {evt.origin}/{evt.channel}
              </span>
              <span className="rounded bg-muted px-1.5 py-0.5 uppercase">{evt.level}</span>
              <span>{new Date(evt.ts).toLocaleTimeString()}</span>
            </div>
            <div className="font-medium">{evt.summary}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
