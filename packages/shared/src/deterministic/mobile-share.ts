/**
 * UH-04 (Component C5) — Deterministic Mobile Share Target & iOS Shortcut Contract.
 *
 * Pure, zero-dependency, browser- and Node-isomorphic module used by:
 *   - Web App Manifest (`apps/web/src/app/manifest.ts`)
 *   - PWA Share Intake UI & offline IndexedDB queue (`apps/web/src/app/app/share-intake/`)
 *   - NestJS `DataInboxController` / `DataInboxService` (`POST /data-inbox/businesses/:businessId/mobile-share`)
 *   - iOS Shortcut recipe generator (`/app/key-connect` & `/app/share-intake`)
 *
 * Design guarantees (zero paper green):
 *   - Fail-closed magic-byte sniffing (disguised PE/ELF/Mach-O/shell/HTML/SVG-script payloads
 *     are rejected even when renamed `.pdf`, `.jpg`, or `.csv`).
 *   - Strict MIME-vs-magic-byte consistency checks (blocks MIME spoofing while allowing
 *     OS-generic `application/octet-stream` / empty MIME from Android/iOS share sheets).
 *   - Bounded file count (<= 10), per-file byte limit (<= 15 MB), and batch byte limit (<= 25 MB).
 *   - Deterministic content-addressed & clientCaptureId idempotency keys so offline->online
 *     retries never create duplicate IngestionItems.
 */

export const MOBILE_SHARE_MAX_FILES = 10;
export const MOBILE_SHARE_MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MOBILE_SHARE_MAX_TOTAL_BYTES = 25 * 1024 * 1024;
export const MOBILE_SHARE_MAX_TEXT_LENGTH = 50_000;
export const MOBILE_SHARE_MAX_FILENAME_LENGTH = 128;

export type MobileShareCategory =
  | 'receipt_image'
  | 'pdf_document'
  | 'bank_statement'
  | 'spreadsheet'
  | 'vcard'
  | 'voice_note'
  | 'text';

export type MobileShareRejectReason =
  | 'EMPTY_FILE'
  | 'FILE_TOO_LARGE'
  | 'TOO_MANY_FILES'
  | 'TOTAL_SIZE_EXCEEDED'
  | 'DISALLOWED_EXECUTABLE'
  | 'DISALLOWED_ACTIVE_CONTENT'
  | 'MIME_SPOOF_DETECTED'
  | 'UNSUPPORTED_FORMAT'
  | 'EMPTY_SHARE_PAYLOAD';

export interface MobileShareFileInput {
  readonly name: string;
  readonly mimeType?: string | null;
  readonly bytes: Uint8Array;
}

export interface ValidatedMobileShareFile {
  readonly ok: true;
  readonly sanitizedFilename: string;
  readonly claimedMime: string;
  readonly detectedMime: string;
  readonly category: MobileShareCategory;
  readonly sizeBytes: number;
  readonly sha256Hex: string;
}

export interface RejectedMobileShareFile {
  readonly ok: false;
  readonly sanitizedFilename: string;
  readonly reasonCode: MobileShareRejectReason;
  readonly message: string;
}

export type MobileShareFileValidationResult = ValidatedMobileShareFile | RejectedMobileShareFile;

export interface MobileShareBatchValidationResult {
  readonly ok: boolean;
  readonly reasonCode?: MobileShareRejectReason;
  readonly message?: string;
  readonly files: readonly ValidatedMobileShareFile[];
  readonly rejected: readonly RejectedMobileShareFile[];
  readonly totalBytes: number;
  readonly batchSha256Hex: string;
}

export interface MobileShareCaptureDescriptor {
  readonly title?: string | null;
  readonly text?: string | null;
  readonly url?: string | null;
  readonly sourceApp?: string | null;
  readonly clientCaptureId?: string | null;
  readonly files?: readonly MobileShareFileInput[];
}

export interface IosShortcutRecipe {
  readonly version: '1.0';
  readonly name: string;
  readonly endpointUrl: string;
  readonly method: 'POST';
  readonly contentType: 'multipart/form-data';
  readonly headers: Readonly<Record<string, string>>;
  readonly formFields: readonly {
    readonly name: string;
    readonly valueHint: string;
    readonly required: boolean;
  }[];
  readonly steps: readonly string[];
  readonly acceptsTypes: readonly string[];
}

