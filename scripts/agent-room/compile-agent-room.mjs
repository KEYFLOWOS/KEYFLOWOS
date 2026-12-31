#!/usr/bin/env node
/**
 * KEYFLOWOS Sovereign Agent Room Compiler (Wave 17).
 *
 * Compiles append-only `architecture/agent-room/events.jsonl` into derived
 * views (ROOM-SUMMARY.json & <=2KB per-role MemGPT Core Memory) in <50ms at $0.
 *
 * Usage:
 *   node scripts/agent-room/compile-agent-room.mjs
 *   node scripts/agent-room/compile-agent-room.mjs --write
 *   node scripts/agent-room/compile-agent-room.mjs --json
 *   node scripts/agent-room/compile-agent-room.mjs --role @server-builder
 */

import { compileAgentRoomState, writeCompiledRoomSummary } from './agent-room-engine.mjs';

const args = process.argv.slice(2);
const wantWrite = args.includes('--write');
const wantJson = args.includes('--json');
const roleIdx = args.indexOf('--role');
const roleFilter = roleIdx >= 0 ? args[roleIdx + 1] : null;

const state = wantWrite ? writeCompiledRoomSummary() : compileAgentRoomState();

if (!state.valid) {
  console.error('Agent Room validation errors:', state.validationErrors);
  process.exit(1);
}

if (roleFilter) {
  const mem = state.coreMemoryByRole[roleFilter];
  if (!mem) {
    console.error(`Unknown agent role: ${roleFilter}`);
    process.exit(1);
  }
  console.log(JSON.stringify(mem, null, 2));
  process.exit(0);
}

if (wantJson) {
  console.log(JSON.stringify(state, null, 2));
  process.exit(0);
}

console.log(
  `KEYFLOWOS Sovereign Agent Room | HLC=${state.hlc} | valid=${state.valid}` +
    `\nAgents=${state.counts.agents} | ActiveEvents=${state.counts.activeEvents} | Invalidated=${state.counts.invalidatedEvents} | Quarantined=${state.counts.quarantinedEvents}` +
    `\nFounder Decisions: ${state.counts.pendingDecisions} pending / ${state.counts.resolvedDecisions} resolved | Dead-Letter SLA=${state.counts.deadLetters}`,
);
for (const agent of state.agents) {
  const inbox = state.roleInboxes[agent.id] ?? [];
  const mem = state.coreMemoryByRole[agent.id];
  console.log(`  ${agent.id.padEnd(16)} unread=${inbox.length}  coreMemory=${mem.bytes}/${mem.budgetBytes}B`);
}
