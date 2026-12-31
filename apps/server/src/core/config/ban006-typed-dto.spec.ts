import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const MODULES_DIR = path.resolve(__dirname, '../../modules');

function walkControllers(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkControllers(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.controller.ts')) {
      out.push(full);
    }
  }
  return out;
}

const ANY_OR_INLINE_BODY_RE = /@Body\([^)]*\)\s+[a-zA-Z0-9_]+\s*\??\s*:\s*(?:any\b|\{)/;

describe('BAN-006 strict @Body() DTO enforcement (OWASP API3:2023 BOPLA)', () => {
  it('forbids @Body() parameters typed as any or inline object literals across every NestJS controller', () => {
    const controllers = walkControllers(MODULES_DIR);
    expect(controllers.length).toBeGreaterThan(50);

    const violations: string[] = [];
    for (const file of controllers.sort()) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (ANY_OR_INLINE_BODY_RE.test(line)) {
          const rel = path.relative(MODULES_DIR, file).replace(/\\/g, '/');
          violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(
      violations,
      'Every NestJS @Body() parameter must use a class-validator DTO class (never `any` or inline `{ ... }` which erase runtime metadata under ValidationPipe).',
    ).toEqual([]);
  });

  it('negative control: regex catches synthetic @Body() any and inline object regressions', () => {
    expect(ANY_OR_INLINE_BODY_RE.test('create(@Body() body: any)')).toBe(true);
    expect(ANY_OR_INLINE_BODY_RE.test('create(@Body() body?: { dryRun?: boolean })')).toBe(true);
    expect(ANY_OR_INLINE_BODY_RE.test('create(@Body() body: CreateOpportunityDto)')).toBe(false);
  });
});
