/**
 * Pure Computational Voice Turn-Taking & Acoustic Echo Controller (`<1ms`, `$0`).
 *
 * Solves the core real-world mobile Web Speech API subtleties:
 *   1. Android Chrome fragmented & cumulative `isFinal` chunks -> stitched into ONE clean message
 *      with suffix/prefix overlap deduplication (`mergeTranscriptChunk`).
 *   2. Natural silence-debounced end-of-turn (`computeEndOfTurnDebounceMs`): fast 650ms on
 *      1-word control commands, 1200ms on normal speech, 1700ms when trailing on a conjunction
 *      or hesitation (`"and"`, `"for"`, `"wait"`, `"uh"`).
 *   3. Half-duplex speaker echo guard & transcript echo fingerprinting (`isAcousticEcho`):
 *      prevents KEY from ever hearing its own TTS voice and triggering self-prompting loops.
 */

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Merges a new SpeechRecognition chunk into the current utterance buffer without
 * duplicating words (handles Android Chrome cumulative re-emissions & overlapping windows).
 */
export function mergeTranscriptChunk(accumulated: string, incoming: string): string {
  const prev = accumulated.trim();
  const next = incoming.trim();
  if (!next) return prev;
  if (!prev) return next;

  const prevWords = normalizeWords(prev);
  const nextWords = normalizeWords(next);
  if (nextWords.length === 0) return prev;
  if (prevWords.length === 0) return next;

  const prevNorm = prevWords.join(" ");
  const nextNorm = nextWords.join(" ");

  // Case 1: Android Chrome emitted the full cumulative utterance so far
  if (nextNorm === prevNorm || nextNorm.startsWith(`${prevNorm} `)) {
    return next;
  }

  // Case 2: Exact duplicate tail already present at the end of accumulated buffer
  if (prevNorm === nextNorm || prevNorm.endsWith(` ${nextNorm}`)) {
    return prev;
  }

  // Case 3: Partial word overlap (suffix of prev === prefix of next, up to 8 words)
  const rawNextTokens = next.split(/\s+/);
  const maxOverlap = Math.min(8, prevWords.length, nextWords.length);
  for (let k = maxOverlap; k >= 1; k -= 1) {
    let matches = true;
    for (let i = 0; i < k; i += 1) {
      if (prevWords[prevWords.length - k + i] !== nextWords[i]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      const remainder = rawNextTokens.slice(k).join(" ").trim();
      return remainder ? `${prev} ${remainder}` : prev;
    }
  }

  return `${prev} ${next}`;
}

const FAST_COMMAND_RE = /^(undo|cancel|discard|approve|confirm|stop|send it|save it|looks good)$/i;
const TRAILING_CONTINUATION_RE = /\b(and|or|for|to|with|on|at|in|by|due|via|from|about|wait|actually|make it|um|uh|like|so|then)$/i;

/**
 * Computes the silence window (ms) before committing a spoken utterance as ONE turn.
 */
export function computeEndOfTurnDebounceMs(currentBuffer: string): number {
  const clean = currentBuffer.trim();
  if (!clean) return 1200;
  if (FAST_COMMAND_RE.test(clean)) return 650;
  if (TRAILING_CONTINUATION_RE.test(clean)) return 1700;
  return 1200;
}

/**
 * Detects whether a captured speech transcript is acoustic echo from KEY's own spoken reply.
 */
export function isAcousticEcho(params: {
  transcript: string;
  lastKeySpokenText: string;
  msSinceKeyFinishedSpeaking: number;
  isKeyCurrentlySpeaking: boolean;
}): boolean {
  const { transcript, lastKeySpokenText, msSinceKeyFinishedSpeaking, isKeyCurrentlySpeaking } = params;
  if (isKeyCurrentlySpeaking) return true;
  if (msSinceKeyFinishedSpeaking >= 0 && msSinceKeyFinishedSpeaking < 450) return true;
  if (!lastKeySpokenText.trim() || msSinceKeyFinishedSpeaking > 4500) return false;

  const tWords = normalizeWords(transcript);
  const kWords = normalizeWords(lastKeySpokenText);
  if (tWords.length === 0 || kWords.length === 0) return false;

  const tNorm = tWords.join(" ");
  const kNorm = kWords.join(" ");
  if (kNorm.includes(tNorm) && tWords.length <= 14) return true;

  const kSet = new Set(kWords);
  let overlap = 0;
  for (const w of tWords) {
    if (kSet.has(w)) overlap += 1;
  }
  const ratio = overlap / tWords.length;
  return tWords.length <= 16 && ratio >= 0.6;
}
