import assert from "node:assert/strict";
import test from "node:test";
import {
  BASE_SECURITY_HEADERS,
  buildContentSecurityPolicy,
  generateCspNonce,
  isDevCspAllowed,
  withCspRequestHeaders,
  withSecurityHeaders,
} from "./csp";

test("generateCspNonce produces unique 128-bit base64 nonces", () => {
  const first = generateCspNonce();
  const second = generateCspNonce();

  assert.notEqual(first, second);
  assert.equal(Buffer.from(first, "base64").length, 16);
  assert.equal(Buffer.from(second, "base64").length, 16);
  assert.match(first, /^[A-Za-z0-9+/]+=*$/);
});

test("buildContentSecurityPolicy uses per-request nonce without unsafe-inline in script-src", () => {
  const nonce = "abc123XYZ==";
  const csp = buildContentSecurityPolicy(nonce);

  assert.match(csp, /script-src 'self' 'nonce-abc123XYZ=='/);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-eval'/);
  assert.match(csp, /style-src 'self' 'unsafe-inline'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
});

test("buildContentSecurityPolicy only allows unsafe-eval when dev CSP is explicitly enabled", () => {
  const nonce = "devNonce123==";
  const devCsp = buildContentSecurityPolicy(nonce, { allowDevCsp: true });

  assert.match(devCsp, /script-src 'self' 'nonce-devNonce123==' 'unsafe-eval'/);
  assert.doesNotMatch(devCsp, /script-src[^;]*'unsafe-inline'/);
});

test("isDevCspAllowed requires explicit ALLOW_DEV_CSP === 'true'", () => {
  assert.equal(isDevCspAllowed(undefined), false);
  assert.equal(isDevCspAllowed({}), false);
  assert.equal(isDevCspAllowed({ ALLOW_DEV_CSP: "false" }), false);
  assert.equal(isDevCspAllowed({ ALLOW_DEV_CSP: "1" }), false);
  assert.equal(isDevCspAllowed({ ALLOW_DEV_CSP: "true" }), true);
});

test("withCspRequestHeaders forwards CSP and x-nonce and overwrites client-supplied headers", () => {
  const incoming = new Request("http://localhost:8787/ai", {
    headers: {
      "x-nonce": "spoofed-nonce",
      "Content-Security-Policy": "script-src 'unsafe-inline'",
      "x-custom": "keep-me",
    },
  });
  const nonce = generateCspNonce();
  const csp = buildContentSecurityPolicy(nonce);
  const forwarded = withCspRequestHeaders(incoming, nonce, csp);

  assert.equal(forwarded.headers.get("x-nonce"), nonce);
  assert.equal(forwarded.headers.get("Content-Security-Policy"), csp);
  assert.equal(forwarded.headers.get("x-custom"), "keep-me");
});

test("withSecurityHeaders applies CSP and baseline headers regardless of host and marks HTML no-store", () => {
  const nonce = generateCspNonce();
  const csp = buildContentSecurityPolicy(nonce);
  const htmlResponse = withSecurityHeaders(
    new Response("<html></html>", {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=60",
      },
    }),
    csp,
  );

  assert.equal(htmlResponse.headers.get("Content-Security-Policy"), csp);
  assert.equal(htmlResponse.headers.get("Cache-Control"), "private, no-store");
  for (const [key, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    assert.equal(htmlResponse.headers.get(key), value);
  }
});

test("withSecurityHeaders preserves Cache-Control on non-HTML responses and applies CSP to redirects and 404s", () => {
  const csp = buildContentSecurityPolicy(generateCspNonce());

  const jsonResponse = withSecurityHeaders(
    new Response("{}", {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300",
      },
    }),
    csp,
  );
  assert.equal(jsonResponse.headers.get("Content-Security-Policy"), csp);
  assert.equal(jsonResponse.headers.get("Cache-Control"), "public, max-age=300");

  const redirectResponse = withSecurityHeaders(
    Response.redirect("http://localhost:8787/ai", 308),
    csp,
  );
  assert.equal(redirectResponse.status, 308);
  assert.equal(redirectResponse.headers.get("Content-Security-Policy"), csp);
  assert.equal(redirectResponse.headers.get("X-Frame-Options"), "DENY");

  const notFoundResponse = withSecurityHeaders(new Response(null, { status: 404 }), csp);
  assert.equal(notFoundResponse.status, 404);
  assert.equal(notFoundResponse.headers.get("Content-Security-Policy"), csp);
});
