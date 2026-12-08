import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, cookieOpts, fresh, read, sign } from "@/lib/session";

// On every page visit: drop idle unlocks and slide the 30-minute window for the ones still active.
export async function middleware(req: NextRequest) {
  const raw = req.cookies.get(COOKIE)?.value;
  if (!raw) return NextResponse.next();
  const s = fresh(await read(raw));
  const now = Date.now();
  if (s.nets) s.nets = now;
  if (s.admin) s.admin = now;
  const res = NextResponse.next();
  res.cookies.set(COOKIE, await sign(s), cookieOpts);
  return res;
}

export const config = {
  matcher: ["/((?!_next/|icons/|sw.js|manifest.webmanifest|favicon.ico).*)"],
};
