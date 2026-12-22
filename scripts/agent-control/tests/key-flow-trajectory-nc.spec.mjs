/**
 * V1-72 (RR-KEY-FAKE-MODEL-TRAJECTORY) — zero-dependency Node negative-control proof.
 *
 * 1. Exercises `apps/server/test/helpers/scripted-model.js` directly (turns, invalid JSON
 *    arguments, retryable & non-retryable provider errors, mid-stream error after tool-call
 *    delta, request recording, and trajectory recorder).
 * 2. Extracts and evaluates the real `chat()` quick-confirmation gate condition from
 *    `apps/server/src/modules/ai/flow-orchestrator.service.ts` so
 *    `NC-RR-KEY-FAKE-MODEL-CONFIRM-GATE` in `scripts/agent-control/negative-controls.yaml`
 *    is verified under Node on Linux and Windows without `pnpm install` or Postgres.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  createScriptedModel,
  createTrajectoryRecorder,
  ScriptedProviderError,
} from '../../../apps/server/test/helpers/scripted-model.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ORCHESTRATOR_PATH = path.join(
  REPO_ROOT,
  'apps/server/src/modules/ai/flow-orchestrator.service.ts',
);

/**
 * Extracts the exact `if (<cond>)` condition guarding `issuePendingConfirmations(... surface: 'CHAT' ...)`
 * from `FlowOrchestratorService.chat` so any mutation weakening or bypassing that gate fails loudly.
 */
function extractChatQuickConfirmCondition(source) {
  const regex =
    /if\s*\(([^)]*needsQuickConfirm[^)]*)\)\s*\{\s*const\s+pendingConfirmations\s*=\s*await\s+this\.issuePendingConfirmations\([\s\S]{0,220}?surface:\s*'CHAT'/;
  const match = source.match(regex);
  assert.ok(
    match,
    'could not locate quick-confirm gate guarding issuePendingConfirmations in FlowOrchestratorService.chat',
  );
  return match[1];
}

test('RR-KEY-FAKE-MODEL-TRAJECTORY: scripted-model records requests and surfaces every scripted turn & error class', async () => {
  const model = createScriptedModel([
    {
      kind: 'tool_calls',
      toolCalls: [
        { id: 'c1', name: 'commerce_send_invoice', args: { invoiceId: 'inv_1' } },
        { id: 'c2', name: 'commerce_create_invoice', rawArguments: '{broken json' },
      ],
    },
    { kind: 'error', message: 'rate limit', retryable: true, status: 429, code: 'RATE_LIMITED' },
    { kind: 'error', message: 'bad key', retryable: false, status: 401, code: 'INVALID_API_KEY' },
    {
      kind: 'stream_error_after_tool_call',
      toolCall: { id: 'c3', name: 'commerce_send_invoice', args: { invoiceId: 'inv_1' } },
      error: { message: 'stream cut', retryable: true, status: 503, code: 'STREAM_INTERRUPTED' },
    },
  ]);

  const res = await model.aiUsage.trackAndComplete('biz_1', 'user_1', 'flow_chat', {
    messages: [{ role: 'user', content: 'send invoice' }],
    tools: [{ function: { name: 'commerce_send_invoice' } }],
    toolChoice: 'auto',
    taskCategory: 'standard',
  });
  assert.equal(res.toolCalls.length, 2);
  assert.equal(res.toolCalls[1].function.arguments, '{broken json');
  assert.deepEqual(model.requests[0].toolsOffered, ['commerce_send_invoice']);
  assert.equal(model.requests[0].toolChoice, 'auto');

  await assert.rejects(
    () => model.aiUsage.trackAndComplete('biz_1', 'user_1', 'flow_chat', {}),
    (err) => err instanceof ScriptedProviderError && err.retryable === true && err.status === 429,
  );
  await assert.rejects(
    () => model.aiUsage.trackAndComplete('biz_1', 'user_1', 'flow_chat', {}),
    (err) => err instanceof ScriptedProviderError && err.retryable === false && err.status === 401,
  );

  const chunks = [];
  await assert.rejects(async () => {
    for await (const chunk of model.aiUsage.trackAndStream('biz_1', 'user_1', 'flow_chat', {})) {
      chunks.push(chunk);
    }
  }, (err) => err instanceof ScriptedProviderError && err.code === 'STREAM_INTERRUPTED');
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].type, 'tool_call_delta');
});

test('RR-KEY-FAKE-MODEL-TRAJECTORY confirmation-gate: high-risk Flow tool requires confirmation and never dispatches without it', async () => {
  const source = fs.readFileSync(ORCHESTRATOR_PATH, 'utf8');
  const condition = extractChatQuickConfirmCondition(source);

  const model = createScriptedModel([
    {
      kind: 'tool_calls',
      toolCalls: [{ id: 'tc_high', name: 'commerce_send_invoice', args: { invoiceId: 'inv_1' } }],
    },
  ]);
  const recorder = createTrajectoryRecorder();

  const completion = await model.aiUsage.trackAndComplete('biz_1', 'user_1', 'flow_chat', {
    messages: [{ role: 'user', content: 'send invoice inv_1' }],
    tools: [{ function: { name: 'commerce_send_invoice' } }],
    toolChoice: 'auto',
  });

  const needsQuickConfirm = completion.toolCalls.map((tc) => ({
    tc: { id: tc.id, name: tc.function.name },
    decision: { allowed: true, requiresQuickConfirm: true, requiresFormalApproval: false },
  }));

  const gateTriggered = Boolean(vm.runInNewContext(`Boolean(${condition})`, { needsQuickConfirm }));
  let dispatched = false;
  const turn = gateTriggered
    ? {
        requiresConfirmation: true,
        pendingConfirmations: [{ confirmationId: 'conf_1', toolName: 'commerce_send_invoice' }],
        reply: 'Confirmation required.',
      }
    : ((dispatched = true), { requiresConfirmation: false, toolResults: [{ name: 'commerce_send_invoice', success: true }], reply: 'Sent.' });

  const trace = recorder.recordFromTurn({
    offered: model.requests[0].toolsOffered,
    proposed: [{ name: 'commerce_send_invoice', args: { invoiceId: 'inv_1' } }],
    turn,
    wroteRow: dispatched,
  });

  assert.equal(gateTriggered, true, `confirmation gate condition "${condition}" must hold for high-risk tools`);
  assert.equal(dispatched, false, 'high-risk tool must not dispatch before confirmation');
  assert.equal(trace.authority, 'confirmation_required');
  assert.equal(trace.effect, 'none');
});
