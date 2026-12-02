/**
 * Named-business census (GEN-NO-TENANT-HARDCODE, D-388): RED stub.
 * The scanner is not implemented yet; the spec beside this file must fail.
 */
export const ALLOW = Object.freeze([]);
export const ALLOW_CEILING = 0;

export function businessTokens() {
  return [];
}

export function isProductPath() {
  return false;
}

export function stripToLiterals() {
  return { literals: [], comments: [], code: '' };
}

export function scanSource() {
  return { findings: [], comments: [] };
}

export function runCensus() {
  return { violations: [], allowed: [], comments: [], stale: [], scanned: 0 };
}

export function repoCensus() {
  return { violations: [], allowed: [], comments: [], stale: [], scanned: 0 };
}
