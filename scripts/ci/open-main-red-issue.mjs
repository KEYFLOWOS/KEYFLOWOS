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

function validateRepository(repository) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error(`open-main-red-issue: invalid repository slug "${repository}"`);
  }
  const [owner, repo] = repository.split('/');
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    throw new Error(`open-main-red-issue: repository path traversal segment rejected "${repository}"`);
  }
  return repository;
}

function validateRunId(runId) {
  if (!/^\d+$/.test(runId)) {
    throw new Error(`open-main-red-issue: invalid numeric runId "${runId}"`);
  }
  return runId;
}

function validateConclusion(conclusion) {
  if (!/^[a-z_]+$/.test(conclusion)) {
    throw new Error(`open-main-red-issue: invalid conclusion "${conclusion}"`);
  }
  return conclusion;
}

function validateRunUrl(runUrl, repository, runId) {
  if (/[\s()<>[\]\u0000-\u001f\u007f]/.test(runUrl)) {
    throw new Error(`open-main-red-issue: unsafe characters in runUrl "${runUrl}"`);
  }
  let parsed;
  try {
    parsed = new URL(runUrl);
  } catch {
    throw new Error(`open-main-red-issue: malformed runUrl "${runUrl}"`);
  }
  const expectedPrefix = `/${repository}/actions/runs/${runId}`;
  if (parsed.origin !== 'https://github.com' || parsed.username || parsed.password) {
    throw new Error(`open-main-red-issue: runUrl must be https://github.com/... without credentials or custom port (got "${runUrl}")`);
  }
  if (parsed.pathname !== expectedPrefix && !parsed.pathname.startsWith(`${expectedPrefix}/`)) {
    throw new Error(`open-main-red-issue: runUrl path mismatch (expected prefix "${expectedPrefix}", got "${parsed.pathname}")`);
  }
  return parsed.toString();
}

function sanitizeMarkdownText(raw) {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ')
    .trim();
  return cleaned.replace(/[\\*_`[\]<>]/g, '\\$&');
}

function sanitizeSafeHttpsUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\s()<>[\]\u0000-\u001f\u007f]/.test(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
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

async function ghRequest(fetchImpl, url, token, init = {}) {
  const res = await fetchImpl(url, {
    ...init,
    headers: { ...apiHeaders(token), ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const bodyText = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
    throw new Error(`GitHub API ${init.method ?? 'GET'} ${url} failed with HTTP ${res.status}: ${bodyText.slice(0, 300)}`);
  }
  const data = await res.json();
  const linkHeader = typeof res.headers?.get === 'function' ? res.headers.get('link') : null;
  return { data, linkHeader };
}

function parseNextLink(linkHeader, repository) {
  if (typeof linkHeader !== 'string' || !linkHeader) return null;
  const match = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
  if (!match) return null;
  const candidate = match[1];
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`open-main-red-issue: malformed Link rel="next" URL "${candidate}"`);
  }
  const expectedPath = `/repos/${repository}/issues`;
  const validPath =
    parsed.pathname === expectedPath || /^\/repositories\/\d+\/issues$/.test(parsed.pathname);
  if (parsed.origin !== API_BASE || parsed.username || parsed.password || !validPath) {
    throw new Error(
      `open-main-red-issue: unsafe Link rel="next" URL rejected (expected ${API_BASE}${expectedPath} or /repositories/<id>/issues, got "${candidate}")`,
    );
  }
  return parsed.toString();
}

async function fetchFailedJobs(fetchImpl, repository, runId, token) {
  try {
    const { data } = await ghRequest(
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

async function findOpenMainRedIssue(fetchImpl, repository, token) {
  let nextUrl = `${API_BASE}/repos/${repository}/issues?state=open&labels=${encodeURIComponent(LABEL_NAME)}&per_page=100`;
  for (let page = 0; page < 10 && nextUrl; page += 1) {
    const { data, linkHeader } = await ghRequest(fetchImpl, nextUrl, token);
    const items = Array.isArray(data) ? data : [];
    const existing = items.find((i) => i && Number.isInteger(i.number) && i.number > 0 && !i.pull_request);
    if (existing) return existing;
    nextUrl = parseNextLink(linkHeader, repository);
  }
  return null;
}

function formatBody({ headSha, runId, runUrl, conclusion, failedJobs }) {
  const shortSha = headSha.slice(0, 9);
  const jobLines =
    failedJobs.length > 0
      ? failedJobs
          .map((j) => {
            const safeName = sanitizeMarkdownText(j.name);
            const safeConc = sanitizeMarkdownText(j.conclusion);
            const safeUrl = sanitizeSafeHttpsUrl(j.html_url);
            return `- **${safeName}** (\`${safeConc}\`)${safeUrl ? ` — ${safeUrl}` : ''}`;
          })
          .join('\n')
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
  const repository = validateRepository(assertRequired('repository', ctx?.repository));
  const headSha = assertRequired('headSha', ctx?.headSha);
  const runId = validateRunId(assertRequired('runId', String(ctx?.runId ?? '')));
  const safeConclusion = validateConclusion(assertRequired('conclusion', conclusion));
  const runUrl = validateRunUrl(assertRequired('runUrl', ctx?.runUrl), repository, runId);

  if (!/^[0-9a-f]{7,40}$/i.test(headSha)) {
    throw new Error(`open-main-red-issue: invalid headSha "${headSha}"`);
  }

  const failedJobs = await fetchFailedJobs(fetchImpl, repository, runId, token);
  const body = formatBody({ headSha, runId, runUrl, conclusion: safeConclusion, failedJobs });

  const existing = await findOpenMainRedIssue(fetchImpl, repository, token);
  if (existing) {
    await ghRequest(
      fetchImpl,
      `${API_BASE}/repos/${repository}/issues/${existing.number}/comments`,
      token,
      { method: 'POST', body: JSON.stringify({ body }) },
    );
    return { action: 'commented', issueNumber: existing.number };
  }

  const shortSha = headSha.slice(0, 9);
  const { data: created } = await ghRequest(
    fetchImpl,
    `${API_BASE}/repos/${repository}/issues`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        title: `[main-red] Blocking: main push CI failed (${safeConclusion}) @ ${shortSha}`,
        body,
        labels: [LABEL_NAME],
      }),
    },
  );
  return { action: 'created', issueNumber: created.number, url: created.html_url };
}

