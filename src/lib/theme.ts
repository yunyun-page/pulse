/**
 * Shared theme constants. The hex values mirror the `--canvas` semantic
 * tokens in globals.css (Neural Editorial light background `#f8fafc`, Neural
 * Editorial dark canvas `#0f172a`) because `<meta name="theme-color">` and
 * the pre-paint init script in layout.tsx cannot read CSS variables. Keep the
 * three places in sync via this module.
 */
export const THEME_STORAGE_KEY = "intelligence-update:theme";
export const THEME_COLOR_LIGHT = "#f8fafc";
export const THEME_COLOR_DARK = "#0f172a";
