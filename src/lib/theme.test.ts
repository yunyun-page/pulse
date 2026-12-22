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
  assert.equal(getHexToken("--mt-line-control"), "#758365");
  assert.equal(getHexToken("--mt-dark-line-control"), "#758666");

  // Existing decorative border tokens remain unchanged
  assert.equal(getHexToken("--mt-line"), "#d7dfc8");
  assert.equal(getHexToken("--mt-line-strong"), "#adb99a");
  assert.equal(getHexToken("--mt-dark-line"), "#3a4632");
  assert.equal(getHexToken("--mt-dark-line-strong"), "#5b6b4e");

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
