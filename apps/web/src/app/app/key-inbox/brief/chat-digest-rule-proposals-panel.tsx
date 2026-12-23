"use client";

import { useMemo, useState } from "react";
import {
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  MessageSquareText,
} from "lucide-react";
import {
  extractDecisionsAndRuleProposals,
  type TranscriptEntry,
} from "@keyflow/shared";

interface ChatDigestRuleProposalsPanelProps {
  businessId?: string | null;
}

const SAMPLE_TRANSCRIPT = [
  "Owner: Going forward, always require dual approval on every supplier purchase order above $1,000.",
  "OpsLead: Noted — we decided to check stock expiry dates before every weekly dispatch.",
  "Owner: Policy: Never allow PHI or clinical diagnosis notes in supplier emails or order forms.",
  "SalesLead: Just confirming the client received their quote.",
].join("\n");

function parseTranscriptLines(raw: string): TranscriptEntry[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return lines.map((line, index) => {
    const colonIdx = line.indexOf(":");
    const hasSpeaker = colonIdx > 0 && colonIdx <= 32;
    const speakerId = hasSpeaker ? line.slice(0, colonIdx).trim() : "participant";
    const text = hasSpeaker ? line.slice(colonIdx + 1).trim() : line;
    return {
      messageId: `msg_${index + 1}`,
      speakerId: speakerId || "participant",
      timestampIso: `2026-12-23T09:${String(index % 60).padStart(2, "0")}:00Z`,
      text,
    };
  });
}

export function ChatDigestRuleProposalsPanel({
  businessId,
}: ChatDigestRuleProposalsPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [threadId, setThreadId] = useState("daily-ops-digest");
  const [transcript, setTranscript] = useState(SAMPLE_TRANSCRIPT);

  const result = useMemo(
    () =>
      extractDecisionsAndRuleProposals({
        businessId: businessId?.trim() || "workspace",
        threadId: threadId.trim() || "thread",
        messages: parseTranscriptLines(transcript),
      }),
    [businessId, threadId, transcript],
  );

  return (
    <section
      aria-label="Deterministic Chat Digest and Rule Proposals"
      className="rounded-xl border border-border/50 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <BookMarked className="w-4 h-4 text-violet-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              Organizational Memory: Chat Digest &amp; Business Rule Proposals
            </div>
            <div className="text-[11px] text-muted-foreground">
              Extract typed decisions &amp; human-gated rule proposals from transcripts · 0 LLM calls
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
        <div className="px-4 pb-4 pt-2 border-t border-border/40 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-[200px] flex-1">
              <label
                htmlFor="chat-digest-thread-id"
                className="block text-[11px] font-medium text-foreground/80 mb-1"
              >
                Thread / Channel Identifier
              </label>
              <input
                id="chat-digest-thread-id"
                type="text"
                value={threadId}
                onChange={(e) => setThreadId(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTranscript(SAMPLE_TRANSCRIPT)}
                className="h-8 px-2.5 rounded-md border border-border text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/30"
              >
                Load Sample Thread
              </button>
              <button
                type="button"
                onClick={() => setTranscript("")}
                className="h-8 px-2.5 rounded-md border border-border text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/30"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="chat-digest-transcript"
              className="block text-[11px] font-medium text-foreground/80"
            >
              Chat / Meeting Transcript (one line per message, optional &ldquo;Speaker: message&rdquo;)
            </label>
            <textarea
              id="chat-digest-transcript"
              rows={4}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Owner: Going forward, always require..."
              className="w-full rounded-md border border-border/60 bg-background p-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-foreground/80">
              <MessageSquareText className="w-3 h-3" />
              Messages: <strong>{result.processedMessages}</strong>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-medium">
              <CheckCircle2 className="w-3 h-3" />
              Decisions: <strong>{result.decisions.length}</strong>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400 font-medium">
              <Lock className="w-3 h-3" />
              Rule Proposals: <strong>{result.ruleProposals.length}</strong>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-foreground/80">
              LLM calls: <strong>{result.llmCalls}</strong>
            </span>
          </div>

          {result.ruleProposals.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-foreground/90">
                Proposed Business Rules (Always Human-Approved · Never Auto-Applied)
              </div>
              <ul className="space-y-2" aria-label="Proposed Business Rules">
                {result.ruleProposals.map((rule) => (
                  <li
                    key={rule.proposalId}
                    className="rounded-lg border border-violet-500/25 bg-violet-500/5 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        v{rule.ruleVersion} · {rule.category}
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span className="px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                          {rule.status}
                        </span>
                        <span className="px-2 py-0.5 rounded-full border border-border/60 bg-muted/40 text-muted-foreground">
                          {rule.requiresHumanApproval && !rule.autoApplied
                            ? "Human Approval Required"
                            : "Reviewed"}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-foreground/85">{rule.ruleStatement}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.decisions.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-foreground/90">
                Extracted Decisions ({result.decisions.length})
              </div>
              <ul className="space-y-1.5" aria-label="Extracted Decisions">
                {result.decisions.map((decision) => (
                  <li
                    key={decision.decisionId}
                    className="rounded-lg border border-border/50 bg-background/60 p-2 text-xs flex flex-wrap items-baseline justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-foreground mr-1.5">
                        {decision.speakerId}:
                      </span>
                      <span className="text-foreground/85">{decision.summary}</span>
                    </div>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-muted-foreground shrink-0">
                      {decision.category}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
