"use client";

/**
 * KEY-PASTE-BOX (v1 step 5; journeys D, E, F, K; rulings D-153, D-163): KEY where the work is.
 *
 *   PasteMessageBox  'Paste the customer's message' on New quote, New invoice and New booking. It sends the message to
 *                    the existing POST commerce/businesses/:id/ai-quote-from-conversation (revenue read, the ai_tools
 *                    feature, rate-limited), reads the answer with normalizeQuoteDraft and hands the draft to the form
 *                    below, which fills its own fields. Nothing is written: the owner checks the form and saves it.
 *   DraftReminder    'Draft reminder' on an overdue row of Today: the plain ready-to-send text with KEY off, and with
 *                    KEY on the existing POST commerce/businesses/:id/invoices/:id/ai-reminder (the plain text again
 *                    when that is refused). Nothing is sent: the owner copies the text.
 *   readBookingWhen  the date and time a booking message asks for, read here, not by the model.
 *
 * KEY drafts only when both are true, and fails closed while either is unknown:
 *   - KEY is on for the deployment: GET /identity/me answered keyDisabled: false (useKeyEnabled). Under KEY_DISABLED
 *     nothing of KEY renders and the business is not even read.
 *   - AI is on for the business: GET /identity/businesses/:id answered, and its metaData.features.ai_tools is not
 *     false (the server's FeatureFlagGuard refuses the two routes on exactly that rule).
 */
import { useEffect, useId, useReducer, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { apiGet } from "@/lib/api";
import { commerceAiInvoiceReminder, quoteFromConversation, type Product } from "@/lib/client";
import { useKeyEnabled } from "@/hooks/use-key-enabled";
import { getStoredBusinessId } from "@/lib/workspace";
import { lineAmount, roundMoney } from "@/lib/finance/document-amounts";

/* ------------------------------------------------------------------ */
/* Whether KEY may draft for a business                                */
/* ------------------------------------------------------------------ */

/**
 * Per business id: whether its AI tools are on, as the latest read answered. Each new form reads the business again
 * (an owner who switches AI off or on in settings sees it on the next form, not the next tab); this answer is what the
 * form shows while that read is out. Forms mounted together share one read.
 */
const aiToolsOn = new Map<string, boolean>();
/** Per business id: its Business.businessHours as the same read answered it (unchecked: readBookingWhen checks it). */
const businessHours = new Map<string, unknown>();
const aiToolsReading = new Map<string, Promise<void>>();

function forget(businessId: string): void {
  aiToolsOn.delete(businessId);
  businessHours.delete(businessId);
}

function readAiTools(businessId: string): Promise<void> {
  const inFlight = aiToolsReading.get(businessId);
  if (inFlight) return inFlight;
  const read = apiGet<{ metaData?: unknown; businessHours?: unknown }>(`/identity/businesses/${encodeURIComponent(businessId)}`)
    .then(({ data, error }) => {
      // A failed read is not an answer: KEY is off here (an earlier answer is forgotten) and the next mount reads again.
      if (error || !data || typeof data !== "object") {
        forget(businessId);
        return;
      }
      businessHours.set(businessId, (data as { businessHours?: unknown }).businessHours ?? null);
      const meta = data.metaData;
      const features =
        meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>).features : undefined;
      const flag =
        features && typeof features === "object" && !Array.isArray(features)
          ? (features as Record<string, unknown>).ai_tools
          : undefined;
      aiToolsOn.set(businessId, flag !== false);
    })
    .catch(() => {
      forget(businessId); // failed: KEY is off
    })
    .finally(() => {
      aiToolsReading.delete(businessId);
    });
  aiToolsReading.set(businessId, read);
  return read;
}

/**
 * Whether KEY may draft for this business: `keyEnabled` (the deployment's switch, as the caller has it) and the
 * business's AI tools on. The business is read only while KEY is enabled.
 */
