/**
 * KEYFLOWOS Wave 19 — CQRS Unified Notebook Bridge (DDIA Ch. 11).
 *
 * Read-only, 100% deterministic ($0) projection that folds KEYFLOWOS's legacy
 * notebooks (`WORK-LEDGER.json`, `OS.md`, `control-room.json`) into the
 * Sovereign Agent Room's single unified view — WITHOUT hand-editing or mutating
 * any reconstruction ledger.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function readUnifiedLegacySources(repoRoot) {
  const workLedgerPath = resolve(repoRoot, 'docs/reconstruction/WORK-LEDGER.json');
  const osMdPath = resolve(repoRoot, 'architecture/os/OS.md');
  const controlRoomPath = resolve(repoRoot, 'scripts/agent-control/control-room.json');

  let osCyclesStatus = 'unknown';
  if (existsSync(osMdPath)) {
    const raw = readFileSync(osMdPath, 'utf8');
    const m = raw.match(/^status:\s*([A-Za-z0-9_-]+)/m);
    osCyclesStatus = m ? m[1] : 'active';
  }

  let publicControlRoomIssue = 273;
  if (existsSync(controlRoomPath)) {
    try {
      const cr = JSON.parse(readFileSync(controlRoomPath, 'utf8'));
      if (Array.isArray(cr.ledger) && cr.ledger.length > 0) {
        publicControlRoomIssue = Number(cr.ledger[cr.ledger.length - 1]) || 273;
      }
    } catch {
      // keep default 273
    }
  }

  const bridgedDecisions = [];
  let inFlightCount = 0;
  let followUpCount = 0;
  let openOwnerQuestionsCount = 0;

  if (existsSync(workLedgerPath)) {
    try {
      const ledger = JSON.parse(readFileSync(workLedgerPath, 'utf8'));
      inFlightCount = Array.isArray(ledger.in_flight)
        ? ledger.in_flight.filter((x) => x && x.stage !== 'done' && x.stage !== 'closed').length
        : 0;
      followUpCount = Array.isArray(ledger.follow_ups)
        ? ledger.follow_ups.filter((x) => x && x.stage !== 'done' && x.stage !== 'closed').length
        : 0;

      const ownerQueue = Array.isArray(ledger.owner_queue) ? ledger.owner_queue : [];
      for (const item of ownerQueue) {
        if (!item || typeof item.id !== 'string') continue;
        if (item.status === 'answered' || item.status === 'closed' || item.answer) continue;

        openOwnerQuestionsCount += 1;
        const blocking = Array.isArray(item.blocking) ? item.blocking.filter(Boolean) : [];
        const recommendedText =
          typeof item.default === 'string' && item.default.trim()
            ? item.default.trim()
            : 'Keep restrictive default until explicitly amended';

        bridgedDecisions.push({
          id: item.id,
          origin: 'work-ledger',
          eventId: `ledger:${item.id}`,
          threadId: `oq:${item.id.toLowerCase()}`,
          hlc: '000000000000000-0000-work-ledger',
          timestamp: '2026-12-06T00:00:00.000Z',
          from: '@coordinator',
          title: item.id,
          question: String(item.question || item.id).trim(),
          blastRadius:
            blocking.length > 0
              ? `Blocks: ${blocking.join(', ')}${item.source ? ` (${item.source})` : ''}`
              : item.source
                ? `Source: ${item.source}`
                : 'Bridged from docs/reconstruction/WORK-LEDGER.json',
          recommendedOptionId: 'approve-recommended',
          notifyRoles: ['@coordinator', '@web-builder', '@server-builder'],
          options: [
            {
              id: 'approve-recommended',
              label: 'Approve Recommended Default',
              detail: recommendedText.slice(0, 220),
            },
            {
              id: 'keep-restrictive',
              label: 'Hold / Keep Restrictive',
              detail: 'Keep current restrictive guard in force; do not widen or release.',
            },
            {
              id: 'custom-ruling',
              label: 'Custom Ruling (Use Note)',
              detail: 'Record a custom Founder ruling in the note box below.',
            },
          ],
          status: 'pending',
          resolution: null,
        });
      }
    } catch {
      // Fail safely on malformed external ledger without crashing the Room
    }
  }

  return {
    summary: {
      workLedgerPresent: existsSync(workLedgerPath),
      workLedgerOpenQuestions: openOwnerQuestionsCount,
      workLedgerInFlight: inFlightCount,
      workLedgerFollowUps: followUpCount,
      osCyclesStatus,
      publicControlRoomIssue,
    },
    bridgedDecisions,
  };
}

export function buildPollerScheduleSpec(role = '@server-builder', intervalMinutes = 30) {
  const safeRole = String(role).trim();
  const mins = Math.max(5, Math.min(240, Number(intervalMinutes) || 30));
  return {
    role: safeRole,
    intervalMinutes: mins,
    costWhenIdleUsd: 0,
    cliCommand: `node scripts/agent-room/poll.mjs --role ${safeRole} --json`,
    cronExpression: `*/${mins} * * * *`,
    windowsSchtasksCommand: `schtasks /Create /TN "KEYFLOWOS-AgentRoom-${safeRole.replace(/^@/, '')}" /SC MINUTE /MO ${mins} /TR "node scripts/agent-room/poll.mjs --role ${safeRole} --json" /F`,
  };
}
