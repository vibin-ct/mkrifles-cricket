import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, cookieOpts, fresh, MEMBER_COOKIE, memberCookieOpts, read, readData, sign } from "@/lib/session";

// On every page visit: drop idle unlocks and slide the 30-minute window for the ones still active,
// and keep a personal sign-in going for another 6 months.
export async function middleware(req: NextRequest) {
  const raw = req.cookies.get(COOKIE)?.value;
  const member = req.cookies.get(MEMBER_COOKIE)?.value;
  if (!raw && !member) return NextResponse.next();
  const res = NextResponse.next();
  if (raw) {
    const s = fresh(await read(raw));
    const now = Date.now();
    if (s.nets) s.nets = now;
    if (s.admin) s.admin = now;
    res.cookies.set(COOKIE, await sign(s), cookieOpts);
  }
  // Only a genuine cookie is renewed; the server still checks it against the database on every page.
  if (member && typeof (await readData(member)).m === "number") res.cookies.set(MEMBER_COOKIE, member, memberCookieOpts);
  return res;
}

export const config = {
  // api/club/ is the live "who's available" check: it runs by itself, so it must not count as activity (or cost a step).
  matcher: ["/((?!_next/|api/club/|icons/|sw.js|manifest.webmanifest|favicon.ico).*)"],
};
