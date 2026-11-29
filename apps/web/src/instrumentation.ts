/**
 * FU-WEB-SENTRY-NEVER-INIT (P323): Next 16 calls register() once per server runtime. Each runtime loads its own Sentry
 * config, which initialises Sentry (disabled with no DSN: src/lib/sentry-options.ts).
 */
import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("../sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("../sentry.edge.config");
}

/** Errors thrown while Next renders or handles a request (server components, route handlers, middleware). */
export const onRequestError = Sentry.captureRequestError;
