import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const GLOBALS_CSS = readFileSync(
  resolve(process.cwd(), "src/app/globals.css"),
  "utf8"
);

function getHexToken(name: string): string {
  const match = GLOBALS_CSS.match(
    new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`)
  );
  assert.ok(match, `Expected hex token ${name} in src/app/globals.css`);
  return match[1].toLowerCase();
}

function relativeLuminance(hex: string): number {
  const value = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(value.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test("Swiss Editorial control border tokens are wired across primitive, semantic, and Tailwind theme layers", () => {
  assert.equal(getHexToken("--sw-line-control"), "#6b5858");
  assert.equal(getHexToken("--sw-dark-line-control"), "#9e7b7f");

  // Decorative border tokens from MASTER.md
  assert.equal(getHexToken("--sw-line"), "#fecaca");
  assert.equal(getHexToken("--sw-line-strong"), "#f87171");
  assert.equal(getHexToken("--sw-dark-line"), "#3f2a2d");
  assert.equal(getHexToken("--sw-dark-line-strong"), "#6b4348");

  assert.match(GLOBALS_CSS, /--border-control:\s*var\(--sw-line-control\);/);
  assert.match(
    GLOBALS_CSS,
    /--border-control:\s*var\(--sw-dark-line-control\);/
  );
  assert.match(
    GLOBALS_CSS,
    /--color-line-control:\s*var\(--border-control\);/
  );
});

test("light mode --sw-line-control meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) on all four light surfaces", () => {
  const control = getHexToken("--sw-line-control");
  const surfaces = [
    "--sw-surface",
    "--sw-background",
    "--sw-surface-inset",
    "--sw-surface-soft",
  ];

  for (const surfaceToken of surfaces) {
    const ratio = contrastRatio(control, getHexToken(surfaceToken));
    assert.ok(
      ratio >= 3.0,
      `Expected ${control} on ${surfaceToken} to be >= 3.0:1, got ${ratio.toFixed(2)}:1`
    );
  }
});

test("dark mode --sw-dark-line-control meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) on all four dark surfaces", () => {
  const control = getHexToken("--sw-dark-line-control");
  const surfaces = [
    "--sw-dark-canvas",
    "--sw-dark-surface-inset",
    "--sw-dark-surface",
    "--sw-dark-surface-soft",
  ];

  for (const surfaceToken of surfaces) {
    const ratio = contrastRatio(control, getHexToken(surfaceToken));
    assert.ok(
      ratio >= 3.0,
      `Expected ${control} on ${surfaceToken} to be >= 3.0:1, got ${ratio.toFixed(2)}:1`
    );
  }
});

test("hover border tokens step up contrast above resting control borders in both themes", () => {
  const lightControl = getHexToken("--sw-line-control");
  const lightHover = getHexToken("--sw-ink-subtle");
  for (const surfaceToken of [
    "--sw-surface",
    "--sw-background",
    "--sw-surface-inset",
    "--sw-surface-soft",
  ]) {
    const surface = getHexToken(surfaceToken);
    assert.ok(
      contrastRatio(lightHover, surface) > contrastRatio(lightControl, surface),
      `Expected light hover border to exceed resting contrast on ${surfaceToken}`
    );
  }

  const darkControl = getHexToken("--sw-dark-line-control");
  const darkHover = getHexToken("--sw-dark-subtle");
  for (const surfaceToken of [
    "--sw-dark-canvas",
    "--sw-dark-surface-inset",
    "--sw-dark-surface",
    "--sw-dark-surface-soft",
  ]) {
    const surface = getHexToken(surfaceToken);
    assert.ok(
      contrastRatio(darkHover, surface) > contrastRatio(darkControl, surface),
      `Expected dark hover border to exceed resting contrast on ${surfaceToken}`
    );
  }
});

test("light --success maps to forest green --sw-success (#14532d) meeting SC 1.4.3", () => {
  const successHex = getHexToken("--sw-success");
  assert.equal(successHex, "#14532d");
  assert.match(GLOBALS_CSS, /--success:\s*var\(--sw-success\);/);

  for (const surfaceToken of [
    "--sw-surface",
    "--sw-background",
    "--sw-surface-inset",
    "--sw-surface-soft",
  ]) {
    const ratio = contrastRatio(successHex, getHexToken(surfaceToken));
    assert.ok(
      ratio >= 4.5,
      `Expected light --success (${successHex}) on ${surfaceToken} >= 4.5:1, got ${ratio.toFixed(2)}:1`
    );
  }
});

type RGB = [number, number, number];
type RGBA = [number, number, number, number];

const LIGHT_SURFACES = [
  "--sw-surface",
  "--sw-background",
  "--sw-surface-inset",
  "--sw-surface-soft",
] as const;

const DARK_SURFACES = [
  "--sw-dark-canvas",
  "--sw-dark-surface-inset",
  "--sw-dark-surface",
  "--sw-dark-surface-soft",
] as const;

const TONES = [
  "info",
  "caution",
  "positive",
  "negative",
  "neutral",
  "moss",
  "pine",
  "eucalyptus",
] as const;

function parseCssBlock(selector: ":root" | ":root.dark"): Record<string, string> {
  const escaped = selector.replace(/\./g, "\\.");
  const regex = new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, "g");
  const tokens: Record<string, string> = {};
  let match: RegExpExecArray | null;
  while ((match = regex.exec(GLOBALS_CSS)) !== null) {
    const body = match[1];
    const propRegex = /(--[a-z0-9-]+):\s*([^;]+);/gi;
    let propMatch: RegExpExecArray | null;
    while ((propMatch = propRegex.exec(body)) !== null) {
      tokens[propMatch[1]] = propMatch[2].trim();
    }
  }
  return tokens;
}

const LIGHT_TOKENS = parseCssBlock(":root");
const DARK_TOKENS = { ...LIGHT_TOKENS, ...parseCssBlock(":root.dark") };

function resolveToken(
  tokens: Record<string, string>,
  name: string,
  depth = 0
): string {
  assert.ok(depth < 10, `Circular CSS variable reference for ${name}`);
  const raw = tokens[name];
  assert.ok(raw, `Expected token ${name} in src/app/globals.css`);
  const varMatch = raw.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (varMatch) {
    return resolveToken(tokens, varMatch[1], depth + 1);
  }
  return raw.toLowerCase();
}

function hexToRgb(hex: string): RGB {
  const value = hex.replace("#", "");
  assert.equal(value.length, 6, `Expected 6-digit hex color, got ${hex}`);
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function rgbToHex([r, g, b]: RGB): string {
  return (
    "#" +
    [r, g, b]
      .map((channel) => Math.round(channel).toString(16).padStart(2, "0"))
      .join("")
  );
}

function parseColor(value: string): RGBA {
  if (value.startsWith("#")) {
    const [r, g, b] = hexToRgb(value);
    return [r, g, b, 1];
  }
  const match = value.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/i
  );
  assert.ok(match, `Unsupported CSS color value: ${value}`);
  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    match[4] === undefined ? 1 : Number(match[4]),
  ];
}

function compositeOver(fg: RGBA, bgHex: string): string {
  const [fr, fgC, fb, alpha] = fg;
  const [br, bgC, bb] = hexToRgb(bgHex);
  return rgbToHex([
    fr * alpha + br * (1 - alpha),
    fgC * alpha + bgC * (1 - alpha),
    fb * alpha + bb * (1 - alpha),
  ]);
}

function withAlpha(hex: string, alpha: number): RGBA {
  const [r, g, b] = hexToRgb(hex);
  return [r, g, b, alpha];
}

test("primary text, muted text, and subtle text meet WCAG 2.2 SC 1.4.3 (>= 4.5:1) in both themes", () => {
  for (const [theme, tokens, surfaces] of [
    ["light", LIGHT_TOKENS, LIGHT_SURFACES],
    ["dark", DARK_TOKENS, DARK_SURFACES],
  ] as const) {
    for (const textToken of ["--text", "--text-muted", "--text-subtle"]) {
      const textHex = resolveToken(tokens, textToken);
      for (const surfaceToken of surfaces) {
        const surface = resolveToken(tokens, surfaceToken);
        const ratio = contrastRatio(textHex, surface);
        assert.ok(
          ratio >= 4.5,
          `Expected ${theme} ${textToken} (${textHex}) on ${surfaceToken} (${surface}) >= 4.5:1, got ${ratio.toFixed(2)}:1`
        );
      }
    }
  }
});

test("light and dark --accent / --on-accent and --signal / --on-signal meet WCAG 2.2 SC 1.4.11 and SC 1.4.3", () => {
  for (const [theme, tokens, surfaces] of [
    ["light", LIGHT_TOKENS, LIGHT_SURFACES],
    ["dark", DARK_TOKENS, DARK_SURFACES],
  ] as const) {
    for (const [bgToken, fgToken] of [
      ["--accent", "--on-accent"],
      ["--signal", "--on-signal"],
    ] as const) {
      const bg = resolveToken(tokens, bgToken);
      const fg = resolveToken(tokens, fgToken);

      for (const surfaceToken of surfaces) {
        const surface = resolveToken(tokens, surfaceToken);
        const nonTextRatio = contrastRatio(bg, surface);
        assert.ok(
          nonTextRatio >= 3.0,
          `Expected ${theme} ${bgToken} (${bg}) on ${surfaceToken} (${surface}) >= 3.0:1, got ${nonTextRatio.toFixed(2)}:1`
        );
      }

      const textRatio = contrastRatio(fg, bg);
      assert.ok(
        textRatio >= 4.5,
        `Expected ${theme} ${fgToken} (${fg}) on ${bgToken} (${bg}) >= 4.5:1, got ${textRatio.toFixed(2)}:1`
      );
    }

    // Signals tab count uses full-opacity --on-signal over --signal
    const signal = resolveToken(tokens, "--signal");
    const onSignal = resolveToken(tokens, "--on-signal");
    const countRatio = contrastRatio(onSignal, signal);
    assert.ok(
      countRatio >= 4.5,
      `Expected ${theme} --on-signal count on --signal >= 4.5:1, got ${countRatio.toFixed(2)}:1`
    );
  }
});

test("toneControlClass opaque rings and labels meet WCAG 2.2 SC 1.4.11 (>= 3.0:1) and SC 1.4.3 (>= 4.5:1) across all surfaces", () => {
  for (const [theme, tokens, surfaces] of [
    ["light", LIGHT_TOKENS, LIGHT_SURFACES],
    ["dark", DARK_TOKENS, DARK_SURFACES],
  ] as const) {
    for (const tone of TONES) {
      const fg = resolveToken(tokens, `--tone-${tone}-fg`);
      const bg = parseColor(resolveToken(tokens, `--tone-${tone}-bg`));

      for (const surfaceToken of surfaces) {
        const surface = resolveToken(tokens, surfaceToken);

        const ringRatio = contrastRatio(fg, surface);
        assert.ok(
          ringRatio >= 3.0,
          `Expected ${theme} toneControlClass(${tone}) ring (${fg}) on ${surfaceToken} (${surface}) >= 3.0:1, got ${ringRatio.toFixed(2)}:1`
        );

        const compositedBg = compositeOver(bg, surface);
        const textRatio = contrastRatio(fg, compositedBg);
        assert.ok(
          textRatio >= 4.5,
          `Expected ${theme} toneControlClass(${tone}) text (${fg}) on ${compositedBg} (${surfaceToken}) >= 4.5:1, got ${textRatio.toFixed(2)}:1`
        );
      }
    }
  }
});

test("BUTTON_VARIANT.accent and BUTTON_VARIANT.signal hover fills meet WCAG 2.2 SC 1.4.3 (>= 4.5:1) across all surfaces", () => {
  for (const [theme, tokens, surfaces] of [
    ["light", LIGHT_TOKENS, LIGHT_SURFACES],
    ["dark", DARK_TOKENS, DARK_SURFACES],
  ] as const) {
    const accent = resolveToken(tokens, "--accent");
    const signal = resolveToken(tokens, "--signal");
    const infoFg = resolveToken(tokens, "--tone-info-fg");
    const cautionFg = resolveToken(tokens, "--tone-caution-fg");

    for (const surfaceToken of surfaces) {
      const surface = resolveToken(tokens, surfaceToken);

      const accentHoverBg = compositeOver(withAlpha(accent, 0.2), surface);
      const accentHoverRatio = contrastRatio(infoFg, accentHoverBg);
      assert.ok(
        accentHoverRatio >= 4.5,
        `Expected ${theme} BUTTON_VARIANT.accent hover text (${infoFg}) on ${accentHoverBg} (${surfaceToken}) >= 4.5:1, got ${accentHoverRatio.toFixed(2)}:1`
      );

      const signalHoverBg = compositeOver(withAlpha(signal, 0.12), surface);
      const signalHoverRatio = contrastRatio(cautionFg, signalHoverBg);
      assert.ok(
        signalHoverRatio >= 4.5,
        `Expected ${theme} BUTTON_VARIANT.signal hover text (${cautionFg}) on ${signalHoverBg} (${surfaceToken}) >= 4.5:1, got ${signalHoverRatio.toFixed(2)}:1`
      );
    }
  }
});
