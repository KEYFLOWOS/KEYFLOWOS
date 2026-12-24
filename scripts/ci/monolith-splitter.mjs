#!/usr/bin/env node
// SE-06 (Engine 3 — P1): LCOM4 Method-Cohesion Monolith Splitter (Hitz & Montazeri 1995).
// Pure Node 22 ESM, zero third-party dependencies (D-403), runs pre-install in CI.
//
// Usage:
//   node scripts/ci/monolith-splitter.mjs --file <path/to/service.ts>
//   node scripts/ci/monolith-splitter.mjs --write-top 10

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');
export const SPLITTER_SCHEMA = 'keyflowos.monolith-decomposition-blueprints.v1';

const RESERVED_KEYWORDS = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'return',
  'constructor',
  'super',
  'new',
  'typeof',
  'void',
  'delete',
  'else',
  'try',
  'finally',
  'throw',
  'await',
]);

function stripCommentsPreserveLines(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = src[i];
        out += c;
        if (c === '\\') {
          i += 1;
          if (i < n) out += src[i];
          i += 1;
          continue;
        }
        if (c === q) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Extracts top-level class methods and their bodies using a linear brace-depth scanner.
 */
export function extractClassMethods(rawSource) {
  const cleaned = stripCommentsPreserveLines(rawSource);
  const classMatch = /\bexport\s+(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(cleaned);
  if (!classMatch) {
    return { className: null, methods: [] };
  }
  const className = classMatch[1];
  const openBraceIdx = cleaned.indexOf('{', classMatch.index);
  if (openBraceIdx === -1) return { className, methods: [] };

  const lines = cleaned.split(/\r?\n/);
  const methods = [];

  // Track brace depth across lines starting at class body
  let depth = 0;
  let inClass = false;
  let currentMethod = null;
  const classStartLine = cleaned.slice(0, openBraceIdx).split('\n').length - 1;

  for (let li = classStartLine; li < lines.length; li += 1) {
    const line = lines[li];
    let opens = 0;
    let closes = 0;
    for (let j = 0; j < line.length; j += 1) {
      const c = line[j];
      if (c === '{') opens += 1;
      else if (c === '}') closes += 1;
    }

    if (!inClass) {
      depth += opens - closes;
      if (depth >= 1) inClass = true;
      continue;
    }

    if (depth === 1 && !currentMethod) {
      const m =
        /^\s*(?:(?:public|private|protected|readonly|static|async|override)\s+)*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*(?:<[^>]*>)?\s*\([^)]*\)[^{]*\{/.exec(
          line,
        );
      if (m && !RESERVED_KEYWORDS.has(m[1])) {
        currentMethod = {
          name: m[1],
          startLine: li + 1,
          bodyLines: [line],
        };
      }
    } else if (currentMethod) {
      currentMethod.bodyLines.push(line);
    }

    depth += opens - closes;

    if (currentMethod && depth === 1) {
      const body = currentMethod.bodyLines.join('\n');
      const thisRefs = new Set();
      const refRe = /\bthis\.([a-zA-Z_$][a-zA-Z0-9_$]*)/g;
      let rm;
      while ((rm = refRe.exec(body)) !== null) {
        if (rm[1] !== currentMethod.name) thisRefs.add(rm[1]);
      }
      methods.push({
        name: currentMethod.name,
        startLine: currentMethod.startLine,
        endLine: li + 1,
        lineCount: currentMethod.bodyLines.length,
        thisRefs: [...thisRefs].sort(),
      });
      currentMethod = null;
    }

    if (depth <= 0) break;
  }

  return { className, methods };
}

function domainPrefixOf(methodName) {
  const parts = methodName.split(/(?=[A-Z])/).map((p) => p.toLowerCase());
  if (parts.length >= 2) {
    const verbs = new Set(['get', 'list', 'find', 'create', 'update', 'delete', 'remove', 'set', 'handle', 'run', 'build', 'compute', 'validate', 'check', 'sync', 'send', 'process', 'parse', 'format', 'load', 'save']);
    if (verbs.has(parts[0]) && parts[1]) return parts[1];
  }
  return parts[0] || 'core';
}

/**
 * Computes Hitz & Montazeri (1995) LCOM4 connected components and deterministic delegate split plan.
 * Shared ubiquitous fields (e.g. `prisma`, `logger`, `events`) can be excluded from coupling edges
 * so true business sub-domains separate cleanly instead of collapsing into one giant component.
 */
export function computeLcom4SplitPlan(relPath, rawSource, options = {}) {
  const ubiquitousFields = new Set(
    options.ubiquitousFields ?? ['prisma', 'logger', 'events', 'eventEmitter', 'config', 'configService'],
  );
  const { className, methods } = extractClassMethods(rawSource);
  const totalLines = rawSource ? rawSource.split(/\r?\n/).length : 0;
  const methodNames = new Set(methods.map((m) => m.name));

  // Build undirected LCOM4 adjacency graph over methods
  const adj = new Map();
  for (const m of methods) adj.set(m.name, new Set());

  const fieldToMethods = new Map();
  for (const m of methods) {
    for (const ref of m.thisRefs) {
      if (methodNames.has(ref)) {
        // Direct intra-class method call edge
        adj.get(m.name).add(ref);
        adj.get(ref).add(m.name);
      } else if (!ubiquitousFields.has(ref)) {
        if (!fieldToMethods.has(ref)) fieldToMethods.set(ref, []);
        fieldToMethods.get(ref).push(m.name);
      }
    }
  }
  for (const group of fieldToMethods.values()) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        adj.get(group[i]).add(group[j]);
        adj.get(group[j]).add(group[i]);
      }
    }
  }

  // BFS connected components = LCOM4
  const visited = new Set();
  const components = [];
  const byName = new Map(methods.map((m) => [m.name, m]));

  for (const m of methods) {
    if (visited.has(m.name)) continue;
    const queue = [m.name];
    visited.add(m.name);
    const members = [];
    while (queue.length > 0) {
      const cur = queue.shift();
      members.push(byName.get(cur));
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    members.sort((a, b) => a.startLine - b.startLine);
    components.push(members);
  }

  const lcom4 = components.length;

  // Build bounded <= 400 LOC delegate clusters
  const stem = path.basename(relPath).replace(/\.[^.]+$/, '').replace(/\.(service|controller)$/, '');
  const dir = path.posix.dirname(relPath.replace(/\\/g, '/'));
  const delegates = [];

  if (lcom4 > 1) {
    // Group small components by domain prefix, keep large cohesive components dedicated
    const buckets = new Map();
    for (const comp of components) {
      const lines = comp.reduce((s, m) => s + m.lineCount, 0);
      const label = domainPrefixOf(comp[0].name);
      const key = lines >= 120 ? `${label}-${comp[0].startLine}` : label;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(...comp);
    }
    let idx = 0;
    for (const [key, compMethods] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      idx += 1;
      const deps = new Set();
      for (const cm of compMethods) {
        for (const r of cm.thisRefs) {
          if (!methodNames.has(r)) deps.add(r);
        }
      }
      const cleanKey = key.replace(/[^a-z0-9-]/g, '') || `part${idx}`;
      delegates.push({
        suggestedFile: `${dir}/delegates/${stem}-${cleanKey}.delegate.ts`,
        methodCount: compMethods.length,
        estimatedLines: compMethods.reduce((s, m) => s + m.lineCount, 0),
        requiredDependencies: [...deps].sort(),
        methods: compMethods.map((m) => m.name),
        hasBackEdgesToFacade: false,
      });
    }
  } else if (methods.length > 0) {
    // Single dense component: partition deterministically by method domain prefix
    const prefixMap = new Map();
    for (const m of methods) {
      const p = domainPrefixOf(m.name);
      if (!prefixMap.has(p)) prefixMap.set(p, []);
      prefixMap.get(p).push(m);
    }
    for (const [p, group] of [...prefixMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const deps = new Set();
      for (const cm of group) {
        for (const r of cm.thisRefs) {
          if (!methodNames.has(r)) deps.add(r);
        }
      }
      delegates.push({
        suggestedFile: `${dir}/delegates/${stem}-${p}.delegate.ts`,
        methodCount: group.length,
        estimatedLines: group.reduce((s, m) => s + m.lineCount, 0),
        requiredDependencies: [...deps].sort(),
        methods: group.map((m) => m.name),
        hasBackEdgesToFacade: false,
      });
    }
  } else {
    // Non-class monolith (e.g. tool/config registry): group exported symbols by prefix
    const cleaned = stripCommentsPreserveLines(rawSource);
    const expRe = /\bexport\s+(?:async\s+)?(?:const|function|type|interface|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
    const exportsFound = [];
    let em;
    while ((em = expRe.exec(cleaned)) !== null) exportsFound.push(em[1]);
    const prefixMap = new Map();
    for (const sym of exportsFound) {
      const p = sym.split('_')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'part';
      if (!prefixMap.has(p)) prefixMap.set(p, []);
      prefixMap.get(p).push(sym);
    }
    const entries = [...prefixMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const perGroupLines = Math.max(1, Math.round(totalLines / Math.max(1, entries.length)));
    for (const [p, syms] of entries.slice(0, 12)) {
      delegates.push({
        suggestedFile: `${dir}/parts/${stem}-${p}.part.ts`,
        methodCount: syms.length,
        estimatedLines: perGroupLines,
        requiredDependencies: [],
        methods: syms.slice(0, 20),
        hasBackEdgesToFacade: false,
      });
    }
  }

  delegates.sort((a, b) => b.estimatedLines - a.estimatedLines || a.suggestedFile.localeCompare(b.suggestedFile));

  return {
    file: relPath.replace(/\\/g, '/'),
    className,
    totalLines,
    methodCount: methods.length,
    lcom4,
    cohesionVerdict:
      lcom4 === 0 ? 'NON_CLASS_MODULE' : lcom4 === 1 ? 'TIGHTLY_COUPLED_GOD_CLASS' : 'MULTI_RESPONSIBILITY_SPLITTABLE',
    recommendedDelegateCount: delegates.length,
    delegates: delegates.slice(0, 12),
  };
}

function walkServerTs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isDirectory()) {
      if (['node_modules', 'dist', '__tests__', 'test'].includes(e.name)) continue;
      walkServerTs(path.join(dir, e.name), out);
    } else if (e.isFile() && e.name.endsWith('.ts') && !/(\.spec\.|\.test\.|\.d\.ts$)/.test(e.name)) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

export function buildTopMonolithBlueprints(rootDir = REPO_ROOT, topN = 10) {
  const files = walkServerTs(path.join(rootDir, 'apps/server/src/modules'));
  const ranked = files
    .map((abs) => {
      const raw = fs.readFileSync(abs, 'utf8');
      return {
        rel: path.relative(rootDir, abs).replace(/\\/g, '/'),
        lines: raw.split(/\r?\n/).length,
        raw,
      };
    })
    .filter((f) => f.lines > 1000)
    .sort((a, b) => b.lines - a.lines || a.rel.localeCompare(b.rel))
    .slice(0, topN);

  const blueprints = ranked.map((item) => computeLcom4SplitPlan(item.rel, item.raw));
  return {
    schema: SPLITTER_SCHEMA,
    version: '1.0.0',
    generator: 'scripts/ci/monolith-splitter.mjs',
    algorithm: 'Hitz & Montazeri (1995) LCOM4 Connected-Component Method Cohesion + Prefix Clustering',
    blueprintCount: blueprints.length,
    blueprints,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args[0] === '--file' && args[1]) {
    const abs = path.resolve(REPO_ROOT, args[1]);
    const plan = computeLcom4SplitPlan(args[1], fs.readFileSync(abs, 'utf8'));
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  } else if (args[0] === '--write-top') {
    const topN = Number(args[1] ?? 10);
    const report = buildTopMonolithBlueprints(REPO_ROOT, topN);
    const outPath = path.join(REPO_ROOT, 'architecture', 'MONOLITH-DECOMPOSITION-BLUEPRINTS.json');
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    process.stdout.write(
      `MONOLITH_BLUEPRINTS_WRITTEN count=${report.blueprintCount} top=${report.blueprints[0]?.file ?? 'none'} lcom4=${report.blueprints[0]?.lcom4 ?? 0}\n`,
    );
  } else {
    process.stdout.write(
      'Usage: node scripts/ci/monolith-splitter.mjs [--file <relPath> | --write-top <N>]\n',
    );
  }
}
