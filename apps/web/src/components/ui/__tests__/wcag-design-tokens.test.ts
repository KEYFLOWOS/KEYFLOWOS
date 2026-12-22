import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const WEB_ROOT = path.resolve(__dirname, "../../../..");
const GLOBALS_CSS = fs.readFileSync(path.join(WEB_ROOT, "src/app/globals.css"), "utf8");
const TAILWIND_CFG = fs.readFileSync(path.join(WEB_ROOT, "tailwind.config.js"), "utf8");
const PROVIDERS_TSX = fs.readFileSync(path.join(WEB_ROOT, "src/components/providers.tsx"), "utf8");
const CONFIRM_TSX = fs.readFileSync(path.join(WEB_ROOT, "src/components/ui/confirm-dialog.tsx"), "utf8");

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(hslA: [number, number, number], hslB: [number, number, number]): number {
  const l1 = relativeLuminance(...hslToRgb(...hslA));
  const l2 = relativeLuminance(...hslToRgb(...hslB));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function extractTokens(block: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const m of block.matchAll(/(--kf-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    tokens[m[1]] = m[2].trim();
  }
  return tokens;
}

function resolveHsl(
  name: string,
  primary: Record<string, string>,
  fallback: Record<string, string>,
): [number, number, number] {
  let raw = primary[name] ?? fallback[name];
  for (let i = 0; i < 4 && raw?.startsWith("var("); i++) {
    const inner = raw.slice(4, -1).trim();
    raw = primary[inner] ?? fallback[inner];
  }
  const m = raw?.match(/^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/);
  if (!m) throw new Error(`Unable to parse HSL for ${name}: ${raw}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

describe("UI-Wave 1: WCAG 2.1 AA Design Tokens, Safe Areas & Motion Safety", () => {
  const rootMatch = GLOBALS_CSS.match(/:root\s*\{([\s\S]*?)\n  \}/);
  const darkMatch = GLOBALS_CSS.match(/\.dark\s*\{([\s\S]*?)\n  \}/);
  const rootTokens = extractTokens(rootMatch?.[1] ?? "");
  const darkTokens = extractTokens(darkMatch?.[1] ?? "");

  it("enforces >= 4.5:1 WCAG AA contrast on all Light Mode semantic pairs", () => {
    const pairs: Array<[string, string]> = [
      ["--kf-primary", "--kf-primary-foreground"],
      ["--kf-secondary", "--kf-secondary-foreground"],
      ["--kf-destructive", "--kf-destructive-foreground"],
      ["--kf-success", "--kf-success-foreground"],
      ["--kf-warning", "--kf-warning-foreground"],
      ["--kf-error", "--kf-error-foreground"],
      ["--kf-info", "--kf-info-foreground"],
      ["--kf-background", "--kf-foreground"],
      ["--kf-background", "--kf-muted-foreground"],
      ["--kf-card", "--kf-muted-foreground"],
      ["--kf-muted", "--kf-muted-foreground"],
    ];
    for (const [bg, fg] of pairs) {
      const ratio = contrastRatio(
        resolveHsl(bg, rootTokens, rootTokens),
        resolveHsl(fg, rootTokens, rootTokens),
      );
      expect(ratio, `Light ${bg} vs ${fg} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("enforces >= 4.5:1 WCAG AA contrast on all Dark Mode semantic pairs", () => {
    const pairs: Array<[string, string]> = [
      ["--kf-primary", "--kf-primary-foreground"],
      ["--kf-secondary", "--kf-secondary-foreground"],
      ["--kf-destructive", "--kf-destructive-foreground"],
      ["--kf-success", "--kf-success-foreground"],
      ["--kf-warning", "--kf-warning-foreground"],
      ["--kf-error", "--kf-error-foreground"],
      ["--kf-info", "--kf-info-foreground"],
      ["--kf-violet", "--kf-violet-foreground"],
      ["--kf-gold", "--kf-gold-foreground"],
      ["--kf-rose", "--kf-rose-foreground"],
      ["--kf-mint", "--kf-mint-foreground"],
      ["--kf-sky", "--kf-sky-foreground"],
      ["--kf-background", "--kf-foreground"],
      ["--kf-background", "--kf-muted-foreground"],
      ["--kf-card", "--kf-muted-foreground"],
      ["--kf-muted", "--kf-muted-foreground"],
      ["--kf-surface-elevated", "--kf-muted-foreground"],
    ];
    for (const [bg, fg] of pairs) {
      const ratio = contrastRatio(
        resolveHsl(bg, darkTokens, rootTokens),
        resolveHsl(fg, darkTokens, rootTokens),
      );
      expect(ratio, `Dark ${bg} vs ${fg} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("defines --kf-accent1-foreground, --kf-accent2-foreground, and real safe-area utilities", () => {
    expect(rootTokens["--kf-accent1-foreground"]).toBeDefined();
    expect(rootTokens["--kf-accent2-foreground"]).toBeDefined();
    expect(GLOBALS_CSS).toContain(".pt-safe");
    expect(GLOBALS_CSS).toContain(".pb-safe");
    expect(GLOBALS_CSS).toContain(".h-safe-area-inset-bottom");
    expect(GLOBALS_CSS).toContain(".h-safe-area-inset-top");
  });

  it("keeps Tailwind borderRadius scale strictly monotonic (lg < xl < 2xl < 3xl)", () => {
    const px = (key: string) => {
      const m = TAILWIND_CFG.match(new RegExp(`['"]?${key}['"]?\\s*:\\s*['"](\\d+)px['"]`));
      return m ? Number(m[1]) : NaN;
    };
    expect(px("lg")).toBeLessThan(px("xl"));
    expect(px("xl")).toBeLessThan(px("2xl"));
    expect(px("2xl")).toBeLessThan(px("3xl"));
  });

  it("wraps Providers in Framer MotionConfig reducedMotion='user' and uses theme-aware Toaster", () => {
    expect(PROVIDERS_TSX).toContain('<MotionConfig reducedMotion="user">');
    expect(PROVIDERS_TSX).not.toContain('theme="dark"');
    expect(CONFIRM_TSX).not.toContain("bg-slate-900");
    expect(CONFIRM_TSX).toContain("bg-popover");
  });
});
