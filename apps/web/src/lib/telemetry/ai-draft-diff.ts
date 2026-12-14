/**
 * Wire 5 Frontend Telemetry:
 *   1. `emitAiDraftEditDiff` / `useAiDraftDiffTracker`: captures exact
 *      `(draftText -> finalText)` edit-distance pairs whenever a user edits
 *      AI-drafted copy (emails, quotes, invoices, messages) before sending/saving.
 *   2. `trackAiCreatedEntity` / `emitUndoIfRecentlyAiCreated`: 5-minute client
 *      registry of entities created by KEY tool actions. If the user deletes or
 *      reverts that entity within 5 minutes, emits `undo_within_5m` to enforce
 *      anti-sycophancy learning.
 */

import { useCallback, useRef } from "react";
import { createAiQualitySignal } from "@/lib/api/product-analytics";
import { getStoredBusinessId } from "@/lib/workspace";
import { flightRecorder } from "./flight-recorder";

const UNDO_WINDOW_MS = 5 * 60 * 1000;

interface TrackedAiEntity {
  entityId: string;
  entityType: string;
  toolName: string;
  sessionId?: string;
  variantKey?: string;
  createdAtMs: number;
}

const recentAiEntities = new Map<string, TrackedAiEntity>();

function pruneExpiredEntities(nowMs: number): void {
  for (const [id, entry] of recentAiEntities.entries()) {
    if (nowMs - entry.createdAtMs > UNDO_WINDOW_MS) {
      recentAiEntities.delete(id);
    }
  }
}

export function trackAiCreatedEntity(
  input: {
    entityId: string;
    entityType: string;
    toolName: string;
    sessionId?: string;
    variantKey?: string;
  },
  nowMs = Date.now(),
): void {
  const id = input.entityId?.trim();
  if (!id || id.length < 4) return;
  pruneExpiredEntities(nowMs);
  recentAiEntities.set(id, {
    entityId: id,
    entityType: input.entityType,
    toolName: input.toolName,
    sessionId: input.sessionId,
    variantKey: input.variantKey,
    createdAtMs: nowMs,
  });
}

/**
 * Inspects a KEY tool result object (from chat tool execution) and records any
 * created entity ID so deleting it within 5 minutes fires `undo_within_5m`.
 */
export function trackAiToolResultEntities(
  toolName: string,
  result: unknown,
  meta?: { sessionId?: string; variantKey?: string },
  nowMs = Date.now(),
): string[] {
  if (!result || typeof result !== "object") return [];
  const lowerTool = toolName.toLowerCase();
  if (!/(create|add|draft|generate|schedule|book|send|insert|new)/.test(lowerTool)) {
    return [];
  }

  const obj = result as Record<string, unknown>;
  const foundIds: string[] = [];
  const tryRecord = (val: unknown, entityType: string) => {
    if (typeof val === "string" && val.trim().length >= 4) {
      trackAiCreatedEntity(
        {
          entityId: val.trim(),
          entityType,
          toolName,
          sessionId: meta?.sessionId,
          variantKey: meta?.variantKey,
        },
        nowMs,
      );
      foundIds.push(val.trim());
    }
  };

  tryRecord(obj.id, toolName);
  for (const nestedKey of ["invoice", "quote", "contact", "booking", "task", "project", "expense", "deal", "record", "data"]) {
    const nested = obj[nestedKey];
    if (nested && typeof nested === "object" && "id" in nested) {
      tryRecord((nested as Record<string, unknown>).id, nestedKey);
    }
  }
  return foundIds;
}

/**
 * Checks if a DELETE path contains an entity ID created by KEY within the last
 * 5 minutes. If so, emits `undo_within_5m` (anti-sycophancy penalty).
 */
export function checkAndEmitUndoForDeletePath(
  deletePath: string,
  nowMs = Date.now(),
): TrackedAiEntity | null {
  pruneExpiredEntities(nowMs);
  if (recentAiEntities.size === 0) return null;

  const cleanPath = deletePath.split("?")[0];
  const segments = cleanPath.split("/").filter(Boolean);
  for (const seg of segments) {
    const match = recentAiEntities.get(seg);
    if (!match) continue;
    recentAiEntities.delete(seg);

    flightRecorder.enqueueEvent({
      eventName: "ai.undo_within_5m",
      module: match.entityType,
      entityType: match.entityType,
      entityId: match.entityId,
      properties: {
        toolName: match.toolName,
        elapsedMs: nowMs - match.createdAtMs,
        variantKey: match.variantKey,
      },
    });

    const businessId = getStoredBusinessId();
    if (businessId) {
      void createAiQualitySignal(businessId, {
        commandId: match.entityId,
        module: match.entityType,
        signalType: "undo_within_5m",
        rating: 1,
        comment: `Deleted AI-created ${match.entityType} (${match.toolName}) within ${Math.round((nowMs - match.createdAtMs) / 1000)}s`,
        context: {
          sessionId: match.sessionId,
          variantKey: match.variantKey,
          toolName: match.toolName,
          entityId: match.entityId,
          elapsedMs: nowMs - match.createdAtMs,
        },
      });
    }
    return match;
  }

  return null;
}

export function clearTrackedAiEntities(): void {
  recentAiEntities.clear();
}

export function emitAiDraftEditDiff(input: {
  module: string;
  draftText: string;
  finalText: string;
  commandId?: string;
  sessionId?: string;
  variantKey?: string;
}): boolean {
  const draft = input.draftText.trim();
  const finalText = input.finalText.trim();
  if (!draft || !finalText) return false;

  const unchanged = draft === finalText;
  const signalType = unchanged ? "approved_no_edit" : "edit_diff";

  flightRecorder.enqueueEvent({
    eventName: unchanged ? "ai.draft_approved_no_edit" : "ai.draft_edited",
    module: input.module,
    properties: {
      commandId: input.commandId,
      variantKey: input.variantKey,
      draftLength: draft.length,
      finalLength: finalText.length,
    },
  });

  const businessId = getStoredBusinessId();
  if (!businessId) return true;

  void createAiQualitySignal(businessId, {
    commandId: input.commandId,
    module: input.module,
    signalType,
    rating: unchanged ? 5 : 3,
    comment: unchanged ? undefined : finalText.slice(0, 500),
    context: {
      sessionId: input.sessionId,
      variantKey: input.variantKey,
      draftText: draft.slice(0, 600),
      finalText: finalText.slice(0, 600),
    },
  });

  return true;
}

/**
 * React hook for any AI-assisted composer (email, invoice note, quote, message).
 * Call `captureDraft(aiText)` when KEY fills the draft and `reportFinal(userText)`
 * when the user saves or sends it.
 */
export function useAiDraftDiffTracker(config: {
  module: string;
  commandId?: string;
  sessionId?: string;
  variantKey?: string;
}) {
  const draftRef = useRef<string | null>(null);

  const captureDraft = useCallback((draftText: string) => {
    draftRef.current = draftText;
  }, []);

  const reportFinal = useCallback(
    (finalText: string) => {
      if (!draftRef.current) return false;
      const sent = emitAiDraftEditDiff({
        module: config.module,
        draftText: draftRef.current,
        finalText,
        commandId: config.commandId,
        sessionId: config.sessionId,
        variantKey: config.variantKey,
      });
      draftRef.current = null;
      return sent;
    },
    [config.module, config.commandId, config.sessionId, config.variantKey],
  );

  return { captureDraft, reportFinal };
}