/**
 * Single authoritative accept list shared by the PWA Web Share Target manifest
 * (`apps/web/src/app/manifest.ts`) and the `/app/share-intake` file picker.
 */
export const PWA_SHARE_TARGET_ACCEPT: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/vcard',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/aac',
  'text/plain',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
  '.pdf',
  '.csv',
  '.xlsx',
  '.ofx',
  '.qfx',
  '.mt940',
  '.sta',
  '.qif',
  '.vcf',
  '.mp3',
  '.m4a',
  '.ogg',
  '.opus',
  '.wav',
  '.webm',
  '.aac',
  '.txt',
];

export const PWA_SHARE_TARGET_FILES = [
  {
    name: 'files',
    accept: [...PWA_SHARE_TARGET_ACCEPT],
  },
] as const;

const DISALLOWED_EXTENSIONS = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'com',
  'msi',
  'scr',
  'pif',
  'ps1',
  'sh',
  'bash',
  'zsh',
  'apk',
  'ipa',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'app',
  'jar',
  'class',
  'html',
  'htm',
  'xhtml',
  'svg',
  'js',
  'mjs',
  'cjs',
  'ts',
  'php',
  'py',
  'rb',
  'pl',
  'wasm',
]);

const ALLOWED_TEXT_EXTENSIONS = new Set([
  'csv',
  'txt',
  'ofx',
  'qfx',
  'mt940',
  'sta',
  'qif',
  'vcf',
  'vcard',
  'xml',
]);

/* ---------- Pure FIPS 180-4 SHA-256 over Uint8Array (browser + Node) ---------- */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256BytesHex(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

/* ---------- Filename & Capture-ID Normalization ---------- */

export function sanitizeShareFilename(rawName: string | null | undefined, fallback = 'shared-file'): string {
  const input = typeof rawName === 'string' ? rawName : '';
  // Strip path components (POSIX + Windows) and control/NUL bytes
  const leaf = input.replace(/\\/g, '/').split('/').pop() ?? '';
  const cleaned = leaf
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/^\.+/, '')
    .trim();
  if (!cleaned) return fallback;
  if (cleaned.length <= MOBILE_SHARE_MAX_FILENAME_LENGTH) return cleaned;
  const dotIdx = cleaned.lastIndexOf('.');
  if (dotIdx > 0 && cleaned.length - dotIdx <= 12) {
    const ext = cleaned.slice(dotIdx);
    const stem = cleaned.slice(0, MOBILE_SHARE_MAX_FILENAME_LENGTH - ext.length);
    return `${stem}${ext}`;
  }
  return cleaned.slice(0, MOBILE_SHARE_MAX_FILENAME_LENGTH);
}

function getFileExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0 || dot === filename.length - 1) return '';
  return filename.slice(dot + 1).toLowerCase();
}

export function normalizeClientCaptureId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 96) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed;
}

/* ---------- Magic-Byte Sniffing & Validation ---------- */

