"use client";

import { useCallback, useState, type ReactNode } from "react";
import { KeyholePortal } from "@/components/home/keyhole-portal";
import { KeyCompanionDialogue } from "@/components/home/key-companion-dialogue";

export interface HomepageSection {
  readonly id: string;
  readonly content: ReactNode;
}

interface KeyHomepageExperienceProps {
  pages: readonly HomepageSection[];
}

/**
 * Orchestrates the KeyFlowOS Obsidian Void × Sovereign Aurora homepage:
 *   1. Subtle non-blocking Keyhole Portal entrance.
 *   2. Docked KEY Control Companion pill (tap or Shift+K to open).
 *   3. Airy, borderless vertical flow across all homepage sections in exact DOM order.
 */
export function KeyHomepageExperience({ pages }: KeyHomepageExperienceProps) {
  const [portalOpened, setPortalOpened] = useState(false);
  const handleOpened = useCallback(() => setPortalOpened(true), []);

  return (
    <>
      <KeyholePortal onOpened={handleOpened} />
      <KeyCompanionDialogue approached={portalOpened} />
      <main className="relative z-10 mx-auto max-w-6xl px-4 sm:px-8 pt-6 sm:pt-10 pb-20 sm:pb-28 space-y-20 sm:space-y-28">
        {pages.map((page) => (
          <div key={page.id}>
            {page.content}
          </div>
        ))}
      </main>
    </>
  );
}
