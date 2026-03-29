import { NextRequest, NextResponse } from "next/server";

const PROTECTED = ["/projects"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isProtected = PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (!isProtected) return NextResponse.next();

  // Token lives in localStorage (client-side only), so we can't check it here.
  // We rely on each page's client-side auth check (useAuth redirect) as primary guard.
  // This middleware handles the edge case of SSR/middleware-level cookie-based auth
  // if a "galaxyforge_token" cookie is ever set; otherwise passes through.
  const token = req.cookies.get("galaxyforge_token")?.value;
  if (!token) {
    // Let the client-side guard handle it — returning next() avoids a flash
    // for localStorage-based auth (cookie is not set).
    return NextResponse.next();
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/projects/:path*"],
};
