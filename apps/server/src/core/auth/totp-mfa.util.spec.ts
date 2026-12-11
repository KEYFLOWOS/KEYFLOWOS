import { describe, expect, it } from 'vitest';
import {
  base32Encode,
  buildOtpAuthUri,
  consumeRecoveryCode,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from './totp-mfa.util';

describe('RFC 6238 TOTP MFA & Recovery Codes (LC-D41 EG-017)', () => {
  it('matches official RFC 6238 Appendix B SHA-1 test vectors', () => {
    // RFC 6238 Appendix B seed: ASCII "12345678901234567890" (20 bytes)
    const rfcSecret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));

    expect(
      generateTotpCode(rfcSecret, { digits: 8, algorithm: 'sha1', timestampMs: 59 * 1000 }),
    ).toBe('94287082');
    expect(
      generateTotpCode(rfcSecret, { digits: 8, algorithm: 'sha1', timestampMs: 1111111109 * 1000 }),
    ).toBe('07081804');
    expect(
      generateTotpCode(rfcSecret, { digits: 8, algorithm: 'sha1', timestampMs: 1234567890 * 1000 }),
    ).toBe('89005924');
  });

  it('verifies valid codes, honors +/-1 skew window, and blocks replay attacks on the same step', () => {
    const secret = generateTotpSecret(20);
    const nowMs = 1_750_000_000_000;
    const code = generateTotpCode(secret, { timestampMs: nowMs });

    const first = verifyTotpCode(secret, code, { timestampMs: nowMs });
    expect(first.valid).toBe(true);
    expect(first.reason).toBe('OK');
    expect(first.acceptedStep).not.toBeNull();

    // Replaying the exact same token with lastAcceptedStep persisted MUST be rejected
    const replay = verifyTotpCode(secret, code, {
      timestampMs: nowMs + 5_000,
      lastAcceptedStep: first.acceptedStep,
    });
    expect(replay.valid).toBe(false);
    expect(replay.reason).toBe('REPLAYED_STEP');

    // Previous step token within window=1 is accepted if no step was accepted yet
    const prevCode = generateTotpCode(secret, { timestampMs: nowMs - 30_000 });
    const skewed = verifyTotpCode(secret, prevCode, { timestampMs: nowMs, window: 1 });
    expect(skewed.valid).toBe(true);
    expect(skewed.delta).toBe(-1);

    // Invalid code or malformed input fails closed
    expect(verifyTotpCode(secret, '000000', { timestampMs: nowMs, window: 0 }).valid).toBe(false);
    expect(verifyTotpCode(secret, 'abc123', { timestampMs: nowMs }).reason).toBe('INVALID_FORMAT');
  });

  it('builds a standards-compliant otpauth:// provisioning URI', () => {
    const uri = buildOtpAuthUri({
      issuer: 'KEYFLOWOS',
      accountName: 'owner@example.com',
      secretBase32: 'JBSWY3DPEHPK3PXP',
    });
    expect(uri).toMatch(/^otpauth:\/\/totp\/KEYFLOWOS:owner%40example\.com\?/);
    expect(uri).toContain('secret=JBSWY3DPEHPK3PXP');
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });

  it('generates hashed single-use recovery codes and prevents reuse after consumption', () => {
    const bundle = generateRecoveryCodes(8);
    expect(bundle.plaintextCodes).toHaveLength(8);
    expect(bundle.hashedCodes).toHaveLength(8);
    expect(bundle.hashedCodes[0]).not.toContain(bundle.plaintextCodes[0]);

    const firstUse = consumeRecoveryCode(bundle.plaintextCodes[2], bundle.hashedCodes);
    expect(firstUse.valid).toBe(true);
    expect(firstUse.remainingHashes).toHaveLength(7);

    // Reusing the same recovery code fails closed
    const secondUse = consumeRecoveryCode(bundle.plaintextCodes[2], firstUse.remainingHashes);
    expect(secondUse.valid).toBe(false);
    expect(secondUse.remainingHashes).toHaveLength(7);
  });
});
