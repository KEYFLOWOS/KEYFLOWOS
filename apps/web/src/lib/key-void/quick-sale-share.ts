/**
 * Deterministic 10-Second Voice/WhatsApp-to-Paid Sale Share Engine (PKT-05, D-388 compliant).
 *
 * Formats customer-ready Quote & Invoice payment messages and builds zero-friction
 * WhatsApp deep links (pre-addressed when the CRM contact has a phone number).
 */

import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";

export interface VoidShareAction {
  kind: "quote" | "invoice";
  label: string;
  whatsappUrl: string;
  copyText: string;
  publicUrl?: string;
  recipientPhone?: string;
}

export function buildQuickSaleShareAction(input: {
  kind: "quote" | "invoice";
  documentNumber?: string | null;
  clientName: string;
  clientPhone?: string | null;
  itemDescription: string;
  amountLabel: string;
  dueLabel?: string;
  publicUrl?: string | null;
  origin?: string;
  country?: string;
}): VoidShareAction {
  const client = input.clientName.trim() || "there";
  const docTag = input.documentNumber ? `#${input.documentNumber}` : "";
  const item = input.itemDescription.trim() || "your order";
  const amount = input.amountLabel.trim();
  const due = input.dueLabel?.trim();

  let resolvedUrl: string | undefined;
  const rawUrl = input.publicUrl?.trim();
  if (rawUrl) {
    if (/^https?:\/\//i.test(rawUrl)) {
      resolvedUrl = rawUrl;
    } else if (rawUrl.startsWith("/")) {
      const base = (input.origin ?? (typeof window !== "undefined" ? window.location.origin : "")).replace(/\/$/, "");
      resolvedUrl = base ? `${base}${rawUrl}` : rawUrl;
    }
  }

  const lines: string[] = [];
  if (input.kind === "quote") {
    lines.push(`Hi ${client}, here is your quote ${docTag} for ${item} (${amount}).`.replace(/\s+/g, " ").trim());
    if (due) lines.push(`Valid until: ${due}`);
    if (resolvedUrl) lines.push(`Review & accept online here: ${resolvedUrl}`);
  } else {
    lines.push(`Hi ${client}, here is your invoice ${docTag} for ${item} (${amount}).`.replace(/\s+/g, " ").trim());
    if (due) lines.push(`Due: ${due}`);
    if (resolvedUrl) lines.push(`View & pay here: ${resolvedUrl}`);
  }

  const copyText = lines.join("\n");
  const phone = input.clientPhone?.trim() || undefined;
  const whatsappUrl = buildWhatsAppLink({
    to: phone,
    text: copyText,
    country: input.country ?? ownBusinessCountry(),
  });

  return {
    kind: input.kind,
    label: phone ? `Send to ${client} on WhatsApp` : "Send on WhatsApp",
    whatsappUrl,
    copyText,
    publicUrl: resolvedUrl,
    recipientPhone: phone,
  };
}
