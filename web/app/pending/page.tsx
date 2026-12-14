import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import AuthCard from "@/components/AuthCard";
import { Pill } from "@/components/ui";
import { getMember, homeFor } from "@/lib/members";

export default async function PendingPage() {
  const m = await getMember();
  if (!m) redirect("/signin");
  if (m.status === "approved") redirect(homeFor(m));
  const first = m.name.split(" ")[0];
  const rejected = m.status === "rejected";
  return (
    <AuthCard
      title={rejected ? "Request not approved" : `Thanks, ${first}`}
      sub={
        rejected
          ? "A club admin didn't approve this account. If you think that's a mistake, speak to a committee member."
          : "Your request is with the club admin. You'll get in as soon as it's approved, usually within a day."
      }
    >
      <div>
        <Pill kind={rejected ? "red" : "due"}>{rejected ? "Not approved" : "Waiting for approval"}</Pill>
      </div>
      {!rejected && (
        <Link href="/pending" className="btn-ghost w-full">
          ↻ Check again
        </Link>
      )}
      <form action={signOut} className="text-[13px] text-club-muted">
        Signed in as {m.email} · <button className="font-semibold text-club">Sign out</button>
      </form>
    </AuthCard>
  );
}
