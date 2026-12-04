/**
 * KEY-JOURNEY-K (JOURNEYS-GREEN slice; RND-N-JOURNEYS-RED-18 section 6 item 9, RND-D 3.10; D-402 (8), OQ-N-05).
 *
 * Journey K3 clicks Deep think in the KEY drawer and expects the typed text to leave the browser. Deep think is its
 * own route by design: one GET to the reasoning stream (`/api/v1/cortex/conscious/stream`) with the text in the
 * query, not a POST to the chat routes. These cases pin what reaches the network, so the journey's detector can
 * accept that request only when it carries the typed text.
 *
 * Only `fetch` is stubbed (it answers as a KEY-on, AI-disabled server does: the chat routes refuse, the reasoning
 * stream answers); the store, the actions, the cognition and stream hooks and the composer are the real ones.
 *
 *   KJK-01  Deep think sends exactly one reasoning-stream request, a GET carrying the typed text, and no chat POST
 *   KJK-02  in the journey's order (Send, then Deep think, then Enter) Deep think still sends exactly one
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

vi.mock("../use-key-chat-tts", () => ({ useKeyChatTts: () => undefined }));
vi.mock("../use-voice-input", () => ({ useVoiceInput: () => ({ isRecording: false, isProcessing: false, toggle: vi.fn() }) }));
vi.mock("@/hooks/use-upload", () => ({ useUpload: () => ({ uploadFile: vi.fn(), isUploading: false }) }));
vi.mock("@/lib/workspace", async (orig) => ({ ...(await orig<object>()), getStoredBusinessId: () => "biz_kjk" }));

import { KeyChatProvider, useKeyChat } from "../key-chat-store";
import { useKeyChatActions } from "../use-key-chat-actions";
import { KeyChatInput } from "../key-chat-input";

type Sent = { method: string; path: string; query: URLSearchParams; body: string };

const STREAM_PATH = /\/cortex\/conscious\/stream$/;
const CHAT_POST_PATH = /\/ai\/businesses\/[^/]+\/(flow\/)?chat(\/stream)?$/;

let sent: Sent[] = [];

function serve() {
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
      const method = (init?.method ?? "GET").toUpperCase();
      const body = typeof init?.body === "string" ? init.body : "";
      sent.push({ method, path: url.pathname, query: url.searchParams, body });
      if (method === "GET" && STREAM_PATH.test(url.pathname)) {
        const frame = `data: ${JSON.stringify({ type: "answer", data: { text: "Thought it through.", reasoningMode: "deliberate", confidence: 0.8, permitted: true, actions: [] } })}\n\n`;
        return new Response(frame, { status: 200, headers: { "Content-Type": "text/event-stream" } });
      }
      // KEY on, AI disabled: the chat routes refuse; every other read is not under test.
      return new Response(JSON.stringify({ message: "AI is disabled" }), { status: 503, headers: { "Content-Type": "application/json" } });
    }),
  );
}

/** The composer as the KEY drawer mounts it: KeyChatInput wired to the real actions, with the chat status shown. */
function Composer() {
  const { sendMessage, deepThink, stop } = useKeyChatActions();
  const { status } = useKeyChat();
  return (
    <>
      <span data-testid="status">{status}</span>
      <KeyChatInput onSend={sendMessage} onStop={stop} onDeepThink={deepThink} />
    </>
  );
}

const streamRequests = () => sent.filter((r) => STREAM_PATH.test(r.path));
const chatPostsCarrying = (text: string) => sent.filter((r) => r.method === "POST" && CHAT_POST_PATH.test(r.path) && r.body.includes(text));

async function settled() {
  await waitFor(() => expect(["idle", "error"]).toContain(screen.getByTestId("status").textContent));
  // Let any late request leave before counting.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
}

beforeEach(() => {
  window.localStorage.setItem("kf_token", "tok_kjk");
  window.localStorage.setItem("kf_business_id", "biz_kjk");
  serve();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("KEY-JOURNEY-K K3: Deep think sends the typed text to the reasoning stream", () => {
  it("KJK-01: Deep think sends exactly one reasoning-stream GET carrying the typed text, and no chat POST", async () => {
    render(<KeyChatProvider><Composer /></KeyChatProvider>);
    const text = "who owes me (Deep think kjk-01)";
    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Deep think" }));
    });
    await settled();

    const streams = streamRequests();
    expect(streams).toHaveLength(1);
    expect(streams[0].method).toBe("GET");
    expect(streams[0].query.get("text")).toBe(text);
    expect(streams[0].query.get("businessId")).toBe("biz_kjk");
    expect(chatPostsCarrying(text)).toEqual([]);
  });

  it("KJK-02: in the journey's order (Send, Deep think, Enter) Deep think still sends exactly one, with its own text", async () => {
    render(<KeyChatProvider><Composer /></KeyChatProvider>);
    const box = screen.getByRole("textbox");

    const viaSend = "who owes me (Send kjk-02)";
    fireEvent.change(box, { target: { value: viaSend } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    await settled();
    expect(chatPostsCarrying(viaSend).length).toBeGreaterThan(0);
    expect(streamRequests()).toHaveLength(0);

    const viaDeepThink = "who owes me (Deep think kjk-02)";
    fireEvent.change(box, { target: { value: viaDeepThink } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Deep think" }));
    });
    await settled();
    expect(streamRequests().map((r) => r.query.get("text"))).toEqual([viaDeepThink]);

    const viaEnter = "who owes me (Enter kjk-02)";
    fireEvent.change(box, { target: { value: viaEnter } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await settled();
    expect(chatPostsCarrying(viaEnter).length).toBeGreaterThan(0);
    // Enter is chat, not reasoning: still the one stream request.
    expect(streamRequests()).toHaveLength(1);
  });
});
