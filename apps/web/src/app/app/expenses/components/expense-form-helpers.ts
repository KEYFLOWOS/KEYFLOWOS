import { FIRST_EXPENSE_YEAR } from "./expense-utils";
import { API_BASE } from "@/lib/api";

/**
 * What a receipt address is, for this business (EXPENSES-HUB-3 COR MINOR-1, repair round 2 R2-3):
 *   "stored"       an upload of this business (/objects/uploads/<businessId>/...): no route serves it yet (server row
 *                  P222), so it is said to be stored and never linked;
 *   "unavailable"  any other /objects/ path (another business's upload, a non-upload object): neither linked nor said
 *                  to be stored;
 *   "link"         any other address (a Drive copy): linked as before;
 *   "none"         no receipt.
 */
export type ReceiptKind = "none" | "stored" | "unavailable" | "link";

/** One object-key segment, as the server allows it (core/object-storage SAFE_KEY_SEGMENT): no "/", "\\", "%" or "..". */
export const SAFE_KEY_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/;

/**
 * Whether `path` is an upload of `businessId`, exactly as the server binds one (isObjectPathOfBusiness): the relative
 * path /objects/uploads/<businessId>/<id>, three safe segments, the second equal to the business. This is the one test
 * of an own upload: the page's and the sheet's upload checks and receiptKind all use it (repair round 3, S-M2).
 */
export function isOwnUploadPath(path: unknown, businessId: unknown): boolean {
  if (typeof path !== "string" || typeof businessId !== "string" || !SAFE_KEY_SEGMENT.test(businessId)) return false;
  if (!path.startsWith("/objects/")) return false;
  const segments = path.slice("/objects/".length).split("/");
  return segments.length === 3 && segments[0] === "uploads" && segments[1] === businessId && SAFE_KEY_SEGMENT.test(segments[2]);
}

/** How many times a path is percent-decoded when looking for a disguised /objects path (R5 MINOR-4). */
export const MAX_DECODE_ROUNDS = 4;

/**
 * Whether a path is, or decodes to, an object path: "/objects" after any run of slashes ("//objects/x"), raw or
 * percent-decoded up to MAX_DECODE_ROUNDS times ("%256Fbjects", "/%2Fobjects/x"). A path that will not decode is
 * treated as one: it is not a receipt anyone can be sent to.
 */
/**
 * An object path: "/objects" after any run of slashes, looking through a leading "/__api" (R7-1: next.config rewrites
 * /__api/* to the API on any host that serves the app), ended by "/", a matrix ";" (R8-2) or the end.
 */
export const OBJECT_PATH = /^\/+(?:__api\/+)*objects(?:[/;]|$)/i;

/** A path as a URL path resolver reads it (R8-1): backslashes as slashes, "." and ".." segments resolved. */
export function resolveDotSegments(path: string): string {
  const out: string[] = [];
  for (const segment of path.replace(/\\/g, "/").split("/")) {
    if (segment === ".") continue;
    if (segment === "..") {
      if (out.length > 1) out.pop();
      continue;
    }
    out.push(segment);
  }
  return out.join("/");
}

export function isObjectLikePath(path: string): boolean {
  let p = path;
  for (let round = 0; round <= MAX_DECODE_ROUNDS; round += 1) {
    // R8-2: a NUL, raw or decoded, ends a path differently on different servers: refused.
    if (p.includes("\u0000") || /%00/.test(p)) return true;
    if (OBJECT_PATH.test(p) || OBJECT_PATH.test(resolveDotSegments(p))) return true;
    let next: string;
    try {
      next = decodeURIComponent(p);
    } catch (__nfErr) { console.warn(`[expense-form-sidesheet] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // R7: a path with a literal "%" ("100%.pdf", "invoice 50% deposit.pdf") will not decode as a whole: each run of
      // valid escapes is decoded on its own instead, and escapes that never decode are left as they are.
      next = p.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
        try {
          return decodeURIComponent(run);
        } catch (__nfErr) { console.warn(`[expense-form-sidesheet] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
          return run;
        }
      });
    }
    if (next === p) {
      // Nothing more decodes. What is left still holding an escape (%XX that never decodes, or %uXXXX) may hide
      // anything once a server reads it differently: refused (R6 C-1, R7-2). A literal "%" alone is judged as it is.
      return /%[0-9A-Fa-f]{2}|%u[0-9A-Fa-f]{4}/i.test(p);
    }
    p = next;
  }
  return true;
}

