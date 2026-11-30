/**
 * P398 R3 security/privacy regression pins (D-331, D-339 — Wave M57 Security Review b0214158):
 *   1. Overlapping startPttRecording sessions and late async mr.onstop never leak
 *      Session 1's tracks or clobber Session 2's active stream/monitor.
 *   2. A stale getUserMedia() rejection from an invalidated session never tears
 *      down a newer active session or emits a stale toast/state update.
 *   3. Hands-free VoiceConversation mic sessions (pttActiveRef === false) are
 *      aborted immediately on tab hide (visibilityState === "hidden") and Escape.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

const createSilenceMonitorMock = vi.fn();
const toastErrorMock = vi.fn();
let mockTtsPlaying = false;
let mockTtsMuted = false;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/command-center",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: {
    error: (...args: unknown[]) => toastErrorMock(...args),
    info: vi.fn(),
    success: vi.fn(),
  },
}));
vi.mock("@/components/key/chat/voice-utils", () => ({
  pickRecorderMimeType: () => "audio/webm",
  createSilenceMonitor: (...args: unknown[]) => createSilenceMonitorMock(...args),
}));
vi.mock("@/components/tts", async () => {
  const actual = await vi.importActual<typeof import("@/components/tts")>("@/components/tts");
  return {
    ...actual,
    useTts: () => ({
      state: {
        playing: mockTtsPlaying,
        muted: mockTtsMuted,
        autoSpeak: true,
        speakingMessageId: null,
        availableProviders: [],
        provider: "browser",
        voice: "default",
        rate: 1,
        supported: true,
        loading: false,
      },
      engine: {
        refreshProviders: vi.fn().mockResolvedValue(undefined),
        setProvider: vi.fn(),
        setVoice: vi.fn(),
        setRate: vi.fn(),
      },
      speak: vi.fn(),
      stop: vi.fn(),
      toggleMute: vi.fn(),
      toggleAutoSpeak: vi.fn(),
      setProvider: vi.fn(),
      setVoice: vi.fn(),
      setRate: vi.fn(),
    }),
  };
});

import { Providers } from "@/components/providers";
import { TtsProvider } from "@/components/tts";
import { KeyChatProvider, useKeyChat } from "@/components/key/chat";
import { KeyAgent } from "@/components/key/key-agent";
import { VoiceConversation } from "@/components/key/chat/voice-conversation";

const BIZ = "biz_ptt_r3";
let tokenSeq = 0;

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

function answer(input: RequestInfo | URL): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, "http://localhost").pathname;
  if (path.endsWith("/identity/me")) return json(200, { id: "usr_ptt_r3", email: "owner@ptt.test", keyDisabled: false });
  if (/\/(sessions|notifications|items|list)(\/|$)/.test(path)) return json(200, []);
  return json(200, {});
}

function OpenDrawerButton() {
  const { setOpen } = useKeyChat();
  return <button type="button" data-testid="open-drawer" onClick={() => setOpen(true)}>Open</button>;
}

async function mountHarness() {
  window.localStorage.setItem("kf_business_id", BIZ);
  window.localStorage.setItem("kf_token", `tok_ptt_r3_${++tokenSeq}`);
  const rendered = render(
    <Providers>
      <TtsProvider>
        <KeyChatProvider>
          <main>
            <p data-testid="plain">Plain text</p>
            <OpenDrawerButton />
          </main>
          <KeyAgent />
        </KeyChatProvider>
      </TtsProvider>
    </Providers>,
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return rendered;
}

describe("P398 R3: KeyAgent hot-mic isolation, stale rejection guard, and hands-free abort", () => {
  const origMediaDevices = navigator.mediaDevices;
  const origMediaRecorder = (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;

  beforeEach(() => {
    vi.useFakeTimers();
    mockTtsPlaying = false;
    mockTtsMuted = false;
    VoiceConversation.stop();
    vi.spyOn(globalThis, "fetch").mockImplementation(answer as typeof fetch);
    createSilenceMonitorMock.mockReset();
    toastErrorMock.mockReset();
  });

  afterEach(() => {
    VoiceConversation.stop();
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.body.innerHTML = "";
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMediaDevices });
    if (origMediaRecorder === undefined) {
      delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    } else {
      (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder = origMediaRecorder;
    }
  });

  it("async mr1.onstop firing after Session 2 starts stops stream1 and never clobbers Session 2's stream or silence monitor", async () => {
    const track1Stop = vi.fn();
    const track2Stop = vi.fn();
    const monitor1Stop = vi.fn();
    const monitor2Stop = vi.fn();
    const stream1 = { getTracks: () => [{ stop: track1Stop }] } as unknown as MediaStream;
    const stream2 = { getTracks: () => [{ stop: track2Stop }] } as unknown as MediaStream;

    let streamCall = 0;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockImplementation(() => Promise.resolve(++streamCall === 1 ? stream1 : stream2)) },
    });

    createSilenceMonitorMock
      .mockReturnValueOnce(monitor1Stop)
      .mockReturnValueOnce(monitor2Stop);

    const recorders: FakeAsyncRecorder[] = [];
    class FakeAsyncRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor() {
        recorders.push(this);
      }
      start = () => {
        this.state = "recording";
      };
      stop = () => {
        this.state = "inactive";
        // Do NOT call onstop synchronously — simulate real browser async onstop
      };
    }
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeAsyncRecorder;

    await mountHarness();
    const plain = screen.getByTestId("plain");

    // Session 1: hold Space > 300ms -> starts mr1 on stream1
    fireEvent.keyDown(plain, { key: " " });
    await act(async () => {
      vi.advanceTimersByTime(350);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(recorders.length).toBe(1);

    // Release Space -> mr1.stop() called, but mr1.onstop has NOT fired yet
    fireEvent.keyUp(plain, { key: " " });

    // Session 2 starts immediately before mr1.onstop fires
    fireEvent.keyDown(plain, { key: " " });
    await act(async () => {
      vi.advanceTimersByTime(350);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(recorders.length).toBe(2);

    // Now mr1.onstop fires late!
    await act(async () => {
      await recorders[0].onstop?.();
    });

    expect(track1Stop).toHaveBeenCalled();
    expect(track2Stop).not.toHaveBeenCalled();
    expect(monitor2Stop).not.toHaveBeenCalled();
  });

  it("a stale getUserMedia rejection from Session 1 does not tear down active Session 2 or fire a stale toast", async () => {
    let rejectFirst!: (err: unknown) => void;
    const track2Stop = vi.fn();
    const stream2 = { getTracks: () => [{ stop: track2Stop }] } as unknown as MediaStream;

    const getUserMedia = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<MediaStream>((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockResolvedValueOnce(stream2);

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    const monitor2Stop = vi.fn();
    createSilenceMonitorMock.mockReturnValue(monitor2Stop);

    const recorderStop = vi.fn();
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = () => {
        this.state = "recording";
      };
      stop = () => {
        this.state = "inactive";
        recorderStop();
      };
    }
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder;

    await mountHarness();
    const plain = screen.getByTestId("plain");

    // Session 1 pending getUserMedia
    fireEvent.keyDown(plain, { key: " " });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    // Blur aborts Session 1
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });

    // Session 2 starts and succeeds
    fireEvent.keyDown(plain, { key: " " });
    await act(async () => {
      vi.advanceTimersByTime(350);
      await Promise.resolve();
      await Promise.resolve();
    });

    // Session 1's stale getUserMedia rejects late
    await act(async () => {
      rejectFirst(new DOMException("Denied", "NotAllowedError"));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(track2Stop).not.toHaveBeenCalled();
    expect(recorderStop).not.toHaveBeenCalled();
    expect(monitor2Stop).not.toHaveBeenCalled();
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("aborts an active hands-free VoiceConversation mic session on tab hide and on Escape", async () => {
    const track1Stop = vi.fn();
    const track2Stop = vi.fn();
    const stream1 = { getTracks: () => [{ stop: track1Stop }] } as unknown as MediaStream;
    const stream2 = { getTracks: () => [{ stop: track2Stop }] } as unknown as MediaStream;

    let call = 0;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockImplementation(() => Promise.resolve(++call === 1 ? stream1 : stream2)) },
    });
    createSilenceMonitorMock.mockReturnValue(() => {});

    const stoppedRecorders: Array<{ onstopNull: boolean }> = [];
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = () => {
        this.state = "recording";
      };
      stop = () => {
        this.state = "inactive";
        stoppedRecorders.push({ onstopNull: this.onstop === null });
      };
    }
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder;

    mockTtsPlaying = true;
    const { rerender } = await mountHarness();
    // Open drawer so VoiceConversation stays active
    fireEvent.click(screen.getByTestId("open-drawer"));
    VoiceConversation.start();

    // Transition TTS playing: true -> false to trigger hands-free mic auto-open
    mockTtsPlaying = false;
    rerender(
      <Providers>
        <TtsProvider>
          <KeyChatProvider>
            <main>
              <p data-testid="plain">Plain text</p>
              <OpenDrawerButton />
            </main>
            <KeyAgent />
          </KeyChatProvider>
        </TtsProvider>
      </Providers>,
    );
    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });

    // Hide the tab while hands-free mic is hot (pttActiveRef is false!)
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    hidden.mockRestore();

    expect(track1Stop).toHaveBeenCalledTimes(1);
    expect(stoppedRecorders[0]?.onstopNull).toBe(true);
    expect(VoiceConversation.isActive()).toBe(false);

    // Start a second hands-free turn and press Escape
    mockTtsPlaying = true;
    rerender(
      <Providers>
        <TtsProvider>
          <KeyChatProvider>
            <main>
              <p data-testid="plain">Plain text</p>
              <OpenDrawerButton />
            </main>
            <KeyAgent />
          </KeyChatProvider>
        </TtsProvider>
      </Providers>,
    );
    VoiceConversation.start();
    mockTtsPlaying = false;
    rerender(
      <Providers>
        <TtsProvider>
          <KeyChatProvider>
            <main>
              <p data-testid="plain">Plain text</p>
              <OpenDrawerButton />
            </main>
            <KeyAgent />
          </KeyChatProvider>
        </TtsProvider>
      </Providers>,
    );
    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });

    fireEvent.keyDown(window, { key: "Escape" });

    expect(track2Stop).toHaveBeenCalledTimes(1);
    expect(stoppedRecorders[1]?.onstopNull).toBe(true);
    expect(VoiceConversation.isActive()).toBe(false);
  });
});