function startsWithBytes(bytes: Uint8Array, prefix: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function asciiSlice(bytes: Uint8Array, start: number, end: number): string {
  const limit = Math.min(bytes.length, end);
  let out = '';
  for (let i = start; i < limit; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function isDisallowedExecutableMagic(bytes: Uint8Array): boolean {
  // Windows PE / DOS MZ
  if (startsWithBytes(bytes, [0x4d, 0x5a])) return true;
  // Linux ELF
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) return true;
  // macOS Mach-O (32/64/universal big & little endian)
  if (
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xce, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    return true;
  }
  // WebAssembly binary
  if (startsWithBytes(bytes, [0x00, 0x61, 0x73, 0x6d])) return true;
  // Shell script shebang
  if (startsWithBytes(bytes, [0x23, 0x21])) return true;
  return false;
}

function isLikelyUtf8Text(bytes: Uint8Array): boolean {
  const inspectLen = Math.min(bytes.length, 4096);
  let controlCount = 0;
  for (let i = 0; i < inspectLen; i += 1) {
    const b = bytes[i];
    if (b === 0x00) return false; // NUL byte => binary
    if (b < 0x09 || (b > 0x0d && b < 0x20)) {
      controlCount += 1;
    }
  }
  return controlCount / Math.max(inspectLen, 1) < 0.02;
}

function hasActiveWebPayload(textSample: string): boolean {
  const lower = textSample.slice(0, 4096).trimStart().toLowerCase();
  if (
    lower.startsWith('<!doctype html') ||
    lower.startsWith('<html') ||
    lower.startsWith('<script') ||
    lower.includes('<script') ||
    lower.includes('javascript:')
  ) {
    return true;
  }
  if (lower.startsWith('<svg') || lower.includes('<svg')) {
    return true; // SVG is active content and disallowed as an untrusted share upload
  }
  return false;
}

interface SniffedType {
  detectedMime: string;
  category: MobileShareCategory;
  family: 'image' | 'pdf' | 'audio' | 'spreadsheet' | 'statement' | 'vcard' | 'text';
}

function sniffAllowedBinaryOrText(
  bytes: Uint8Array,
  ext: string,
  claimedMime: string,
): SniffedType | { reject: MobileShareRejectReason; message: string } {
  if (isDisallowedExecutableMagic(bytes)) {
    return {
      reject: 'DISALLOWED_EXECUTABLE',
      message: 'Executable or binary script payloads are not permitted via mobile share.',
    };
  }

  // PDF: %PDF-
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { detectedMime: 'application/pdf', category: 'pdf_document', family: 'pdf' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { detectedMime: 'image/png', category: 'receipt_image', family: 'image' };
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { detectedMime: 'image/jpeg', category: 'receipt_image', family: 'image' };
  }

  // GIF87a / GIF89a
  if (
    startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return { detectedMime: 'image/gif', category: 'receipt_image', family: 'image' };
  }

  // RIFF container: WEBP or WAVE
  if (startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && bytes.length >= 12) {
    const fourcc = asciiSlice(bytes, 8, 12);
    if (fourcc === 'WEBP') {
      return { detectedMime: 'image/webp', category: 'receipt_image', family: 'image' };
    }
    if (fourcc === 'WAVE') {
      return { detectedMime: 'audio/wav', category: 'voice_note', family: 'audio' };
    }
  }

  // ISO Base Media (ftyp at offset 4): HEIC/HEIF or M4A/MP4 audio
  if (bytes.length >= 12 && asciiSlice(bytes, 4, 8) === 'ftyp') {
    const brand = asciiSlice(bytes, 8, 12);
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
      return { detectedMime: 'image/heic', category: 'receipt_image', family: 'image' };
    }
    if (['M4A ', 'M4B ', 'mp42', 'isom', 'dash', 'qt  '].includes(brand)) {
      return { detectedMime: 'audio/mp4', category: 'voice_note', family: 'audio' };
    }
  }

  // OGG / Opus (WhatsApp voice notes)
  if (startsWithBytes(bytes, [0x4f, 0x67, 0x67, 0x53])) {
    return { detectedMime: 'audio/ogg', category: 'voice_note', family: 'audio' };
  }

  // WebM / Matroska audio
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { detectedMime: 'audio/webm', category: 'voice_note', family: 'audio' };
  }

  // MP3 (ID3 tag or MPEG frame sync)
  if (
    startsWithBytes(bytes, [0x49, 0x44, 0x33]) ||
    startsWithBytes(bytes, [0xff, 0xfb]) ||
    startsWithBytes(bytes, [0xff, 0xf3]) ||
    startsWithBytes(bytes, [0xff, 0xf2])
  ) {
    return { detectedMime: 'audio/mpeg', category: 'voice_note', family: 'audio' };
  }

  // ADTS AAC audio
  if (startsWithBytes(bytes, [0xff, 0xf1]) || startsWithBytes(bytes, [0xff, 0xf9])) {
    return { detectedMime: 'audio/aac', category: 'voice_note', family: 'audio' };
  }

  // ZIP / OOXML spreadsheet (.xlsx only; generic zip/jar/apk rejected)
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const isXlsxClaim =
      ext === 'xlsx' ||
      claimedMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (isXlsxClaim) {
      return {
        detectedMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        category: 'spreadsheet',
        family: 'spreadsheet',
      };
    }
    return {
      reject: 'UNSUPPORTED_FORMAT',
      message: 'Generic ZIP archives are not accepted; only .xlsx spreadsheets are allowed.',
    };
  }

  // Text-based structured formats (vCard, OFX/QFX, ISO 20022 camt.053, MT940, QIF, CSV, plain text)
  if (isLikelyUtf8Text(bytes)) {
    const sample = asciiSlice(bytes, 0, 4096);
    if (hasActiveWebPayload(sample)) {
      return {
        reject: 'DISALLOWED_ACTIVE_CONTENT',
        message: 'HTML, script, or SVG active content is not permitted via mobile share.',
      };
    }

    const trimmed = sample.trimStart();
    if (/^BEGIN:VCARD/i.test(trimmed)) {
      return { detectedMime: 'text/vcard', category: 'vcard', family: 'vcard' };
    }
    if (
      /^OFXHEADER:/i.test(trimmed) ||
      /<OFX[\s>]/i.test(trimmed) ||
      /<BkToCstmrStmt[\s>]/i.test(trimmed) ||
      /camt\.053/i.test(trimmed) ||
      /^:20:/m.test(trimmed) ||
      /^!Type:Bank/i.test(trimmed) ||
      ['ofx', 'qfx', 'mt940', 'sta', 'qif'].includes(ext)
    ) {
      return {
        detectedMime: ext === 'ofx' || ext === 'qfx' ? 'application/x-ofx' : 'text/plain',
        category: 'bank_statement',
        family: 'statement',
      };
    }
    if (ext === 'csv' || claimedMime === 'text/csv') {
      return { detectedMime: 'text/csv', category: 'bank_statement', family: 'statement' };
    }
    if (!ext || ALLOWED_TEXT_EXTENSIONS.has(ext) || claimedMime === 'text/plain') {
      return { detectedMime: 'text/plain', category: 'text', family: 'text' };
    }
  }

  return {
    reject: 'UNSUPPORTED_FORMAT',
    message: `Unsupported or unrecognized file format (${ext || claimedMime || 'unknown'}).`,
  };
}

