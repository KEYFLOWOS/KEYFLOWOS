#!/usr/bin/env node
/**
 * P289 (FG-MAIN-FLAKES, D-331):
 * Opens (or comments on an existing open) `main-red` blocking GitHub issue
 * whenever a `push` run of `CI/CD Pipeline` on `main` finishes with a
 * non-`success` conclusion.
 *
 * Uses built-in Node 22 `fetch` with zero third-party dependencies.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API_BASE = 'https://api.github.com';
const LABEL_NAME = 'main-red';

function assertRequired(name, value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`open-main-red-issue: missing required parameter ${name}`);
  }
  return value.trim();
}

function apiHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
    'User-Agent': 'keyflowos-main-red-alert',
  };
}

async function ghJson(fetchImpl, url, token, init = {}) {
  const res = await fetchImpl(url, {
    ...init,
    headers: { ...apiHeaders(token), ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const bodyText = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
    throw new Error(`GitHub API ${init.method ?? 'GET'} ${url} failed with HTTP ${res.status}: ${bodyText.slice(0, 300)}`);
  }
  return res.json();
}

async function fetchFailedJobs(fetchImpl, repository, runId, token) {
  try {
    const data = await ghJson(
      fetchImpl,
      `${API_BASE}/repos/${repository}/actions/runs/${encodeURIComponent(runId)}/jobs?per_page=100`,
      token,
    );
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    return jobs.filter((j) => j && j.conclusion && j.conclusion !== 'success' && j.conclusion !== 'skipped');
  } catch {
    return [];
  }
}

function formatBody({ headSha, runId, runUrl, conclusion, failedJobs }) {
  const shortSha = headSha.slice(0, 9);
  const jobLines =
    failedJobs.length > 0
      ? failedJobs.map((j) => `- **${j.name}** (\`${j.conclusion}\`)${j.html_url ? ` — ${j.html_url}` : ''}`).join('\n')
      : '- _(Failed job list unavailable; inspect the workflow run link below.)_';

  return [
    `## Blocking: \`main\` push CI run failed (\`${conclusion}\`)`,
    '',
    `- **Commit:** \`${headSha}\` (\`${shortSha}\`)`,
    `- **Workflow Run:** [#${runId}](${runUrl})`,
    `- **Conclusion:** \`${conclusion}\``,
    '',
    '### Failed / Non-Success Jobs',
    jobLines,
    '',
    'Per D-331 (`P289` `FG-MAIN-FLAKES`), a red `push` run on `main` is a blocking defect and must be triaged and resolved before closing this issue.',
  ].join('\n');
}

export async function handleMainRedRun(ctx, fetchImpl = globalThis.fetch) {
  const eventName = String(ctx?.eventName ?? '').trim();
  const headBranch = String(ctx?.headBranch ?? '').trim();
  const conclusion = String(ctx?.conclusion ?? '').trim();

  // Defense-in-depth: never open an issue for successful, non-push, or non-main runs.
  if (eventName !== 'push' || headBranch !== 'main' || conclusion === 'success') {
    return { action: 'skipped', reason: `event=${eventName}, branch=${headBranch}, conclusion=${conclusion}` };
  }

  const token = assertRequired('token', ctx?.token);
  const repository = assertRequired('repository', ctx?.repository);
  const headSha = assertRequired('headSha', ctx?.headSha);
  const runId = assertRequired('runId', String(ctx?.runId ?? ''));
  const runUrl = assertRequired('runUrl', ctx?.runUrl);
  assertRequired('conclusion', conclusion);

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error(`open-main-red-issue: invalid repository slug "${repository}"`);
  }
  if (!/^[0-9a-f]{7,40}$/i.test(headSha)) {
    throw new Error(`open-main-red-issue: invalid headSha "${headSha}"`);
  }

  const failedJobs = await fetchFailedJobs(fetchImpl, repository, runId, token);
  const body = formatBody({ headSha, runId, runUrl, conclusion, failedJobs });

  const openIssues = await ghJson(
    fetchImpl,
    `${API_BASE}/repos/${repository}/issues?state=open&labels=${encodeURIComponent(LABEL_NAME)}&per_page=10`,
    token,
  );
  const existing = Array.isArray(openIssues) ? openIssues.find((i) => i && typeof i.number === 'number' && !i.pull_request) : null;

  if (existing) {
    await ghJson(
      fetchImpl,
      `${API_BASE}/repos/${repository}/issues/${existing.number}/comments`,
      token,
      { method: 'POST', body: JSON.stringify({ body }) },
    );
    return { action: 'commented', issueNumber: existing.number };
  }

  const shortSha = headSha.slice(0, 9);
  const created = await ghJson(
    fetchImpl,
    `${API_BASE}/repos/${repository}/issues`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        title: `[main-red] Blocking: main push CI failed (${conclusion}) @ ${shortSha}`,
        body,
        labels: [LABEL_NAME],
      }),
    },
  );
  return { action: 'created', issueNumber: created.number, url: created.html_url };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  handleMainRedRun({
    token: process.env.GITHUB_TOKEN,
    repository: process.env.GITHUB_REPOSITORY,
    eventName: process.env.WORKFLOW_EVENT,
    headBranch: process.env.HEAD_BRANCH,
    headSha: process.env.HEAD_SHA,
    runId: process.env.RUN_ID,
    runUrl: process.env.RUN_URL,
    conclusion: process.env.CONCLUSION,
  })
    .then((result) => {
      console.log(`open-main-red-issue: ${JSON.stringify(result)}`);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
