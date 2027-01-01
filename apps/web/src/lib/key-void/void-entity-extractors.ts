import { getCurrencyInfo } from "@/lib/currency";
import type { VoidDraftField } from "./void-command.types";

export function formatVoidCurrency(amount: number, currency: string = "TTD"): string {
  const info = getCurrencyInfo(currency);
  return `${info.symbol}${amount.toLocaleString(info.locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatTTD(amount: number, currency: string = "TTD"): string {
  return formatVoidCurrency(amount, currency);
}

export function extractAmount(text: string): number | null {
  const m = text.match(/(?:tt\$|\$|ttd\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);
  if (!m) return null;
  const num = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function parseVoidAmount(text: string): number | null {
  return extractAmount(text);
}

export function resolveVoidDueDateIso(label: string): string {
  const now = new Date();
  const lower = label.trim().toLowerCase();
  const target = new Date(now);
  if (lower === "today") {
    // keep today
  } else if (lower === "tomorrow") {
    target.setDate(target.getDate() + 1);
  } else if (lower === "next week") {
    target.setDate(target.getDate() + 7);
  } else if (lower === "end of month") {
    target.setMonth(target.getMonth() + 1, 0);
  } else {
    const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const idx = weekdays.indexOf(lower);
    if (idx >= 0) {
      let diff = (idx - target.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      target.setDate(target.getDate() + diff);
    } else if (/^\d{4}-\d{2}-\d{2}/.test(lower)) {
      return lower.slice(0, 10);
    } else {
      target.setDate(target.getDate() + 7);
    }
  }
  return target.toISOString().slice(0, 10);
}

export function extractChannel(text: string): string | null {
  if (/\bwhatsapp\b/i.test(text)) return "WhatsApp";
  if (/\bemail|gmail\b/i.test(text)) return "Email";
  if (/\binstagram|ig\b/i.test(text)) return "Instagram";
  if (/\bsms|text\b/i.test(text)) return "SMS";
  return null;
}

export function extractDueDate(text: string): string | null {
  const m = text.match(
    /\b(?:due|by|for|on)\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|end of month)\b/i,
  );
  if (!m) return null;
  const raw = m[1];
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function extractUrl(text: string): string | null {
  const m = text.match(/(https?:\/\/[^\s]+|[a-z0-9-]+\.(?:com|co|tt|io|org|net|shop|store|app))/i);
  if (!m) return null;
  return m[1].startsWith("http") ? m[1] : `https://${m[1]}`;
}

export function extractEmail(text: string): string | null {
  const m = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  return m ? m[0].toLowerCase() : null;
}

export function extractPhone(text: string): string | null {
  const m = text.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/);
  return m ? m[0].trim() : null;
}

export function extractClientName(text: string): string | null {
  const m = text.match(
    /\b(?:invoice|bill|charge|quote|estimate|add customer|add client|add contact|new customer|new client|new contact|find|for|to|client|customer)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
  );
  if (m) return m[1];
  const mLower = text.match(
    /\b(?:invoice|bill|quote|add customer|add client|add contact)\s+([a-z]+(?:\s+[a-z]+)?)\s+(?:for|\$|tt\$|\d|[a-z0-9._%+-]+@)/i,
  );
  if (mLower) {
    return mLower[1]
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  return null;
}

export function extractServiceItem(text: string): string | null {
  const m = text.match(/\bfor\s+([a-z0-9\s&-]{3,42}?)(?:\s+(?:due|by|on|via|and|send|\$|tt\$)|\s*$)/i);
  if (!m) return null;
  const clean = m[1].trim();
  if (/^\d/.test(clean)) return null;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function clearUpdateFlags(fields: VoidDraftField[]): VoidDraftField[] {
  return fields.map((f) => ({ ...f, justUpdated: false }));
}

export function patchField(
  fields: VoidDraftField[],
  key: string,
  label: string,
  value: string,
): VoidDraftField[] {
  const idx = fields.findIndex((f) => f.key === key);
  if (idx >= 0) {
    return fields.map((f, i) => (i === idx ? { ...f, value, justUpdated: true } : f));
  }
  return [...fields, { key, label, value, justUpdated: true }];
}
