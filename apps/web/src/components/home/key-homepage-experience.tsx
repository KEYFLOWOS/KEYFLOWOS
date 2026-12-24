"use client";

import { useCallback, useState } from "react";
import { KeyholePortal } from "@/components/home/keyhole-portal";
import { KeyCompanionDialogue } from "@/components/home/key-companion-dialogue";
import { VerticalFlipBook, type FlipBookPage } from "@/components/home/vertical-flip-book";

interface KeyHomepageExperienceProps {
  pages: readonly FlipBookPage[];
}

/**
 * Orchestrates the 3-beat KeyFlowOS entry experience:
 *   1. KEY-shaped Keyhole Portal opens into the homepage.
 *   2. Animated KEY Companion approaches with its dialogue box (same controls as KEY Pill).
 *   3. Homepage content is presented as a tactile 3D Vertical Flip-Book / Notepad.
 */
export function KeyHomepageExperience({ pages }: KeyHomepageExperienceProps) {
  const [portalOpened, setPortalOpened] = useState(false);
  const handleOpened = useCallback(() => setPortalOpened(true), []);

  return (
    <>
      <KeyholePortal onOpened={handleOpened} />
      <KeyCompanionDialogue approached={portalOpened} />
      <VerticalFlipBook pages={pages} />
    </>
  );
}
