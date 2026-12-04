/**
 * FU-CONTACT-EDIT-DOOR, hardening 4: a move the server refused does not stay on the board.
 *
 * The board moves a card at once and then asks the server. The api client answers a refusal as
 * { data: null, error, status, rawError } and does not throw, so a refused move has to be taken back by hand: the
 * drag, the keyboard move (Alt+Arrow) and each one's Undo. These cases hold the put-back branches: with any of them
 * removed the card is left under a status the server never accepted, and the matching case here fails.
 *
 * Real here: the board, saveContactStatus and the failure kit. Mocked: updateContact (the answers under test), the
 * toast (to read what was said and to press its Undo) and the detail panel (not under test).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Contact } from "@/lib/client";
import type { PipelineState } from "../use-contacts-pipeline";

const updateContact = vi.fn();
const toastPlain = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock("sonner", () => ({
  toast: Object.assign((...a: unknown[]) => toastPlain(...a), {
    success: (...a: unknown[]) => toastSuccess(...a),
    error: (...a: unknown[]) => toastError(...a),
    warning: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock("@/lib/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client")>()),
  updateContact: (...a: unknown[]) => updateContact(...a),
}));
vi.mock("../pipeline-detail-panel", () => ({ PipelineDetailPanel: () => null }));

import { PipelineKanban } from "../pipeline-kanban";

const BUSINESS = "biz_1";
const CARD = {
  id: "c_1", businessId: BUSINESS, firstName: "Cara", lastName: "Mohan", email: "cara@example.test",
  phone: "+18685550101", status: "LEAD", tags: [], createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
} as unknown as Contact;

const ACCEPTED = (status: string) => ({ data: { ...CARD, status }, error: null, status: 200 });
const DENIED_WORDS = "Insufficient permissions: crm requires write access (you have read)";
const DENIED = { data: null, error: DENIED_WORDS, status: 403, rawError: { message: DENIED_WORDS, statusCode: 403 } };
const DOWN = { data: null, error: "Internal server error", status: 500, rawError: { message: "Internal server error", statusCode: 500 } };

const loadContacts = vi.fn(async () => {});
const loadFlowData = vi.fn(async () => {});

/** The board over a list it can change, as the Customers screen gives it. */
function Board() {
  const [contacts, setContacts] = useState<Contact[]>([CARD]);
  const state = {
    businessId: BUSINESS, contacts, displayContacts: contacts, setContacts,
    detailPanelProps: { contact: null }, selectContact: () => {},
    loadContacts, loadFlowData, favoriteIds: new Set<string>(), handleToggleFavorite: () => {},
  } as unknown as PipelineState;
  return <PipelineKanban state={state} />;
}

/** The column (by its status) the card is shown in. */
function columnOfCard(): string | undefined {
  const card = screen.getByRole("article", { name: /^Cara Mohan/ });
  return (card.closest("[data-status]") as HTMLElement | null)?.dataset.status;
}
const column = (status: string) => document.querySelector(`[data-status="${status}"] [role="list"]`) as HTMLElement;

/** Drop the card on a column, as a drag does. */
async function dropOn(status: string) {
  const data = new Map<string, string>([["text/plain", CARD.id]]);
  const dataTransfer = { getData: (k: string) => data.get(k) ?? "", setData: (k: string, v: string) => void data.set(k, v), effectAllowed: "", dropEffect: "" };
  const drop = createEvent.drop(column(status));
  Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
  await act(async () => { fireEvent(column(status), drop); });
}
async function altArrow(key: "ArrowLeft" | "ArrowRight") {
  await act(async () => { fireEvent.keyDown(screen.getByRole("article", { name: /^Cara Mohan/ }), { key, altKey: true }); });
}
/** Press Undo on the last toast that offered it. */
async function pressUndo(spy: ReturnType<typeof vi.fn>) {
  const offered = spy.mock.calls.map((call) => call[1] as { action?: { label: string; onClick: () => Promise<void> } } | undefined).filter((o) => o?.action?.label === "Undo");
  expect(offered.length).toBeGreaterThan(0);
  await act(async () => { await offered[offered.length - 1]!.action!.onClick(); });
}
const refusalsSaid = () => toastError.mock.calls.map((call) => `${String(call[0])} ${String((call[1] as { description?: string } | undefined)?.description ?? "")}`.trim());

