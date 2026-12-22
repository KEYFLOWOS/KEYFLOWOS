/**
 * FU-SERVER-VAT-NUMBER-FORMAT:
 * Business.vatNumber must accept legitimate international VAT/TIN/GST/ABN
 * registration numbers (plus blank/null to clear) while rejecting HTML/script,
 * control/newline, formula-injection, and punctuation-only strings.
 */
import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateBusinessDto } from './update-business.dto';

async function vatErrors(vatNumber: unknown): Promise<string[]> {
  const dto = plainToInstance(UpdateBusinessDto, { vatNumber });
  const errors = await validate(dto);
  const vat = errors.find((e) => e.property === 'vatNumber');
  return vat?.constraints ? Object.values(vat.constraints) : [];
}

describe('FU-SERVER-VAT-NUMBER-FORMAT: UpdateBusinessDto.vatNumber validation', () => {
  it.each([
    'VAT-TT-12345',
    '  VAT-TT-12345  ',
    '123456',
    'GB 123 4567 89',
    'DE123456789',
    '123456789 RT0001',
    '12-3456789',
    'TIN/2026.01',
    'V'.repeat(64),
    '',
    '   ',
    null,
    undefined,
  ])('accepts valid VAT/TIN value or clear sentinel: %j', async (val) => {
    expect(await vatErrors(val)).toEqual([]);
  });

  it.each([
    '<script>alert(1)</script>',
    'VAT-123\r\nX-Injected: 1',
    'VAT-123\nLINE2',
    '  VAT-123\n  ',
    '\n',
    "=CMD|' /C calc'!A0",
    "'; DROP TABLE businesses;--",
    '!!!',
    '---',
    'VAT\u0000123',
    'V'.repeat(65),
    12345,
  ])('rejects malformed or unsafe vatNumber: %j', async (val) => {
    const errs = await vatErrors(val);
    expect(errs.length).toBeGreaterThan(0);
  });
});
