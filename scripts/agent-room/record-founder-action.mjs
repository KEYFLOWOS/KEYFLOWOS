#!/usr/bin/env node
/**
 * Deterministic Founder Chamber Room Action Recorder (Wave 18).
 *
 * Reads a JSON action payload from stdin (no shell interpolation), validates via
 * `appendRoomEvent` + CaMeL trust rules, writes to `events.jsonl`, recompiles
 * `ROOM-SUMMARY.json`, and emits the updated state JSON on stdout.
 */

import { readFileSync } from 'node:fs';
import {
  appendRoomEvent,
  compileAgentRoomState,
  writeCompiledRoomSummary,
} from './agent-room-engine.mjs';

const rawInput = readFileSync(0, 'utf8').trim();
if (!rawInput) {
  console.error('Missing JSON payload on stdin');
  process.exit(2);
}

let payload;
try {
  payload = JSON.parse(rawInput);
} catch {
  console.error('Invalid JSON payload');
  process.exit(2);
}

const current = compileAgentRoomState();

if (payload.action === 'decide') {
  const decisionId = String(payload.decisionId || '').trim();
  const choiceId = String(payload.choiceId || '').trim();
  const note = String(payload.note || '').trim().slice(0, 400);

  const target = current.decisions.find((d) => d.id === decisionId);
  if (!target) {
    console.error(`Decision not found: ${decisionId}`);
    process.exit(1);
  }
  const option = target.options.find((o) => o.id === choiceId);
  if (!option) {
    console.error(`Invalid choice "${choiceId}" for decision ${decisionId}`);
    process.exit(1);
  }

  const notifyRoles = Array.isArray(target.notifyRoles) && target.notifyRoles.length > 0
    ? target.notifyRoles
    : ['@coordinator'];

  appendRoomEvent({
    id: `msg_dec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'founder.decision.recorded',
    from: '@founder',
    to: notifyRoles,
    threadId: target.threadId,
    inReplyTo: target.eventId,
    state: 'submitted',
    visibility: 'public',
    trust: { capability: 'founder-ruling', source: 'founder-chamber-ui' },
    summary: `Founder ruled "${option.label}" on ${target.title}${note ? ` — ${note}` : ''}`,
    resolution: {
      decisionId: target.id,
      choiceId: option.id,
      choiceLabel: option.label,
      note,
    },
  });

  const updated = writeCompiledRoomSummary();
  console.log(JSON.stringify(updated));
  process.exit(0);
}

if (payload.action === 'dispatch') {
  const to = Array.isArray(payload.to)
    ? payload.to.map((r) => String(r).trim()).filter(Boolean)
    : [];
  const threadId = String(payload.threadId || `founder:${Date.now().toString(36)}`).trim().slice(0, 80);
  const summary = String(payload.summary || '').trim().slice(0, 500);
  const visibility = payload.visibility === 'private' ? 'private' : 'public';

  if (to.length === 0 || !summary) {
    console.error('dispatch requires non-empty to[] and summary');
    process.exit(2);
  }

  const event = {
    id: `msg_fnd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'agent.handoff.requested',
    from: '@founder',
    to,
    threadId,
    state: 'submitted',
    visibility,
    trust: { capability: 'founder-ruling', source: 'founder-chamber-ui' },
    summary,
  };

  if (payload.claimCheckUri && payload.claimCheckSha256) {
    event.claimCheck = {
      uri: String(payload.claimCheckUri).trim(),
      sha256: String(payload.claimCheckSha256).trim().toLowerCase(),
    };
  }

  appendRoomEvent(event);
  const updated = writeCompiledRoomSummary();
  console.log(JSON.stringify(updated));
  process.exit(0);
}

console.error(`Unsupported action: ${String(payload.action)}`);
process.exit(2);
