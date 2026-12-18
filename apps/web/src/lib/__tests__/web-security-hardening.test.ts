import { describe, expect, it } from "vitest";
import { escapeHtmlText, safeExternalHref, safeRedirectUrl } from "../safe-url";
import { buildPrintHtml } from "../../app/app/commerce/components/invoice-templates/print-document";
import { POST as actionsPost } from "../../app/api/actions/route";
import { POST as suggestPost } from "../../app/api/ai/suggest/route";
import { GET as driveCallbackGet } from "../../app/api/drive/callback/route";
import { NextRequest } from "next/server";

describe("Wave 1B Frontend Security Hardening (URLs, Redirects, Print XSS, Legacy APIs)", () => {
  it("blocks javascript:, data:, vbscript:, and control-char hrefs while allowing http/https/mailto/tel", () => {
    expect(safeExternalHref("https://linkedin.com/in/founder")).toBe("https://linkedin.com/in/founder");
    expect(safeExternalHref("mailto:owner@keyflowos.com")).toBe("mailto:owner@keyflowos.com");
    expect(safeExternalHref("tel:+18685551234")).toBe("tel:+18685551234");
    expect(safeExternalHref("javascript:alert(document.cookie)")).toBeNull();
    expect(safeExternalHref("JAVASCRIPT:alert(1)")).toBeNull();
    expect(safeExternalHref("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeExternalHref("vbscript:msgbox(1)")).toBeNull();
    expect(safeExternalHref("https://example.com\n/evil")).toBeNull();
  });

  it("blocks protocol-relative, javascript:, and cross-origin redirects when sameOriginOnly is set", () => {
    expect(safeRedirectUrl("/app/money")).toBe("/app/money");
    expect(safeRedirectUrl("//evil.example/phish")).toBeNull();
    expect(safeRedirectUrl("/\\evil.example")).toBeNull();
    expect(safeRedirectUrl("javascript:alert(1)")).toBeNull();
    expect(safeRedirectUrl("http://evil.example/pay")).toBeNull();
    expect(safeRedirectUrl("https://checkout.stripe.com/c/pay/123")).toBe(
      "https://checkout.stripe.com/c/pay/123",
    );
    expect(
      safeRedirectUrl("https://evil.example/steal", {
        sameOriginOnly: true,
        currentOrigin: "https://keyflowos.com",
      }),
    ).toBeNull();
    expect(
      safeRedirectUrl("https://keyflowos.com/app/crm", {
        sameOriginOnly: true,
        currentOrigin: "https://keyflowos.com",
      }),
    ).toBe("https://keyflowos.com/app/crm");
  });

  it("strips external cdn.tailwindcss.com script, escapes title, sanitizes body, and sets no-script CSP in buildPrintHtml", () => {
    const html = buildPrintHtml(
      `<h1>Invoice</h1><script>alert(1)</script><img src="x" onerror="alert(2)">`,
      `INV-1</title><script>alert(3)</script>`,
    );
    expect(html).not.toContain("cdn.tailwindcss.com");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("onerror=");
    expect(html).toContain("&lt;/title&gt;&lt;script&gt;alert(3)&lt;/script&gt;");
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("default-src 'none'");
  });

  it("escapes HTML text safely", () => {
    expect(escapeHtmlText(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });

  it("retires legacy unauthenticated /api/actions and /api/ai/suggest routes with 410 Gone", async () => {
    const res1 = await actionsPost();
    expect(res1.status).toBe(410);
    const res2 = await suggestPost();
    expect(res2.status).toBe(410);
  });

  it("safely URL-encodes the error param in /api/drive/callback instead of injecting query parameters", async () => {
    const req = new NextRequest(
      "https://keyflowos.com/api/drive/callback?error=" +
        encodeURIComponent("access_denied&drive=success&injected=1"),
    );
    const res = await driveCallbackGet(req);
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/app/key-connect");
    expect(loc.searchParams.get("drive")).toBe("error");
    expect(loc.searchParams.get("injected")).toBeNull();
    expect(loc.searchParams.get("reason")).toBe("access_denied&drive=success&injected=1");
  });
});
