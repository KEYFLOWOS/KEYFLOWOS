/**
 * FU-CORTEX-EXECUTE-STRUCTURED-DTO (web half, D-261 / D-263):
 * Proves KeySuggestionCards sends a valid ExecuteCommandDto body (strictly one
 * of structured `module` + `action` OR natural-language `command`) and surfaces
 * server refusals (403/400) honestly instead of marking the suggestion executed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import {
  KeySuggestionCards,
  buildCortexExecuteBody,
  type KeySuggestion,
} from "../KeySuggestionCards";

const STRUCTURED_SUGGESTION: KeySuggestion = {
  id: "sug-structured",
  title: "Send reminder for overdue invoice #1042",
  description: "Invoice #1042 is 7 days overdue.",
  category: "revenue",
  estimatedImpact: 90,
  confidence: 95,
  module: "commerce",
  action: "send_invoice_reminder",
  parameters: { invoiceId: "inv_1042" },
};

const NL_SUGGESTION: KeySuggestion = {
  id: "sug-nl",
  title: "Follow up on 3 cold leads",
  description: "3 leads have not been contacted in 7 days.",
  category: "growth",
  estimatedImpact: 75,
  confidence: 82,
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

describe("FU-CORTEX-EXECUTE-STRUCTURED-DTO (KeySuggestionCards)", () => {
  it("builds strictly structured mode when module and action are present", () => {
    const body = buildCortexExecuteBody("biz_1", STRUCTURED_SUGGESTION);
    expect(body).toEqual({
      businessId: "biz_1",
      module: "commerce",
      action: "send_invoice_reminder",
      parameters: { invoiceId: "inv_1042" },
    });
    expect("command" in body).toBe(false);
  });

  it("builds strictly natural-language mode when module+action are absent", () => {
    const body = buildCortexExecuteBody("biz_1", NL_SUGGESTION);
    expect(body).toEqual({
      businessId: "biz_1",
      command: "Follow up on 3 cold leads",
    });
    expect("module" in body).toBe(false);
    expect("action" in body).toBe(false);
  });

  it("executes a structured suggestion with ExecuteCommandDto shape and marks it done on 200", async () => {
    const onExecute = vi.fn();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ suggestions: [STRUCTURED_SUGGESTION] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      );

    render(<KeySuggestionCards businessId="biz_1" onExecute={onExecute} />);
    await screen.findByText(STRUCTURED_SUGGESTION.title);

    fireEvent.click(screen.getByRole("button", { name: /do it/i }));

    await waitFor(() => expect(onExecute).toHaveBeenCalledWith(STRUCTURED_SUGGESTION));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [execUrl, execInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(execUrl).toContain("/api/v1/cortex/execute");
    expect(JSON.parse(String(execInit.body))).toEqual({
      businessId: "biz_1",
      module: "commerce",
      action: "send_invoice_reminder",
      parameters: { invoiceId: "inv_1042" },
    });
  });

  it("surfaces a 403 refusal honestly and does NOT mark the card executed", async () => {
    const onExecute = vi.fn();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ suggestions: [STRUCTURED_SUGGESTION] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Forbidden: member lacks commerce write scope" }), { status: 403 }),
      );

    render(<KeySuggestionCards businessId="biz_1" onExecute={onExecute} />);
    await screen.findByText(STRUCTURED_SUGGESTION.title);

    fireEvent.click(screen.getByRole("button", { name: /do it/i }));

    expect(await screen.findByText(/Forbidden: member lacks commerce write scope/i)).toBeTruthy();
    expect(onExecute).not.toHaveBeenCalled();
    expect(screen.getByText(STRUCTURED_SUGGESTION.title)).toBeTruthy();
  });

  it("surfaces fetch failure without injecting fabricated mock suggestions", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Service unavailable", { status: 503 }));

    render(<KeySuggestionCards businessId="biz_1" />);

    expect(await screen.findByText(/HTTP 503/i)).toBeTruthy();
    expect(screen.queryByText(/Follow up on 5 cold leads/i)).toBeNull();
  });
});
