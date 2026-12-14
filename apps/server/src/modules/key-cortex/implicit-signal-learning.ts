/**
 * Pure, deterministic math & classification primitives for Loop 1 & Loop 3
 * implicit learning: edit-distance diff scoring, conversational correction
 * detection, anti-sycophancy reward mapping, and Beta Thompson Sampling.
 */

export type ImplicitSignalType =
  | 'copy'
  | 'approved_no_edit'
  | 'helpful'
  | 'excellent'
  | 'edit_diff'
  | 'regenerate'
  | 'conversational_correction'
  | 'wrong'
  | 'unhelpful'
  | 'undo_within_5m'
  | 'tool_retry';

export interface ImplicitSignalReward {
  reward: number;
  userResponse: 'accepted' | 'modified' | 'rejected' | 'no_action';
  /** true = increment wins, false = increment losses, null = neutral */
  variantWin: boolean | null;
  extractPreference: boolean;
  antiSycophancyPenalty: boolean;
  editRatio?: number;
}

export interface VariantArm {
  id: string;
  variantKey: string;
  wins: number;
  losses: number;
  enabled: boolean;
}

/**
 * Computes normalized Levenshtein edit ratio in [0, 1] between an AI draft
 * and the user's final sent/saved text. Bounds string length for O(n*m) safety.
 */
export function computeNormalizedEditDistance(draft: string, finalText: string): number {
  const a = draft.trim().slice(0, 600);
  const b = finalText.trim().slice(0, 600);
  if (a === b) return 0;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return Math.round((prev[b.length] / maxLen) * 1000) / 1000;
}

const CORRECTION_PATTERNS: RegExp[] = [
  /^\s*(no|nope|nah|wrong|incorrect|actually|wait)\b[\s,.:!-]/i,
  /\b(that'?s\s+(wrong|incorrect|not\s+right)|you\s+got\s+(that|it)\s+wrong)\b/i,
  /\b(i\s+meant|change\s+(it|that|this)\s+to|switch\s+(it|that|this)\s+to|use\s+[A-Z]{2,5}\s+instead)\b/i,
  /\b(don'?t\s+use|stop\s+using|never\s+use|always\s+use)\b/i,
  /\b(too\s+long|make\s+it\s+shorter|too\s+wordy|wrong\s+(client|currency|amount|date|tax|rate))\b/i,
];

export function classifyConversationalCorrection(userMessage: string): {
  isCorrection: boolean;
  matchedPattern?: string;
} {
  const text = userMessage.trim();
  if (text.length < 4) return { isCorrection: false };
  for (const pat of CORRECTION_PATTERNS) {
    if (pat.test(text)) {
      return { isCorrection: true, matchedPattern: pat.source };
    }
  }
  return { isCorrection: false };
}

export function computeImplicitSignalReward(input: {
  signalType: string;
  draftText?: string;
  finalText?: string;
}): ImplicitSignalReward {
  const st = input.signalType.toLowerCase();

  if (st === 'copy' || st === 'approved_no_edit' || st === 'helpful' || st === 'excellent') {
    return {
      reward: 1.0,
      userResponse: 'accepted',
      variantWin: true,
      extractPreference: false,
      antiSycophancyPenalty: false,
    };
  }

  if (st === 'edit_diff') {
    const ratio =
      typeof input.draftText === 'string' && typeof input.finalText === 'string'
        ? computeNormalizedEditDistance(input.draftText, input.finalText)
        : 0.25;

    if (ratio < 0.05) {
      return {
        reward: 0.9,
        userResponse: 'accepted',
        variantWin: true,
        extractPreference: false,
        antiSycophancyPenalty: false,
        editRatio: ratio,
      };
    }
    if (ratio <= 0.6) {
      return {
        reward: 0.3,
        userResponse: 'modified',
        variantWin: null,
        extractPreference: true,
        antiSycophancyPenalty: false,
        editRatio: ratio,
      };
    }
    return {
      reward: -0.7,
      userResponse: 'rejected',
      variantWin: false,
      extractPreference: true,
      antiSycophancyPenalty: false,
      editRatio: ratio,
    };
  }

  if (st === 'undo_within_5m') {
    return {
      reward: -1.5,
      userResponse: 'rejected',
      variantWin: false,
      extractPreference: false,
      antiSycophancyPenalty: true,
    };
  }

  if (
    st === 'regenerate' ||
    st === 'conversational_correction' ||
    st === 'wrong' ||
    st === 'unhelpful' ||
    st === 'tool_retry'
  ) {
    return {
      reward: -1.0,
      userResponse: 'rejected',
      variantWin: false,
      extractPreference: st === 'conversational_correction' || st === 'wrong',
      antiSycophancyPenalty: false,
    };
  }

  return {
    reward: 0,
    userResponse: 'no_action',
    variantWin: null,
    extractPreference: false,
    antiSycophancyPenalty: false,
  };
}

/**
 * Standard normal sample via Box-Muller transform with injectable RNG.
 */
function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Gamma(shape, 1) sampler via Marsaglia & Tsang's method (valid for shape > 0).
 */
function sampleGamma(shape: number, rng: () => number): number {
  if (shape < 1) {
    const u = Math.max(1e-12, rng());
    return sampleGamma(shape + 1, rng) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (let i = 0; i < 64; i++) {
    const x = sampleStandardNormal(rng);
    const v = 1 + c * x;
    if (v <= 0) continue;
    const v3 = v * v * v;
    const u = Math.max(1e-12, rng());
    if (u < 1 - 0.0331 * x * x * x * x) return d * v3;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v3 + Math.log(v3))) return d * v3;
  }
  return d;
}

/**
 * Draws a sample from Beta(alpha, beta) for Thompson Sampling.
 */
export function sampleBeta(alpha: number, beta: number, rng: () => number = Math.random): number {
  const safeA = Math.max(0.1, alpha);
  const safeB = Math.max(0.1, beta);
  const x = sampleGamma(safeA, rng);
  const y = sampleGamma(safeB, rng);
  const sum = x + y;
  return sum > 0 ? x / sum : 0.5;
}

/**
 * Selects the winning PromptVariant arm via Beta(wins + 1, losses + 1) Thompson Sampling.
 */
export function selectThompsonVariant<T extends VariantArm>(
  variants: T[],
  rng: () => number = Math.random,
): T | null {
  const enabled = variants.filter((v) => v.enabled);
  if (enabled.length === 0) return null;
  if (enabled.length === 1) return enabled[0];

  let best = enabled[0];
  let bestDraw = -1;
  for (const arm of enabled) {
    const draw = sampleBeta(Math.max(0, arm.wins) + 1, Math.max(0, arm.losses) + 1, rng);
    if (draw > bestDraw) {
      bestDraw = draw;
      best = arm;
    }
  }
  return best;
}
