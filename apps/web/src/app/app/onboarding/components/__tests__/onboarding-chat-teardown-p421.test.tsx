/**
 * P421 (FU-ONBOARDING-CHAT-TEARDOWN-RACE): the onboarding chat sets no state after it unmounts.
 *
 * key-onboarding-chat-view.tsx restored the pinned session with
 * `void selectSession(...).finally(() => setRestored(true))` and its cleanup neither guarded nor cancelled it. When
 * the read answered after unmount (under full-suite load, after jsdom teardown) React's dispatchSetState read
 * `window` and threw `ReferenceError: window is not defined` as an unhandled rejection: vitest counted it as an error
 * and exited 1 (seen in onboarding-manual-path.test.tsx during the P305d and M149 proofs).
 *
 *   OCT-01  RED-BEFORE  the session read answers after unmount, with `window` gone as after teardown: no unhandled
 *                       rejection (the late answer dispatches no state update)
 *   OCT-02  pin         the read answering while mounted still restores (the welcome card is seeded)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, cleanup, act } from "@testing-library/react";

const chat = vi.hoisted(() => {
  let release: () => void = () => {};
  const state = {
    messages: [] as unknown[],
    pageContext: undefined as unknown,
    setCurrentModule: () => {},
    setPageContext: () => {},
    setActiveSessionId: () => {},
    appendMessage: (m: unknown) => { state.messages.push(m); },
  };
  return {
    state,
    selectSession: () => new Promise<void>((resolve) => { release = resolve; }),
    release: () => release(),
  };
});

vi.mock("@/components/key/chat", () => ({
  KeyChatProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useKeyChat: () => chat.state,
  useKeyChatActions: () => ({
    sendMessage: vi.fn(async () => {}),
    stop: vi.fn(),
    confirmAction: vi.fn(),
    selectSession: chat.selectSession,
  }),
  KeyChatMessages: () => null,
  KeyChatInput: () => null,
  KeyChatVoiceBar: () => null,
}));

import { KeyOnboardingChatView } from "../key-onboarding-chat-view";

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  chat.state.messages = [];
});

describe("P421: the onboarding chat sets no state after unmount", () => {
  it("OCT-01 RED-BEFORE: a session read that answers after unmount, after teardown, raises no unhandled rejection", async () => {
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => { rejections.push(reason); };
    process.on("unhandledRejection", onRejection);
    try {
      const view = render(<KeyOnboardingChatView step="welcome" goToStep={async () => {}} />);
      view.unmount();
      // As after jsdom teardown: the late answer must not reach React's state dispatcher, which reads `window`.
      vi.stubGlobal("window", undefined);
      chat.release();
      await new Promise((r) => setTimeout(r, 20));
      vi.unstubAllGlobals();
      expect(rejections.map(String), "a state update dispatched after unmount").toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      process.off("unhandledRejection", onRejection);
    }
  });

  it("OCT-02 pin: the read answering while mounted still restores and seeds the welcome", async () => {
    render(<KeyOnboardingChatView step="welcome" goToStep={async () => {}} />);
    expect(chat.state.messages).toHaveLength(0);
    await act(async () => { chat.release(); await new Promise((r) => setTimeout(r, 10)); });
    expect(chat.state.messages).toHaveLength(1);
  });
});
