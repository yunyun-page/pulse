/**
 * Shared theme constants. The hex values mirror the `--canvas` semantic
 * tokens in globals.css (Swiss Editorial light background `#fef2f2`,
 * dark obsidian canvas `#110d0e`) because `<meta name="theme-color">` and
 * the pre-paint init script in layout.tsx cannot read CSS variables. Keep
 * all three places in sync via this module.
 */
export const THEME_STORAGE_KEY = "intelligence-update:theme";
export const THEME_COLOR_LIGHT = "#fef2f2";
export const THEME_COLOR_DARK = "#110d0e";
