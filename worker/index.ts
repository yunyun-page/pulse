import handler from "vinext/server/fetch-handler";
import { resolveRootLocale } from "../src/lib/http";
import { getUnknownVendorResponse } from "../src/lib/vendorHttp";

/**
 * Baseline hardening headers applied to every response (pages, API, static assets).
 * CSP allows the inline theme/RSC bootstrap.
 */
const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
};

function withSecurityHeaders(response: Response, includeCsp = true): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (key === "Content-Security-Policy" && !includeCsp) continue;
    if (!headers.has(key)) headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Local dev (Vite/React) needs `unsafe-eval`; production keeps the strict policy. */
function isLocalHost(url: URL): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(url.host);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const includeCsp = !isLocalHost(url);
    if (url.pathname === "/") {
      return withSecurityHeaders(
        Response.redirect(new URL(resolveRootLocale(request.headers.get("cookie")) === "ko" ? "/ko/ai" : "/ai", url), 308),
        includeCsp,
      );
    }
    if (url.pathname === "/hardware") {
      return withSecurityHeaders(Response.redirect(new URL("/compute", url), 308), includeCsp);
    }
    const unknownVendorResponse = getUnknownVendorResponse(url.pathname);
    if (unknownVendorResponse) {
      return withSecurityHeaders(unknownVendorResponse, includeCsp);
    }
    return withSecurityHeaders(await handler.fetch(request, env, ctx), includeCsp);
  },
} satisfies ExportedHandler<Env>;
