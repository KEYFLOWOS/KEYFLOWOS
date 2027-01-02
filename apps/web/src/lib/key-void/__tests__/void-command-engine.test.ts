import { describe, it, expect } from "vitest";
import {
  buildVoidDraftFromAiAction,
  evaluateVoidUtterance,
  parseVoidAmount,
  resolveVoidDueDateIso,
  VOID_VERIFIED_ROUTES,
} from "../void-command-engine";

describe("void-command-engine: questions answer with live data instead of deflecting", () => {
  it("routes 'how many contacts' to live customers Postgres query", () => {
    const res = evaluateVoidUtterance("how many contacts", null);
    expect(res.liveQuery).toEqual({ kind: "customers", search: undefined });
  });

  it("routes 'how many contacts do I have?' to live customers Postgres query", () => {
    const res = evaluateVoidUtterance("how many contacts do I have?", null);
    expect(res.liveQuery).toEqual({ kind: "customers", search: undefined });
  });

  it("routes 'how much did I spend?' to live money_summary Postgres query", () => {
    const res = evaluateVoidUtterance("how much did I spend?", null);
    expect(res.liveQuery).toEqual({ kind: "money_summary" });
  });

  it("routes 'how many invoices do I have?' to live unpaid_invoices Postgres query", () => {
    const res = evaluateVoidUtterance("how many invoices do I have?", null);
    expect(res.liveQuery).toEqual({ kind: "unpaid_invoices" });
  });

  it("routes 'how many products do I sell?' to live products Postgres query", () => {
    const res = evaluateVoidUtterance("how many products do I sell?", null);
    expect(res.liveQuery).toEqual({ kind: "products" });
  });

  it("handles casual greetings like 'Whats up' and 'hey' deterministically in Tier-0 without hijacking open-ended questions", () => {
    const greet = evaluateVoidUtterance("Whats up", null);
    expect(greet.handledBy).toBe("tier-0-code");
    expect(greet.reply).toMatch(/online/i);
    expect(greet.portalLinks.some((l) => l.href === "/app/command-center")).toBe(true);

    const openEnded = evaluateVoidUtterance("Local ai is crap?", null);
    expect(openEnded.handledBy).toBe("needs-ai");
  });

  it("sends open-ended follow-up 'can you tell me?' to AI with live snapshot instead of deflecting", () => {
    const res = evaluateVoidUtterance("can you tell me?", null);
    expect(res.handledBy).toBe("needs-ai");
    expect(res.liveQuery).toBeUndefined();
  });

  it("still navigates deterministically on explicit open commands like 'open store'", () => {
    const res = evaluateVoidUtterance("open store", null);
    expect(res.handledBy).toBe("tier-0-code");
    expect(res.liveQuery).toBeUndefined();
    expect(res.portalLinks[0]?.href).toBe("/app/store");
  });

  it("chains 'mark invoice #INV-042 paid' into mark_invoice_paid_lookup", () => {
    const res = evaluateVoidUtterance("Mark invoice #INV-042 paid via cash", null);
    expect(res.liveQuery?.kind).toBe("mark_invoice_paid_lookup");
    expect(res.liveQuery?.method).toBe("cash");
  });

  it("chains 'who owes me and draft a WhatsApp reminder' into overdue_reminder_chain", () => {
    const res = evaluateVoidUtterance("Who owes me money and draft a WhatsApp reminder", null);
    expect(res.liveQuery?.kind).toBe("overdue_reminder_chain");
  });

  it("stages live-filling product draft on 'Add product Brand Audit for $1,200'", () => {
    const res = evaluateVoidUtterance("Add product Brand Audit for $1,200", null);
    expect(res.nextDraft?.kind).toBe("product");
    expect(res.nextDraft?.fields.find((f) => f.key === "name")?.value).toBe("Brand Audit");
    expect(res.nextDraft?.fields.find((f) => f.key === "amount")?.value).toBe("TT$1,200");
  });

  it("stages CRM contact note on 'Note on Marcus Grant: confirmed Friday delivery'", () => {
    const res = evaluateVoidUtterance("Note on Marcus Grant: confirmed Friday delivery", null);
    expect(res.nextDraft?.kind).toBe("contact_note");
    expect(res.nextDraft?.fields.find((f) => f.key === "client")?.value).toBe("Marcus Grant");
    expect(res.nextDraft?.fields.find((f) => f.key === "note")?.value).toBe("confirmed Friday delivery");
  });

  it("handles natural business setup queries (including typos) deterministically in Tier-0", () => {
    const res = evaluateVoidUtterance("Can we setup eveeything i need for business", null);
    expect(res.handledBy).toBe("tier-0-code");
    expect(res.portalLinks[0]?.href).toBe("/app/brand-setup");
    expect(res.portalLinks.some((l) => l.href === "/app/ceo-ops")).toBe(true);
  });

  it("routes phone receipt snap, 90-day cash runway, and SaaS savings directly to /app/ceo-ops", () => {
    expect(evaluateVoidUtterance("snap a receipt", null).portalLinks[0]?.href).toBe("/app/ceo-ops?tab=capture");
    expect(evaluateVoidUtterance("check my 90-day cash runway", null).portalLinks[0]?.href).toBe("/app/ceo-ops?tab=runway");
    expect(evaluateVoidUtterance("what old saas bills can I cancel", null).portalLinks[0]?.href).toBe("/app/ceo-ops?tab=savings");
  });

  it("routes business readiness, RFM retention, and booking deposit guard to /app/launch-os", () => {
    expect(evaluateVoidUtterance("check my business readiness score", null).portalLinks[0]?.href).toBe("/app/launch-os?tab=readiness");
    expect(evaluateVoidUtterance("open rfm retention autopilot", null).portalLinks[0]?.href).toBe("/app/launch-os?tab=retention");
    expect(evaluateVoidUtterance("protect bookings against no-show", null).portalLinks[0]?.href).toBe("/app/launch-os?tab=field-ops");
  });

  it("routes legal/tax registration, inventory EOQ, and omnichannel inbox triage to /app/business-ops", () => {
    expect(evaluateVoidUtterance("check my tax reserve and legal checklist", null).portalLinks[0]?.href).toBe("/app/business-ops?tab=legal");
    expect(evaluateVoidUtterance("check low stock and reorder point", null).portalLinks[0]?.href).toBe("/app/business-ops?tab=inventory");
    expect(evaluateVoidUtterance("triage inbox for hot leads", null).portalLinks[0]?.href).toBe("/app/business-ops?tab=inbox");
  });
});

