import { redirect } from "next/navigation";
import { confirmPassword } from "@/app/actions";
import AuthCard from "@/components/AuthCard";
import { getMember } from "@/lib/members";
import { safeNext } from "@/lib/validate";

/** Admins type their password again before changing roles, removing members or making reset links. */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const m = await getMember();
  if (!m) redirect("/signin");
  const next = safeNext(sp.next || "/admin");
  return (
    <AuthCard title="Confirm it's you" sub="For changes to members and access, type your password again. You won't be asked again for 15 minutes.">
      <form action={confirmPassword} className="flex flex-col gap-3 text-left">
        <input type="hidden" name="next" value={next} />
        <input type="email" name="username" autoComplete="username" value={m.email} readOnly hidden />
        <div>
          <label htmlFor="pw" className="label">Your password</label>
          <input id="pw" name="password" type="password" autoComplete="current-password" required autoFocus maxLength={200} className="field h-[50px]" />
        </div>
        <button className="btn-primary h-[52px] text-base">Confirm</button>
      </form>
    </AuthCard>
  );
}
