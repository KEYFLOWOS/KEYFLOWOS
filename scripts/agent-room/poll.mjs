#!/usr/bin/env node
/**
 * KEYFLOWOS Zero-Cost Symmetric Agent Check-In Poller (Wave 17).
 *
 * Runs in <50ms at $0 LLM cost. Exits with `{ wake: false }` when the role has
 * no unread addressed messages or dead-letter escalations, so scheduled check-ins
 * only invoke an LLM when real addressed work is waiting.
 *
 * Usage:
 *   node scripts/agent-room/poll.mjs --role @server-builder --json
 */

import { compileAgentRoomState } from './agent-room-engine.mjs';

const args = process.argv.slice(2);
const roleIdx = args.indexOf('--role');
const role = roleIdx >= 0 ? args[roleIdx + 1] : null;
const asJson = args.includes('--json');

if (!role) {
  console.error('Usage: node scripts/agent-room/poll.mjs --role <@role> [--json]');
  process.exit(2);
}

const state = compileAgentRoomState();
const agent = state.agents.find((a) => a.id === role);
if (!agent) {
  console.error(`Unknown role "${role}". Registered: ${state.agents.map((a) => a.id).join(', ')}`);
  process.exit(2);
}

const unreadMessages = state.roleInboxes[role] ?? [];
const relevantDeadLetters = state.deadLetters.filter(
  (dl) => dl.recipient === role || dl.escalateTo === role,
);
const wake = unreadMessages.length > 0 || relevantDeadLetters.length > 0;

const payload = {
  wake,
  costUsd: 0,
  role,
  lane: agent.lane,
  hlc: state.hlc,
  unreadCount: unreadMessages.length,
  deadLetterCount: relevantDeadLetters.length,
  coreMemory: state.coreMemoryByRole[role],
  unreadMessages,
  deadLetters: relevantDeadLetters,
  nextActionPrompt: wake
    ? `Wake ${role}: ${unreadMessages.length} unread addressed message(s), ${relevantDeadLetters.length} SLA dead-letter(s).`
    : `Sleep ${role}: inbox empty ($0 no-op).`,
};

if (asJson) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  console.log(payload.nextActionPrompt);
}
