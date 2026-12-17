import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { resolveRootLocale } from "@/lib/http";

/**
 * Locale resolution: the URL path wins (`/ko/...` → ko, otherwise en) and is
 * injected as the `x-locale` request header for the root layout. The
 * `pulse-lang` cookie only decides the root `/` redirect target.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/") {
    const destination = resolveRootLocale(request.headers.get("cookie")) === "ko" ? "/ko/ai" : "/ai";
    return NextResponse.redirect(new URL(destination, request.url));
  }

  const locale =
    pathname === "/ko" || pathname.startsWith("/ko/") ? "ko" : "en";
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-locale", locale);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
