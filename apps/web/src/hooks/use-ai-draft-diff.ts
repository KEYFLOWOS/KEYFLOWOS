"use client";

import { useCallback, useRef } from "react";
import { emitAiDraftEditDiff } from "@/lib/telemetry/ai-draft-diff";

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
