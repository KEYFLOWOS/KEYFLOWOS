const DEFAULT_HEALTH_PORT = 8081;
const DEFAULT_LIVEKIT_WORKER_PORT = 8082;

function parsePort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || !raw.trim()) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) return fallback;
  return parsed;
}

/**
 * Resolves the custom `/healthz` HTTP port and the LiveKit AgentServer built-in
 * HTTP port, guaranteeing they never collide (`@livekit/agents` defaults its
 * internal HTTP server to port 8081, which collides with `VOICE_AGENT_HEALTH_PORT=8081`
 * unless explicitly separated).
 */
export function resolveVoiceAgentPorts(env: NodeJS.ProcessEnv = process.env): {
  healthPort: number;
  workerHttpPort: number;
} {
  const healthPort = parsePort(env.VOICE_AGENT_HEALTH_PORT, DEFAULT_HEALTH_PORT);
  const requestedWorkerPort = parsePort(
    env.LIVEKIT_WORKER_HTTP_PORT,
    DEFAULT_LIVEKIT_WORKER_PORT,
  );
  const workerHttpPort =
    requestedWorkerPort === healthPort
      ? healthPort === 65535
        ? 65534
        : healthPort + 1
      : requestedWorkerPort;
  return { healthPort, workerHttpPort };
}