export async function closeMainRedIssueOnGreen(ctx, fetchImpl = globalThis.fetch) {
  const eventName = String(ctx?.eventName ?? '').trim();
  const headBranch = String(ctx?.headBranch ?? '').trim();
  const conclusion = String(ctx?.conclusion ?? '').trim();

  if (eventName !== 'push' || headBranch !== 'main' || conclusion !== 'success') {
    return { action: 'skipped', reason: `event=${eventName}, branch=${headBranch}, conclusion=${conclusion}` };
  }

  const token = assertRequired('token', ctx?.token);
  const repository = validateRepository(assertRequired('repository', ctx?.repository));
  const headSha = assertRequired('headSha', ctx?.headSha);
  const runId = validateRunId(assertRequired('runId', String(ctx?.runId ?? '')));
  const runUrl = validateRunUrl(assertRequired('runUrl', ctx?.runUrl), repository, runId);

  if (!/^[0-9a-f]{7,40}$/i.test(headSha)) {
    throw new Error(`open-main-red-issue: invalid headSha "${headSha}"`);
  }

  const existing = await findOpenMainRedIssue(fetchImpl, repository, token);
  if (!existing) {
    return { action: 'none_open' };
  }

  const shortSha = headSha.slice(0, 9);
  const body = [
    `Resolved: \`main\` push CI run [#${runId}](${runUrl}) succeeded at \`${headSha}\` (\`${shortSha}\`).`,
    '',
    'Closing this `main-red` issue automatically per RND-F Packet 1 (`PIPELINE-WATCHDOG`).',
  ].join('\n');

  await ghRequest(
    fetchImpl,
    `${API_BASE}/repos/${repository}/issues/${existing.number}/comments`,
    token,
    { method: 'POST', body: JSON.stringify({ body }) },
  );
  await ghRequest(
    fetchImpl,
    `${API_BASE}/repos/${repository}/issues/${existing.number}`,
    token,
    { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed' }) },
  );
  return { action: 'closed', issueNumber: existing.number };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const closeMode = process.argv.includes('--close-if-open');
  const handler = closeMode ? closeMainRedIssueOnGreen : handleMainRedRun;
  handler({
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
