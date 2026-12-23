#!/usr/bin/env node
/**
 * Guard-the-Bar Anti-Loosening Diff Gate (ML-22, LC-NO-FALSE-GREEN).
 *
 * Adapted from the "Guard the Bar" discipline (quality-constraints) and
 * base-commit gate-edit scrutiny (scrub-gate.sh) in georgewangyu/GeorgeCodingAgent (MIT).
 *
 * Scans added diff lines (`git diff --unified=0 <base>...<head>`) for the
 * cheapest roads to a false green:
 *   1. UNEXPLAINED_SUPPRESSION — newly added eslint-disable, @ts-ignore,
 *      @ts-expect-error, @ts-nocheck, biome-ignore, or coverage ignore pragmas
 *      without an inline rationale (`-- <reason>`, `reason:`, `owner:`, or
 *      ruling/packet token such as D-415, LC-..., EG-..., R0-..., V1-..., FU-..., ML-...).
 *   2. TEST_SKIP_OR_ONLY — newly added `.skip(`, `.only(`, `it.todo(`, `test.todo(`,
 *      `xit(`, `fit(`, `xdescribe(`, `fdescribe(` in test/spec files.
 *   3. PRODUCTION_STUB_THROW — newly added `throw new Error("TODO|FIXME|Not implemented...")`
 *      stubs standing in for real logic in production source files.
 *   4. GATE_FILES_MODIFIED — loud audit disclosure whenever a PR edits CI gate,
 *      workflow, or Release 0 manifest files so a change never silently weakens its judge.
 *
 * Usage:
 *   node scripts/ci/guard-the-bar.mjs --base origin/main --head HEAD [--json] [--fail-on-gate-edit]
 *   node scripts/ci/guard-the-bar.mjs --patch-file <diff-file> [--json] [--fail-on-gate-edit]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPPRESSION_RE =
  /(?:^|[\s/*])(?:eslint-disable(?:-next-line|-line)?|@ts-ignore|@ts-expect-error|@ts-nocheck|biome-ignore|(?:istanbul|c8|v8)\s+ignore)\b/i;

const INLINE_RATIONALE_RE =
  /(?:\s--\s+\S.{2,}|\breason\s*:\s*\S|\bowner\s*:\s*\S|\b(?:D-\d+|R0-[A-Z0-9-]+|V1-[A-Z0-9-]+|FU-[A-Z0-9-]+|LC-[A-Z0-9-]+|EG-\d+|ML-\d+|P\d{2,})\b)/i;

const TEST_FILE_RE = /(?:^|\/)(?:__tests__\/|test\/|e2e\/).*\.[cm]?[jt]sx?$|\.(?:spec|test)\.[cm]?[jt]sx?$/;

const TEST_SKIP_OR_ONLY_RE =
  /\b(?:(?:it|test|describe|suite)\.(?:skip|only|todo)|(?:it|test)\.concurrent\.(?:skip|only)|x(?:it|test|describe)|f(?:it|test|describe))\s*\(/;

const PROD_SOURCE_RE = /^(?:apps|packages)\/[^/]+\/src\/.+\.[cm]?[jt]sx?$/;

const STUB_THROW_RE =
  /\bthrow\s+new\s+(?:Error|NotImplementedException)\s*\(\s*['"`]\s*(?:TODO|FIXME|Not\s+implemented|Stub|Placeholder)\b/i;

const GATE_FILE_PREFIXES = [
  '.github/workflows/',
  'scripts/ci/',
  'scripts/proof-admission/manifests/',
  'scripts/proof-admission/release0-index.json',
];

const SELF_SCANNER_FILES = new Set([
  'scripts/ci/guard-the-bar.mjs',
  'scripts/ci/guard-the-bar.spec.mjs',
]);

function isCodeFile(filePath) {
  return /\.[cm]?[jt]sx?$/.test(filePath);
}

export function isGatePath(filePath) {
  return GATE_FILE_PREFIXES.some((prefix) =>
    prefix.endsWith('/') ? filePath.startsWith(prefix) : filePath === prefix,
  );
}

/**
 * Parse unified=0 git diff text into per-file added lines with their target line numbers.
 */
export function parseUnifiedDiffAddedLines(diffText) {
  const files = new Map();
  let currentFile = null;
  let nextNewLine = 0;

  for (const rawLine of diffText.split(/\r?\n/)) {
    if (rawLine.startsWith('+++ b/')) {
      currentFile = rawLine.slice('+++ b/'.length).trim();
      if (!files.has(currentFile)) files.set(currentFile, []);
      nextNewLine = 0;
      continue;
    }
    if (rawLine.startsWith('+++ /dev/null')) {
      currentFile = null;
      continue;
    }
    if (rawLine.startsWith('@@ ')) {
      const m = /\+(\d+)(?:,(\d+))?/.exec(rawLine);
      nextNewLine = m ? Number(m[1]) : 0;
      continue;
    }
    if (!currentFile) continue;

    if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) {
      files.get(currentFile).push({ line: nextNewLine, text: rawLine.slice(1) });
      nextNewLine += 1;
    } else if (!rawLine.startsWith('-') && !rawLine.startsWith('\\')) {
      nextNewLine += 1;
    }
  }

  return files;
}

