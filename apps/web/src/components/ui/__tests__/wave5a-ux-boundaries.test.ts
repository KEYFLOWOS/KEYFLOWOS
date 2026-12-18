import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const WEB_SRC = path.resolve(__dirname, "../../..");

describe("Wave 5A UX boundaries, mobile responsiveness & stub purge", () => {
  it("provides root error.tsx, global-error.tsx, and error/loading boundaries for primary hubs", () => {
    expect(fs.existsSync(path.join(WEB_SRC, "app/error.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(WEB_SRC, "app/global-error.tsx"))).toBe(true);

    const hubs = [
      "command-center",
      "money",
      "genome",
      "key",
      "key-connect",
      "work",
      "schedule",
      "communicate",
      "inventory",
      "payroll",
    ];
    for (const hub of hubs) {
      expect(fs.existsSync(path.join(WEB_SRC, "app/app", hub, "error.tsx")), `missing ${hub}/error.tsx`).toBe(true);
      expect(fs.existsSync(path.join(WEB_SRC, "app/app", hub, "loading.tsx")), `missing ${hub}/loading.tsx`).toBe(true);
    }
  });

  it("removes fixed 560px modal overflow, raw alert() in dna-section-drawer, and dead Coming Soon AIStudio stub", () => {
    const studio = fs.readFileSync(path.join(WEB_SRC, "components/key/KeyFlowStudio.tsx"), "utf8");
    expect(studio).not.toContain(" w-[560px] ");
    expect(studio).toContain("max-w-[560px]");

    const drawer = fs.readFileSync(
      path.join(WEB_SRC, "app/app/profile/components/business-genome/dna-section-drawer.tsx"),
      "utf8",
    );
    expect(drawer).not.toMatch(/\balert\(/);
    expect(drawer).toContain("toast.error(");

    const aiStudio = fs.readFileSync(
      path.join(WEB_SRC, "app/app/marketing/components/social/ai-studio.tsx"),
      "utf8",
    );
    expect(aiStudio.toLowerCase()).not.toContain("coming soon");
    expect(aiStudio).toContain("/app/key/chat?prompt=");
  });

  it("wraps all audited interactive HTML tables in an overflow-x-auto scroll container", () => {
    const auditedFiles = [
      "components/finance/inline-line-item-builder.tsx",
      "app/admin/businesses/page.tsx",
      "app/admin/users/page.tsx",
      "app/app/approvals/page.tsx",
      "app/app/call-tasks/page.tsx",
      "app/app/crm/accounts/page.tsx",
      "app/app/crm/sequences/[id]/analytics/page.tsx",
      "app/app/performance/page.tsx",
      "app/app/key-connect/components/forms/forms-manage-drawer.tsx",
      "app/app/payroll/page.tsx",
      "app/app/content-ops/page.tsx",
    ];
    for (const rel of auditedFiles) {
      const lines = fs.readFileSync(path.join(WEB_SRC, rel), "utf8").split("\n");
      lines.forEach((line, idx) => {
        if (/<table\b/.test(line)) {
          const ctx = lines.slice(Math.max(0, idx - 4), idx + 1).join(" ");
          expect(ctx, `${rel}:${idx + 1} missing overflow-x-auto`).toMatch(/overflow-x-auto|overflow-auto/);
        }
      });
    }
  });
});
