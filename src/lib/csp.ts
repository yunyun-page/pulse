/**
 * Baseline hardening headers applied to every response (pages, API, static assets).
 * Content-Security-Policy is generated per request with a cryptographic nonce.
 */
export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};

export interface DevCspEnv {
  ALLOW_DEV_CSP?: string;
}

/**
 * Local dev (Vite/React) can explicitly opt into `'unsafe-eval'` via an
 * environment binding (`ALLOW_DEV_CSP=true`). Production always enforces the
 * strict policy regardless of the incoming `Host` header.
 */
export function isDevCspAllowed(env?: DevCspEnv): boolean {
  return env?.ALLOW_DEV_CSP === "true";
}

/**
 * Generates a 128-bit cryptographically random base64 nonce per request.
 */
export function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Builds the per-request Content-Security-Policy header using a script nonce
 * instead of `'unsafe-inline'`.
 */
export function buildContentSecurityPolicy(
  nonce: string,
  options?: { allowDevCsp?: boolean },
): string {
  const scriptSrc = options?.allowDevCsp
    ? `script-src 'self' 'nonce-${nonce}' 'unsafe-eval'`
    : `script-src 'self' 'nonce-${nonce}'`;

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Clones the incoming request with per-request `Content-Security-Policy` and
 * `x-nonce` headers so `vinext` and Server Components can apply the nonce to
 * inline scripts, overwriting any client-supplied values.
 */
export function withCspRequestHeaders(
  request: Request,
  nonce: string,
  csp: string,
): Request {
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp);
  headers.set("x-nonce", nonce);
  return new Request(request, { headers });
}

/**
 * Applies baseline security headers and the per-request CSP to a response.
 * HTML responses carrying per-request nonces are marked `private, no-store`
 * so nonces are never shared across cached responses.
 */
export function withSecurityHeaders(response: Response, csp: string): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  headers.set("Content-Security-Policy", csp);

  const contentType = headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("text/html")) {
    headers.set("Cache-Control", "private, no-store");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
