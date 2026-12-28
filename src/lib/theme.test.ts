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

test("control border tokens are wired across primitive, semantic, and Tailwind theme layers", () => {
  assert.equal(getHexToken("--mt-line-control"), "#64748b");
  assert.equal(getHexToken("--mt-dark-line-control"), "#64748b");

  // Decorative border tokens
  assert.equal(getHexToken("--mt-line"), "#cbd5e1");
  assert.equal(getHexToken("--mt-line-strong"), "#94a3b8");
  assert.equal(getHexToken("--mt-dark-line"), "#334155");
  assert.equal(getHexToken("--mt-dark-line-strong"), "#475569");

  assert.match(GLOBALS_CSS, /--border-control:\s*var\(--mt-line-control\);/);
  assert.match(
    GLOBALS_CSS,
    /--border-control:\s*var\(--mt-dark-line-control\);/
  );
  assert.match(
    GLOBALS_CSS,
    /--color-line-control:\s*var\(--border-control\);/
  );
});

test("light mode --mt-line-control meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) on all four light surfaces", () => {
  const control = getHexToken("--mt-line-control");
  const surfaces = [
    "--mt-surface",
    "--mt-background",
    "--mt-surface-inset",
    "--mt-surface-soft",
  ];


  for (const surfaceToken of surfaces) {
    const ratio = contrastRatio(control, getHexToken(surfaceToken));
    assert.ok(
      ratio >= 3.0,
      `Expected ${control} on ${surfaceToken} to be >= 3.0:1, got ${ratio.toFixed(2)}:1`
    );
  }
});

test("dark mode --mt-dark-line-control meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) on all four dark surfaces", () => {
  const control = getHexToken("--mt-dark-line-control");
  const surfaces = [
    "--mt-dark-canvas",
    "--mt-dark-surface-inset",
    "--mt-dark-surface",
    "--mt-dark-surface-soft",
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
  const lightControl = getHexToken("--mt-line-control");
  const lightHover = getHexToken("--mt-ink-subtle");
  for (const surfaceToken of [
    "--mt-surface",
    "--mt-background",
    "--mt-surface-inset",
    "--mt-surface-soft",
  ]) {
    const surface = getHexToken(surfaceToken);
    assert.ok(
      contrastRatio(lightHover, surface) > contrastRatio(lightControl, surface),
      `Expected light hover border to exceed resting contrast on ${surfaceToken}`
    );
  }

  const darkControl = getHexToken("--mt-dark-line-control");
  const darkHover = getHexToken("--mt-dark-subtle");
  for (const surfaceToken of [
    "--mt-dark-canvas",
    "--mt-dark-surface-inset",
    "--mt-dark-surface",
    "--mt-dark-surface-soft",
  ]) {
    const surface = getHexToken(surfaceToken);
    assert.ok(
      contrastRatio(darkHover, surface) > contrastRatio(darkControl, surface),
      `Expected dark hover border to exceed resting contrast on ${surfaceToken}`
    );
  }
});

test("light --success maps to green primitive --mt-success (#166534)", () => {
  assert.equal(getHexToken("--mt-success"), "#166534");
  assert.match(GLOBALS_CSS, /--success:\s*var\(--mt-success\);/);
  // --mt-primary-deep remains violet, not repurposed as success
  assert.equal(getHexToken("--mt-primary-deep"), "#5b21b6");

  // #166534 on each light surface meets WCAG 2.2 SC 1.4.3 (>= 4.5:1)
  const successHex = "#166534";
  for (const surfaceToken of [
    "--mt-surface",
    "--mt-background",
    "--mt-surface-inset",
    "--mt-surface-soft",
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
  "--mt-surface",
  "--mt-background",
  "--mt-surface-inset",
  "--mt-surface-soft",
] as const;

const DARK_SURFACES = [
  "--mt-dark-canvas",
  "--mt-dark-surface-inset",
  "--mt-dark-surface",
  "--mt-dark-surface-soft",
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

test("light and dark --signal / --on-signal tokens meet WCAG 2.2 SC 1.4.11 and SC 1.4.3", () => {
  assert.equal(LIGHT_TOKENS["--signal"], "var(--mt-teal-deep)");
  assert.equal(LIGHT_TOKENS["--on-signal"], "var(--mt-surface)");
  assert.equal(DARK_TOKENS["--signal"], "var(--mt-dark-accent)");
  assert.equal(DARK_TOKENS["--on-signal"], "var(--mt-text)");

  for (const [theme, tokens, surfaces] of [
    ["light", LIGHT_TOKENS, LIGHT_SURFACES],
    ["dark", DARK_TOKENS, DARK_SURFACES],
  ] as const) {
    const signal = resolveToken(tokens, "--signal");
    const onSignal = resolveToken(tokens, "--on-signal");

    for (const surfaceToken of surfaces) {
      const surface = resolveToken(tokens, surfaceToken);
      const nonTextRatio = contrastRatio(signal, surface);
      assert.ok(
        nonTextRatio >= 3.0,
        `Expected ${theme} --signal (${signal}) on ${surfaceToken} (${surface}) >= 3.0:1, got ${nonTextRatio.toFixed(2)}:1`
      );
    }

    const textRatio = contrastRatio(onSignal, signal);
    assert.ok(
      textRatio >= 4.5,
      `Expected ${theme} --on-signal (${onSignal}) on --signal (${signal}) >= 4.5:1, got ${textRatio.toFixed(2)}:1`
    );

    // Signals tab count uses opacity-90 over --signal
    const mutedCount = compositeOver(withAlpha(onSignal, 0.9), signal);
    const mutedCountRatio = contrastRatio(mutedCount, signal);
    assert.ok(
      mutedCountRatio >= 4.5,
      `Expected ${theme} 90% opacity --on-signal count on --signal >= 4.5:1, got ${mutedCountRatio.toFixed(2)}:1`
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

        // Opaque semantic ring (ring-tone-<tone>-fg) against the adjacent surface
        const ringRatio = contrastRatio(fg, surface);
        assert.ok(
          ringRatio >= 3.0,
          `Expected ${theme} toneControlClass(${tone}) ring (${fg}) on ${surfaceToken} (${surface}) >= 3.0:1, got ${ringRatio.toFixed(2)}:1`
        );

        // Foreground label on composited translucent tone background over the surface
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

      // BUTTON_VARIANT.accent hover:bg-accent/20
      const accentHoverBg = compositeOver(withAlpha(accent, 0.2), surface);
      const accentHoverRatio = contrastRatio(infoFg, accentHoverBg);
      assert.ok(
        accentHoverRatio >= 4.5,
        `Expected ${theme} BUTTON_VARIANT.accent hover text (${infoFg}) on ${accentHoverBg} (${surfaceToken}) >= 4.5:1, got ${accentHoverRatio.toFixed(2)}:1`
      );

      // BUTTON_VARIANT.signal hover:bg-signal/12
      const signalHoverBg = compositeOver(withAlpha(signal, 0.12), surface);
      const signalHoverRatio = contrastRatio(cautionFg, signalHoverBg);
      assert.ok(
        signalHoverRatio >= 4.5,
        `Expected ${theme} BUTTON_VARIANT.signal hover text (${cautionFg}) on ${signalHoverBg} (${surfaceToken}) >= 4.5:1, got ${signalHoverRatio.toFixed(2)}:1`
      );
    }
  }
});