export function useKeyDrafting(businessId: string | null | undefined, keyEnabled: boolean): boolean {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!keyEnabled || !businessId) return;
    let live = true;
    void readAiTools(businessId).then(() => {
      if (live) rerender();
    });
    return () => {
      live = false;
    };
  }, [keyEnabled, businessId]);
  return keyEnabled && !!businessId && aiToolsOn.get(businessId) === true;
}

/** Forgets every business read, as a new tab would start. For tests only. */
export function resetKeyDraftingForTests(): void {
  aiToolsOn.clear();
  businessHours.clear();
  aiToolsReading.clear();
}

/* ------------------------------------------------------------------ */
/* Reading the route's answer                                          */
/* ------------------------------------------------------------------ */

export interface DraftLine {
  /** A product of this business's catalog (checked against it when the catalog is given), else null. */
  productId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface QuoteDraft {
  lines: DraftLine[];
  discount: { type: "PERCENT" | "FIXED"; value: number } | null;
  /** The contact the model matched, unchecked: the form takes it only if it is in its own list. */
  contactId: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Beyond these a drafted line is not a real one: the quantity falls back to 1 and the price to 0 (review SEC-R1-3). */
const MAX_QUANTITY = 100_000;
const MAX_UNIT_PRICE = 10_000_000;
const finite = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/**
 * The draft in an answer of ai-quote-from-conversation, read defensively: the model writes it. A product id the
 * catalog does not have is dropped (the line stays as text); a quantity is kept only when positive, a price never
 * below 0 (and neither absurdly large), and a discount only as PERCENT up to 100 or a positive FIXED amount. With `products` null (New booking,
 * which has services, not the product catalog) the product id is kept as given, to match a service by.
 */
export function normalizeQuoteDraft(raw: unknown, products: Pick<Product, "id">[] | null): QuoteDraft {
  const none: QuoteDraft = { lines: [], discount: null, contactId: null };
  if (!isRecord(raw) || !isRecord(raw.draftQuote)) return none;
  const dq = raw.draftQuote;
  const lines: DraftLine[] = [];
  if (Array.isArray(dq.items)) {
    for (const item of dq.items) {
      if (!isRecord(item)) continue;
      const description = typeof item.description === "string" ? item.description.trim().slice(0, 500) : "";
      let productId = typeof item.productId === "string" && item.productId.trim() ? item.productId.trim() : null;
      if (productId && products && !products.some((p) => p.id === productId)) productId = null;
      if (!description && !productId) continue;
      const q = finite(item.quantity);
      const price = finite(item.unitPrice);
      lines.push({
        productId,
        description,
        quantity: q !== null && q > 0 && q <= MAX_QUANTITY ? q : 1,
        unitPrice: price !== null && price > 0 && price <= MAX_UNIT_PRICE ? price : 0,
      });
    }
  }
  let discount: QuoteDraft["discount"] = null;
  if (isRecord(dq.suggestedDiscount)) {
    const { type } = dq.suggestedDiscount;
    const value = finite(dq.suggestedDiscount.value);
    if (type === "PERCENT" && value !== null && value > 0 && value <= 100) discount = { type, value };
    else if (type === "FIXED" && value !== null && value > 0) discount = { type, value };
  }
  const matched = isRecord(raw.matchedContact) ? raw.matchedContact.id : null;
  return { lines, discount, contactId: typeof matched === "string" && matched ? matched : null };
}

/* ------------------------------------------------------------------ */
/* The date and time a booking message asks for                        */
/* ------------------------------------------------------------------ */

/**
 * Weekday words. Only whole names and abbreviations that are not everyday words: "sun", "sat", "wed" and "mon"
 * are words too ("the sun is out", "I sat down"), so they are not read as days (review COR-R1-1).
 */
const WEEKDAYS: Array<[RegExp, number]> = [
  [/^sunday$/, 0],
  [/^monday$/, 1],
  [/^tue(s|sday)?$/, 2],
  [/^wednesday$/, 3],
  [/^thu(r|rs|rsday)?$/, 4],
  [/^fri(day)?$/, 5],
  [/^saturday$/, 6],
];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_WORD = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

/**
 * A refusal that ends right before a date: "not", "cannot", "can't", "won't", "don't", "doesn't" or "unable to", then only the small words
 * that can stand between it and the date ("can't do", "not free on", "won't make it on", "not this").
 */
const REFUSED_BEFORE =
  /(?:\bnot|\bcannot|\bcan['\u2019]?t|\bwon['\u2019]?t|\bdon['\u2019]?t|\bdoesn['\u2019]?t|\bunable\s+to)\s+(?:(?:do|doing|make|come|coming|go|going|be|free|available|able|to|it|in|on|at|this|that|for)\s+)*$/;

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function addDays(now: Date, days: number): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

/** The day and month in the coming year: this year's, or next year's once this year's has passed. */
function upcoming(now: Date, month: number, day: number): Date | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let d = new Date(now.getFullYear(), month, day);
  if (d.getMonth() !== month) return null;
  if (d < today) d = new Date(now.getFullYear() + 1, month, day);
  return d.getMonth() === month ? d : null;
}

/**
 * A date written with its year (2 or 4 digits; 27 is 2027): that day, if the year has it, it has not passed and the
 * year is at most 5 years ahead (31/12/99 is not 2099).
 */
function onTypedDate(now: Date, typedYear: string, month: number, day: number): Date | null {
  if (typedYear.length !== 2 && typedYear.length !== 4) return null;
  const year = typedYear.length === 2 ? 2000 + Number(typedYear) : Number(typedYear);
  if (year > now.getFullYear() + 5) return null;
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) return null;
  return d < new Date(now.getFullYear(), now.getMonth(), now.getDate()) ? null : d;
}

