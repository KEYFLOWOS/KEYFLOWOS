import { describe, it, expect } from "vitest";
import {
  appendActionRecord,
  createFreshThread,
  deriveThreadTitle,
  journalStorageKey,
  upsertThreadTurns,
  type KeyJournalState,
  type PersistedTurn,
} from "../key-interaction-journal";

const WELCOME: PersistedTurn = {
  id: "w1",
  role: "key",
  text: "I'm KEY.",
  timestamp: 1000,
};

describe("key-interaction-journal", () => {
  it("namespaces localStorage cleanly per businessId", () => {
    expect(journalStorageKey("biz_123")).toBe("kf_key_journal_v2:biz_123");
    expect(journalStorageKey(null)).toBe("kf_key_journal_v2:preview");
  });

  it("derives readable thread titles from the first user message", () => {
    expect(deriveThreadTitle([WELCOME])).toBe("New conversation");
    expect(
      deriveThreadTitle([
        WELCOME,
        { id: "u1", role: "user", text: "How many contacts do I have?", timestamp: 2000 },
      ]),
    ).toBe("How many contacts do I have?");
  });

  it("upserts active thread turns and archives older threads without losing data", () => {
    const t1 = createFreshThread(WELCOME);
    let state: KeyJournalState = { activeThreadId: t1.id, threads: [t1], actions: [] };

    state = upsertThreadTurns(state, t1.id, [
      WELCOME,
      { id: "u1", role: "user", text: "Invoice Marcus $3,400", timestamp: 2000 },
    ]);
    expect(state.threads).toHaveLength(1);
    expect(state.threads[0].title).toBe("Invoice Marcus $3,400");

    // Starting a second thread keeps the first archived cleanly
    const t2 = createFreshThread(WELCOME);
    state = upsertThreadTurns(state, t2.id, [
      WELCOME,
      { id: "u2", role: "user", text: "How many contacts?", timestamp: 3000 },
    ]);
    expect(state.threads).toHaveLength(2);
    expect(state.activeThreadId).toBe(t2.id);
    expect(state.threads[1].id).toBe(t1.id);
  });

  it("records executed Postgres actions deduplicated by id", () => {
    const t1 = createFreshThread(WELCOME);
    let state: KeyJournalState = { activeThreadId: t1.id, threads: [t1], actions: [] };
    state = appendActionRecord(state, {
      id: "act-1",
      at: 2000,
      kind: "invoice",
      title: "Invoice #INV-001",
      summary: "Created TT$3,400 invoice for Marcus Grant",
      recordId: "inv_1",
      href: "/app/commerce/invoices/inv_1",
    });
    state = appendActionRecord(state, {
      id: "act-1",
      at: 2000,
      kind: "invoice",
      title: "Duplicate ignored",
      summary: "Ignored",
    });
    expect(state.actions).toHaveLength(1);
    expect(state.actions[0].recordId).toBe("inv_1");
  });
});
