import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import {
  MAX_GRAPHQL_PR_PAGE_SIZE,
  classifyFailureLog,
  computeSprtVerdict,
  evaluateRetryDecision,
  fetchOpenPrsPaginated,
  findEjectedCleanPrs,
  normalizeGraphqlPrNode,
} from '../../orchestration/flake-classifier.mjs';

describe('ORCH-02: Wald SPRT Flake Classifier & Anti-Fake-Green Bounded Queue Keeper', () => {
  it('POSITIVE CONTROL: classifies pure runner-infrastructure faults (BlobNotFound, Windows taskkill) as INFRA_FLAKE and allows 1 retry', () => {
    const blobDecision = evaluateRetryDecision({
      logText: '<?xml version="1.0"?><Error><Code>BlobNotFound</Code><Message>The specified blob does not exist.</Message></Error>',
      attemptsOnSha: 0,
    });
    assert.equal(blobDecision.allow, true);
    assert.equal(blobDecision.triage.classification, 'INFRA_FLAKE');
    assert.deepEqual(blobDecision.triage.infraMatches, ['GITHUB_BLOB_NOT_FOUND']);

    const winDecision = evaluateRetryDecision({
      logText: 'HARNESS WARNING: taskkill /PID 5832 /T /F failed (exit 255): Reason: Access is denied.',
      attemptsOnSha: 0,
    });
    assert.equal(winDecision.allow, true);
    assert.deepEqual(winDecision.triage.infraMatches, ['WINDOWS_TASKKILL_ACCESS_DENIED']);
  });

  it('NEGATIVE CONTROL (D-331 Anti-Fake-Green): AssertionError, TS errors, and proof-manifest rejections NEVER retry', () => {
    for (const log of [
      'AssertionError: expected 1 to strictly equal 2',
      'src/modules/reports/reports.service.spec.ts(100,90): error TS2345: Argument not assignable',
      'REJECTED payments-actor.json KF_PROOF_REQUIRED_CASE_FAILED',
      'FAIL  src/modules/ai/ai.spec.ts',
    ]) {
      const res = evaluateRetryDecision({ logText: log, attemptsOnSha: 0 });
      assert.equal(res.allow, false);
      assert.equal(res.triage.classification, 'REAL_FAILURE');
      assert.equal(res.triage.retryEligible, false);
    }
  });

  it('NEGATIVE CONTROL (spoof resistance): infra signature alongside AssertionError MUST fail closed (no retry)', () => {
    const spoofed = [
      'The self-hosted runner lost communication with the server',
      '<Code>BlobNotFound</Code>',
      'AssertionError: expected [ "Close", "KEYFLOWOS" ] to deeply equal [ "KEYFLOWOS" ]',
    ].join('\n');
    const res = evaluateRetryDecision({ logText: spoofed, attemptsOnSha: 0 });
    assert.equal(res.allow, false);
    assert.equal(res.triage.classification, 'REAL_FAILURE');
    assert.ok(res.triage.vetoMatches.includes('ASSERTION_ERROR'));
  });

  it('NEGATIVE CONTROL (strict retry cap): refuses second retry on the same commit SHA even if maxRetriesPerSha is inflated', () => {
    const log = '<Code>BlobNotFound</Code>';
    const second = evaluateRetryDecision({
      logText: log,
      attemptsOnSha: 1,
      maxRetriesPerSha: 5, // hard-clamped to 1!
    });
    assert.equal(second.allow, false);
    assert.match(second.reason, /RETRY_BUDGET_EXHAUSTED/);
  });

  it('NEGATIVE CONTROL (unknown error fails closed): unrecognized failure log is never retried', () => {
    const res = classifyFailureLog('Process exited with code 137 (OOM)');
    assert.equal(res.classification, 'UNKNOWN_FAILURE');
    assert.equal(res.retryEligible, false);
  });

  it('Wald (1945) SPRT math accurately distinguishes stable vs flaky vs inconclusive test histories', () => {
    const stable = computeSprtVerdict({ runs: 30, failures: 0 });
    assert.equal(stable.verdict, 'STABLE_CONFIRMED');
    assert.ok(stable.llr <= stable.lowerBound);

    const flaky = computeSprtVerdict({ runs: 10, failures: 4 });
    assert.equal(flaky.verdict, 'FLAKY_CONFIRMED');
    assert.ok(flaky.llr >= flaky.upperBound);

    const inconclusive = computeSprtVerdict({ runs: 5, failures: 1 });
    assert.equal(inconclusive.verdict, 'CONTINUE_SAMPLING');
  });

  it('findEjectedCleanPrs detects innocently ejected CLEAN PRs while respecting hold-for-audit, drafts, and failing checks', () => {
    const green = [{ status: 'COMPLETED', conclusion: 'SUCCESS' }];
    const red = [{ status: 'COMPLETED', conclusion: 'FAILURE' }];
    const eligible = findEjectedCleanPrs([
      { number: 714, title: 'Wave 2B', state: 'OPEN', isDraft: false, mergeStateStatus: 'CLEAN', autoMergeRequest: null, labels: [], statusCheckRollup: green },
      { number: 715, title: 'Held', state: 'OPEN', isDraft: false, mergeStateStatus: 'CLEAN', autoMergeRequest: null, labels: [{ name: 'hold-for-audit' }], statusCheckRollup: green },
      { number: 716, title: 'Draft', state: 'OPEN', isDraft: true, mergeStateStatus: 'CLEAN', autoMergeRequest: null, labels: [], statusCheckRollup: green },
      { number: 717, title: 'Already armed', state: 'OPEN', isDraft: false, mergeStateStatus: 'CLEAN', autoMergeRequest: { enabledAt: '2026-12-19' }, labels: [], statusCheckRollup: green },
      { number: 718, title: 'Failing', state: 'OPEN', isDraft: false, mergeStateStatus: 'CLEAN', autoMergeRequest: null, labels: [], statusCheckRollup: red },
    ]);
    assert.deepEqual(eligible.map((p) => p.number), [714]);
  });

  it('fetchOpenPrsPaginated paginates cursor pages, clamps pageSize <= 25, and retries transient HTTP 502 once', () => {
    const seen = [];
    let transientFailed = false;
    const prs = fetchOpenPrsPaginated({
      pageSize: 100, // must clamp to MAX_GRAPHQL_PR_PAGE_SIZE (25)
      maxRetries: 2,
      execGraphql: ({ first, after }) => {
        seen.push({ first, after });
        if (!after && !transientFailed) {
          transientFailed = true;
          throw new Error('HTTP 502: 502 Bad Gateway (https://api.github.com/graphql)');
        }
        if (!after) {
          return {
            data: {
              repository: {
                pullRequests: {
                  pageInfo: { hasNextPage: true, endCursor: 'cursor_p1' },
                  nodes: [
                    {
                      number: 1001,
                      title: 'Page 1 Clean PR',
                      state: 'OPEN',
                      isDraft: false,
                      mergeStateStatus: 'CLEAN',
                      autoMergeRequest: null,
                      labels: { nodes: [] },
                      commits: {
                        nodes: [
                          {
                            commit: {
                              statusCheckRollup: {
                                state: 'SUCCESS',
                                contexts: {
                                  nodes: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }],
                                },
                              },
                            },
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            },
          };
        }
        return {
          data: {
            repository: {
              pullRequests: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    number: 1002,
                    title: 'Page 2 Clean PR',
                    state: 'OPEN',
                    isDraft: false,
                    mergeStateStatus: 'CLEAN',
                    autoMergeRequest: null,
                    labels: { nodes: [] },
                    commits: {
                      nodes: [
                        {
                          commit: {
                            statusCheckRollup: {
                              state: 'SUCCESS',
                              contexts: {
                                nodes: [{ __typename: 'StatusContext', state: 'SUCCESS' }],
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          },
        };
      },
    });

    assert.equal(seen[0].first, MAX_GRAPHQL_PR_PAGE_SIZE);
    assert.equal(seen.length, 3); // 1 transient 502 retry + page 1 + page 2
    assert.deepEqual(findEjectedCleanPrs(prs).map((p) => p.number), [1001, 1002]);
  });

  it('NEGATIVE CONTROL: rollup.state FAILURE fails closed even when visible contexts all passed, and non-transient GraphQL errors never retry', () => {
    const normalized = normalizeGraphqlPrNode({
      number: 1003,
      title: 'Overflow failure outside last 50 contexts',
      state: 'OPEN',
      isDraft: false,
      mergeStateStatus: 'CLEAN',
      autoMergeRequest: null,
      labels: { nodes: [] },
      commits: {
        nodes: [
          {
            commit: {
              statusCheckRollup: {
                state: 'FAILURE',
                contexts: {
                  nodes: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }],
                },
              },
            },
          },
        ],
      },
    });
    assert.deepEqual(findEjectedCleanPrs([normalized]), []);

    let attempts = 0;
    assert.throws(() => {
      fetchOpenPrsPaginated({
        maxRetries: 2,
        execGraphql: () => {
          attempts += 1;
          throw new Error('HTTP 401: Bad credentials');
        },
      });
    }, /HTTP 401/);
    assert.equal(attempts, 1);

    const src = fs.readFileSync(new URL('../../orchestration/flake-classifier.mjs', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /--limit['",\s]+100/, 'flake-classifier must never run monolithic --limit 100 GraphQL PR list');
  });
});
