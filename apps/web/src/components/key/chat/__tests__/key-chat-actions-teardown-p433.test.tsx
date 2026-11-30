/**
 * P433 (FU-KEY-CHAT-STORE-TEARDOWN-RACE; found in the M155 wave correctness review): KEY chat's session reads set
 * nothing once the component that asked for them has unmounted.
 *
 * useKeyChatActions().selectSession and loadSessions read the sessions and then set the chat store's state with no
 * check: a read that answered after unmount (in a test, after jsdom teardown) dispatched state and threw
 * "window is not defined" as an unhandled rejection (key-chat-store.tsx:160 via use-key-chat-actions.ts:203, seen
 * after onboarding-manual-path.test.tsx). The P421 class, second site.
 *
 *   KCA-01  RED-BEFORE  selectSession's read answers after unmount, with window gone: no unhandled rejection
 *   KCA-02  RED-BEFORE  loadSessions' read answers after unmount, with window gone: no unhandled rejection
 *   KCA-03  pin         mounted, selectSession still restores the session's messages
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useEffect } from "react";
import { render, cleanup, act } from "@testing-library/react";

const api = vi.hoisted(() => {
  let release: (v: unknown) => void = () => {};
  return {
    fetchFlowSessions: vi.fn(() => new Promise((resolve) => { release = resolve; })),
    release: (v: unknown) => release(v),
  };
});
vi.mock("@/lib/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client")>()),
  fetchFlowSessions: api.fetchFlowSessions,
}));

import { KeyChatProvider, useKeyChat } from "../key-chat-store";
import { useKeyChatActions } from "../use-key-chat-actions";
import { setStoredBusinessId } from "@/lib/workspace";

type Handle = { actions: ReturnType<typeof useKeyChatActions>; chat: ReturnType<typeof useKeyChat> };
const probeRef: { current: Handle | null } = { current: null };

function Probe() {
  const actions = useKeyChatActions();
  const chat = useKeyChat();
  useEffect(() => {
    probeRef.current = { actions, chat };
  });
  return <div>{chat.messages.map((m) => m.content).join("|")}</div>;
}

const SESSION = [{ id: "s1", messages: [{ id: "m1", role: "user", content: "hello" }], updatedAt: "2026-11-30T00:00:00.000Z", createdAt: "2026-11-30T00:00:00.000Z" }];

beforeEach(() => {
  window.localStorage.clear();
  setStoredBusinessId("biz_kca");
  api.fetchFlowSessions.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

async function lateAnswerAfterUnmount(start: (h: Handle) => Promise<unknown>) {
  const rejections: unknown[] = [];
  const onRejection = (reason: unknown) => { rejections.push(reason); };
  process.on("unhandledRejection", onRejection);
  try {
    const view = render(<KeyChatProvider><Probe /></KeyChatProvider>);
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = start(probeRef.current!); });
    view.unmount();
    vi.stubGlobal("window", undefined);
    api.release({ data: SESSION, error: null });
    await pending.catch((e: unknown) => rejections.push(e));
    await new Promise((r) => setTimeout(r, 20));
    vi.unstubAllGlobals();
    return rejections.map(String);
  } finally {
    vi.unstubAllGlobals();
    process.off("unhandledRejection", onRejection);
  }
}

describe("P433: KEY chat's session reads set nothing after unmount", () => {
  it("KCA-01 RED-BEFORE: selectSession answering after unmount dispatches no state", async () => {
    expect(await lateAnswerAfterUnmount((h) => h.actions.selectSession("s1")), "a state update after unmount").toEqual([]);
  });

  it("KCA-02 RED-BEFORE: loadSessions answering after unmount dispatches no state", async () => {
    expect(await lateAnswerAfterUnmount((h) => h.actions.loadSessions()), "a state update after unmount").toEqual([]);
  });

  it("KCA-03 pin: mounted, selectSession restores the session's messages", async () => {
    const view = render(<KeyChatProvider><Probe /></KeyChatProvider>);
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = probeRef.current!.actions.selectSession("s1"); });
    await act(async () => { api.release({ data: SESSION, error: null }); await pending; });
    expect(view.container.textContent).toBe("hello");
  });
});
