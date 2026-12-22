import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * FU-L-006 (CURSOR-PAGING-KEYSET, RND-F-PIPELINE packet 10):
 *
 * Shrink-only AST census of Prisma `cursor: ...` query options in
 * `apps/server/src`.
 *
 * Internal full-table scans MUST use keyset pagination (`pageAllById` /
 * `forEachPageById` with `where: { id: { gt: afterId } }`), because Prisma's
 * `cursor: { id }, skip: 1` returns `[]` and silently truncates the scan if
 * the boundary cursor row is deleted between pages.
 *
 * Only two categories may appear in `ALLOWED_CURSOR_SITES`:
 *   1. `api-cursor`: API-facing cursor-paginated endpoints whose public HTTP
 *      contract accepts a caller-supplied opaque `cursor` string ordered by a
 *      non-id primary key (e.g. `startAt`, `createdAt`).
 *   2. `pending-internal-scan`: internal full scans temporarily held because
 *      their file had an active in-flight PR when FU-L-006 landed. Shrink these
 *      counts to 0 as each PR merges; never add new entries or raise counts.
 */

type CursorSiteKind = 'api-cursor' | 'pending-internal-scan';

interface AllowedCursorFile {
  readonly count: number;
  readonly kind: CursorSiteKind;
  readonly reason: string;
}

const ALLOWED_CURSOR_SITES: Readonly<Record<string, AllowedCursorFile>> = {
  'modules/calendar/calendar-query.service.ts': {
    count: 1,
    kind: 'api-cursor',
    reason: 'Public listEvents() HTTP cursor pagination ordered by [{ startAt: asc }, { id: asc }].',
  },
  'modules/crm/privacy/contact-audit.service.ts': {
    count: 1,
    kind: 'api-cursor',
    reason: 'Public listForContact() HTTP cursor pagination ordered by [{ createdAt: desc }, { id: desc }].',
  },
  'modules/crm/crm-timeline.service.ts': {
    count: 1,
    kind: 'pending-internal-scan',
    reason: 'Held for overlap with open CRM timeline PRs (#703/#790); migrate to pageAllById once merged.',
  },
  'modules/identity/founding-membership.service.ts': {
    count: 3,
    kind: 'pending-internal-scan',
    reason: 'Held for overlap with FU-L-096 (UPSERT-INSERT-IF-ABSENT); migrate to pageAllById once merged.',
  },
  'modules/reports/reports.service.ts': {
    count: 2,
    kind: 'pending-internal-scan',
    reason: 'Held for overlap with open reports PR (#791); migrate to pageAllById once merged.',
  },
  'modules/structure/structure.service.ts': {
    count: 1,
    kind: 'pending-internal-scan',
    reason: 'Held for overlap with open structure PR (#805); migrate to pageAllById once merged.',
  },
};

const SRC_ROOT = path.resolve(__dirname, '..', '..');

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out;
}

function propNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return null;
}

function isPrismaCursorObject(obj: ts.ObjectLiteralExpression): boolean {
  let hasCursor = false;
  let hasSkipOne = false;
  for (const prop of obj.properties) {
    if (ts.isPropertyAssignment(prop)) {
      const key = propNameText(prop.name);
      if (key === 'cursor') hasCursor = true;
      if (key === 'skip' && ts.isNumericLiteral(prop.initializer) && prop.initializer.text === '1') {
        hasSkipOne = true;
      }
    } else if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === 'cursor') {
      hasCursor = true;
    }
  }
  return hasCursor && hasSkipOne;
}

function countCursorSkipSites(sourceText: string, fileName: string): number {
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let count = 0;
  const visit = (node: ts.Node) => {
    if (ts.isObjectLiteralExpression(node) && isPrismaCursorObject(node)) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return count;
}

describe('FU-L-006 (CURSOR-PAGING-KEYSET) shrink-only Prisma cursor+skip census', () => {
  it('blocks new Prisma cursor+skip:1 scans and freezes remaining sites shrink-only', () => {
    const files = walkTsFiles(SRC_ROOT);
    expect(files.length).toBeGreaterThan(200);
    const found: Record<string, number> = {};

    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file).split(path.sep).join('/');
      const text = fs.readFileSync(file, 'utf8');
      if (!text.includes('cursor')) continue;
      const count = countCursorSkipSites(text, file);
      if (count > 0) {
        found[rel] = count;
      }
    }

    const unexpected: string[] = [];
    for (const [rel, count] of Object.entries(found)) {
      const entry = ALLOWED_CURSOR_SITES[rel];
      if (!entry) {
        unexpected.push(`${rel}: ${count} site(s) (not in ALLOWED_CURSOR_SITES; use pageAllById / forEachPageById)`);
      } else if (count > entry.count) {
        unexpected.push(`${rel}: found ${count} site(s) > ceiling ${entry.count}`);
      }
    }

    const staleEntries: string[] = [];
    for (const [rel, entry] of Object.entries(ALLOWED_CURSOR_SITES)) {
      const actual = found[rel] ?? 0;
      if (actual < entry.count) {
        staleEntries.push(`${rel}: found ${actual} < allowlisted ${entry.count} — tighten ALLOWED_CURSOR_SITES`);
      }
    }

    expect(unexpected, 'Unexpected or grown Prisma cursor+skip:1 sites').toEqual([]);
    expect(staleEntries, 'Shrink-only census must be tightened when cursor sites are migrated').toEqual([]);
  });

  it('negative control: AST detector catches both object-literal and shorthand cursor+skip:1 patterns', () => {
    expect(
      countCursorSkipSites(
        `db.contact.findMany({ ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });`,
        'neg1.ts',
      ),
    ).toBe(1);
    expect(
      countCursorSkipSites(
        `db.calendarEvent.findMany({ ...(cursor ? { cursor, skip: 1 } : {}) });`,
        'neg2.ts',
      ),
    ).toBe(1);
    expect(
      countCursorSkipSites(
        `db.contact.findMany({ where: { ...(afterId ? { id: { gt: afterId } } : {}) }, orderBy: { id: 'asc' } });`,
        'pos.ts',
      ),
    ).toBe(0);
  });
});