function isMimeConsistent(claimedMime: string, ext: string, sniffed: SniffedType): boolean {
  const mime = claimedMime.toLowerCase().trim();
  const isGenericMime =
    !mime ||
    mime === 'application/octet-stream' ||
    mime === 'binary/octet-stream';

  // If the file claims an explicit extension that contradicts detected family, fail closed.
  if (ext === 'pdf' && sniffed.family !== 'pdf') return false;
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'].includes(ext) && sniffed.family !== 'image') {
    return false;
  }
  if (['mp3', 'm4a', 'ogg', 'opus', 'wav', 'aac'].includes(ext) && sniffed.family !== 'audio') {
    return false;
  }
  if (ext === 'xlsx' && sniffed.family !== 'spreadsheet') return false;

  if (isGenericMime) return true;

  if (mime === 'application/pdf') return sniffed.family === 'pdf';
  if (mime.startsWith('image/')) return sniffed.family === 'image';
  if (mime.startsWith('audio/')) return sniffed.family === 'audio';
  if (mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    return sniffed.family === 'spreadsheet';
  }
  if (mime === 'text/vcard' || mime === 'text/x-vcard') {
    return sniffed.family === 'vcard' || sniffed.family === 'text';
  }
  if (mime === 'text/csv' || mime === 'application/csv' || mime === 'application/x-ofx') {
    return sniffed.family === 'statement' || sniffed.family === 'text';
  }
  if (mime === 'text/plain' || mime === 'application/xml' || mime === 'text/xml') {
    return sniffed.family === 'text' || sniffed.family === 'statement' || sniffed.family === 'vcard';
  }
  return false;
}

