#!/usr/bin/env node
/**
 * KEYFLOWOS Wave 23 — Zero-Cost Symmetric Agent Poller Schedule Helper.
 *
 * Prints ready-to-run schedule commands (Windows Task Scheduler, cron, or
 * Antigravity /automation) for `scripts/agent-room/poll.mjs`. Dry-run by
 * default (never mutates host scheduler without explicit operator action).
 *
 * Usage:
 *   node scripts/agent-room/install-poller-schedule.mjs --role @server-builder --minutes 30
 */

import { buildPollerScheduleSpec } from './sync-room-sources.mjs';

const args = process.argv.slice(2);
const roleIdx = args.indexOf('--role');
const minIdx = args.indexOf('--minutes');
const role = roleIdx >= 0 ? args[roleIdx + 1] : '@server-builder';
const minutes = minIdx >= 0 ? Number(args[minIdx + 1]) : 30;

const spec = buildPollerScheduleSpec(role, minutes);
process.stdout.write(`${JSON.stringify(spec, null, 2)}\n`);
