"use client";

import { HERO_WORDS, HERO_TYPING, useTypingEffect } from "@/app/hero-words";

/**
 * Isolated client island for the hero typing word so `/` stays a fast Server Component.
 * Keeps `h1 span:last-of-type` directly holding the typed text node (P238 R8 contract).
 */
export function HeroTypingWord() {
  const typedWord = useTypingEffect(HERO_WORDS, HERO_TYPING.speed, HERO_TYPING.pause);

  return (
    <span className="bg-gradient-to-r from-[hsl(24_95%_58%)] via-[hsl(34_95%_62%)] to-[hsl(173_62%_50%)] bg-clip-text text-transparent">
      {typedWord}
      <span
        aria-hidden="true"
        className="inline-block w-[3px] h-[0.82em] bg-[hsl(24_95%_55%)] ml-1 align-middle rounded-full animate-pulse"
      />
    </span>
  );
}
