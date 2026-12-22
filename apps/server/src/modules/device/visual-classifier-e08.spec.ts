import { describe, it, expect } from 'vitest';
import { VisualClassifierService } from './visual-classifier.service';

describe('VisualClassifierService — Engine E08 Linear-Time Receipt & Bank-Slip Parsing', () => {
  const classifier = new VisualClassifierService();

  it('extracts exact integer cents, currency, receipt number and ISO date via E08', () => {
    const text = [
      'PORT OF SPAIN BAKERY',
      'RECEIPT #POS-4410',
      'Date: 2026-12-17',
      'VAT: TTD 15.00',
      'GRAND TOTAL: TTD 135.00',
    ].join('\n');

    const res = classifier.classify('scan.jpg', 'image/jpeg', 12000, text);
    expect(res.detectedType).toBe('receipt');
    expect(res.extractedData.deterministicEngine).toBe('E08');
    expect(res.extractedData.totalCents).toBe(13500);
    expect(res.extractedData.total).toBe('135.00');
    expect(res.extractedData.taxCents).toBe(1500);
    expect(res.extractedData.currency).toBe('TTD');
    expect(res.extractedData.receiptNumber).toBe('POS-4410');
    expect(res.extractedData.date).toBe('2026-12-17');
    expect(res.extractedData.needsEscalation).toBe(false);
    expect(res.extractedData.merchant).toBe('PORT OF SPAIN BAKERY');
  });

  it('parses bank-transfer slip reference and exact amountCents via E08', () => {
    const text = [
      'SCOTIABANK TT TRANSFER',
      'Bank Transfer Confirmation',
      'REFERENCE: SCOTIA-77219',
      'TRANSFER AMOUNT: TTD 850.25',
      'Date: 2026-12-15',
    ].join('\n');

    const res = classifier.classify('transfer-slip.png', 'image/png', 8500, text);
    expect(res.detectedType).toBe('receipt');
    expect(res.extractedData.deterministicDocumentKind).toBe('bank_slip');
    expect(res.extractedData.totalCents).toBe(85025);
    expect(res.extractedData.referenceNumber).toBe('SCOTIA-77219');
    expect(res.extractedData.needsEscalation).toBe(false);
  });

  it('negative control: never guesses amounts on unparseable receipt text and flags needsEscalation=true', () => {
    const res = classifier.classify('receipt.jpg', 'image/jpeg', 4000, 'Receipt header only, smudged total');
    expect(res.detectedType).toBe('receipt');
    expect(res.extractedData.totalCents).toBeUndefined();
    expect(res.extractedData.needsEscalation).toBe(true);
  });

  it('negative control: guaranteed O(n) linear-time immunity against ReDoS-shaped long digit runs', () => {
    const hostile = `RECEIPT\nTOTAL: ${'9'.repeat(50000)} USD`;
    const start = Date.now();
    const res = classifier.classify('receipt.txt', 'text/plain', hostile.length, hostile);
    const elapsedMs = Date.now() - start;
    expect(elapsedMs).toBeLessThan(200);
    expect(res.extractedData.deterministicEngine).toBe('E08');
  });
});
