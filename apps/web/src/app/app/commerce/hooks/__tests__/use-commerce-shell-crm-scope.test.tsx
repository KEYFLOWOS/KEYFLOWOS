/**
 * FU-QES-QUOTES-TAB-CRM-SCOPE:
 * A member with revenue access and no CRM read scope must still be able to load
 * the Sales/Quotes shell without a 403 from /crm/.../contacts blocking the tab.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: vi.fn(async () => "biz_qcs_1"),
  getStoredBusinessId: vi.fn(() => "biz_qcs_1"),
  getAccessToken: vi.fn(() => "tok_qcs"),
  refreshAccessToken: vi.fn(async () => null),
}));

vi.mock("@/lib/image-store", () => ({
  getAllProductImages: vi.fn(async () => ({})),
}));

import { useCommerceShell } from "../use-commerce-shell";

const FIXTURE_QUOTE = {
  id: "qt_1",
  quoteNumber: "Q-001",
  status: "DRAFT",
  total: 250,
  currency: "TTD",
  contactId: "ct_quote_1",
  contact: {
    id: "ct_quote_1",
    firstName: "Asha",
    lastName: "Persad",
    email: "asha@example.test",
  },
  items: [],
};

const FIXTURE_INVOICE = {
  id: "inv_1",
  invoiceNumber: "INV-001",
  status: "SENT",
  total: 500,
  currency: "TTD",
  contactId: "ct_inv_1",
  contact: {
    id: "ct_inv_1",
    firstName: "Marcus",
    lastName: "Grant",
    email: "marcus@example.test",
  },
  items: [],
};

function stubServer(opts: {
  contactsStatus?: number;
  contactsBody?: unknown;
  quotesStatus?: number;
  quotesBody?: unknown;
} = {}) {
  const contactsStatus = opts.contactsStatus ?? 403;
  const contactsBody = opts.contactsBody ?? {
    statusCode: contactsStatus,
    message: "Insufficient permissions: crm requires read access (you have none)",
  };
  const quotesStatus = opts.quotesStatus ?? 200;
  const quotesBody = opts.quotesBody ?? { data: [FIXTURE_QUOTE], total: 1, page: 1, pageSize: 50, totalPages: 1 };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://localhost");
      if (url.pathname.endsWith("/contacts")) {
        return new Response(JSON.stringify(contactsBody), {
          status: contactsStatus,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.pathname.endsWith("/quotes")) {
        return new Response(JSON.stringify(quotesBody), {
          status: quotesStatus,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.pathname.endsWith("/invoices")) {
        return new Response(
          JSON.stringify({ data: [FIXTURE_INVOICE], total: 1, page: 1, pageSize: 50, totalPages: 1 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.pathname.endsWith("/products")) {
        return new Response(
          JSON.stringify({ data: [], total: 0, page: 1, pageSize: 50, totalPages: 0 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.pathname.startsWith("/identity/businesses/")) {
        return new Response(JSON.stringify({ id: "biz_qcs_1", currency: "TTD", metaData: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useCommerceShell — FU-QES-QUOTES-TAB-CRM-SCOPE", () => {
  it("[QCS-01] does not block the shell when contacts returns 403 and derives contact summaries from loaded quotes/invoices", async () => {
    stubServer({ contactsStatus: 403 });

    const { result } = renderHook(() => useCommerceShell());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeNull();
    expect(result.current.contactsPermissionDenied).toBe(true);
    expect(result.current.quotes).toHaveLength(1);
    expect(result.current.quotes[0]?.id).toBe("qt_1");
    expect(result.current.contacts.map((c) => c.id)).toEqual(["ct_quote_1", "ct_inv_1"]);
    expect(result.current.contacts[0]?.firstName).toBe("Asha");
  });

  it("[QCS-02] still surfaces non-403 server errors from contacts honestly", async () => {
    stubServer({
      contactsStatus: 500,
      contactsBody: { statusCode: 500, message: "Database temporarily unavailable" },
    });

    const { result } = renderHook(() => useCommerceShell());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.contactsPermissionDenied).toBe(false);
    expect(result.current.error).toBeTruthy();
  });

  it("[QCS-03] still surfaces quotes 403 when revenue itself is denied", async () => {
    stubServer({
      contactsStatus: 403,
      quotesStatus: 403,
      quotesBody: { statusCode: 403, message: "Insufficient permissions: revenue requires read access" },
    });

    const { result } = renderHook(() => useCommerceShell());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.contactsPermissionDenied).toBe(true);
    expect(result.current.error).toBeTruthy();
  });

  it("[QCS-04] does not swallow a BusinessGuard 403 on contacts as a CRM-only scope denial", async () => {
    stubServer({
      contactsStatus: 403,
      contactsBody: { statusCode: 403, message: "No access to this business" },
    });

    const { result } = renderHook(() => useCommerceShell());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.contactsPermissionDenied).toBe(false);
    expect(result.current.error).toBe("No access to this business");
  });
});
