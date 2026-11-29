import { useEffect, useState } from "react";

/**
 * P238 R4-1: the words the homepage hero types after "Run your business with". In their own module so the homepage
 * spec reads the same list the page types (a page file may export only what Next allows). R5 (D-337, with P319): no
 * "autopilot", which claims the work runs itself.
 */
export const HERO_WORDS = ["clarity", "confidence", "intelligence", "ease"];

/** P238 R5-1: the hero's timing: a letter typed per `speed` ms, the full word held `pause` ms, deleted at half speed. */
export const HERO_TYPING = { speed: 80, pause: 2200 };

/**
 * P238 R5-1: the typed word. Each word is typed from empty to full, held, deleted to empty, and then the next word is
 * typed from empty; after the last word the first comes again. One timer at a time, from the state shown: the earlier
 * hook kept deleting past empty (so the next word started part-typed) and, after the last word, stayed on it.
 */
export function useTypingEffect(words: string[], speed = HERO_TYPING.speed, pause = HERO_TYPING.pause): string {
  const [text, setText] = useState("");
  const [wordIndex, setWordIndex] = useState(0);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const word = words[wordIndex] ?? "";
    let delay: number;
    let step: () => void;
    if (!deleting && text === word) {
      delay = pause;
      step = () => setDeleting(true);
    } else if (!deleting) {
      delay = speed;
      step = () => setText(word.slice(0, text.length + 1));
    } else if (text.length > 0) {
      delay = speed / 2;
      step = () => setText(text.slice(0, -1));
    } else {
      delay = speed;
      step = () => {
        setDeleting(false);
        setWordIndex((i) => (i + 1) % words.length);
      };
    }
    const timer = setTimeout(step, delay);
    return () => clearTimeout(timer);
  }, [text, deleting, wordIndex, words, speed, pause]);

  return text;
}
