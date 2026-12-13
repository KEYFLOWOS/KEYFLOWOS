/**
 * OPS-CONSOLE-READONLY (web half, D-237 / D-291):
 * Verifies /admin/ops renders the bounded read-only engineering telemetry from
 * GET /api/admin/ops/console, surfaces stale/unavailable status honestly,
 * never issues mutating requests, and exposes no approval/deploy controls.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import AdminOpsConsolePage, { type OpsConsoleSnapshot } from "../page";

const CONSOLE_FIXTURE: OpsConsoleSnapshot = {
  readOnly: true,
  generatedAt: "2026-12-13T05:00:00Z",
  canonicalControlPlane: {
    repository: "KEYFLOWOS/KEYFLOWOS",
    controlRoomIssue: 273,
  },
  v1Progress: {
    status: "ok",
    source: "docs/reconstruction/handoff/V1-STATUS.json",
    fetchedAt: "2026-12-13T05:00:00Z",
    sourceTimestamp: "2026-12-13T04:55:00Z",
    data: {
      mainSha: "302734211",
      totalPackets: 120,
      donePackets: 112,
      inProgressPackets: 4,
      todoPackets: 4,
      pctByPoints: 93,
      launchDone: 98,
      launchTotal: 102,
      readyCount: 2,
      readyLaunchCount: 2,
      stalledCount: 0,
      uncertainCount: 0,
    },
  },
  latestMain: {
    status: "ok",
    source: "github:commits/main",
    fetchedAt: "2026-12-13T05:00:00Z",
    sourceTimestamp: "2026-12-13T04:50:00Z",
    data: {
      sha: "302734211abcdef",
      shortSha: "30273421",
      subject: "feat(server): lock EG-020 boundary baseline at 0",
      author: "antigravity",
      committedAt: "2026-12-13T04:50:00Z",
      htmlUrl: "https://github.com/KEYFLOWOS/KEYFLOWOS/commit/302734211abcdef",
    },
  },
  openPrs: {
    status: "ok",
    source: "github:pulls",
    fetchedAt: "2026-12-13T05:00:00Z",
    sourceTimestamp: "2026-12-13T04:59:00Z",
    data: {
      items: [
        {
          number: 589,
          title: "feat: V1 Launch Wave 1",
          draft: false,
          headRef: "lc-d41/v1-wave1-ready-launch-packets",
          headSha: "cae6d6047e",
          updatedAt: "2026-12-13T04:58:00Z",
          htmlUrl: "https://github.com/KEYFLOWOS/KEYFLOWOS/pull/589",
          ciState: "passing",
        },
      ],
    },
  },
  controlRoom: {
    status: "stale",
    source: "github:issues/273/comments",
    fetchedAt: "2026-12-13T05:00:00Z",
    sourceTimestamp: "2026-12-10T00:00:00Z",
    data: { issueNumber: 273, items: [] },
    reason: "No comments in the last 24h",
  },
  blockers: {
    status: "unavailable",
    source: "docs/reconstruction/handoff/ORCHESTRATOR-STATE.md",
    fetchedAt: "2026-12-13T05:00:00Z",
    sourceTimestamp: null,
    data: null,
    reason: "File not present on build image",
  },
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("OPS-CONSOLE-READONLY (/admin/ops)", () => {
  it("loads GET /api/admin/ops/console read-only and displays ok, stale, and unavailable sections honestly", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(CONSOLE_FIXTURE), { status: 200 }),
    );

    render(<AdminOpsConsolePage />);

    expect(await screen.findByText(/Owner Engineering Ops Console/i)).toBeTruthy();
    expect(await screen.findByText("112 / 120")).toBeTruthy();
    expect(screen.getByText(/feat\(server\): lock EG-020 boundary baseline at 0/i)).toBeTruthy();
    expect(screen.getByText(/feat: V1 Launch Wave 1/i)).toBeTruthy();
    expect(screen.getByText(/No comments in the last 24h/i)).toBeTruthy();
    expect(screen.getByText(/File not present on build image/i)).toBeTruthy();
    expect(screen.getByText(/^Read-only$/)).toBeTruthy();

    // Only one GET request; zero mutating actions or approval controls.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/admin/ops/console");
    expect(init.method).toBe("GET");
    expect(screen.queryByRole("button", { name: /approve|merge|deploy|execute/i })).toBeNull();
  });

  it("renders an honest error alert when GET /api/admin/ops/console fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Forbidden", { status: 403 }));

    render(<AdminOpsConsolePage />);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("HTTP 403");
    });
  });
});