export function validateMobileShareFile(input: MobileShareFileInput): MobileShareFileValidationResult {
  const sanitizedFilename = sanitizeShareFilename(input.name);
  const ext = getFileExtension(sanitizedFilename);
  const claimedMime = (input.mimeType ?? '').toLowerCase().trim();

  if (ext && DISALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      sanitizedFilename,
      reasonCode:
        ext === 'html' || ext === 'htm' || ext === 'xhtml' || ext === 'svg' || ext === 'js'
          ? 'DISALLOWED_ACTIVE_CONTENT'
          : 'DISALLOWED_EXECUTABLE',
      message: `File extension .${ext} is blocked by mobile-share security policy.`,
    };
  }

  if (!input.bytes || input.bytes.byteLength === 0) {
    return {
      ok: false,
      sanitizedFilename,
      reasonCode: 'EMPTY_FILE',
      message: `File "${sanitizedFilename}" is empty.`,
    };
  }

  if (input.bytes.byteLength > MOBILE_SHARE_MAX_FILE_BYTES) {
    return {
      ok: false,
      sanitizedFilename,
      reasonCode: 'FILE_TOO_LARGE',
      message: `File "${sanitizedFilename}" exceeds the 15 MB per-file limit.`,
    };
  }

  const sniffed = sniffAllowedBinaryOrText(input.bytes, ext, claimedMime);
  if ('reject' in sniffed) {
    return {
      ok: false,
      sanitizedFilename,
      reasonCode: sniffed.reject,
      message: sniffed.message,
    };
  }

  if (!isMimeConsistent(claimedMime, ext, sniffed)) {
    return {
      ok: false,
      sanitizedFilename,
      reasonCode: 'MIME_SPOOF_DETECTED',
      message: `Claimed type (${claimedMime || '.' + ext}) does not match detected magic bytes (${sniffed.detectedMime}).`,
    };
  }

  return {
    ok: true,
    sanitizedFilename,
    claimedMime: claimedMime || sniffed.detectedMime,
    detectedMime: sniffed.detectedMime,
    category: sniffed.category,
    sizeBytes: input.bytes.byteLength,
    sha256Hex: sha256BytesHex(input.bytes),
  };
}

export function validateMobileShareBatch(
  descriptor: MobileShareCaptureDescriptor,
): MobileShareBatchValidationResult {
  const title = (descriptor.title ?? '').trim();
  const text = (descriptor.text ?? '').trim();
  const url = (descriptor.url ?? '').trim();
  const rawFiles = descriptor.files ?? [];

  if (!title && !text && !url && rawFiles.length === 0) {
    return {
      ok: false,
      reasonCode: 'EMPTY_SHARE_PAYLOAD',
      message: 'Share capture must include text, a URL, a title, or at least one file.',
      files: [],
      rejected: [],
      totalBytes: 0,
      batchSha256Hex: sha256BytesHex(new Uint8Array(0)),
    };
  }

  if (rawFiles.length > MOBILE_SHARE_MAX_FILES) {
    return {
      ok: false,
      reasonCode: 'TOO_MANY_FILES',
      message: `At most ${MOBILE_SHARE_MAX_FILES} files may be shared in one capture.`,
      files: [],
      rejected: [],
      totalBytes: rawFiles.reduce((acc, f) => acc + (f.bytes?.byteLength ?? 0), 0),
      batchSha256Hex: sha256BytesHex(new Uint8Array(0)),
    };
  }

  let totalBytes = 0;
  const accepted: ValidatedMobileShareFile[] = [];
  const rejected: RejectedMobileShareFile[] = [];

  for (const file of rawFiles) {
    totalBytes += file.bytes?.byteLength ?? 0;
    if (totalBytes > MOBILE_SHARE_MAX_TOTAL_BYTES) {
      return {
        ok: false,
        reasonCode: 'TOTAL_SIZE_EXCEEDED',
        message: `Total shared payload exceeds the ${Math.round(MOBILE_SHARE_MAX_TOTAL_BYTES / (1024 * 1024))} MB batch limit.`,
        files: accepted,
        rejected,
        totalBytes,
        batchSha256Hex: sha256BytesHex(new Uint8Array(0)),
      };
    }

    const res = validateMobileShareFile(file);
    if (res.ok) {
      accepted.push(res);
    } else {
      rejected.push(res);
    }
  }

  // Deterministic canonical batch digest over sorted file hashes + text metadata
  const canonicalPayload = JSON.stringify({
    title,
    text: text.slice(0, MOBILE_SHARE_MAX_TEXT_LENGTH),
    url,
    files: accepted
      .map((f) => ({ name: f.sanitizedFilename, mime: f.detectedMime, sha256: f.sha256Hex, size: f.sizeBytes }))
      .sort((a, b) => a.sha256.localeCompare(b.sha256) || a.name.localeCompare(b.name)),
  });
  const encoded = new TextEncoder().encode(canonicalPayload);
  const batchSha256Hex = sha256BytesHex(encoded);

  if (rejected.length > 0) {
    return {
      ok: false,
      reasonCode: rejected[0].reasonCode,
      message: rejected[0].message,
      files: accepted,
      rejected,
      totalBytes,
      batchSha256Hex,
    };
  }

  return {
    ok: true,
    files: accepted,
    rejected: [],
    totalBytes,
    batchSha256Hex,
  };
}

