/**
 * V1-24b review (SEC-V124b-2) + U05-R1 Steps 9-10:
 * Model egress kill-switch evaluation for the KEY voice-agent worker process
 * (`KEY_DISABLED`, `ALL_MODEL_EGRESS_DISABLED`, `LLM_DISABLED`, `SPEECH_MODELS_DISABLED`).
 *
 * Parsed identically to `apps/server/src/core/config/env.ts`: '1' or 'true',
 * case-insensitive, surrounding whitespace ignored.
 */
function flagOn(value: string | undefined): boolean {
  if (value === undefined) return false;
  const v = value.trim().toLowerCase();
  return v === '1' || v === 'true';
}

export function keyDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return flagOn(env.KEY_DISABLED);
}

/** U05-R1: Any switch that prohibits realtime voice LLM sessions in the worker. */
export function voiceAgentEgressDisabled(env: NodeJS.ProcessEnv = process.env): string | null {
  if (keyDisabled(env)) return 'key_disabled';
  if (flagOn(env.ALL_MODEL_EGRESS_DISABLED)) return 'all_model_egress_disabled';
  if (flagOn(env.LLM_DISABLED)) return 'llm_disabled';
  if (flagOn(env.SPEECH_MODELS_DISABLED)) return 'speech_models_disabled';
  return null;
}

export const KEY_DISABLED_JOB_NOTICE = 'KEY_DISABLED is set: KEY is switched off, so the KEY voice agent takes no job';

/** The part of a LiveKit JobRequest the filter uses. */
export interface JobRequestLike {
  accept(): Promise<void>;
  reject(): Promise<void>;
}

/**
 * The worker's job filter (WorkerOptions.requestFunc): rejects every dispatched
 * job while KEY_DISABLED, ALL_MODEL_EGRESS_DISABLED, LLM_DISABLED, or
 * SPEECH_MODELS_DISABLED is set; otherwise accepts it.
 */
export async function screenJobRequest(req: JobRequestLike, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const reason = voiceAgentEgressDisabled(env);
  if (reason) {
    const notice = reason === 'key_disabled'
      ? KEY_DISABLED_JOB_NOTICE
      : `Model egress disabled (${reason}): the KEY voice agent takes no job`;
    console.warn(`[voice-agent] ${notice}: job rejected`);
    await req.reject();
    return;
  }
  await req.accept();
}
