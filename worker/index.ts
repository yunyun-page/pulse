import handler from "vinext/server/fetch-handler";
import {
  buildContentSecurityPolicy,
  generateCspNonce,
  isDevCspAllowed,
  withCspRequestHeaders,
  withSecurityHeaders,
  type DevCspEnv,
} from "../src/lib/csp";
import { resolveRootLocale } from "../src/lib/http";
import { getUnknownVendorResponse } from "../src/lib/vendorHttp";

type WorkerEnv = Env & DevCspEnv;

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const nonce = generateCspNonce();
    const csp = buildContentSecurityPolicy(nonce, {
      allowDevCsp: isDevCspAllowed(env),
    });

    if (url.pathname === "/") {
      return withSecurityHeaders(
        Response.redirect(new URL(resolveRootLocale(request.headers.get("cookie")) === "ko" ? "/ko/ai" : "/ai", url), 308),
        csp,
      );
    }
    if (url.pathname === "/hardware") {
      return withSecurityHeaders(Response.redirect(new URL("/compute", url), 308), csp);
    }
    const unknownVendorResponse = getUnknownVendorResponse(url.pathname);
    if (unknownVendorResponse) {
      return withSecurityHeaders(unknownVendorResponse, csp);
    }
    const requestWithCsp = withCspRequestHeaders(request, nonce, csp);
    return withSecurityHeaders(await handler.fetch(requestWithCsp, env, ctx), csp);
  },
} satisfies ExportedHandler<WorkerEnv>;
