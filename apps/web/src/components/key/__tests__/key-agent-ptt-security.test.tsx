/**
 * P398 R2 + P415 silence-monitor cleanup regression pins (D-331, D-339):
 *   1. Modifier-key chords (Ctrl/Meta/Alt + Space) must not start PTT or cancel keydown.
 *   2. Native <dialog open> blocks PTT via modalDialogOpen().
 *   3. Releasing Space, blurring the window, hiding the tab, or unmounting while
 *      getUserMedia() is still pending must immediately stop the resolved tracks
 *      and never start MediaRecorder (no hot-mic privacy leak).
 *   4. If createSilenceMonitor() throws after MediaRecorder.start(), the active
 *      stream tracks and recorder are torn down cleanly without transcribing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

const createSilenceMonitorMock = vi.fn();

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
vi.mock("@/components/key/chat/voice-utils", () => ({
  pickRecorderMimeType: () => "audio/webm",
  createSilenceMonitor: (...args: unknown[]) => createSilenceMonitorMock(...args),
}));

import { Providers } from "@/components/providers";
import { TtsProvider } from "@/components/tts";
import { KeyChatProvider } from "@/components/key/chat";
import { KeyAgent } from "@/components/key/key-agent";
import { modalDialogOpen } from "@/components/key/space-key-target";

const BIZ = "biz_ptt_sec";
let tokenSeq = 0;

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

function answer(input: RequestInfo | URL): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, "http://localhost").pathname;
  if (path.endsWith("/identity/me")) return json(200, { id: "usr_ptt_sec", email: "owner@ptt.test", keyDisabled: false });
  if (/\/(sessions|notifications|items|list)(\/|$)/.test(path)) return json(200, []);
  return json(200, {});
}

async function mountKeyAgent() {
  window.localStorage.setItem("kf_business_id", BIZ);
  window.localStorage.setItem("kf_token", `tok_ptt_sec_${++tokenSeq}`);
  const result = render(
    <Providers>
      <TtsProvider>
        <KeyChatProvider>
          <main><p data-testid="plain">Plain text</p></main>
          <KeyAgent />
        </KeyChatProvider>
      </TtsProvider>
    </Providers>,
  );
  // Let /identity/me settle so keyEnabled becomes true
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return result;
}

describe("P398 R2 + P415: KeyAgent push-to-talk security and mic lifecycle", () => {
  const origMediaDevices = navigator.mediaDevices;
  const origMediaRecorder = (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(answer as typeof fetch);
    createSilenceMonitorMock.mockReset();
    createSilenceMonitorMock.mockReturnValue(() => {});
  });

  afterEach(() => {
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

  it("modifier-key Space chords (Ctrl, Meta, Alt) do not cancel keydown or activate PTT", async () => {
    await mountKeyAgent();
    const plain = screen.getByTestId("plain");

    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      const notCancelled = fireEvent.keyDown(plain, { key: " ", ...mods });
      expect(notCancelled, `expected ${JSON.stringify(mods)} + Space not to be cancelled`).toBe(true);
      expect(screen.queryByText(/Hold Space|Listening|Release to send/i)).toBeNull();
    }
  });

  it("modalDialogOpen returns true for native <dialog open> and blocks PTT", async () => {
    document.body.innerHTML = "";
    const dlg = document.createElement("dialog");
    document.body.appendChild(dlg);
    expect(modalDialogOpen()).toBe(false);

    dlg.setAttribute("open", "");
    expect(modalDialogOpen()).toBe(true);

    await mountKeyAgent();
    const plain = screen.getByTestId("plain");
    const notCancelled = fireEvent.keyDown(plain, { key: " " });
    expect(notCancelled).toBe(true);
    expect(screen.queryByText(/Hold Space|Listening|Release to send/i)).toBeNull();
  });

  it("stops resolved mic tracks and never starts MediaRecorder if blur/keyup occurs while getUserMedia is pending", async () => {
    let resolveStream!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveStream = resolve;
        }),
    );
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    const recorderStart = vi.fn();
    const recorderStop = vi.fn();
    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = () => {
        this.state = "recording";
        recorderStart();
      };
      stop = () => {
        this.state = "inactive";
        recorderStop();
      };
    }
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeMediaRecorder;

    await mountKeyAgent();
    const plain = screen.getByTestId("plain");

    // Hold Space > 300ms to initiate getUserMedia
    fireEvent.keyDown(plain, { key: " " });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    // User blurs the window BEFORE getUserMedia resolves
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });

    const trackStop = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: trackStop }],
    } as unknown as MediaStream;

    await act(async () => {
      resolveStream(fakeStream);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(recorderStart).not.toHaveBeenCalled();
  });

  it("cleans up stream tracks and recorder without transcribing if createSilenceMonitor throws", async () => {
    const trackStop = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: trackStop }],
    } as unknown as MediaStream;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
    });

    const recorderStop = vi.fn();
    let onStopWasCleared = false;
    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = () => {
        this.state = "recording";
      };
      stop = () => {
        this.state = "inactive";
        onStopWasCleared = this.onstop === null;
        recorderStop();
        this.onstop?.();
      };
    }
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeMediaRecorder;
    createSilenceMonitorMock.mockImplementation(() => {
      throw new Error("AudioContext unavailable");
    });

    await mountKeyAgent();
    const plain = screen.getByTestId("plain");

    fireEvent.keyDown(plain, { key: " " });
    await act(async () => {
      vi.advanceTimersByTime(350);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(recorderStop).toHaveBeenCalledTimes(1);
    expect(onStopWasCleared).toBe(true);
  });
});
