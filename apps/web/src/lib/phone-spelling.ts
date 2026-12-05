/**
 * Whether two spellings of a phone number are one number, as the web reads them. Moved here from the Customers
 * screen (pipeline-tab-content.tsx, SWP-CRM-SEARCH) so the contact edit can ask the same question of a customer's
 * phone and WhatsApp number (FU-CONTACT-EDIT-DOOR).
 */

/** The fewest digits read as a phone number of its own (a national number). */
const MIN_PHONE_DIGITS = 7;

/**
 * ITU-T E.164 country calling codes (1 to 3 digits), the set the server's samePhoneNumber reads
 * (apps/server/src/modules/structure/position-holders.ts, COUNTRY_CALLING_CODES; keep the two in
 * step). Used only to accept that digits in front of a national number are a country code.
 */
const COUNTRY_CALLING_CODES: ReadonlySet<string> = new Set(
  (
    "1 7 20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 "
    + "90 91 92 93 94 95 98 "
    + "211 212 213 216 218 220 221 222 223 224 225 226 227 228 229 230 231 232 233 234 235 236 237 238 239 240 241 242 "
    + "243 244 245 246 247 248 249 250 251 252 253 254 255 256 257 258 260 261 262 263 264 265 266 267 268 269 290 291 "
    + "297 298 299 "
    + "350 351 352 353 354 355 356 357 358 359 370 371 372 373 374 375 376 377 378 379 380 381 382 383 385 386 387 389 "
    + "420 421 423 "
    + "500 501 502 503 504 505 506 507 508 509 590 591 592 593 594 595 596 597 598 599 "
    + "670 672 673 674 675 676 677 678 679 680 681 682 683 685 686 687 688 689 690 691 692 "
    + "800 808 850 852 853 855 856 870 878 880 881 882 883 886 888 "
    + "960 961 962 963 964 965 966 967 968 970 971 972 973 974 975 976 977 979 992 993 994 995 996 998"
  ).split(" "),
);

/**
 * Whether two phone spellings are one number for the add-contact duplicate check (SWP-CRM-SEARCH,
 * BUG-083): the same digits, or one written without '+' as a number of 7+ digits that the other's
 * digits end with behind exactly a country calling code ('868-555-0102' and '+1 868 555 0102').
 * Digits in front that are no country calling code are not one ('555-0102' is not
 * '868-555-0102'; review F1). This is the server's rule (samePhoneNumber, which
 * POST .../contacts/check-duplicates applies) without its trunk-prefix readings, so the screen
 * never warns about a pair the server reads as two numbers. The server's search returns the
 * contact for either spelling; this keeps it as a duplicate.
 */
export function samePhoneSpelling(a: string | null | undefined, b: string | null | undefined): boolean {
  const da = (a ?? "").replace(/\D/g, "");
  const db = (b ?? "").replace(/\D/g, "");
  if (!da || !db) return false;
  if (da === db) return true;
  const nationalBehindCode = (written: string, national: string, other: string) =>
    !written.includes("+")
    && national.length >= MIN_PHONE_DIGITS
    && other.length > national.length
    && other.endsWith(national)
    && COUNTRY_CALLING_CODES.has(other.slice(0, other.length - national.length));
  return nationalBehindCode(a ?? "", da, db) || nationalBehindCode(b ?? "", db, da);
}
