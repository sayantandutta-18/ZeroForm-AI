/**
 * Global Design System Tokens (CP-08)
 * Mirrors CSS custom properties in `src/app/globals.css` so TypeScript
 * components, responsive hooks, and contrast tests share one source of truth.
 */

export const THEME_STRATEGY = {
  defaultTheme: "institutional-light",
  colorScheme: "light",
  cssVariablePrefix: "--zf-",
} as const;

export const BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1536,
} as const;

export const TYPOGRAPHY_SCALE = {
  display: { size: "2.25rem", lineHeight: "1.15", weight: "700", tracking: "-0.025em" },
  h1: { size: "1.875rem", lineHeight: "1.2", weight: "700", tracking: "-0.02em" },
  h2: { size: "1.375rem", lineHeight: "1.3", weight: "600", tracking: "-0.015em" },
  h3: { size: "1.125rem", lineHeight: "1.35", weight: "600", tracking: "-0.01em" },
  body: { size: "0.9375rem", lineHeight: "1.55", weight: "400", tracking: "0" },
  caption: { size: "0.75rem", lineHeight: "1.4", weight: "500", tracking: "0.02em" },
} as const;

export const SPACING_SCALE = {
  1: "0.25rem",
  2: "0.5rem",
  3: "0.75rem",
  4: "1rem",
  5: "1.25rem",
  6: "1.5rem",
  8: "2rem",
  10: "2.5rem",
  12: "3rem",
} as const;

export const RADII = {
  sm: "0.375rem",
  md: "0.5rem",
  lg: "0.75rem",
  xl: "1rem",
  pill: "9999px",
} as const;

export const ELEVATION = {
  sm: "0 1px 2px 0 rgb(15 23 42 / 0.06)",
  md: "0 4px 12px -2px rgb(15 23 42 / 0.08), 0 2px 4px -2px rgb(15 23 42 / 0.04)",
  lg: "0 12px 28px -4px rgb(15 23 42 / 0.12), 0 4px 10px -4px rgb(15 23 42 / 0.06)",
} as const;

export const COLOR_TOKENS = {
  canvas: "#f8fafc",
  surface: "#ffffff",
  surfaceMuted: "#f1f5f9",
  navSurface: "#0f1e36",
  navHover: "#172b4d",
  inkPrimary: "#0f172a",
  inkSecondary: "#475569",
  inkMuted: "#64748b",
  inkInverse: "#f8fafc",
  accent: "#0e7490",
  accentHover: "#0c637a",
  accentSoft: "#ecfeff",
  accentBrightOnDark: "#22d3ee",
  success: "#15803d",
  successSoft: "#f0fdf4",
  warning: "#b45309",
  warningSoft: "#fffbeb",
  danger: "#b91c1c",
  dangerSoft: "#fef2f2",
  info: "#1d4ed8",
  infoSoft: "#eff6ff",
  borderSubtle: "#e2e8f0",
  borderStrong: "#cbd5e1",
  focusRing: "#0284c7",
} as const;
