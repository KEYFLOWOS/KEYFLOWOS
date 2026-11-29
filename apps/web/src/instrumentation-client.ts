/**
 * FU-WEB-SENTRY-NEVER-INIT (P323): Next 16 runs this file in the browser before the app. It initialises Sentry
 * (disabled with no DSN: src/lib/sentry-options.ts). browserTracingIntegration records the page-load and navigation
 * spans, with the web vitals (LCP, CLS, INP, FCP, TTFB) on them: web vitals are never issue events. No Session Replay
 * (P323 ruling 2).
 */
import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/sentry-options";

Sentry.init({
  ...sentryOptions(),
  integrations: [Sentry.browserTracingIntegration()],
});

/** Starts a navigation span for each App Router transition. */
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
