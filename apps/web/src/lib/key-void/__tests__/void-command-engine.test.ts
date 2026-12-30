import { describe, it, expect } from "vitest";
import { evaluateVoidUtterance } from "../void-command-engine";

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
