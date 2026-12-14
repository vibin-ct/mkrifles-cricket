import Image from "next/image";
import Link from "next/link";
import { unlock } from "@/app/actions";
import { Lock } from "@/components/Icons";
import { redirect } from "next/navigation";
import { TabBar } from "@/components/Shell";
import { getSettings } from "@/lib/auth";
import { accountsOn } from "@/lib/members";
import { safeNext } from "@/lib/validate";

const NAME: Record<string, string> = { app: "MK Rifles Cricket Club", nets: "Nets", admin: "Admin" };
const HELP: Record<string, string> = {
  app: "Sign in to continue.",
  nets: "Sessions, attendance and payments are for committee members. Captains can use Team without a password.",
  admin: "Teams, players, tournaments and passwords can only be changed with the admin password. This stops accidental edits.",
};

export default async function UnlockPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const area = ["app", "nets", "admin"].includes(sp.area) ? sp.area : "app";
  const next = sp.next || "/";
  // Once everyone has their own account, the shared passwords are gone: send people to sign in.
  if (accountsOn(await getSettings())) redirect(`/signin?next=${encodeURIComponent(safeNext(next))}`);
  return (
    <div className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center px-4 py-10 pb-32">
      <div className="glass animate-rise flex flex-col items-center gap-3.5 rounded-[28px] px-5 py-7 text-center">
        {area === "app" ? (
          <Image src="/icons/logo.png" alt="MK Rifles Cricket Club" width={96} height={91} priority />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-club text-onclub">
            <Lock className="h-8 w-8" />
          </div>
        )}
        <h1 className="text-xl font-bold">{area === "app" ? NAME.app : `${NAME[area]} is locked`}</h1>
        <p className="text-[15px] leading-relaxed text-club-ink2">{HELP[area]}</p>
        <form action={unlock} className="mt-1 flex w-full flex-col gap-3 text-left">
          <input type="hidden" name="area" value={area} />
          <input type="hidden" name="next" value={next} />
          <label htmlFor="pw" className="label -mb-1">
            {area === "admin" ? "Admin password" : area === "nets" ? "Nets password" : "Password"}
          </label>
          <input id="pw" name="password" type="password" autoComplete="current-password" required autoFocus className="field h-[50px] text-base" />
          <button className="btn-primary h-[52px] text-base">Unlock</button>
        </form>
        {area !== "app" && (
          <p className="text-[13px] text-club-muted">Locks again after 30 minutes without activity.</p>
        )}
      </div>
      <p className="mt-3 text-center text-[15px] text-club-muted">
        Have your own account?{" "}
        <Link href={`/signin?next=${encodeURIComponent(safeNext(next))}`} className="font-semibold text-club">Sign in</Link>
      </p>
      {area === "nets" && (
        <Link href="/team" className="btn-ghost mx-auto mt-4">
          Go to Team instead
        </Link>
      )}
      {area === "admin" && (
        <Link href="/" className="btn-ghost mx-auto mt-4">
          Back to home
        </Link>
      )}
      {area !== "app" && <TabBar section={area as "nets" | "admin"} />}
    </div>
  );
}
