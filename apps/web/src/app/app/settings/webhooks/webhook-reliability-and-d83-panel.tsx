"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Fingerprint,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  canonicalJsonFingerprint,
  computeExponentialBackoffMs,
  sanitizeWebhookDeliveryLog,
} from "@keyflow/shared";

const FIXED_LOG_TS = "2026-12-24T00:00:00Z";
const RETRY_ATTEMPTS = [0, 1, 2, 3, 4] as const;

export function WebhookReliabilityAndD83Panel() {
  const [expanded, setExpanded] = useState(false);

  // RULE-D-83 URL redaction verifier
  const [webhookId, setWebhookId] = useState("wh_live_1");
  const [rawUrl, setRawUrl] = useState("");

  // Engine E02 Canonical JSON Idempotency Fingerprint
  const [payloadText, setPayloadText] = useState('{"event":"invoice.paid","amountCents":12500}');

  // Engine E09 Outbox Retry Backoff Schedule
  const [baseDelayMs, setBaseDelayMs] = useState("1000");
  const [maxDelayMs, setMaxDelayMs] = useState("30000");

  const sanitizedLog = useMemo(
    () =>
      sanitizeWebhookDeliveryLog({
        webhookId: webhookId.trim() || "wh",
        rawUrl: rawUrl.trim(),
        statusCode: 200,
        attempt: 1,
        ok: true,
        recordedAt: FIXED_LOG_TS,
      }),
    [webhookId, rawUrl],
  );

  const fingerprintResult = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(payloadText);
      return {
        ok: true as const,
        hash: canonicalJsonFingerprint(parsed),
      };
    } catch {
      return {
        ok: false as const,
        error: "Enter valid JSON to compute its order-independent idempotency fingerprint.",
      };
    }
  }, [payloadText]);

  const retrySchedule = useMemo(() => {
    const base = Math.max(0, Number.isFinite(Number(baseDelayMs)) ? Number(baseDelayMs) : 1000);
    const max = Math.max(base, Number.isFinite(Number(maxDelayMs)) ? Number(maxDelayMs) : 30000);
    return RETRY_ATTEMPTS.map((attempt) => ({
      attempt: attempt + 1,
      delayMs: computeExponentialBackoffMs({
        attempt,
        baseDelayMs: base,
        maxDelayMs: max,
        jitterSeed: 1,
      }),
    }));
  }, [baseDelayMs, maxDelayMs]);

  return (
    <section
      aria-label="Webhook Redaction Guard and Outbox Retry Inspector"
      className="mt-6 rounded-xl border border-border/50 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              Webhook Security &amp; Outbox Reliability Inspector (RULE-D-83 / E02 / E09)
            </div>
            <div className="text-[11px] text-muted-foreground">
              Verify log URL secret redaction, canonical idempotency hashes &amp; retry backoff · 0 LLM calls
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-border/40 space-y-5">
          {/* Part 1: RULE-D-83 Outbound Webhook Log URL Redaction */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-foreground">
              RULE-D-83 Outbound Webhook Log URL Redaction
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <label htmlFor="d83-webhook-id" className="block text-[11px] text-muted-foreground">
                  Webhook ID
                </label>
                <input
                  id="d83-webhook-id"
                  type="text"
                  value={webhookId}
                  onChange={(e) => setWebhookId(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="d83-raw-url" className="block text-[11px] text-muted-foreground">
                  Endpoint URL (path tokens &amp; query params are stripped from logs)
                </label>
                <input
                  id="d83-raw-url"
                  type="text"
                  value={rawUrl}
                  onChange={(e) => setRawUrl(e.target.value)}
                  placeholder="https://hooks.example.com/services/T00/B00/secret?key=123"
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
            </div>
            <div className="rounded-md border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
              Persisted Log Entry: webhookId={sanitizedLog.webhookId} · host={sanitizedLog.host} · status={sanitizedLog.statusCode} · attempt={sanitizedLog.attempt}
            </div>
          </div>

          {/* Part 2: Engine E02 Canonical JSON Idempotency Fingerprint */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Fingerprint className="w-3.5 h-3.5 text-indigo-500" />
              Engine E02 Canonical Payload Fingerprint
            </div>
            <label htmlFor="e02-payload-json" className="sr-only">
              Webhook Payload JSON
            </label>
            <textarea
              id="e02-payload-json"
              rows={2}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full rounded-md border border-border/60 bg-background p-2 text-xs font-mono resize-y"
            />
            {fingerprintResult.ok ? (
              <div className="text-xs font-mono text-foreground/90">
                Canonical Request Hash: <strong>{fingerprintResult.hash}</strong>{" "}
                <span className="text-[11px] text-muted-foreground">· 0 LLM calls</span>
              </div>
            ) : (
              <div role="alert" className="text-xs text-amber-600 dark:text-amber-400">
                {fingerprintResult.error}
              </div>
            )}
          </div>

          {/* Part 3: Engine E09 Outbox Retry Backoff Schedule */}
          <div className="rounded-lg border border-border/40 bg-background/50 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <RefreshCw className="w-3.5 h-3.5 text-cyan-500" />
              Engine E09 Deterministic Retry Backoff Schedule
            </div>
            <div className="grid grid-cols-2 gap-2 max-w-sm">
              <div className="space-y-1">
                <label htmlFor="e09-base-delay" className="block text-[11px] text-muted-foreground">
                  Base Delay (ms)
                </label>
                <input
                  id="e09-base-delay"
                  type="number"
                  min={0}
                  value={baseDelayMs}
                  onChange={(e) => setBaseDelayMs(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="e09-max-delay" className="block text-[11px] text-muted-foreground">
                  Max Delay (ms)
                </label>
                <input
                  id="e09-max-delay"
                  type="number"
                  min={0}
                  value={maxDelayMs}
                  onChange={(e) => setMaxDelayMs(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
            </div>
            <ol aria-label="Retry Backoff Schedule" className="flex flex-wrap gap-2 text-[11px] font-mono">
              {retrySchedule.map((row) => (
                <li
                  key={row.attempt}
                  className="rounded border border-border/50 bg-muted/30 px-2 py-1"
                >
                  #{row.attempt}: {row.delayMs}ms
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
