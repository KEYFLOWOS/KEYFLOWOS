import { describe, expect, it } from "vitest";
import {
  resolveSafeRepoFile,
  signFounderSessionToken,
  verifyFounderPasskey,
  verifyFounderSessionToken,
} from "../founder-gate";
import { buildFounderChamberGraph, inspectRepoFile } from "../codebase-scanner";
import { buildChamberGitDiffReport } from "../git-diff-inspector";

describe("Private Founder Chamber Dual-Lock Security & 5-Layer Code Scanner", () => {
  it("signs and verifies Founder Chamber HMAC session tokens and rejects tampered tokens", () => {
    const token = signFounderSessionToken("founder");
    expect(token).toBeTruthy();
    expect(verifyFounderSessionToken(token)).toBe(true);
    expect(verifyFounderSessionToken(`${token}tampered`)).toBe(false);
    expect(verifyFounderSessionToken("fake.9999999999999.deadbeef")).toBe(false);
    expect(verifyFounderPasskey("definitely-wrong-passkey")).toBe(false);
  });

  it("blocks path traversal, .env files, .git internals, and secret files", () => {
    expect(resolveSafeRepoFile("../../etc/passwd").ok).toBe(false);
    expect(resolveSafeRepoFile(".env").ok).toBe(false);
    expect(resolveSafeRepoFile("apps/server/.env").ok).toBe(false);
    expect(resolveSafeRepoFile(".git/HEAD").ok).toBe(false);
    expect(resolveSafeRepoFile("certs/private.key").ok).toBe(false);
  });

  it("scans real KEYFLOWOS modules into a 5-layer self-accounting graph and inspects real source files", () => {
    const graph = buildFounderChamberGraph();
    expect(graph.totals.modules).toBeGreaterThanOrEqual(10);
    expect(graph.totals.files).toBeGreaterThan(40);
    expect(graph.constitution.totalClauses).toBe(529);

    const inspected = inspectRepoFile("apps/web/src/lib/key-avatar/key-avatar-wardrobe.ts", 1, 45);
    expect(inspected.ok).toBe(true);
    if (inspected.ok) {
      expect(inspected.report.exports.length).toBeGreaterThan(3);
      expect(inspected.report.snippet.content).toContain("WARDROBE");
    }
  });

  it("builds a safe read-only git diff & runtime sidecar report and ignores secret paths", async () => {
    const report = await buildChamberGitDiffReport("apps/web/src/lib/founder-chamber/founder-gate.ts");
    expect(report.branch).toBeTruthy();
    expect(report.headSha).toBeTruthy();
    expect(report.recentCommits.length).toBeGreaterThan(0);
    expect(report.sidecars.length).toBe(4);
    expect(report.selectedFile?.relPath).toBe("apps/web/src/lib/founder-chamber/founder-gate.ts");

    const blocked = await buildChamberGitDiffReport(".env");
    expect(blocked.selectedFile).toBeUndefined();
  });
});
