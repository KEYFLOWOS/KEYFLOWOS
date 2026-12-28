"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { armSensoryOnFirstGesture, fireSensory } from "@/lib/sensory/sensory-engine";

interface KeyholePortalProps {
  /** Called once the keyhole finishes opening so KEY can approach the user. */
  onOpened?: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Full-viewport KEY-shaped Keyhole Portal opening sequence.
 *
 * Purely visual (`aria-hidden="true"`), GPU-composited (`transform` + `opacity`),
 * renders over the already-hydrated SSR homepage so SEO & LCP stay intact,
 * unlocks automatically on entry (or immediately on tap), and respects
 * `prefers-reduced-motion`.
 */
export function KeyholePortal({ onOpened }: KeyholePortalProps) {
  const [phase, setPhase] = useState<"locked" | "opening" | "gone">("locked");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (prefersReducedMotion()) {
      const tImmediate = window.setTimeout(() => {
        setPhase("gone");
        onOpened?.();
      }, 0);
      return () => window.clearTimeout(tImmediate);
    }

    const tOpen = window.setTimeout(() => {
      setPhase("opening");
    }, 380);

    const tDone = window.setTimeout(() => {
      setPhase("gone");
      onOpened?.();
    }, 1350);

    return () => {
      window.clearTimeout(tOpen);
      window.clearTimeout(tDone);
    };
  }, [onOpened]);

  const handleTapSkip = () => {
    armSensoryOnFirstGesture();
    fireSensory("confirm");
    setPhase("opening");
    window.setTimeout(() => {
      setPhase("gone");
      onOpened?.();
    }, 520);
  };

  return (
    <AnimatePresence>
      {phase !== "gone" && (
        <motion.div
          aria-hidden="true"
          onClick={handleTapSkip}
          initial={{ opacity: 1 }}
          animate={{ opacity: phase === "opening" ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.65, delay: phase === "opening" ? 0.3 : 0, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[var(--kf-z-stacked)] flex items-center justify-center overflow-hidden bg-[hsl(20_14%_3%)] pointer-events-none"
        >
          {/* Ambient amber/teal keyhole backlight */}
          <motion.div
            initial={{ scale: 0.85, opacity: 0.45 }}
            animate={{
              scale: phase === "opening" ? 3.2 : 1.08,
              opacity: phase === "opening" ? 0 : 0.85,
            }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute h-72 w-72 rounded-full bg-[radial-gradient(circle,hsl(24_95%_55%/0.42),hsl(173_58%_39%/0.18)_55%,transparent_72%)] blur-2xl"
          />

          {/* Expanding 4D Holographic KEY Keyhole Aperture */}
          <motion.div
            initial={{ scale: 0.88, opacity: 0.96 }}
            animate={{
              scale: phase === "opening" ? 18 : 1,
              opacity: phase === "opening" ? 0 : 1,
            }}
            transition={{ duration: 0.92, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex items-center justify-center will-change-transform"
          >
            <KeyHologramEntity size={240} state={phase === "opening" ? "speaking" : "thinking"} mood="amber" interactive={false} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
