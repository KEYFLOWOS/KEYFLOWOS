import os from "node:os";
import path from "node:path";
import { AuthManager } from "./auth";
import { AntigravityWatcher } from "./connectors/antigravity-watcher";
import { CloudPullWatcher } from "./connectors/cloud-pull-watcher";
import { SystemDockerWatcher } from "./connectors/system-docker-watcher";
import { FanoutBus } from "./fanout";
import { createStreamHubServer } from "./server";
import { createStreamStore } from "./store";

async function main(): Promise<void> {
  const host = process.env.STREAM_HUB_HOST?.trim() || "127.0.0.1";
  const port = Number(process.env.STREAM_HUB_PORT ?? 4310);
  const dataDir =
    process.env.STREAM_HUB_DATA_DIR?.trim() ||
    path.join(os.homedir(), ".keyflow-stream-hub");
  const maxEvents = Number(process.env.STREAM_HUB_MAX_EVENTS ?? 100_000);
  const maxAgeDays = Number(process.env.STREAM_HUB_MAX_AGE_DAYS ?? 7);
  const allowedTailscaleUsers = (process.env.STREAM_HUB_TAILSCALE_USERS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => u.length > 0);

  if (host !== "127.0.0.1" && host !== "::1" && host !== "localhost") {
    process.stderr.write(
      `[stream-hub] WARNING: binding to ${host} instead of 127.0.0.1; disabling Tailscale-User-Login loopback header trust.\n`,
    );
  }

  const store = await createStreamStore({
    dataDir,
    maxEvents: Number.isFinite(maxEvents) && maxEvents > 0 ? maxEvents : 100_000,
    maxAgeMs:
      (Number.isFinite(maxAgeDays) && maxAgeDays > 0 ? maxAgeDays : 7) *
      24 *
      60 *
      60 *
      1000,
  });

  const auth = new AuthManager({
    dataDir,
    adminTokenOverride: process.env.STREAM_HUB_ADMIN_TOKEN,
    allowedTailscaleUsers,
    trustLoopbackHeader:
      host === "127.0.0.1" || host === "::1" || host === "localhost",
  });

  const fanout = new FanoutBus();
  const enableWatchers = process.env.STREAM_HUB_DISABLE_WATCHERS !== "true";
  const cloudPullWatcher = new CloudPullWatcher({
    dataDir,
    store,
    fanout,
    enableGithub: enableWatchers,
  });
  const server = createStreamHubServer({ store, auth, fanout, cloudPullWatcher });

  const antigravityWatcher = enableWatchers
    ? new AntigravityWatcher({ store, fanout })
    : undefined;
  const systemDockerWatcher = enableWatchers
    ? new SystemDockerWatcher({ store, fanout })
    : undefined;

  const pruneTimer = setInterval(() => {
    const removed = store.prune();
    if (removed > 0) {
      process.stdout.write(`[stream-hub] pruned ${removed} expired/excess events\n`);
    }
  }, 5 * 60 * 1000);
  pruneTimer.unref();

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve());
  });

  antigravityWatcher?.start();
  systemDockerWatcher?.start();
  cloudPullWatcher.start();

  process.stdout.write(
    `[stream-hub] listening on http://${host}:${port} (storage=${store.adapter}, dataDir=${dataDir}, watchers=${enableWatchers}, node=${process.version})\n`,
  );

  const shutdown = (signal: string): void => {
    process.stdout.write(`[stream-hub] received ${signal}, shutting down...\n`);
    clearInterval(pruneTimer);
    antigravityWatcher?.stop();
    systemDockerWatcher?.stop();
    cloudPullWatcher.stop();
    fanout.close();
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  process.stderr.write(
    `[stream-hub] fatal boot error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`,
  );
  process.exit(1);
});
