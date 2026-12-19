"use client";

import { useState, useCallback } from "react";

export function useCopyToClipboard(timeout = 2000) {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), timeout);
      } catch (__nfErr) { console.warn(`[use-copy-to-clipboard] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
        setCopied(false);
      }
    },
    [timeout]
  );

  return { copied, copy };
}