describe("void-command-engine: extracted collaborator contracts (drafts, patching, extractors, routes)", () => {
  it("supports live mid-sentence patching (amount, VAT, channel) and undo/approve/cancel on an invoice draft", () => {
    const created = evaluateVoidUtterance("invoice Aria Brooks for Website Redesign $2,000 due Friday", null);
    expect(created.nextDraft?.kind).toBe("invoice");
    expect(created.nextDraft?.fields.find((f) => f.key === "amount")?.value).toBe("TT$2,000");

    const patched = evaluateVoidUtterance("wait make it 2800 add vat and send on WhatsApp", created.nextDraft);
    expect(patched.draftMutated).toBe(true);
    expect(patched.shouldPushUndo).toBe(true);
    expect(patched.nextDraft?.fields.find((f) => f.key === "amount")?.value).toBe("TT$2,800");
    expect(patched.nextDraft?.fields.find((f) => f.key === "tax")?.value).toContain("350");
    expect(patched.nextDraft?.fields.find((f) => f.key === "channel")?.value).toBe("WhatsApp");

    const undone = evaluateVoidUtterance("undo", patched.nextDraft);
    expect(undone.shouldUndo).toBe(true);

    const approved = evaluateVoidUtterance("approve", patched.nextDraft);
    expect(approved.nextDraft?.status).toBe("approved");

    const cancelled = evaluateVoidUtterance("cancel", patched.nextDraft);
    expect(cancelled.nextDraft?.status).toBe("cancelled");
  });

  it("patches WhatsApp reminder tone and mark_paid method deterministically", () => {
    const reminderDraft = {
      id: "draft-wa-1",
      kind: "whatsapp_reminder" as const,
      title: "WhatsApp Reminder · Devon Cole",
      subtitle: "Draft",
      status: "ready" as const,
      fields: [
        { key: "client", label: "Client", value: "Devon Cole" },
        { key: "amount", label: "Amount", value: "TT$1,500" },
        { key: "invoice", label: "Invoice", value: "#INV-101" },
        { key: "message", label: "Message", value: "Original" },
      ],
      primaryActionLabel: "Approve",
    };

    const friendlier = evaluateVoidUtterance("make it friendlier", reminderDraft);
    expect(friendlier.nextDraft?.fields.find((f) => f.key === "message")?.value).toContain("friendly check-in");

    const firmer = evaluateVoidUtterance("make it firmer", reminderDraft);
    expect(firmer.nextDraft?.fields.find((f) => f.key === "message")?.value).toContain("now overdue");

    const markPaidDraft = {
      id: "draft-paid-1",
      kind: "mark_paid" as const,
      title: "Mark Paid",
      subtitle: "Draft",
      status: "ready" as const,
      fields: [{ key: "method", label: "Payment Method", value: "Cash" }],
      primaryActionLabel: "Approve",
    };
    const switched = evaluateVoidUtterance("actually switch to bank transfer", markPaidDraft);
    expect(switched.nextDraft?.fields.find((f) => f.key === "method")?.value).toBe("Bank transfer");
  });

  it("stages expense, website plug-in, and campaign drafts and builds drafts from AI action payloads", () => {
    const exp = evaluateVoidUtterance("log fuel expense $320", null);
    expect(exp.nextDraft?.kind).toBe("expense");
    expect(exp.nextDraft?.fields.find((f) => f.key === "category")?.value).toBe("Transport & Fuel");

    const site = evaluateVoidUtterance("plug in my website example.com", null);
    expect(site.nextDraft?.kind).toBe("website_plugin");
    expect(site.nextDraft?.fields.find((f) => f.key === "siteUrl")?.value).toBe("https://example.com");
    expect(site.nextDraft?.embedSnippet).toContain("embed.js");

    const camp = evaluateVoidUtterance("launch marketing campaign via WhatsApp", null);
    expect(camp.nextDraft?.kind).toBe("campaign");
    expect(camp.nextDraft?.fields.find((f) => f.key === "channel")?.value).toBe("WhatsApp");

    const aiInv = buildVoidDraftFromAiAction({
      kind: "invoice",
      fields: { client: "Nadia James", amount: "$900", item: "Logo Package" },
    });
    expect(aiInv?.kind).toBe("invoice");
    expect(aiInv?.fields.find((f) => f.key === "amount")?.value).toBe("TT$900");
  });

  it("exposes verified routes, parses TT/USD amounts, and resolves ISO due dates", () => {
    expect(VOID_VERIFIED_ROUTES.length).toBeGreaterThanOrEqual(40);
    expect(parseVoidAmount("TT$4,250.50")).toBe(4250.5);
    expect(parseVoidAmount("no numbers here")).toBeNull();
    expect(resolveVoidDueDateIso("2027-01-15")).toBe("2027-01-15");
    expect(resolveVoidDueDateIso("today")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
