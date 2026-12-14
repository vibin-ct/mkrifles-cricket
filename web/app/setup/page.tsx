import Link from "next/link";
import { setupFirstAdmin } from "@/app/actions";
import AuthCard from "@/components/AuthCard";
import { hasAdminMember } from "@/lib/members";

/** Create the first admin account, using today's admin password. Closed once any admin account exists. */
export default async function SetupPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  if (await hasAdminMember())
    return (
      <AuthCard title="Set-up is done" sub="An admin account already exists. Sign in, or ask an admin to approve you.">
        <Link href="/signin" className="btn-primary h-[52px] text-base">Sign in</Link>
      </AuthCard>
    );
  return (
    <AuthCard title="Create the first admin" sub="One-time set-up. Use the current admin password to prove you're the club admin, then choose your own login.">
      <form action={setupFirstAdmin} className="flex flex-col gap-3 text-left">
        <div>
          <label htmlFor="ap" className="label">Current admin password</label>
          <input id="ap" name="admin_password" type="password" autoComplete="off" required maxLength={200} className="field h-[50px]" />
        </div>
        <div>
          <label htmlFor="name" className="label">Your full name</label>
          <input id="name" name="name" autoComplete="name" required maxLength={100} defaultValue={sp.name ?? ""} className="field h-[50px]" />
        </div>
        <div>
          <label htmlFor="email" className="label">Your email</label>
          <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} defaultValue={sp.email ?? ""} className="field h-[50px]" />
        </div>
        <div>
          <label htmlFor="pw" className="label">Your new password</label>
          <input id="pw" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={200} className="field h-[50px]" />
        </div>
        <div>
          <label htmlFor="again" className="label">Again</label>
          <input id="again" name="again" type="password" autoComplete="new-password" required minLength={8} maxLength={200} className="field h-[50px]" />
        </div>
        <button className="btn-primary h-[52px] text-base">Create admin account</button>
      </form>
    </AuthCard>
  );
}
