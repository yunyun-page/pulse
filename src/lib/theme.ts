/**
 * Shared theme constants. The hex values mirror the `--canvas` semantic
 * tokens in globals.css (Matcha light background `#f2f4e8`, Matcha Dark
 * canvas `#1b2414`) because `<meta name="theme-color">` and the pre-paint
 * init script in layout.tsx cannot read CSS variables. Keep the three places
 * in sync via this module.
 */
export const THEME_STORAGE_KEY = "intelligence-update:theme";
export const THEME_COLOR_LIGHT = "#f2f4e8";
export const THEME_COLOR_DARK = "#1b2414";
