/**
 * OPS-CONSOLE-READONLY (web half, D-237 / D-291):
 * Verifies /admin/ops renders the bounded read-only engineering telemetry from
 * GET /api/admin/ops/console, surfaces stale/unavailable status honestly,
 * never issues mutating requests, and exposes no approval/deploy controls.
 */
import * as fs from "node:fs";
import * as path from "node:path";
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
  it("loads GET /api/admin/ops/console read-only and displays ok, stale, and unavailable sections with timestamps honestly", async () => {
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

    // Every section with a sourceTimestamp surfaces its timestamp beside its freshness badge.
    expect(screen.getByText(/Updated: 2026-12-13T04:55:00Z/)).toBeTruthy();
    expect(screen.getByText(/Updated: 2026-12-13T04:50:00Z/)).toBeTruthy();
    expect(screen.getByText(/Updated: 2026-12-13T04:59:00Z/)).toBeTruthy();
    expect(screen.getByText(/Updated: 2026-12-10T00:00:00Z/)).toBeTruthy();
    expect(screen.getAllByText(/^OK$/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/^Stale$/)).toBeTruthy();
    expect(screen.getByText(/^Unavailable$/)).toBeTruthy();

    // Only one GET request; zero mutating actions or approval controls.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/admin/ops/console");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("include");
    expect(screen.queryByRole("button", { name: /approve|merge|deploy|execute/i })).toBeNull();
  });

  it("renders an honest error alert when GET /api/admin/ops/console fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Forbidden", { status: 403 }));

    render(<AdminOpsConsolePage />);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("HTTP 403");
    });
  });

  it("exposes no server credentials, env tokens, or mutating HTTP methods in the /admin/ops client bundle", () => {
    const opsDir = path.resolve(__dirname, "..");
    const adminDir = path.resolve(__dirname, "../..");
    const bundleFiles = [
      path.join(opsDir, "page.tsx"),
      path.join(opsDir, "loading.tsx"),
      path.join(opsDir, "error.tsx"),
      path.join(adminDir, "layout.tsx"),
    ];

    const forbiddenPatterns: Array<[string, RegExp]> = [
      ["GitHub or server env credential reference", /\b(?:GITHUB_TOKEN|GH_TOKEN|KEY_HUB_[A-Z0-9_]+|SUPABASE_SERVICE_ROLE|OPENAI_API_KEY|ANTHROPIC_API_KEY|DATABASE_URL)\b/],
      ["NEXT_PUBLIC secret/token env read", /NEXT_PUBLIC_[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PRIVATE_KEY|API_KEY)/],
      ["hardcoded GitHub PAT", /\b(?:gh[pousr]|github_pat)_[A-Za-z0-9_]{10,}/],
      ["hardcoded Bearer literal", /Authorization["']?\s*:\s*["']Bearer\s+[A-Za-z0-9._-]{10,}/i],
      ["direct GitHub API fetch from browser", /https?:\/\/api\.github\.com/i],
    ];

    for (const filePath of bundleFiles) {
      const source = fs.readFileSync(filePath, "utf8");
      for (const [label, pattern] of forbiddenPatterns) {
        expect(source, `${path.basename(filePath)} must not contain ${label}`).not.toMatch(pattern);
      }
    }

    const pageSource = fs.readFileSync(path.join(opsDir, "page.tsx"), "utf8");
    expect(pageSource).not.toMatch(/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
    expect(pageSource).toContain('credentials: "include"');
    expect(pageSource).toContain("getAuthHeaders()");
  });
});