/**
 * Evaluate a unified diff string against the Guard-the-Bar anti-loosening rules.
 */
export function evaluateGuardTheBarDiff(diffText, options = {}) {
  const failOnGateEdit = options.failOnGateEdit === true;
  const addedByFile = parseUnifiedDiffAddedLines(diffText);

  const findings = [];
  const gateFilesModified = [];

  for (const [filePath, addedLines] of addedByFile.entries()) {
    if (isGatePath(filePath)) {
      gateFilesModified.push(filePath);
    }
    if (SELF_SCANNER_FILES.has(filePath) || !isCodeFile(filePath)) {
      continue;
    }

    const isTestFile = TEST_FILE_RE.test(filePath);
    const isProdSource = PROD_SOURCE_RE.test(filePath) && !isTestFile;

    for (const { line, text } of addedLines) {
      const trimmed = text.trim();
      if (!trimmed) continue;

      if (SUPPRESSION_RE.test(trimmed)) {
        // Ignore pure string-literal assertions inside non-comment regex/test declarations only if not a pragma comment
        const isCommentPragma = trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || /\/\*\s*eslint-disable/i.test(trimmed);
        if (isCommentPragma && !INLINE_RATIONALE_RE.test(trimmed)) {
          findings.push({
            rule: 'UNEXPLAINED_SUPPRESSION',
            severity: 'HIGH',
            file: filePath,
            line,
            snippet: trimmed.slice(0, 140),
            message:
              'Newly added suppression pragma lacks an inline rationale (`-- <reason>`, `reason:`, `owner:`, or ruling/ticket ID).',
          });
        }
      }

      if (isTestFile && TEST_SKIP_OR_ONLY_RE.test(trimmed) && !trimmed.startsWith('//') && !trimmed.startsWith('*')) {
        findings.push({
          rule: 'TEST_SKIP_OR_ONLY',
          severity: 'CRITICAL',
          file: filePath,
          line,
          snippet: trimmed.slice(0, 140),
          message:
            'Newly added test skip/only/todo weakens verification bar (remove or record an owner-ruled Release 0 explanation).',
        });
      }

      if (isProdSource && STUB_THROW_RE.test(trimmed) && !trimmed.startsWith('//') && !trimmed.startsWith('*')) {
        findings.push({
          rule: 'PRODUCTION_STUB_THROW',
          severity: 'HIGH',
          file: filePath,
          line,
          snippet: trimmed.slice(0, 140),
          message: 'Unimplemented TODO/FIXME stub throw introduced in production source.',
        });
      }
    }
  }

  if (failOnGateEdit && gateFilesModified.length > 0) {
    for (const gateFile of gateFilesModified) {
      findings.push({
        rule: 'GATE_FILES_MODIFIED',
        severity: 'HIGH',
        file: gateFile,
        line: 1,
        snippet: gateFile,
        message: 'CI gate, workflow, or Release 0 manifest modified under --fail-on-gate-edit.',
      });
    }
  }

  return {
    ok: findings.length === 0,
    filesScanned: addedByFile.size,
    gateFilesModified: gateFilesModified.sort(),
    findings,
  };
}

function parseCliArgs(argv) {
  const args = { base: 'origin/main', head: 'HEAD', patchFile: null, json: false, failOnGateEdit: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--base' && argv[i + 1]) args.base = argv[++i];
    else if (token === '--head' && argv[i + 1]) args.head = argv[++i];
    else if (token === '--patch-file' && argv[i + 1]) args.patchFile = argv[++i];
    else if (token === '--json') args.json = true;
    else if (token === '--fail-on-gate-edit') args.failOnGateEdit = true;
  }
  return args;
}

function main() {
  const args = parseCliArgs(process.argv.slice(2));
  let diffText = '';

  if (args.patchFile) {
    diffText = fs.readFileSync(args.patchFile, 'utf8');
  } else {
    // Verify base ref exists (fail closed if missing, matching base-commit gate discipline).
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', `${args.base}^{commit}`], { stdio: 'ignore' });
    } catch {
      process.stderr.write(`guard-the-bar: base ref "${args.base}" not found in local git history; failing closed.\n`);
      process.exit(2);
    }
    diffText = execFileSync('git', ['diff', '--unified=0', `${args.base}...${args.head}`], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
  }

  const report = evaluateGuardTheBarDiff(diffText, { failOnGateEdit: args.failOnGateEdit });

  if (args.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(
      `guard-the-bar: files=${report.filesScanned} findings=${report.findings.length} gateFilesModified=${report.gateFilesModified.length}\n`,
    );
    if (report.gateFilesModified.length > 0) {
      process.stdout.write(
        `::warning title=Guard-the-Bar gate edit notice::Diff modifies enforcement files (${report.gateFilesModified.join(', ')}); review gate edits by hand against merge base.\n`,
      );
    }
    for (const f of report.findings) {
      process.stderr.write(`[${f.severity}] ${f.rule} ${f.file}:${f.line} — ${f.message}\n  > ${f.snippet}\n`);
    }
  }

  process.exit(report.ok ? 0 : 1);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main();
}
