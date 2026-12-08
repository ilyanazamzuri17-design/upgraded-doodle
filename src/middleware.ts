import { NextResponse, type NextRequest } from "next/server";

// Semakan ringan: tiada cookie sesi -> ke /login. Pengesahan penuh token dan
// peranan dibuat di pelayan dalam setiap halaman/tindakan.
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/login") || pathname.startsWith("/_next") || pathname === "/favicon.ico") return NextResponse.next();
  if (!req.cookies.get("arh_session")) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