/** A hostname as compared for "is this the API host": lower-cased, without a trailing dot (R5 MINOR-3). */
export const hostKey = (hostname: string) => hostname.toLowerCase().replace(/\.+$/, "");

export function receiptKind(url: string | null | undefined, businessId: string | null | undefined): ReceiptKind {
  if (!url || !url.trim()) return "none";
  const raw = url.trim();
  const api = API_BASE.replace(/\/+$/, "");
  const apiIsRelative = api.startsWith("/") && !api.startsWith("//");
  // R5 MAJOR-1: with a relative API base ("/__api", served by next.config's rewrite) the sheets store an upload as
  // "/__api/objects/uploads/<biz>/<id>": the base is stripped and the rest judged as an object path.
  if (apiIsRelative && raw.startsWith(`${api}/`)) {
    return isOwnUploadPath(raw.slice(api.length), businessId) ? "stored" : "unavailable";
  }
  // A relative path is judged by its path as written: only this business's upload is "stored" (S-m1).
  if (raw.startsWith("/") && !raw.startsWith("//")) return isOwnUploadPath(raw, businessId) ? "stored" : "unavailable";
  // Anything else must be an absolute http(s) address; javascript:, data:, //host and the like never are (S-m2).
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch (__nfErr) { console.warn(`[expense-form-sidesheet] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return "unavailable";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "unavailable";
  // R4-4 / R5: the API's host, however it is spelled (case, a trailing dot, any scheme or port; for a relative base,
  // the page's own host), is never a link. It is "stored" only for this business's upload written exactly as the
  // sheets store it with an absolute base (API_BASE + objectPath); anything else there is "unavailable".
  let apiHost: string | null = null;
  try {
    const pageOrigin = typeof window !== "undefined" ? window.location.origin : undefined;
    apiHost = api ? hostKey(new URL(api, pageOrigin).hostname) : null;
  } catch (__nfErr) { console.warn(`[expense-form-sidesheet] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    apiHost = null;
  }
  // R6 S-1: the page's own host is an API host too: next.config rewrites /__api/* on it to the API whatever the base.
  let pageHost: string | null = null;
  try {
    pageHost = typeof window !== "undefined" ? hostKey(window.location.hostname) : null;
  } catch (__nfErr) { console.warn(`[expense-form-sidesheet] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    pageHost = null;
  }
  if (pageHost && hostKey(parsed.hostname) === pageHost && pageHost !== apiHost) return "unavailable";
  if (apiHost && hostKey(parsed.hostname) === apiHost) {
    return !apiIsRelative && raw.startsWith(`${api}/`) && isOwnUploadPath(raw.slice(api.length), businessId) ? "stored" : "unavailable";
  }
  // An object path on another host is not this business's receipt, however it is encoded or slashed.
  if (isObjectLikePath(parsed.pathname)) return "unavailable";
  return "link";
}

export const RECEIPT_UNAVAILABLE_NOTE = "This receipt can't be shown here";

export const RECEIPT_STORED_NOTE = "Receipt stored — viewing isn't available yet";

/** A plain calendar date, as a date input holds one (P267 R3-1). */
export const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * P267 R4-2: a date the calendar has ("2026-02-30" and "2026-13-01" match PLAIN_DATE but are no day: a date input shows
 * them as empty). Used both for taking a receipt's date and for whether Date is filled in. R10-3 / R12 (D-338): from
 * 1900-01-01 to 9999-12-31. R11 (A2): PLAIN_DATE is needed as well as the round trip: the
 * round trip alone accepts "+010000-01" (an expanded-year ISO date that writes itself back the same).
 */
export function isCalendarDate(d: string): boolean {
  if (!PLAIN_DATE.test(d) || Number(d.slice(0, 4)) < FIRST_EXPENSE_YEAR) return false;
  const at = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === d;
}

/**
 * P267 R7 / R8: the one strict reading of a date value (a prefill's date, a receipt's issueDate, a saved expense's
 * date). The whole value must be, exactly (nothing before or after it, no surrounding whitespace):
 *   YYYY-MM-DD
 *   optionally followed by a time: "T", "t" or a space, then hh:mm, optionally :ss, and, only after :ss, optionally
 *   . and 1-9 digits;
 *   optionally followed (after a time) by a zone: "Z", "z", or +hh:mm / -hh:mm / +hhmm / -hhmm.
 * The date part must be a calendar day from 1900-01-01 to 9999-12-31 (isCalendarDate; D-338). The time must lie in
 * 00:00-23:59:59.999999999 (hh <= 23, mm <= 59, ss <= 59: T24:00 and second 60 are refused). A zone's offset must be at most 23:59 (hh <= 23, mm <= 59).
 * Anything else is null.
 * A space for the "T" is read like it: a zone-less "2026-11-05 10:00:00" is its written date, and a spaced value with a
 * zone ("2026-11-05 02:30:00+04:00") is the instant it names, as with a "T" (R9-4).
 * Returns the written date part (`day`); and, when the value names its zone, the instant it names (`instant`), worked
 * out here from the parts (UTC from the date and time, less the offset in hours and minutes), so no engine's own
 * date-string parsing is relied on. The year is set as written (R9-3: Date.UTC alone maps 0-99 to 1900-1999), on a
 * leap-year base so a 29 February is built as written (R10-1). The value's own offset is whole minutes; a business
 * zone's offset can be whole seconds (local mean time, before standard time: Monrovia's -0:44:30 until 1972), so the
 * seconds are kept, as they can change the day (R10-2 / R12: 1960-01-01T00:44:40Z is 1 January there, 00:44:00Z is 31
 * December). The fraction is checked (1-9 digits) but left out of the instant (R9-2): it never reaches a whole second,
 * so it never crosses any zone's midnight.
 */
/**
 * P267 R11 / R12 (N3, A7, NIT-1, NIT-2): a stored value as the sheet echoes it: without control or format characters
 * (\p{Cc}, \p{Cf}: NUL, newlines, bidi controls and marks, zero-width characters) or line and paragraph separators,
 * which could break or reorder the note's text, and cut to 40 code points (never half a surrogate pair) with "…".
 */
export function echoed(value: string): string {
  const plain = Array.from(value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ""));
  return plain.length > 40 ? `${plain.slice(0, 40).join("")}…` : plain.join("");
}

export const DATE_VALUE = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:([Zz])|([+-])(\d{2}):?(\d{2}))?)?$/;

export function readDateValue(value: string): { day: string; instant: Date | null } | null {
  const m = DATE_VALUE.exec(value);
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isCalendarDate(day)) return null;
  const n = (x: string | undefined) => (x === undefined ? 0 : Number(x));
  const [hh, mm, ss, zh, zm] = [n(m[4]), n(m[5]), n(m[6]), n(m[10]), n(m[11])];
  if (hh > 23 || mm > 59 || ss > 59 || zh > 23 || zm > 59) return null;
  const zoned = m[8] !== undefined || m[9] !== undefined;
  if (!zoned) return { day, instant: null };
  const offsetMinutes = m[9] === undefined ? 0 : (m[9] === "-" ? -1 : 1) * (zh * 60 + zm);
  const at = new Date(Date.UTC(2000, n(m[2]) - 1, n(m[3]), hh, mm, ss));
  at.setUTCFullYear(n(m[1]));
  return { day, instant: new Date(at.getTime() - offsetMinutes * 60_000) };
}
