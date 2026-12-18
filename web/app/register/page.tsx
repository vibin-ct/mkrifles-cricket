import Link from "next/link";
import { redirect } from "next/navigation";
import { register } from "@/app/actions";
import AuthCard from "@/components/AuthCard";
import EmailField from "@/components/EmailField";
import { getMember, homeFor } from "@/lib/members";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const m = await getMember();
  if (m) redirect(homeFor(m));
  return (
    <AuthCard
      title="Request access"
      sub="A club admin will check and approve you."
      below={
        <>
          Already have an account?{" "}
          <Link href="/signin" className="font-semibold text-club">
            Sign in
          </Link>
        </>
      }
    >
      <form action={register} className="flex flex-col gap-3 text-left">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="first" className="label">First name</label>
            <input id="first" name="first" autoComplete="given-name" autoCapitalize="words" required maxLength={50} defaultValue={sp.first ?? ""} className="field h-[50px]" />
          </div>
          <div>
            <label htmlFor="last" className="label">Last name <span className="font-normal">(optional)</span></label>
            <input id="last" name="last" autoComplete="family-name" autoCapitalize="words" maxLength={50} defaultValue={sp.last ?? ""} className="field h-[50px]" />
          </div>
        </div>
        <EmailField start={sp.email ?? ""} />
        <div>
          <label htmlFor="pw" className="label">Password</label>
          <input id="pw" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={200} className="field h-[50px]" />
          <p className="ml-0.5 mt-1 text-[13px] text-club-muted">At least 8 characters</p>
        </div>
        <div>
          <label htmlFor="phone" className="label">Phone (optional)</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={30} placeholder="For match-day messages" defaultValue={sp.phone ?? ""} className="field h-[50px]" />
        </div>
        <p className="rounded-2xl bg-club/[0.06] px-3.5 py-3 text-[13px] leading-relaxed text-club-ink2">
          <b>Your data:</b> we keep your name and email (and phone if you add it) only to run nets, teams and payments. Only the committee can see it. You can delete your account at any time.{" "}
          <Link href="/privacy" className="font-semibold text-club">Privacy notice</Link>
        </p>
        <button className="btn-primary h-[52px] text-base">Request access</button>
      </form>
    </AuthCard>
  );
}
