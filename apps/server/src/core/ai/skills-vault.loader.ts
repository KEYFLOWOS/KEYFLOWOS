/**
 * Wave D3 — Runtime `.agents/skills` Vault Loader & Deterministic Matcher.
 *
 * Scans `.agents/skills/<name>/SKILL.md` YAML frontmatter at runtime with mtime
 * caching (< 0.2ms on cache hit, zero external deps, zero LLM calls) so KEY's
 * live prompt context and Operational Self-Model know every installed skill in
 * the repository and can surface top-K relevant skills per turn.
 *
 * Lives under `core/ai/` per `ARCH-DAG-02` (zero cross-module edges).
 */
import fs from 'node:fs';
import path from 'node:path';

export interface SkillVaultEntry {
  readonly name: string;
  readonly description: string;
  readonly skillPath: string;
  readonly tokens: readonly string[];
}

interface SkillsCache {
  readonly rootDir: string;
  readonly dirMtimeMs: number;
  readonly entries: readonly SkillVaultEntry[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'when', 'use', 'your',
  'into', 'about', 'want', 'wants', 'user', 'users', 'any', 'are', 'can', 'will',
  'how', 'what', 'should', 'need', 'needs', 'make', 'build', 'create', 'help',
]);

let cachedVault: SkillsCache | null = null;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function parseSkillFrontmatter(raw: string): { name?: string; description?: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match?.[1]) return {};
  const block = match[1];
  const nameMatch = block.match(/^\s*name:\s*["']?([^"'\r\n]+)["']?\s*$/m);
  const descMatch = block.match(/^\s*description:\s*["']?([^"'\r\n]+)["']?\s*$/m);
  return {
    name: nameMatch?.[1]?.trim(),
    description: descMatch?.[1]?.trim(),
  };
}

/**
 * Resolves the `.agents/skills` directory walking up from CWD or explicit override.
 * Never throws; returns null if not present in a stripped deployment container.
 */
export function resolveSkillsVaultDir(overrideDir?: string): string | null {
  if (overrideDir !== undefined) {
    try {
      return fs.existsSync(overrideDir) && fs.statSync(overrideDir).isDirectory()
        ? overrideDir
        : null;
    } catch {
      return null;
    }
  }

  const candidates: string[] = [];
  if (process.env.KEY_SKILLS_DIR) candidates.push(process.env.KEY_SKILLS_DIR);

  let cur = process.cwd();
  for (let i = 0; i < 5; i++) {
    candidates.push(path.join(cur, '.agents', 'skills'));
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {
      // ignore unreadable candidate paths
    }
  }
  return null;
}

/**
 * Loads all valid `.agents/skills/<name>/SKILL.md` entries with mtime-based in-memory caching.
 */
export function loadSkillsVault(overrideDir?: string): readonly SkillVaultEntry[] {
  const rootDir = resolveSkillsVaultDir(overrideDir);
  if (!rootDir) return [];

  try {
    const stat = fs.statSync(rootDir);
    if (cachedVault && cachedVault.rootDir === rootDir && cachedVault.dirMtimeMs === stat.mtimeMs) {
      return cachedVault.entries;
    }

    const entries: SkillVaultEntry[] = [];
    const dirents = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const d of dirents) {
      if (!d.isDirectory()) continue;
      const skillFile = path.join(rootDir, d.name, 'SKILL.md');
      if (!fs.existsSync(skillFile)) continue;
      try {
        const raw = fs.readFileSync(skillFile, 'utf8').slice(0, 4096);
        const fm = parseSkillFrontmatter(raw);
        const name = fm.name || d.name;
        const description = fm.description || `Specialized workflow skill: ${name}`;
        const tokens = Array.from(new Set(tokenize(`${name} ${description}`)));
        entries.push({
          name,
          description: description.slice(0, 220),
          skillPath: skillFile,
          tokens,
        });
      } catch {
        // skip unreadable individual skill file
      }
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));
    cachedVault = { rootDir, dirMtimeMs: stat.mtimeMs, entries };
    return entries;
  } catch {
    return [];
  }
}

/**
 * Deterministic BM25-style token matcher returning top-K relevant skills for a query at 0 LLM cost.
 */
export function matchSkillsForQuery(
  query: string,
  limit = 3,
  overrideDir?: string,
): readonly SkillVaultEntry[] {
  const qTokens = Array.from(new Set(tokenize(query ?? '')));
  if (qTokens.length === 0) return [];

  const vault = loadSkillsVault(overrideDir);
  if (vault.length === 0) return [];

  const scored: Array<{ entry: SkillVaultEntry; score: number }> = [];
  for (const entry of vault) {
    const tokenSet = new Set(entry.tokens);
    let score = 0;
    const nameLower = entry.name.toLowerCase();
    for (const qt of qTokens) {
      if (nameLower.includes(qt)) score += 3;
      if (tokenSet.has(qt)) score += 1;
    }
    if (score > 0) scored.push({ entry, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
    .slice(0, Math.max(1, limit))
    .map((s) => s.entry);
}

/**
 * Formats a compact, bounded one-line vault summary suitable for KEY's system prompt.
 */
export function formatSkillsVaultSummary(overrideDir?: string, maxListed = 10): string {
  const vault = loadSkillsVault(overrideDir);
  if (vault.length === 0) return '';
  const names = vault.slice(0, maxListed).map((s) => s.name).join(', ');
  const extra = vault.length > maxListed ? ` (+${vault.length - maxListed} more)` : '';
  return `Installed skills vault (${vault.length}): ${names}${extra}`;
}

export function resetSkillsVaultCacheForTests(): void {
  cachedVault = null;
}
