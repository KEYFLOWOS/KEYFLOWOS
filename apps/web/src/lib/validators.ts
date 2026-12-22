/** Letters outside ASCII that validator.js admits in an address when UTF-8 is allowed (its default). */
const EMAIL_UNICODE = "\\u00A1-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFEF";
/** Letters outside ASCII that validator.js isFQDN admits in a top-level domain (excludes U+00A9 copyright). */
const EMAIL_TLD_UNICODE = "\\u00A1-\\u00A8\\u00AA-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFEF";
/** One dot-separated part of the name before the @: the characters RFC 5322 allows unquoted. */
const EMAIL_NAME_PART = new RegExp(`^[a-z0-9!#$%&'*+\\-/=?^_\`{|}~${EMAIL_UNICODE}]+$`, "i");
/** One label of the host: letters, digits and hyphens, not starting or ending with a hyphen. */
const EMAIL_HOST_LABEL = new RegExp(`^[a-z0-9${EMAIL_UNICODE}]([a-z0-9${EMAIL_UNICODE}-]*[a-z0-9${EMAIL_UNICODE}])?$`, "i");
/** Full-width ASCII variants (U+FF01-U+FF5E) rejected by validator.js isFQDN on every host label. */
const EMAIL_HOST_FULL_WIDTH = /[\uFF01-\uFF5E]/;
/** The last label: two or more letters, or a punycode label; never digits alone. */
const EMAIL_TOP_LEVEL = new RegExp(`^([a-z${EMAIL_TLD_UNICODE}]{2,}|xn[a-z0-9-]{2,})$`, "i");

const UTF8_ENCODER = new TextEncoder();

function utf8ByteLength(value: string): number {
  return UTF8_ENCODER.encode(value).length;
}

/**
 * Whether the server will take `value` as an email address. The contact routes validate with class-validator's
 * @IsEmail(), which is validator.js isEmail with its defaults; this is the same reading for an unquoted address
 * (FU-CONTACT-EDIT-DOOR: `cara@shop.c` passed the old `x@y.z` check and was refused by the server;
 * FU-CED-EMAIL-CHECK-FULL-WIDTH: full-width host chars U+FF01-U+FF5E and multibyte names over 64 UTF-8 bytes
 * also passed and were refused by the server): at most 254 characters overall, a name of at most 64 UTF-8 bytes
 * with no leading, trailing or doubled dot, and a host of at most 254 UTF-8 bytes made of two or more labels of at
 * most 63 characters each (no full-width characters), ending in a top-level domain of two or more letters. A quoted
 * name ("a b"@host), which the server accepts, is refused here. The server stays the authority: a mismatch is said
 * as a refusal.
 */
function isServerEmail(address: string): boolean {
  if (address.length > 254) return false;
  const at = address.lastIndexOf("@");
  if (at < 1) return false;
  const name = address.slice(0, at);
  const host = address.slice(at + 1);
  if (utf8ByteLength(name) > 64 || utf8ByteLength(host) > 254) return false;
  if (!name.split(".").every((part) => EMAIL_NAME_PART.test(part))) return false;
  const labels = host.split(".");
  if (labels.length < 2) return false;
  if (
    !labels.every(
      (label) =>
        label.length <= 63 &&
        EMAIL_HOST_LABEL.test(label) &&
        !EMAIL_HOST_FULL_WIDTH.test(label),
    )
  ) {
    return false;
  }
  return EMAIL_TOP_LEVEL.test(labels[labels.length - 1]);
}

export function validateEmail(value: string): string | null {
  // Spaces around an address are not an error: the client trims before it sends.
  const address = value.trim();
  if (!address) return null;
  return isServerEmail(address) ? null : "Please enter a valid email address";
}

export function validateUrl(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "URL must start with http:// or https://";
    }
    return null;
  } catch (__nfErr) { console.warn(`[validators] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return "Please enter a valid URL";
  }
}

export function validatePhone(value: string): string | null {
  if (!value) return null;
  const re = /^\+?[\d\s\-().]{7,20}$/;
  return re.test(value) ? null : "Please enter a valid phone number";
}

export function validateSlug(value: string): string | null {
  if (!value) return null;
  const re = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  return re.test(value) ? null : "Slug must contain only lowercase letters, numbers, and hyphens";
}

export function validateRequired(value: string, fieldName: string): string | null {
  if (!value || !value.trim()) return `${fieldName} is required`;
  return null;
}
