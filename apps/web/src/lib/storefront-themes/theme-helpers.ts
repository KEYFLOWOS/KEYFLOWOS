import type React from "react";
import { hexAlpha, type ThemeKey } from "./models-and-palettes";
import type { ThemeStyles } from "./theme-styles.types";
import { getCoreThemeStyles } from "./core-theme-styles";
import { getLegacyOrDefaultThemeStyles } from "./legacy-theme-styles";

export function getThemeStyles(
  theme: ThemeKey,
  primaryColor: string,
  secondaryColor: string,
  accentColor: string,
): ThemeStyles {
  return (
    getCoreThemeStyles(theme, primaryColor, secondaryColor, accentColor) ??
    getLegacyOrDefaultThemeStyles(theme, primaryColor, secondaryColor, accentColor)
  );
}

export function getTabClasses(ts: ThemeStyles, active: boolean, primaryColor: string): { className: string; style: React.CSSProperties } {
  switch (ts.tabStyle) {
    case "underline":
      return {
        className: `px-3 py-2 text-sm font-medium whitespace-nowrap transition-all border-b-2 ${
          active ? "text-foreground" : "text-muted-foreground border-transparent hover:text-foreground/70"
        }`,
        style: active ? { borderColor: primaryColor, color: primaryColor } : {},
      };
    case "block":
      return {
        className: `px-5 py-2.5 text-sm ${ts.headerWeight} whitespace-nowrap transition-all ${ts.buttonRadius} ${
          active ? "text-foreground" : "text-muted-foreground hover:text-foreground/70"
        }`,
        style: active ? { backgroundColor: hexAlpha(primaryColor, "12"), color: primaryColor, border: `1px solid ${hexAlpha(primaryColor, "20")}` } : { border: "1px solid transparent" },
      };
    case "chip":
      return {
        className: `px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-all rounded-full ${
          active ? "text-foreground" : "text-muted-foreground bg-muted hover:text-foreground/70"
        }`,
        style: active ? { backgroundColor: hexAlpha(primaryColor, "10"), color: primaryColor, border: `1px solid ${hexAlpha(primaryColor, "18")}` } : { border: "1px solid transparent" },
      };
    default:
      return {
        className: `px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
          active ? "text-foreground" : "text-muted-foreground bg-muted hover:text-foreground/70"
        }`,
        style: active ? { backgroundColor: hexAlpha(primaryColor, "12"), color: primaryColor } : {},
      };
  }
}

export function getButtonStyles(ts: ThemeStyles, primaryColor: string): { className: string; style: React.CSSProperties } {
  switch (ts.buttonStyle) {
    case "outline":
      return {
        className: `flex items-center gap-1.5 px-3 py-1.5 ${ts.buttonRadius} text-xs font-medium transition-all hover:scale-105`,
        style: { border: `1px solid ${hexAlpha(primaryColor, "40")}`, color: primaryColor, background: "transparent" },
      };
    case "ghost":
      return {
        className: `flex items-center gap-1.5 px-3 py-1.5 ${ts.buttonRadius} text-xs font-medium transition-all hover:opacity-70`,
        style: { color: primaryColor, background: "transparent", borderBottom: `1px solid ${hexAlpha(primaryColor, "30")}` },
      };
    case "pill":
      return {
        className: `flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all hover:scale-105`,
        style: { backgroundColor: hexAlpha(primaryColor, "10"), color: primaryColor, border: `1px solid ${hexAlpha(primaryColor, "15")}` },
      };
    default:
      return {
        className: `flex items-center gap-1.5 px-3 py-1.5 ${ts.buttonRadius} text-xs font-medium transition-all hover:scale-105`,
        style: { backgroundColor: hexAlpha(primaryColor, "12"), color: primaryColor },
      };
  }
}

export function getItemAccent(ts: ThemeStyles, itemType: "service" | "product" | "package"): { bg: string; color: string } {
  switch (itemType) {
    case "service":
      return { bg: ts.serviceBg, color: ts.serviceAccent };
    case "product":
      return { bg: ts.productBg, color: ts.productAccent };
    case "package":
      return { bg: ts.packageBg, color: ts.packageAccent };
  }
}

