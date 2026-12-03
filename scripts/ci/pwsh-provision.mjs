/**
 * V1-FU-CI-PWSH-PROVISION: the contract for PowerShell on a Linux runner.
 *
 * A job that requires PowerShell (KF_REQUIRE_POWERSHELL=1, a `shell: pwsh`
 * step, a step that runs pwsh, or a step that runs a suite in
 * CI_FAIL_CLOSED_SUITES) and does not run on Windows must install
 * the pinned PowerShell itself, before anything needs it. It may not assume
 * the runner image ships pwsh: on 2026-12-02 a "Portable proof (ubuntu)" run
 * (job 143815884566, image ubuntu-26.04 20261122.9.1) landed on an image
 * without it and 23 control-plane tests failed with "KF_REQUIRE_POWERSHELL=1
 * but neither pwsh nor powershell is available", while main's runs on the
 * same image version had pwsh and passed. A job's verdict must not depend on
 * which runner it lands on. windows-latest jobs have PowerShell built in.
 *
 * The provisioning, in two steps:
 *   PROVISION_STEP  downloads the pinned PowerShell .deb from Microsoft's
 *                   package repository over HTTPS only, checks its SHA-256
 *                   before anything installs it, and installs it with apt
 *                   (which resolves its libicu/libssl dependencies on any
 *                   supported Ubuntu). The .deb is Microsoft's universal
 *                   amd64 package: the same file is published for every
 *                   Ubuntu release. The hash is the one in the repository's
 *                   Packages index, which its signed InRelease covers.
 *   ASSERT_STEP     fails the job, at a step that names the cause, unless
 *                   `pwsh --version` reports exactly the pinned version.
 * Both run under `shell: bash` (-e -o pipefail), unconditionally, and before
 * the first step that sets KF_REQUIRE_POWERSHELL or runs PowerShell.
 *
 * To move the pin, change PWSH_PIN here and the env of both steps in every
 * workflow the census finds (scripts/ci/pwsh-provision.spec.mjs).
 */

/** The pinned PowerShell. Every Linux PowerShell job installs exactly this. */
export const PWSH_PIN = Object.freeze({
  version: '7.6.5',
  url: 'https://packages.microsoft.com/ubuntu/24.04/prod/pool/main/p/powershell/powershell_7.6.5-1.deb_amd64.deb',
  sha256: 'dd683d29a5c95ed43e426f4fe1679469d8b89e78ea955455f6238a0b0e6f1a24',
});

/**
 * Suites whose PowerShell-backed proofs fail closed, not skip, under CI: the
 * agent-control worker proofs fail when CI is truthy or GITHUB_ACTIONS=true
 * (tests/worker.spec.mjs isCiEnv), and every GitHub runner sets both. A step
 * that runs one of these specs needs PowerShell even when it never sets
 * KF_REQUIRE_POWERSHELL (V1-FU-AUTOPILOT-CONTROL-ROOM: autopilot
 * normalize-event). pwsh-provision.spec.mjs fails when a source that fails
 * closed on a missing PowerShell lives outside every prefix listed here.
 */
export const CI_FAIL_CLOSED_SUITES = Object.freeze(['scripts/agent-control/tests/']);

export const PROVISION_STEP = 'Provision PowerShell';
export const ASSERT_STEP = 'Assert PowerShell is provisioned';

