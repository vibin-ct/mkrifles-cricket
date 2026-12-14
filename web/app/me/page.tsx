import Link from "next/link";
import { changeMyPassword, deleteMyAccount, signOut, updateMe } from "@/app/actions";
import PushToggle from "@/components/PushToggle";
import Shell from "@/components/Shell";
import { Pill } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { myPlayer } from "@/lib/me";
import { getMember } from "@/lib/members";
import { vapid } from "@/lib/push";

export default async function MePage() {
  await requireArea("app", "/me");
  const m = await getMember();
  if (!m)
    return (
      <Shell section="me">
        <div className="glass flex flex-col gap-3 p-5">
          <p className="text-[15px] text-club-ink2">You&apos;re using the shared club password. Create your own account to get your own area.</p>
          <Link href="/signin" className="btn-primary">Sign in</Link>
          <Link href="/register" className="btn-ghost">Request access</Link>
        </div>
      </Shell>
    );
  const p = m.player_id ? await myPlayer(m.player_id) : null;
  const roles = [m.is_admin && "Admin", m.is_nets && "Nets manager", m.is_captain && "Captain"].filter(Boolean) as string[];
  return (
    <Shell section="me">
      <div className="glass flex items-center gap-3 p-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-club/15 text-[17px] font-bold text-club">
          {m.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[17px] font-semibold">{m.name}</div>
          <div className="truncate text-[14px] text-club-muted">{m.email}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 px-1">
        {roles.length ? roles.map((r) => <Pill key={r} kind="teal">{r}</Pill>) : <Pill kind="grey">Player</Pill>}
        {p ? <Pill kind="paid">{p.team}</Pill> : <Pill kind="due">Not in a team yet</Pill>}
      </div>

      {m.status === "approved" && <PushToggle publicKey={vapid()?.publicKey ?? null} />}

      <details className="glass">
        <summary className="cursor-pointer list-none px-4 py-3.5 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">My details</summary>
        <form action={updateMe} className="flex flex-col gap-2.5 px-4 pb-4">
          <label className="label" htmlFor="nm">Full name</label>
          <input id="nm" name="name" required maxLength={100} defaultValue={m.name} autoComplete="name" className="field" />
          <label className="label" htmlFor="ph">Phone</label>
          <input id="ph" name="phone" type="tel" maxLength={30} defaultValue={m.phone} autoComplete="tel" className="field" />
          <button className="btn-primary">Save</button>
        </form>
      </details>

      <details className="glass">
        <summary className="cursor-pointer list-none px-4 py-3.5 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">Change password</summary>
        <form action={changeMyPassword} className="flex flex-col gap-2.5 px-4 pb-4">
          <input type="email" name="username" autoComplete="username" value={m.email} readOnly hidden />
          <input name="current" type="password" autoComplete="current-password" required maxLength={200} placeholder="Current password" aria-label="Current password" className="field" />
          <input name="new" type="password" autoComplete="new-password" required minLength={8} maxLength={200} placeholder="New password (8+ characters)" aria-label="New password" className="field" />
          <input name="again" type="password" autoComplete="new-password" required minLength={8} maxLength={200} placeholder="New password again" aria-label="New password again" className="field" />
          <button className="btn-primary">Save password</button>
          <p className="text-[13px] text-club-muted">Other phones and computers will be signed out.</p>
        </form>
      </details>

      <form action={signOut}>
        <button className="btn-ghost w-full">Sign out</button>
      </form>

      <details className="glass">
        <summary className="cursor-pointer list-none px-4 py-3.5 text-[15px] font-semibold text-[#BE123C] dark:text-[#FB7185] [&::-webkit-details-marker]:hidden">Delete my account</summary>
        <form action={deleteMyAccount} className="flex flex-col gap-2.5 px-4 pb-4">
          <p className="text-[14px] text-club-ink2">Removes your login, email and phone. Your nets and match history stay with the club under your player name.</p>
          <input name="password" type="password" autoComplete="current-password" required maxLength={200} placeholder="Your password" aria-label="Your password" className="field" />
          <button className="btn-ghost text-[#BE123C] dark:text-[#FB7185]">Delete my account</button>
        </form>
      </details>
      <div className="flex justify-center gap-5">
        <Link href="/privacy" className="text-[14px] font-semibold text-club">Privacy notice</Link>
        {/* A plain link (not client navigation), so the browser downloads the file. */}
        <a href="/api/me/export" download className="text-[14px] font-semibold text-club">Download my data</a>
      </div>
    </Shell>
  );
}
