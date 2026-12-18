import Image from "next/image";
import Link from "next/link";
import { Ball, Calendar, Lock, Users } from "./Icons";
import { getSettings } from "@/lib/auth";
import { accountsOn, getMember, memberCan } from "@/lib/members";
import { vapid } from "@/lib/push";
import PushPrompt from "./PushPrompt";
import Segmented from "./Segmented";

type Section = "nets" | "team" | "admin" | "me" | "club" | "fixtures";
const SUB: Record<Section, { href: string; label: string }[]> = {
  nets: [
    { href: "/nets", label: "Sessions" },
    { href: "/nets/attendance", label: "Attendance" },
    { href: "/nets/dashboard", label: "Insights" },
  ],
  team: [
    { href: "/team", label: "Match days" },
    { href: "/team/xi", label: "Pick XI" },
    { href: "/team/appearances", label: "Games played" },
    { href: "/team/payments", label: "Payments" },
  ],
  admin: [
    { href: "/admin", label: "Manage" },
    { href: "/admin/activity", label: "Activity" },
  ],
  me: [],
  club: [
    { href: "/club", label: "Nets" },
    { href: "/club/matches", label: "Matches" },
    { href: "/club/payments", label: "Payments" },
  ],
  fixtures: [],
};
const EYEBROW: Record<Section, string> = { nets: "Committee", team: "Captains", admin: "Admin", me: "My account", club: "MK Rifles CC", fixtures: "My team" };
const TITLE: Record<Section, string> = { nets: "Nets", team: "Team", admin: "Admin", me: "Me", club: "My Club", fixtures: "Fixtures" };

export default function Shell({
  section,
  active,
  qs = "",
  eyebrow,
  children,
}: {
  section: Section;
  eyebrow?: string; // e.g. "Hi Ravi" on My Club
  active?: string;
  qs?: string; // carried to sub-tabs (e.g. ?team=2)
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[560px] px-4 pb-32 pt-[max(20px,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Image src="/icons/logo.png" alt="MK Rifles Cricket Club" width={56} height={56} className="h-14 w-14 object-contain opacity-95" priority />
        <div className="flex-1">
          <div className="text-[14px] font-semibold text-club-muted">{eyebrow ?? EYEBROW[section]}</div>
          <h1 className="text-[34px] font-bold leading-[1.2] text-club-head">{TITLE[section]}</h1>
        </div>
      </header>

      {SUB[section].length > 0 && (
        <Segmented label={`${TITLE[section]} sections`} items={SUB[section].map((s) => ({ href: s.href + qs, label: s.label }))} />
      )}

      <main className="flex flex-col gap-4">{children}</main>

      <TabBar section={section} />
      {section !== "me" && <AskPush />}
    </div>
  );
}

/** Approved members are asked to allow notifications when they open the app (Me has its own switch). */
async function AskPush() {
  const m = await getMember();
  const key = vapid()?.publicKey;
  return m?.status === "approved" && key ? <PushPrompt publicKey={key} member={m.id} /> : null;
}

/** Bottom tab bar. Also shown on the password screens, so there is always a way back. */
export async function TabBar({ section }: { section?: Section }) {
  // Before accounts (nobody signed in): the three tabs as today.
  // Signed-in members: My Club first, then the areas their roles open, then Me (5 tabs at most, for an admin).
  const [m, cfg] = await Promise.all([getMember(), getSettings()]);
  const personal = Boolean(m) || accountsOn(cfg);
  const ic = "h-[22px] w-[22px]";
  const all = {
    club: <Tab key="club" href="/club" on={section === "club"} label="My Club" icon={<Home className={ic} />} />,
    nets: <Tab key="nets" href="/nets" on={section === "nets"} label="Nets" icon={<Calendar className={ic} />} />,
    team: <Tab key="team" href="/team" on={section === "team"} label="Team" icon={<Users className={ic} />} />,
    admin: <Tab key="admin" href="/admin" on={section === "admin"} label="Admin" icon={<Lock className={ic} />} />,
    fixtures: <Tab key="fixtures" href="/fixtures" on={section === "fixtures"} label="Fixtures" icon={<Ball className={ic} color="currentColor" />} />,
    me: <Tab key="me" href="/me" on={section === "me"} label="Me" icon={<Person className={ic} />} />,
  };
  let tabs: (keyof typeof all)[];
  if (!personal) tabs = ["nets", "team", "admin"];
  else if (!m || m.status !== "approved") tabs = ["me"];
  else {
    tabs = ["club", ...(["nets", "team", "admin"] as const).filter((g) => memberCan(m, g))];
    tabs.push("me"); // My Club holds both the Nets and Matches tabs, so no separate Fixtures tab
  }
  return (
    <nav className="glass-bar safe-bottom fixed inset-x-3 bottom-0 z-40 mx-auto mb-3 flex max-w-[536px] gap-1 rounded-3xl p-1.5 pb-1.5" aria-label="Main">
      {tabs.map((k) => all[k])}
    </nav>
  );
}

function Tab({ href, on, label, icon }: { href: string; on: boolean; label: string; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex h-[52px] flex-1 flex-col items-center justify-center gap-[3px] rounded-[22px] text-[10px] font-medium tracking-[0.1px] transition-colors duration-200 active:opacity-60 ${
        on ? "bg-[rgba(118,118,128,0.12)] dark:rounded-[26px] dark:bg-[rgba(20,184,166,0.16)] font-semibold text-club" : "text-[#8E8E93] dark:text-[#C3CCCB]"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}

const Person = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className={className} aria-hidden>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" />
  </svg>
);

const Home = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  </svg>
);
