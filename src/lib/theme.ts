/**
 * Shared theme constants. The hex values mirror the `--canvas` semantic
 * tokens in globals.css (Paper Ridges light paper `#faf6ee`, Twilight Dark
 * canvas `#191532`) because `<meta name="theme-color">` and the pre-paint
 * init script in layout.tsx cannot read CSS variables. Keep the three places
 * in sync via this module.
 */
export const THEME_STORAGE_KEY = "intelligence-update:theme";
export const THEME_COLOR_LIGHT = "#faf6ee";
export const THEME_COLOR_DARK = "#191532";