const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const stepsOf = (job) => (Array.isArray(job?.steps) ? job.steps : []);
const runOf = (step) => String(step?.run ?? '');
const hasRequireEnv = (env) => Boolean(env && typeof env === 'object' && Object.hasOwn(env, 'KF_REQUIRE_POWERSHELL'));
/** True when the step runs node on a spec under a CI_FAIL_CLOSED_SUITES prefix (a glob such as tests/*.spec.mjs included). */
const runsCiFailClosedSuite = (step) => {
  const words = runOf(step).split(/[\s'"=;&|()]+/).map((w) => w.replace(/^\.\//, ''));
  return words.includes('node') && words.some((w) => w.endsWith('.spec.mjs') && CI_FAIL_CLOSED_SUITES.some((prefix) => w.startsWith(prefix)));
};
const runsPwsh = (step) => /^(pwsh|powershell)\b/i.test(String(step?.shell ?? '').trim()) || /(^|[\s;&|(`$])(pwsh|powershell)(\.exe)?(\s|$)/im.test(runOf(step));

/** True when the job runs on a Windows runner (and so has PowerShell built in). */
export function isWindowsJob(job) {
  const labels = asList(job?.['runs-on']).map((l) => String(l));
  return labels.length > 0 && labels.every((l) => /^windows(-|$)/i.test(l.trim()));
}

/** True when the step needs PowerShell: it requires it, runs it, or runs a suite that fails closed without it under CI. */
function stepNeedsPowerShell(step) {
  return step?.name !== ASSERT_STEP && (hasRequireEnv(step?.env) || runsPwsh(step) || runsCiFailClosedSuite(step));
}

/** True when the job needs PowerShell: KF_REQUIRE_POWERSHELL at workflow, job or step level, a step that runs it, or a step that runs a CI fail-closed suite. */
export function needsPowerShell(doc, job) {
  if (hasRequireEnv(doc?.env) || hasRequireEnv(job?.env)) return true;
  return stepsOf(job).some((s) => stepNeedsPowerShell(s));
}

/** [jobId, job] for every job of the parsed workflow that needs PowerShell and does not run on Windows. */
export function linuxPowerShellJobs(doc) {
  const jobs = doc?.jobs && typeof doc.jobs === 'object' ? doc.jobs : {};
  return Object.entries(jobs).filter(([, job]) => !isWindowsJob(job) && needsPowerShell(doc, job));
}

/** Every way `job` fails to provision the pinned PowerShell before it needs it (an empty list is a pass). */
export function provisionProblems(job, label, doc = {}) {
  const problems = [];
  const p = (msg) => problems.push(`${label}: ${msg}`);
  const steps = stepsOf(job);
  const at = (name) => steps.findIndex((s) => s?.name === name);
  const provisionAt = at(PROVISION_STEP);
  const assertAt = at(ASSERT_STEP);

  if (steps.filter((s) => s?.name === PROVISION_STEP).length > 1) p(`more than one "${PROVISION_STEP}" step`);
  if (steps.filter((s) => s?.name === ASSERT_STEP).length > 1) p(`more than one "${ASSERT_STEP}" step`);

  if (provisionAt < 0) {
    p(`no "${PROVISION_STEP}" step: a Linux job that requires PowerShell must install the pinned PowerShell, not assume the runner image has it`);
  } else {
    const step = steps[provisionAt];
    const run = runOf(step);
    const lines = run.split('\n').map((l) => l.trim());
    if (step.shell !== 'bash') p(`"${PROVISION_STEP}" must declare shell: bash (-e -o pipefail)`);
    if (step.if !== undefined) p(`"${PROVISION_STEP}" must run unconditionally`);
    if (step.uses !== undefined) p(`"${PROVISION_STEP}" must be a run step, not an action`);
    if (String(step.env?.PWSH_VERSION) !== PWSH_PIN.version) p(`"${PROVISION_STEP}" must set PWSH_VERSION ${PWSH_PIN.version} (found ${JSON.stringify(step.env?.PWSH_VERSION)})`);
    if (step.env?.PWSH_DEB_URL !== PWSH_PIN.url) p(`"${PROVISION_STEP}" must set PWSH_DEB_URL ${PWSH_PIN.url} (found ${JSON.stringify(step.env?.PWSH_DEB_URL)})`);
    if (step.env?.PWSH_DEB_SHA256 !== PWSH_PIN.sha256) p(`"${PROVISION_STEP}" must set PWSH_DEB_SHA256 ${PWSH_PIN.sha256} (found ${JSON.stringify(step.env?.PWSH_DEB_SHA256)})`);
    const fetchAt = lines.findIndex((l) => /^curl\s/.test(l) && l.includes('"$PWSH_DEB_URL"'));
    const checkAt = lines.findIndex((l) => /\$PWSH_DEB_SHA256\b/.test(l) && /\|\s*sha256sum --check --strict\b/.test(l));
    const installAt = lines.findIndex((l) => /\bapt-get install\b/.test(l));
    if (fetchAt < 0) p(`"${PROVISION_STEP}" must download "$PWSH_DEB_URL" with curl`);
    else {
      const fetch = lines[fetchAt];
      for (const flag of ['--fail', "--proto '=https'"]) if (!fetch.includes(flag)) p(`"${PROVISION_STEP}" must download with curl ${flag}`);
    }
    if (checkAt < 0) p(`"${PROVISION_STEP}" must check the download against "$PWSH_DEB_SHA256" with sha256sum --check --strict`);
    if (installAt < 0) p(`"${PROVISION_STEP}" must install the package with apt-get install`);
    if (fetchAt >= 0 && checkAt >= 0 && checkAt < fetchAt) p(`"${PROVISION_STEP}" checks the hash before it downloads`);
    if (checkAt >= 0 && installAt >= 0 && installAt < checkAt) p(`"${PROVISION_STEP}" installs before it checks the hash`);
    if (/(\|\|\s*true|\|\|\s*:)(\s|$)/m.test(run) || /^\s*set \+e\b/m.test(run)) p(`"${PROVISION_STEP}" may not swallow a failure (|| true, set +e)`);
  }

  if (assertAt < 0) {
    p(`no "${ASSERT_STEP}" step: the job must fail at a step that names a missing or wrong PowerShell, not deep inside its tests`);
  } else {
    const step = steps[assertAt];
    const run = runOf(step);
    if (step.shell !== 'bash') p(`"${ASSERT_STEP}" must declare shell: bash (-e -o pipefail)`);
    if (step.if !== undefined) p(`"${ASSERT_STEP}" must run unconditionally`);
    if (String(step.env?.PWSH_VERSION) !== PWSH_PIN.version) p(`"${ASSERT_STEP}" must set PWSH_VERSION ${PWSH_PIN.version} (found ${JSON.stringify(step.env?.PWSH_VERSION)})`);
    if (!/\bpwsh --version\b/.test(run)) p(`"${ASSERT_STEP}" must run pwsh --version`);
    if (!/PowerShell \$PWSH_VERSION/.test(run)) p(`"${ASSERT_STEP}" must compare pwsh --version with "PowerShell $PWSH_VERSION"`);
    if (/(\|\|\s*true|\|\|\s*:)(\s|$)/m.test(run) || /^\s*set \+e\b/m.test(run)) p(`"${ASSERT_STEP}" may not swallow a failure (|| true, set +e)`);
  }
  if (provisionAt >= 0 && assertAt >= 0 && assertAt < provisionAt) p(`"${ASSERT_STEP}" runs before "${PROVISION_STEP}"`);

  if (hasRequireEnv(doc?.env) || hasRequireEnv(job?.env)) {
    // Workflow- or job-level KF_REQUIRE_POWERSHELL reaches every step; the
    // provisioning steps then only have to come before the first other run step.
    const firstOther = steps.findIndex((s, i) => i !== provisionAt && i !== assertAt && s?.run !== undefined);
    if (firstOther >= 0 && (provisionAt < 0 || assertAt < 0 || firstOther < Math.max(provisionAt, assertAt))) p('a step runs before PowerShell is provisioned and asserted');
  }
  const firstNeed = steps.findIndex((s) => stepNeedsPowerShell(s));
  if (firstNeed >= 0 && provisionAt >= 0 && assertAt >= 0 && firstNeed < Math.max(provisionAt, assertAt)) {
    p(`step ${JSON.stringify(steps[firstNeed].name ?? runOf(steps[firstNeed]).split('\n')[0])} needs PowerShell before it is provisioned and asserted`);
  }
  return problems;
}
