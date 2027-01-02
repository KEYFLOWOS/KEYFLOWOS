import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resolveInternalApiBase,
  verifyAuthenticatedApiRequest,
} from "../verify-api-request";

describe("verify-api-request internal API base resolution", () => {
  const originalApiInternal = process.env.KEYFLOW_API_INTERNAL_URL;
  const originalInternalApi = process.env.KEYFLOW_INTERNAL_API_URL;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalApiInternal === undefined) delete process.env.KEYFLOW_API_INTERNAL_URL;
    else process.env.KEYFLOW_API_INTERNAL_URL = originalApiInternal;
    if (originalInternalApi === undefined) delete process.env.KEYFLOW_INTERNAL_API_URL;
    else process.env.KEYFLOW_INTERNAL_API_URL = originalInternalApi;
  });

  it("prefers canonical KEYFLOW_API_INTERNAL_URL (docker-compose.production.yml) over legacy fallback", () => {
    process.env.KEYFLOW_API_INTERNAL_URL = "http://api:3001/";
    process.env.KEYFLOW_INTERNAL_API_URL = "http://legacy:3001";
    expect(resolveInternalApiBase()).toBe("http://api:3001");
  });

  it("falls back to KEYFLOW_INTERNAL_API_URL then 127.0.0.1:3001", () => {
    delete process.env.KEYFLOW_API_INTERNAL_URL;
    process.env.KEYFLOW_INTERNAL_API_URL = "http://internal:3001/";
    expect(resolveInternalApiBase()).toBe("http://internal:3001");

    delete process.env.KEYFLOW_INTERNAL_API_URL;
    expect(resolveInternalApiBase()).toBe("http://127.0.0.1:3001");
  });

  it("verifies bearer tokens against KEYFLOW_API_INTERNAL_URL/identity/me", async () => {
    process.env.KEYFLOW_API_INTERNAL_URL = "http://api:3001";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ id: "user-123", email: "owner@example.com", role: "SUPER_ADMIN" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const req = new Request("https://keyflowos.com/api/key/void-local", {
      method: "POST",
      headers: { Authorization: "Bearer test-jwt-token" },
    });

    const result = await verifyAuthenticatedApiRequest(req);
    expect(result).toEqual({
      authenticated: true,
      user: { id: "user-123", email: "owner@example.com", role: "SUPER_ADMIN" },
      bearerHeader: "Bearer test-jwt-token",
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://api:3001/identity/me",
      expect.objectContaining({
        headers: { Authorization: "Bearer test-jwt-token" },
      }),
    );
  });
});