beforeEach(() => {
  updateContact.mockReset();
  toastPlain.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  loadContacts.mockClear();
  loadFlowData.mockClear();
});
afterEach(() => cleanup());

describe("the board: a refused move is taken back and the reason is said", () => {
  it("an accepted drag moves the card and offers Undo (the control case)", async () => {
    updateContact.mockResolvedValueOnce(ACCEPTED("PROSPECT"));
    render(<Board />);
    expect(columnOfCard()).toBe("LEAD");
    await dropOn("PROSPECT");
    expect(updateContact).toHaveBeenCalledWith({ businessId: BUSINESS, contactId: "c_1", status: "PROSPECT" });
    expect(columnOfCard()).toBe("PROSPECT");
    expect(toastPlain).toHaveBeenCalledWith("Cara Mohan moved to Prospect", expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("a drag the server refuses (403): the card is back under Lead, the reason is said, nothing claims a move", async () => {
    updateContact.mockResolvedValueOnce(DENIED);
    render(<Board />);
    await dropOn("PROSPECT");
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(columnOfCard()).toBe("LEAD");
    expect(within(column("PROSPECT")).queryByRole("article")).toBeNull();
    expect(refusalsSaid()[0]).toMatch(/edit customers/i);
    expect(refusalsSaid()[0]).toMatch(/Ask the owner for access\./);
    expect(toastPlain).not.toHaveBeenCalled();
    expect(loadFlowData).not.toHaveBeenCalled();
  });

  it("a drag that fails on the server (500): the card is back under Lead and the failure is said", async () => {
    updateContact.mockResolvedValueOnce(DOWN);
    render(<Board />);
    await dropOn("CLIENT");
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(columnOfCard()).toBe("LEAD");
    expect(toastPlain).not.toHaveBeenCalled();
  });

  it("a keyboard move the server refuses (403): the card is back under Lead and the reason is said", async () => {
    updateContact.mockResolvedValueOnce(DENIED);
    render(<Board />);
    await altArrow("ArrowRight");
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(updateContact).toHaveBeenCalledWith({ businessId: BUSINESS, contactId: "c_1", status: "PROSPECT" });
    expect(columnOfCard()).toBe("LEAD");
    expect(refusalsSaid()[0]).toMatch(/Ask the owner for access\./);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(loadFlowData).not.toHaveBeenCalled();
  });

  it("Undo of a keyboard move, refused (403): the card goes back to Prospect, where the server still holds it", async () => {
    updateContact.mockResolvedValueOnce(ACCEPTED("PROSPECT")).mockResolvedValueOnce(DENIED);
    render(<Board />);
    await altArrow("ArrowRight");
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
    expect(columnOfCard()).toBe("PROSPECT");
    await pressUndo(toastSuccess);
    expect(updateContact).toHaveBeenLastCalledWith({ businessId: BUSINESS, contactId: "c_1", status: "LEAD" });
    expect(columnOfCard()).toBe("PROSPECT");
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(refusalsSaid()[0]).toMatch(/Ask the owner for access\./);
  });

  it("Undo of a keyboard move, accepted: the card is under Lead again (the control case)", async () => {
    updateContact.mockResolvedValueOnce(ACCEPTED("PROSPECT")).mockResolvedValueOnce(ACCEPTED("LEAD"));
    render(<Board />);
    await altArrow("ArrowRight");
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
    await pressUndo(toastSuccess);
    expect(columnOfCard()).toBe("LEAD");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("Undo of a drag, refused (403): the card stays under Prospect, the reason is said, and nothing says it was undone", async () => {
    updateContact.mockResolvedValueOnce(ACCEPTED("PROSPECT")).mockResolvedValueOnce(DENIED);
    render(<Board />);
    await dropOn("PROSPECT");
    await waitFor(() => expect(toastPlain).toHaveBeenCalledTimes(1));
    await pressUndo(toastPlain);
    expect(updateContact).toHaveBeenLastCalledWith({ businessId: BUSINESS, contactId: "c_1", status: "LEAD" });
    expect(columnOfCard()).toBe("PROSPECT");
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(refusalsSaid()[0]).toMatch(/Ask the owner for access\./);
    expect(toastSuccess).not.toHaveBeenCalledWith("Status change undone");
  });
});
