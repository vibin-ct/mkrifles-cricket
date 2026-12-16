import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import AuthCard from "@/components/AuthCard";
import { Pill } from "@/components/ui";
import { getMember, homeFor, waiting } from "@/lib/members";

export default async function PendingPage() {
  const m = await getMember();
  if (m?.status === "approved") redirect(homeFor(m));
  const state = m ? m.status : await waiting();
  if (!state) redirect("/signin");
  const rejected = state === "rejected";
  return (
    <AuthCard
      title={rejected ? "Request not approved" : "Request sent"}
      sub={
        rejected
          ? "A club admin didn't approve this account. If you think that's a mistake, speak to a committee member."
          : "Thanks! A club admin will check it, usually within a day. Just open the app again and you'll be let straight in."
      }
    >
      <div>
        <Pill kind={rejected ? "red" : "due"}>{rejected ? "Not approved" : "Waiting for approval"}</Pill>
      </div>
      {!rejected && (
        // A plain link: a real reload, never the copy of this page kept for quick tab changes.
        <a href="/pending" className="btn-ghost w-full">
          ↻ Check again
        </a>
      )}
      {m ? (
        <form action={signOut} className="text-[13px] text-club-muted">
          Signed in as {m.email} · <button className="font-semibold text-club">Sign out</button>
        </form>
      ) : (
        // Everyone sees this, so someone who forgot they had an account knows what to do, and nobody else learns of it.
        <p className="text-[14px] leading-relaxed text-club-muted">
          Had an account before?{" "}
          <Link href="/signin" className="font-semibold text-club">Sign in</Link> or{" "}
          <Link href="/forgot" className="font-semibold text-club">reset your password</Link>.
        </p>
      )}
    </AuthCard>
  );
}