/**
 * Every date the message names, with where it names it; the first one the message does not refuse ("not tomorrow,
 * saturday", "can't do tomorrow, saturday") wins. A month word is read only with a day beside it: "2 May", "May 5th", or "May 5" at the end of a
 * phrase ("may 2 of us", "march 3 people" are not dates). A numeric date is read day first (03/04 is 3 April, owner
 * ruling D-404 OQ-KPB-01), unless only the first number can be the month (04/13 is 13 April), and in the year typed
 * when there is one (03/04/27); never "24/7", "1/2 dozen" or a small fraction such as "3/4 of the cake" ("on 3/4" is
 * a date).
 */
function readDate(text: string, now: Date): Date | null {
  const found: Array<{ at: number; date: Date | null; isNextWeekday?: boolean }> = [];
  const each = (re: RegExp, read: (m: RegExpExecArray) => Date | null, isNext?: (m: RegExpExecArray) => boolean) => {
    for (const m of text.matchAll(new RegExp(re.source, "g"))) {
      found.push({
        at: m.index ?? 0,
        date: read(m as RegExpExecArray),
        isNextWeekday: isNext ? isNext(m as RegExpExecArray) : false,
      });
    }
  };
  each(/\btoday\b/, () => addDays(now, 0));
  each(/\btomorrow\b/, () => addDays(now, 1));
  each(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_WORD}\\b`), (m) =>
    upcoming(now, MONTHS.indexOf(m[2].slice(0, 3)), Number(m[1])),
  );
  each(new RegExp(`\\b${MONTH_WORD}\\s+(\\d{1,2})(?:(?:st|nd|rd|th)\\b|(?=\\s*(?:$|[,.!?;)]|at\\b|@)))`), (m) =>
    upcoming(now, MONTHS.indexOf(m[1].slice(0, 3)), Number(m[2])),
  );
  each(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d+))?(?![\d/])(?!\s*(?:dozen|of|cup|kg|lb|hour|hr))/, (m) => {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if ((a === 24 && b === 7) || a === 0 || b === 0) return null;
    // A small fraction (1/2, 3/4, 2/3) is an amount, unless it is written as a date: after "on", or with a year.
    const fraction = /^[1-7]$/.test(m[1]) && /^[2-8]$/.test(m[2]) && a < b && m[3] === undefined;
    if (fraction && !/\bon\s+$/.test(text.slice(Math.max(0, (m.index ?? 0) - 4), m.index ?? 0))) return null;
    // Day first, also when both numbers could be the month (03/04 is 3 April: owner ruling D-404, OQ-KPB-01), unless
    // only the first can be the month (04/13).
    const [month, day] = b > 12 && a <= 12 ? [a - 1, b] : [b - 1, a];
    if (m[3] === undefined) return upcoming(now, month, day);
    return onTypedDate(now, m[3], month, day);
  });
  each(
    /\b(next\s+)?([a-z]+)\b/,
    (m) => {
      const hit = WEEKDAYS.find(([re]) => re.test(m[2]));
      if (!hit) return null;
      // The coming one (owner ruling D-409, OQ-KPB-NEXT-DAY); the same weekday as today means next week's.
      return addDays(now, (hit[1] - now.getDay() + 7) % 7 || 7);
    },
    (m) => Boolean(m[1]),
  );
  const negated = (at: number) => REFUSED_BEFORE.test(text.slice(Math.max(0, at - 40), at));
  const ordered = found.filter((f): f is { at: number; date: Date; isNextWeekday?: boolean } => f.date !== null).sort((x, y) => x.at - y.at);
  const refusedYmds = new Set<string>();
  for (const entry of ordered) {
    if (negated(entry.at)) {
      refusedYmds.add(ymd(entry.date));
      continue;
    }
    // FU-KPB-NEXT-DAY (D-409): when an earlier refusal ruled out the coming occurrence ("not this friday, next friday"),
    // "next <day>" advances one week past the refused date instead of returning the refused day.
    if (entry.isNextWeekday && refusedYmds.has(ymd(entry.date))) {
      return addDays(entry.date, 7);
    }
    return entry.date;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* The business's hours, for a time said without am or pm              */
/* ------------------------------------------------------------------ */

/** Minutes past midnight, open to close; a close at or before the open runs past midnight. */
type Span = { open: number; close: number };

/**
 * The window a bare time is read against when the business has set no hours (owner ruling D-404, OQ-KPB-02): 09:00
 * to 18:00. An assumption of this packet, not a business setting.
 */
export const DEFAULT_BUSINESS_HOURS: Span = { open: 9 * 60, close: 18 * 60 };

const DAY_KEYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

function minutesOf(value: unknown, asClose = false): number | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (asClose && /^24:00(?::00)?$/.test(text)) return 24 * 60;
  const m = HHMM.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * One day of Business.businessHours, under either spelling it is saved with (sun..sat or sunday..saturday, as
 * apps/web/src/app/book/[slug]/components/store-hours.ts reads it): "closed", its open span, or null when not set.
 */
function dayHours(hours: unknown, day: number): Span | "closed" | null {
  if (!isRecord(hours)) return null;
  const key = DAY_KEYS[day];
  const raw = hours[key.slice(0, 3)] ?? hours[key];
  if (!isRecord(raw)) return null;
  if (raw.closed === true) return "closed";
  if (raw.closed !== false && raw.closed !== undefined && raw.closed !== null) return null;
  const open = minutesOf(raw.open);
  const close = minutesOf(raw.close, true);
  return open === null || close === null || open === close ? null : { open, close };
}

/**
 * The spans a bare time is read against: the hours of the day asked for when that day is open; else every open day's
 * hours; else, when the business has set none, DEFAULT_BUSINESS_HOURS.
 */
function openSpans(hours: unknown, date: Date | null): Span[] {
  if (date) {
    const day = dayHours(hours, date.getDay());
    if (day && day !== "closed") return [day];
  }
  const all = DAY_KEYS.map((_, i) => dayHours(hours, i)).filter((d): d is Span => !!d && d !== "closed");
  return all.length > 0 ? all : [DEFAULT_BUSINESS_HOURS];
}

const inside = (spans: Span[], t: number) =>
  spans.some(({ open, close }) => (close > open ? t >= open && t < close : t >= open || t < close));

/**
 * A time said without am or pm, 1 to 12 o'clock (owner ruling D-404, OQ-KPB-02: read as PM when that falls within
 * business hours). 1 to 11: PM when that is inside the business's hours ("3" is 15:00; "10" is 22:00 for a business
 * open to 23:00), else as said when that is inside ("10" is 10:00 for a business closing at 18:00), else `outside`.
 * 12: noon when inside, else midnight when inside, else `outside`.
 */
function pickHalf(h: number, m: number, spans: Span[], outside: number | null): number | null {
  const asSaid = h * 60 + m; // 12 is noon
  if (h === 12) {
    if (inside(spans, asSaid)) return asSaid;
    return inside(spans, m) ? m : outside; // midnight
  }
  const pm = (h + 12) * 60 + m;
  if (inside(spans, pm)) return pm;
  if (inside(spans, asSaid)) return asSaid;
  return outside;
}

const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/**
 * A bare hour is read only where it is said as a time: after "at", "@" or "around", or before "o'clock"; and only when
 * what follows it says so too: the end of the message, punctuation, "o'clock", or a word that goes with a time ("on",
 * "or", "and", "for", "please", "today", "tomorrow", "tonight", "this", "next", "ish", "works", "ok", "fine", "good",
 * "instead", "then", "if", a weekday). "about 2 hours",
 * "at 5 each", "at 10 to 3" and "at 3 years old" are not times, and neither is the day of a date ("at 5 june").
 */
const AFTER_HOUR = `(?=\\s*(?:$|[,!?;)\\-]|[.:](?!\\d)|(?:on|or|and|for|please|pls|today|tomorrow|tonight|this|next|ish|works?|ok|okay|fine|good|instead|then|if|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*)\\b))`;
const BARE_HOUR = new RegExp(
  `(?:(?:\\bat|@|\\baround)\\s*(\\d{1,2})(?:\\s*o['\u2019]?clock\\b|${AFTER_HOUR})|\\b(\\d{1,2})\\s*o['\u2019]?clock\\b)`,
);

/**
 * Every time the message says, with where it says it; the first one that reads as a time and is not refused ("can't do
 * 3pm, at 4") wins: the time asked for, not one told about. A number that does not read as a time ("at 8" outside the
 * hours, "13pm") does not hide a later one.
 */
function readTime(text: string, spans: Span[]): string | null {
  const found: Array<{ at: number; time: string | null }> = [];
  for (const m of text.matchAll(/\b(noon|midday)\b/g)) found.push({ at: m.index ?? 0, time: "12:00" });
  const twelveAt = new Set<number>();
  for (const m of text.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\W|$)/g)) {
    const at = m.index ?? 0;
    twelveAt.add(at);
    const said = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    const pm = m[3].startsWith("p");
    const h = pm ? (said === 12 ? 12 : said + 12) : said === 12 ? 0 : said;
    found.push({ at, time: said >= 1 && said <= 12 && min <= 59 ? `${pad(h)}:${pad(min)}` : null });
  }
  for (const m of text.matchAll(/\b(\d{1,2}):(\d{2})\b/g)) {
    const at = m.index ?? 0;
    // An h:mm that is the start of an am/pm time ("3:30pm") is that time, read above.
    if (twelveAt.has(at)) continue;
    const h = Number(m[1]);
    const min = Number(m[2]);
    let time: string | null = null;
    if (h <= 23 && min <= 59) {
      // A 24h form (15:30, 03:30, 0:30) is as written; 1:00 to 12:59 is read against the business's hours, and keeps
      // its 24h reading when neither half is inside them (as merged: an h:mm is a clock time either way, a bare hour
      // is not, so a bare hour outside the hours is not read).
      time = h === 0 || h > 12 || m[1].startsWith("0") ? `${pad(h)}:${pad(min)}` : hhmm(pickHalf(h, min, spans, h * 60 + min) as number);
    }
    found.push({ at, time });
  }
  for (const m of text.matchAll(new RegExp(BARE_HOUR.source, "g"))) {
    const raw = m[1] ?? m[2];
    const h = Number(raw);
    let at: number | null = null;
    if (raw.startsWith("0")) {
      // FU-KPB-BARE-ZERO-HOUR: a leading zero ("at 09") is 24-hour as written, matching "09:00".
      at = h >= 0 && h <= 23 && inside(spans, h * 60) ? h * 60 : null;
    } else if (h >= 1 && h <= 12) {
      at = pickHalf(h, 0, spans, null);
    }
    found.push({ at: m.index ?? 0, time: at === null ? null : hhmm(at) });
  }
  const refused = (at: number) => REFUSED_BEFORE.test(text.slice(Math.max(0, at - 40), at));
  const first = found.filter((f) => f.time && !refused(f.at)).sort((x, y) => x.at - y.at)[0];
  return first?.time ?? null;
}

/**
 * The date (YYYY-MM-DD, local) and time (HH:MM, 24h) a booking message asks for; null for what it does not say.
 * `hours` is the business's Business.businessHours as GET /identity/businesses/:id answers it (any shape: read
 * defensively); a time said without am or pm is read against it, or against DEFAULT_BUSINESS_HOURS without it.
 */
export function readBookingWhen(
  text: string,
  now: Date = new Date(),
  hours: unknown = null,
): { date: string | null; time: string | null } {
  const lower = text.toLowerCase();
  const date = readDate(lower, now);
  return { date: date ? ymd(date) : null, time: readTime(lower, openSpans(hours, date)) };
}

/* ------------------------------------------------------------------ */
/* The box                                                             */
/* ------------------------------------------------------------------ */

export interface PasteMessageBoxProps {
  /** The business the form is for; when a form is not given one, the selected business (as lib/client's reads do). */
  businessId: string | null | undefined;
  /** The catalog the lines are checked against; null for New booking (it matches services by the draft). */
  products: Pick<Product, "id">[] | null;
  /**
   * Fills the form below from the draft, and answers the sentence the box shows (what was filled, what was not).
   * `hours` is the business's Business.businessHours from the read that showed the box, for readBookingWhen.
   */
  onDraft: (draft: QuoteDraft, message: string, hours: unknown) => string;
  /**
   * When the route refuses or finds no line: what the form can still read from the message itself (New booking's date
   * and time), and the sentence saying so. Without it the box says it found nothing to add.
   */
  onNoDraft?: (message: string, hours: unknown) => string;
  className?: string;
}

/** What the parse reads: the route accepts 10,000 characters, but its model is given only the first 5,000
 * (CommerceAiService.quoteFromConversation: sanitizeAiInput(conversationText, 5000)). */
const MAX_MESSAGE = 5000;
const NOTHING_FOUND = "KEY could not find anything to add from this message. Fill in the form below as usual.";

/** 'Paste the customer's message': renders nothing unless KEY may draft for this business. */
export function PasteMessageBox({ businessId: givenBusinessId, products, onDraft, onNoDraft, className }: PasteMessageBoxProps) {
  const businessId = givenBusinessId || getStoredBusinessId() || null;
  const key = useKeyEnabled();
  const available = useKeyDrafting(businessId, key.enabled);
  const id = useId();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const request = useRef(0);
  const mounted = useRef(true);
  /**
   * The form's handlers as they are when the answer arrives, not when the owner pressed Draft (review COR-R1-3): a
   * line typed or a client picked during the wait is the form's current state, and the draft is applied to that.
   */
  const handlers = useRef({ onDraft, onNoDraft });
  useEffect(() => {
    handlers.current = { onDraft, onNoDraft };
  }, [onDraft, onNoDraft]);
  const shownFor = useRef(businessId);
  useEffect(() => {
    // An answer for another business, or after the box is gone, fills nothing.
    request.current += 1;
    // The text pasted, and what the box said, were for the business before the switch: they go with it.
    if (shownFor.current === businessId) return;
    shownFor.current = businessId;
    setMessage("");
    setBusy(false);
    setSaid(null);
    setRefused(null);
  }, [businessId]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current += 1;
    };
  }, []);

  if (!available || !businessId) return null;

  const draft = async () => {
    const text = message.trim();
    if (!text || busy) return;
    const hours = businessHours.get(businessId) ?? null;
    const mine = ++request.current;
    setBusy(true);
    setSaid(null);
    setRefused(null);
    try {
      const res = await quoteFromConversation(businessId, text);
      if (mine !== request.current) return;
      if (res.error || !res.data) {
        setRefused(`KEY could not draft from this message: ${res.error ?? "no answer"}.`);
        const local = handlers.current.onNoDraft?.(text, hours);
        if (local) setSaid(local);
        return;
      }
      const d = normalizeQuoteDraft(res.data, products);
      if (d.lines.length === 0) {
        setSaid(handlers.current.onNoDraft?.(text, hours) ?? NOTHING_FOUND);
        return;
      }
      setSaid(handlers.current.onDraft(d, text, hours));
    } catch (err) {
      if (mine !== request.current) return;
      setRefused(`KEY could not draft from this message: ${err instanceof Error ? err.message : "error"}.`);
      const local = handlers.current.onNoDraft?.(text, hours);
      if (local) setSaid(local);
    } finally {
      // Only the latest request's: a switch of business already stopped the spinner (review SEC-R1-1), and an answer
      // from before the switch must not stop the spinner of a draft asked for since.
      if (mounted.current && mine === request.current) setBusy(false);
    }
  };

  return (
    <div
      data-testid="key-paste-message-box"
      className={`rounded-xl border border-[hsl(var(--kf-accent1))]/30 bg-[hsl(var(--kf-accent1))]/5 p-3 space-y-2 ${className ?? ""}`}
    >
      <label htmlFor={id} className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <Sparkles className="w-3.5 h-3.5 text-[hsl(var(--kf-accent1))]" aria-hidden />
        Paste the customer&apos;s message
      </label>
      <textarea
        id={id}
        value={message}
        maxLength={MAX_MESSAGE}
        onChange={(e) => setMessage(e.target.value)}
        rows={3}
        className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]/20 resize-y"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void draft()}
          disabled={busy || !message.trim()}
          className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium rounded-lg bg-[hsl(var(--kf-accent1))] text-white hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" aria-hidden />}
          Draft from message
        </button>
        <span className="text-[11px] text-muted-foreground">KEY fills the form below. Nothing is saved until you save.</span>
      </div>
      {said && (
        <p role="status" className="text-xs text-foreground">
          {said}
        </p>
      )}
      {refused && (
        <p role="alert" className="text-xs text-destructive">
          {refused}
        </p>
      )}
    </div>
  );
}

/**
 * The quote and invoice forms' subtotal once a draft is applied: the lines already on the form, and each drafted line
 * at the price the form will give it (the catalog's for a catalog product, else the drafted price).
 */
export function subtotalWithDraft(
  formLines: Array<{
    quantity: string;
    unitPrice: string;
    description?: string;
    productId?: string;
    isNewItem?: boolean;
    newItemName?: string;
  }>,
  draftLines: DraftLine[],
  products: Array<Pick<Product, "id" | "price">>,
): number {
  const amount = (v: unknown) => {
    const n = typeof v === "number" ? v : parseFloat(String(v));
    return Number.isFinite(n) ? n : 0;
  };
  // Each line in cents, as the form's totals and the server's are (lineAmount), and the sum rounded to cents.
  const line = (q: unknown, p: unknown) => {
    const a = lineAmount(amount(q), amount(p));
    return Number.isFinite(a) ? a : 0;
  };
  let total = 0;
  for (const l of formLines) {
    // FU-KPB-DISCOUNT-COUNT: when form lines carry description fields, count only lines that save
    // (a non-blank description/newItemName and a non-blank price), matching handleSave.
    if (l.description !== undefined || l.newItemName !== undefined) {
      const name = l.isNewItem
        ? (l.newItemName?.trim() || l.description?.trim() || "")
        : (l.description?.trim() || "");
      if (!name || !String(l.unitPrice ?? "").trim()) continue;
    }
    total += line(l.quantity, l.unitPrice);
  }
  for (const l of draftLines) {
    const product = l.productId ? products.find((p) => p.id === l.productId) : undefined;
    total += line(l.quantity, product ? product.price : l.unitPrice);
  }
  return roundMoney(total);
}

/**
 * The drafted discount the form takes: a FIXED amount larger than the form's subtotal is left out. The server refuses
 * one on an invoice ("Fixed discount cannot exceed the subtotal"), and a quote with one could not become an invoice;
 * the owner can still type one.
 */
export function discountThatFits(
  discount: QuoteDraft["discount"],
  subtotal: number,
): { discount: QuoteDraft["discount"]; leftOut: QuoteDraft["discount"] } {
  if (discount?.type === "FIXED" && discount.value > subtotal) return { discount: null, leftOut: discount };
  return { discount, leftOut: null };
}

/** The sentence the quote and invoice forms show after filling `count` lines. */
export function draftedLinesSentence(
  count: number,
  discount: QuoteDraft["discount"],
  leftOut: QuoteDraft["discount"] = null,
): string {
  const lines = `${count} line${count === 1 ? "" : "s"}`;
  const off = discount ? (discount.type === "PERCENT" ? ` and ${discount.value}% off` : ` and ${discount.value} off`) : "";
  const not = leftOut ? ` KEY left out the ${leftOut.value} off the message asks for: it is more than the lines' total.` : "";
  return `KEY drafted ${lines}${off} below.${not} Check ${count === 1 ? "it" : "them"}, then save.`;
}

