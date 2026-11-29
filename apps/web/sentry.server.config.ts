/** FU-WEB-SENTRY-NEVER-INIT (P323): loaded by src/instrumentation.ts in the nodejs runtime. Disabled with no DSN. */
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './src/lib/sentry-options';

Sentry.init(sentryOptions());
