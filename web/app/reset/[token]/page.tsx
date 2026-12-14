import Link from "next/link";
import { resetWithLink } from "@/app/actions";
import AuthCard from "@/components/AuthCard";
import { resetTarget } from "@/lib/members";

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = await resetTarget(token);
  if (!target)
    return (
      <AuthCard title="This link doesn't work" sub="It has expired or was already used. Ask a club admin for a new one.">
        <Link href="/signin" className="btn-primary h-[52px] text-base">Back to sign in</Link>
      </AuthCard>
    );
  return (
    <AuthCard title="Set a new password" sub={`For ${target.email}`}>
      <form action={resetWithLink} className="flex flex-col gap-3 text-left">
        <input type="hidden" name="token" value={token} />
        {/* Lets the phone's password manager save the new password against the right account. */}
        <input type="email" name="username" autoComplete="username" value={target.email} readOnly hidden />
        <div>
          <label htmlFor="new" className="label">New password</label>
          <input id="new" name="new" type="password" autoComplete="new-password" required minLength={8} maxLength={200} className="field h-[50px]" />
        </div>
        <div>
          <label htmlFor="again" className="label">Again</label>
          <input id="again" name="again" type="password" autoComplete="new-password" required minLength={8} maxLength={200} className="field h-[50px]" />
        </div>
        <button className="btn-primary h-[52px] text-base">Save and sign in</button>
      </form>
    </AuthCard>
  );
}