/**
 * Deterministic idempotency externalId for mobile share & iOS Shortcut deliveries.
 * Replaying the same clientCaptureId (or identical content batch) always yields the
 * exact same externalId so IngestionOrchestrator deduplicates cleanly.
 */
export function buildMobileShareExternalId(params: {
  readonly clientCaptureId?: string | null;
  readonly batchSha256Hex: string;
}): string {
  const captureId = normalizeClientCaptureId(params.clientCaptureId);
  if (captureId) {
    return `mobile_share:${captureId}`;
  }
  return `mobile_share:sha256:${params.batchSha256Hex.slice(0, 32)}`;
}

/**
 * Generates an Apple iOS Shortcuts recipe bound to a specific tenant's authenticated
 * mobile-share intake endpoint, with zero embedded secrets (uses explicit bearer placeholder).
 */
export function buildIosShortcutRecipe(params: {
  readonly apiBaseUrl: string;
  readonly businessId: string;
}): IosShortcutRecipe {
  let end = params.apiBaseUrl.length;
  while (end > 0 && params.apiBaseUrl[end - 1] === '/') {
    end -= 1;
  }
  const base = params.apiBaseUrl.slice(0, end);
  const encodedBiz = encodeURIComponent(params.businessId.trim());
  const endpointUrl = `${base}/data-inbox/businesses/${encodedBiz}/mobile-share`;

  return {
    version: '1.0',
    name: 'Send to KEYFLOWOS',
    endpointUrl,
    method: 'POST',
    contentType: 'multipart/form-data',
    headers: {
      Authorization: 'Bearer <YOUR_KEYFLOW_SESSION_OR_DEVICE_TOKEN>',
      'Idempotency-Key': '<Shortcut: Generate UUID>',
      'X-Keyflow-Source': 'ios_shortcut',
    },
    formFields: [
      { name: 'files', valueHint: 'Shortcut Input (Images, PDFs, Audio, CSV, vCard)', required: false },
      { name: 'text', valueHint: 'Shortcut Input as Text (receipt or WhatsApp copy)', required: false },
      { name: 'url', valueHint: 'Shortcut Input as URL (optional link)', required: false },
      { name: 'title', valueHint: 'Shortcut Input Name', required: false },
      { name: 'clientCaptureId', valueHint: 'Generated UUID (same value as Idempotency-Key)', required: true },
      { name: 'sourceApp', valueHint: 'ios_shortcut', required: true },
    ],
    steps: [
      'Open the Apple Shortcuts app on iPhone or iPad and tap "+" to create a new Shortcut named "Send to KEYFLOWOS".',
      'Enable "Show in Share Sheet" and allow Images, PDFs, Media, Files, Text, URLs, and Contacts.',
      'Add action "Get UUID" (or Generate Random Text) to create an idempotent capture ID for safe offline retries.',
      `Add action "Get Contents of URL" targeting ${endpointUrl} with Method = POST and Request Body = Form.`,
      'Add Header "Authorization" = "Bearer <YOUR_KEYFLOW_SESSION_OR_DEVICE_TOKEN>" and "Idempotency-Key" = <UUID>.',
      'Map Form fields: "files" = Shortcut Input (File), "text" = Shortcut Input (Text), "clientCaptureId" = <UUID>, "sourceApp" = "ios_shortcut".',
      'Add action "Show Notification" displaying the returned summary so every iOS Share Sheet tap confirms delivery.',
    ],
    acceptsTypes: ['Images', 'PDFs', 'Files', 'Audio / Voice Memos', 'Contacts (.vcf)', 'Text', 'URLs'],
  };
}
