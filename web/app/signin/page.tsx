import Link from "next/link";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions";
import AuthCard from "@/components/AuthCard";
import { getMember, homeFor } from "@/lib/members";
import { safeNext } from "@/lib/validate";

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const m = await getMember();
  if (m) redirect(homeFor(m));
  const next = safeNext(sp.next || "/");
  return (
    <AuthCard
      logo
      title="MK Rifles Cricket Club"
      sub="Sign in to continue"
      below={
        <>
          New to the app?{" "}
          <Link href="/register" className="font-semibold text-club">
            Request access
          </Link>
        </>
      }
    >
      <form action={signIn} className="flex flex-col gap-3 text-left">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" inputMode="email" required maxLength={254} defaultValue={sp.email ?? ""} className="field h-[50px]" />
        </div>
        <div>
          <label htmlFor="pw" className="label">Password</label>
          <input id="pw" name="password" type="password" autoComplete="current-password" required maxLength={200} className="field h-[50px]" />
        </div>
        <button className="btn-primary h-[52px] text-base">Sign in</button>
        <Link href="/forgot" className="text-center text-[15px] font-semibold text-club">
          Forgot password?
        </Link>
      </form>
    </AuthCard>
  );
}
