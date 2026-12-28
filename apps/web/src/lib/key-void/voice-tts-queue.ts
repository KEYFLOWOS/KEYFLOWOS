/**
 * Pure Computational Sentence Chunker & Natural Voice Selector for Streaming TTS (`<1ms`, `$0`).
 *
 * Splits live-streaming LLM tokens at natural sentence/clause boundaries so KEY begins
 * speaking Clause 1 while Clause 2 is still generating — slashing Time-To-First-Audio.
 */

export interface SentenceSplitResult {
  readySentences: string[];
  remainder: string;
}

const SENTENCE_BOUNDARY_RE = /([^.!?\n]+[.!?\n]+)(?=\s|$)/g;

/**
 * Extracts completed speakable sentences from an incrementally growing token buffer,
 * holding back incomplete trailing fragments until the next boundary or flush.
 */
export function extractSpeakableSentences(buffer: string, flush = false): SentenceSplitResult {
  const readySentences: string[] = [];
  let lastIndex = 0;

  if (buffer.length > 0) {
    let match: RegExpExecArray | null;
    SENTENCE_BOUNDARY_RE.lastIndex = 0;
    while ((match = SENTENCE_BOUNDARY_RE.exec(buffer)) !== null) {
      const candidate = match[1].trim();
      if (candidate.length >= 6) {
        readySentences.push(candidate);
        lastIndex = match.index + match[0].length;
      }
    }
  }

  const tail = buffer.slice(lastIndex).trim();
  if (flush && tail.length > 0) {
    readySentences.push(tail);
    return { readySentences, remainder: "" };
  }

  return { readySentences, remainder: buffer.slice(lastIndex) };
}

/**
 * Strips internal streaming link/action markers (`[[LINK:...]]`) from spoken/displayed text.
 */
export function stripStreamControlTags(text: string): string {
  return text.replace(/\[\[LINK:[^\]]*\]\]/g, "").replace(/\s{2,}/g, " ").trim();
}

const PREFERRED_VOICE_PATTERNS: readonly RegExp[] = [
  /microsoft\s+(aria|jenny|ava|andrew|brian).*online.*natural/i,
  /google\s+us\s+english/i,
  /samantha/i,
  /ava\s*\(enhanced\)|samantha\s*\(enhanced\)/i,
  /natural/i,
  /en[-_]us/i,
];

/**
 * Picks the highest-quality natural English voice available in the user's browser.
 */
export function pickNaturalVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  for (const pattern of PREFERRED_VOICE_PATTERNS) {
    const found = voices.find((v) => pattern.test(`${v.name} ${v.lang}`));
    if (found) return found;
  }
  return voices.find((v) => /^en/i.test(v.lang)) ?? voices[0] ?? null;
}
