/**
 * The control-room ledger (V1-FU-LEDGER-273; docs/reconstruction/rnd/RND-L-LEDGER-273.md).
 *
 * scripts/agent-control/control-room.json lists every control-room issue,
 * oldest first. It is the only place a control-room issue number is defined:
 *   - readers of authority (merge grants, holds, the reconcile fold, AUTO_MERGE
 *     records and their audit, the local worker) fold EVERY listed issue, one
 *     listing per issue, and an issue they cannot read makes the whole
 *     snapshot unverified, never empty;
 *   - grant provenance accepts a comment on a listed issue and nothing else;
 *   - writers post to the last listed issue, the active control room, only.
 * A rollover (CLAUDE.md, 2,350 comments) appends the successor's number here;
 * no reader or writer changes. Workflow literals cannot read this file and are
 * pinned to the active issue by tests/control-room-routing.spec.mjs.
 */

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const CONTROL_ROOM_FILE = fileURLToPath(new URL('../control-room.json', import.meta.url));

/** The ledger list from a parsed control-room.json; anything else throws. */
export function parseLedger(doc) {
  const ledger = doc?.ledger;
  if (!Array.isArray(ledger) || ledger.length === 0) throw new Error('control-room ledger: a non-empty "ledger" list is required');
  ledger.forEach((n, i) => {
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`control-room ledger: entry ${i} is not a positive issue number`);
    if (i > 0 && n <= ledger[i - 1]) throw new Error('control-room ledger: issues must be listed oldest first, without repeats');
  });
  return Object.freeze([...ledger]);
}

export function loadLedger(file = CONTROL_ROOM_FILE) {
  return parseLedger(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')));
}

export const LEDGER_ISSUES = loadLedger();

/** The active control room: the last ledger entry. */
export const activeIssue = (ledger = LEDGER_ISSUES) => ledger[ledger.length - 1];
export const ACTIVE_CONTROL_ISSUE = activeIssue(LEDGER_ISSUES);

export const isLedgerIssue = (n, ledger = LEDGER_ISSUES) => ledger.includes(Number(n));

/** One comment listing per ledger issue, oldest issue first. */
export const ledgerReadPaths = (repository, ledger = LEDGER_ISSUES) => ledger.map((n) => `/repos/${repository}/issues/${n}/comments`);

/** Where a writer posts: the active issue only. */
export const ledgerWritePath = (repository, ledger = LEDGER_ISSUES) => `/repos/${repository}/issues/${activeIssue(ledger)}/comments`;

const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The issue number of a browser comment URL on `repository`, or null. */
export function issueOfCommentUrl(url, repository) {
  const m = String(url ?? '').match(new RegExp(`^https://github\\.com/${escape(repository)}/issues/(\\d+)#issuecomment-\\d+$`));
  return m ? Number(m[1]) : null;
}

/** Whether a browser comment URL is on a ledger issue of `repository`. */
export function onLedgerIssue(url, repository, ledger = LEDGER_ISSUES) {
  const n = issueOfCommentUrl(url, repository);
  return n !== null && isLedgerIssue(n, ledger);
}

/**
 * Every comment of every ledger issue, issue by issue. `read(path)` returns
 * one issue's complete listing (all pages); a failure, or a listing that is
 * not a list, fails the whole read: a partial ledger is not a snapshot.
 */
export async function readLedgerComments(read, repository, ledger = LEDGER_ISSUES) {
  const all = [];
  for (const path of ledgerReadPaths(repository, ledger)) {
    // A failure propagates unchanged (its message and status are the reader's).
    const listing = await read(path);
    if (!Array.isArray(listing)) throw new Error(`control-room listing is not a list (${path})`);
    all.push(...listing);
  }
  return all;
}

export default {
  CONTROL_ROOM_FILE, parseLedger, loadLedger, LEDGER_ISSUES, activeIssue, ACTIVE_CONTROL_ISSUE, isLedgerIssue,
  ledgerReadPaths, ledgerWritePath, issueOfCommentUrl, onLedgerIssue, readLedgerComments,
};