/* ------------------------------------------------------------------ */
/* Draft reminder                                                      */
/* ------------------------------------------------------------------ */

export interface DraftReminderProps {
  businessId: string;
  invoiceId: string;
  /** The server's plain ready-to-send text for this invoice, when it has one. */
  plainText: string | null;
  /** True whenever KEY may not render (TodayBlocks' keyDisabled): the plain text only, no model. */
  keyDisabled: boolean;
}

/** 'Draft reminder' on an overdue invoice row. Renders nothing when there is neither plain text nor KEY. */
export function DraftReminder({ businessId, invoiceId, plainText, keyDisabled }: DraftReminderProps) {
  const keyOn = useKeyDrafting(businessId, !keyDisabled);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  if (!keyOn && !plainText) return null;

  const draft = async () => {
    if (busy) return;
    setRefused(null);
    setCopied(false);
    setOpen(true);
    if (!keyOn) {
      setText(plainText ?? "");
      return;
    }
    setBusy(true);
    try {
      const res = await commerceAiInvoiceReminder(invoiceId, businessId);
      if (!live.current) return;
      const message = res.data && typeof res.data.message === "string" ? res.data.message.trim() : "";
      if (message) {
        setText(message);
      } else {
        setText(plainText ?? "");
        setRefused(`KEY could not draft this reminder: ${res.error ?? "no answer"}.${plainText ? " Here is the plain reminder." : ""}`);
      }
    } catch (err) {
      if (!live.current) return;
      setText(plainText ?? "");
      setRefused(`KEY could not draft this reminder: ${err instanceof Error ? err.message : "error"}.${plainText ? " Here is the plain reminder." : ""}`);
    } finally {
      if (live.current) setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch (__nfErr) { console.warn(`[paste-message-box] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      setCopied(false);
    }
  };

  return (
    <div className="basis-full space-y-1.5">
      <button
        type="button"
        onClick={() => void draft()}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border border-border/60 bg-background hover:bg-muted focus-ring disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : keyOn ? <Sparkles className="h-3 w-3" aria-hidden /> : null}
        Draft reminder
      </button>
      {open && !busy && (
        <div className="space-y-1.5">
          <label htmlFor={id} className="sr-only">
            Reminder to send
          </label>
          <textarea
            id={id}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 text-xs bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]/20 resize-y"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copy()}
              disabled={!text}
              className="inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-medium border border-border/60 bg-background hover:bg-muted focus-ring disabled:opacity-50"
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <span className="text-[11px] text-muted-foreground">Nothing is sent: copy it to WhatsApp or email.</span>
          </div>
        </div>
      )}
      {refused && (
        <p role="alert" className="text-xs text-destructive">
          {refused}
        </p>
      )}
    </div>
  );
}
