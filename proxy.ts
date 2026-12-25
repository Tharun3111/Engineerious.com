import { NextResponse, type NextRequest } from "next/server";

import { ADMIN_REALM, authorizeAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  isInvalidDailyDatePath,
  isInvalidModelPath,
  isInvalidPaperPath,
  isInvalidStoryPath,
  isInvalidTopicPath,
  shouldCloseResearchPath,
} from "@/lib/public-launch";

/**
 * HTTP Basic auth over /admin and /api/admin.
 *
 * Basic (not a session cookie) on purpose: it is one env var to operate, and the browser
 * replays credentials on the queue's fetch calls with no token plumbing. The admin page
 * and every admin route check again, so a request that slips past here still gets nothing.
 */
export function proxy(request: NextRequest) {
  if (
    isInvalidDailyDatePath(request.nextUrl.pathname) ||
    isInvalidStoryPath(request.nextUrl.pathname) ||
    isInvalidModelPath(request.nextUrl.pathname) ||
    isInvalidPaperPath(request.nextUrl.pathname) ||
    isInvalidTopicPath(request.nextUrl.pathname)
  ) {
    return new NextResponse("Not found.", {
      status: 404,
      headers: { "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  if (shouldCloseResearchPath(request.nextUrl.pathname, process.env.PUBLIC_RESEARCH_ENABLED)) {
    return new NextResponse("Not found.", {
      status: 404,
      headers: { "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  const isAdminPath =
    request.nextUrl.pathname === "/admin" ||
    request.nextUrl.pathname.startsWith("/admin/") ||
    request.nextUrl.pathname.startsWith("/api/admin/");
  if (!isAdminPath) return NextResponse.next();

  // Fail closed. An unset password must not mean an open admin console.
  if (!env.adminPassword) {
    return new NextResponse(
      "ADMIN_PASSWORD is not configured. Set it in the environment to use /admin.",
      { status: 503 },
    );
  }

  if (authorizeAdmin(request)) return NextResponse.next();
  return new NextResponse("Authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": ADMIN_REALM },
  });
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/admin",
    "/api/admin/:path*",
    "/daily/:path*",
    "/news/:path*",
    "/models/:path*",
    "/papers/:path*",
    "/open-source/:path*",
    "/resources/:path*",
    "/submit/:path*",
    "/pillars/:path*",
    "/topics/:path*",
  ],
};
