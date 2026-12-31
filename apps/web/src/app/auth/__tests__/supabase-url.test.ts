import { describe, it, expect } from "vitest";
import { buildGoogleOAuthUrl, normalizeSupabaseUrl } from "../supabase-url";

describe("supabase-url", () => {
  it("normalizes valid HTTPS URLs, strips quotes, trailing slashes, and accidental subpaths", () => {
    expect(normalizeSupabaseUrl("https://abc123.supabase.co/")).toBe("https://abc123.supabase.co");
    expect(normalizeSupabaseUrl(' "https://abc123.supabase.co///" ')).toBe("https://abc123.supabase.co");
    expect(normalizeSupabaseUrl("https://abc123.supabase.co/rest/v1/")).toBe("https://abc123.supabase.co");
    expect(normalizeSupabaseUrl("https://abc123.supabase.co/auth/v1")).toBe("https://abc123.supabase.co");
    expect(normalizeSupabaseUrl("abc123.supabase.co")).toBe("https://abc123.supabase.co");
    expect(normalizeSupabaseUrl("http://localhost:54321/")).toBe("http://localhost:54321");
  });

  it("returns null for empty, malformed, or placeholder values instead of throwing", () => {
    expect(normalizeSupabaseUrl(undefined)).toBeNull();
    expect(normalizeSupabaseUrl("")).toBeNull();
    expect(normalizeSupabaseUrl("   ")).toBeNull();
    expect(normalizeSupabaseUrl("https://your-project.supabase.co")).toBeNull();
    expect(normalizeSupabaseUrl("your_supabase_url")).toBeNull();
    expect(normalizeSupabaseUrl("not a url")).toBeNull();
    expect(normalizeSupabaseUrl("javascript:alert(1)")).toBeNull();
  });

  it("builds a valid PKCE S256 Google OAuth authorize URL", () => {
    const base = normalizeSupabaseUrl("https://abc123.supabase.co/");
    const url = buildGoogleOAuthUrl({
      authorizeEndpoint: `${base}/auth/v1/authorize`,
      redirectTo: "https://app.keyflowos.com/auth/callback",
      codeChallenge: "test-challenge",
    });
    expect(url).toBe(
      "https://abc123.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fapp.keyflowos.com%2Fauth%2Fcallback&code_challenge=test-challenge&code_challenge_method=S256",
    );
  });
});
