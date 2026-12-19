/**
 * Storefront Themes Barrel (DM-06).
 *
 * Decomposed from a 1,217-line monolith into 5 acyclic bounded-context modules
 * (Parnas 1972; Baldwin & Clark 2000; Feathers 2004).
 */
export * from "./storefront-themes/models-and-palettes";
export type { ThemeStyles } from "./storefront-themes/theme-styles.types";
export {
  getThemeStyles,
  getTabClasses,
  getButtonStyles,
  getItemAccent,
} from "./storefront-themes/theme-helpers";
