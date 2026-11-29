"use client";

import { useEffect, useRef, useState } from "react";
import { spaceBelongsToControl } from "@/components/key/space-key-target";

interface UsePushToTalkOptions {
  onStart?: () => void;
  onStop?: () => void;
  onCancel?: () => void;
  minHoldMs?: number;
  disabled?: boolean;
}

export function usePushToTalk({
  onStart,
  onStop,
  onCancel,
  minHoldMs = 300,
  disabled = false,
}: UsePushToTalkOptions) {
  const [isListening, setIsListening] = useState(false);
  const [showOverlay, setShowOverlay] = useState(false);
  const holdStartRef = useRef<number>(0);
  const activeRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== " ") return;
      if (activeRef.current) {
        e.preventDefault();
        return;
      }
      if (e.repeat) return;
      // FU-KEY-PTT-SPACE-SWALLOWED (P398): as KeyAgent's listener. A Space on a control, or one already handled, is
      // not push-to-talk's.
      if (e.defaultPrevented || spaceBelongsToControl(e.target)) return;
      e.preventDefault();
      activeRef.current = true;
      holdStartRef.current = Date.now();
      setShowOverlay(true);
      timerRef.current = setTimeout(() => {
        if (activeRef.current) {
          setIsListening(true);
          onStart?.();
        }
      }, minHoldMs);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key !== " ") return;
      if (!activeRef.current) return;
      e.preventDefault();
      activeRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const heldFor = Date.now() - holdStartRef.current;
      setShowOverlay(false);
      if (isListening) {
        setIsListening(false);
        onStop?.();
      } else if (heldFor < minHoldMs) {
        onCancel?.();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [disabled, isListening, minHoldMs, onStart, onStop, onCancel]);

  return { isListening, showOverlay };
}
