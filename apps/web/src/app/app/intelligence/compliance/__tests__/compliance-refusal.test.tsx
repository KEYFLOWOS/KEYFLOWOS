/**
 * RND-O-CORTEX-AUDIT-ADMIN-SCOPE (section 6 web companion):
 * When GET /api/v1/cortex/audit/decisions returns ModuleScopeGuard's settings:admin
 * refusal (403), the Compliance page shows "No access, ask the owner" matching
 * Settings > Security while keeping the Evidence panel intact. Any other 403 or
 * failure keeps the generic load-failure warning instead of claiming no access.
 */
import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

const apiGetMock = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGetMock(...args),
}));

vi.mock("@/app/app/control-tower/components/use-control-tower-data", () => ({
  useControlTowerData: () => ({ businessId: "biz_comp_1" }),
}));

vi.mock("@/components/ui/module-shell", () => ({
  ModuleShell: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

import IntelligenceCompliancePage from "../page";

const EVIDENCE_OK = {
  data: {
    total: 2,
    items: [
      {
        id: "ev_1",
        evidenceType: "INVOICE_PROOF",
        description: "Signed delivery note",
        verifiedAt: "2026-12-20T10:00:00Z",
        submittedAt: "2026-12-20T09:00:00Z",
        linkedType: "INVOICE",
      },
      {
        id: "ev_2",
        evidenceType: "RECEIPT",
        description: "Pending receipt upload",
        verifiedAt: null,
        submittedAt: "2026-12-20T11:00:00Z",
        linkedType: "EXPENSE",
      },
    ],
  },
  error: null,
  status: 200,
};

const DECISIONS_OK = {
  data: {
    total: 5,
    blocked: 2,
    recent: [
      {
        id: "v_1",
        action: "crm_delete_contact",
        allowed: false,
        reason: "Requires owner approval",
        createdAt: "2026-12-20T12:00:00Z",
      },
    ],
  },
  error: null,
  status: 200,
};

beforeEach(() => {
  apiGetMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("Intelligence > Compliance: audit/decisions 403 refusal wording (RND-O section 6)", () => {
  it("COMP-01 shows 'No access, ask the owner' on a settings:admin 403 while keeping Evidence intact", async () => {
    apiGetMock.mockImplementation(async (path: string) => {
      if (path.includes("/evidence")) return EVIDENCE_OK;
      if (path.includes("/audit/decisions")) {
        return {
          data: null,
          error: "Insufficient permissions: settings requires admin access (you have none)",
          status: 403,
        };
      }
      return { data: null, error: "unexpected", status: 500 };
    });

    render(<IntelligenceCompliancePage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("No access, ask the owner");
    expect(screen.getByText("Signed delivery note")).toBeTruthy();
    expect(screen.queryByText(/Could not load the decision audit trail/i)).toBeNull();
    expect(screen.queryByText("KEY decision audit")).toBeNull();
  });

  it("COMP-02 does NOT show 'No access, ask the owner' on a non-settings 403 (e.g. transient guard error)", async () => {
    apiGetMock.mockImplementation(async (path: string) => {
      if (path.includes("/evidence")) return EVIDENCE_OK;
      if (path.includes("/audit/decisions")) {
        return {
          data: null,
          error: "Unable to verify business access",
          status: 403,
        };
      }
      return { data: null, error: "unexpected", status: 500 };
    });

    render(<IntelligenceCompliancePage />);

    expect(await screen.findByText(/Could not load the decision audit trail/i)).toBeTruthy();
    expect(screen.queryByText(/No access, ask the owner/i)).toBeNull();
  });

  it("COMP-03 shows generic failure warning (not refusal) on 500 from audit/decisions", async () => {
    apiGetMock.mockImplementation(async (path: string) => {
      if (path.includes("/evidence")) return EVIDENCE_OK;
      if (path.includes("/audit/decisions")) {
        return {
          data: null,
          error: "Internal Server Error",
          status: 500,
        };
      }
      return { data: null, error: "unexpected", status: 500 };
    });

    render(<IntelligenceCompliancePage />);

    expect(await screen.findByText(/Could not load the decision audit trail/i)).toBeTruthy();
    expect(screen.queryByText(/No access, ask the owner/i)).toBeNull();
  });

  it("COMP-04 renders both Evidence and KEY decision audit when both endpoints succeed", async () => {
    apiGetMock.mockImplementation(async (path: string) => {
      if (path.includes("/evidence")) return EVIDENCE_OK;
      if (path.includes("/audit/decisions")) return DECISIONS_OK;
      return { data: null, error: "unexpected", status: 500 };
    });

    render(<IntelligenceCompliancePage />);

    await waitFor(() => {
      expect(screen.getByText("KEY decision audit")).toBeTruthy();
    });
    expect(screen.getByText("2 / 5")).toBeTruthy();
    expect(screen.getByText("crm_delete_contact")).toBeTruthy();
    expect(screen.queryByText(/No access, ask the owner/i)).toBeNull();
    expect(screen.queryByText(/Could not load/i)).toBeNull();
  });
});
