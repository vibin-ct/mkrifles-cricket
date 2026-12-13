import Image from "next/image";
import Link from "next/link";
import { Calendar, Lock, Users } from "./Icons";
import Segmented from "./Segmented";

type Section = "nets" | "team" | "admin";
const SUB: Record<Section, { href: string; label: string }[]> = {
  nets: [
    { href: "/nets", label: "Sessions" },
    { href: "/nets/attendance", label: "Attendance" },
    { href: "/nets/dashboard", label: "Dashboard" },
  ],
  team: [
    { href: "/team", label: "Match days" },
    { href: "/team/xi", label: "Pick XI" },
    { href: "/team/appearances", label: "Games played" },
  ],
  admin: [],
};
const EYEBROW: Record<Section, string> = { nets: "Committee", team: "Captains", admin: "Admin" };
const TITLE: Record<Section, string> = { nets: "Nets", team: "Team", admin: "Admin" };

export default function Shell({
  section,
  active,
  qs = "",
  children,
}: {
  section: Section;
  active?: string;
  qs?: string; // carried to sub-tabs (e.g. ?team=2)
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[560px] px-4 pb-32 pt-[max(20px,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Image src="/icons/logo.png" alt="MK Rifles Cricket Club" width={56} height={56} className="h-14 w-14 object-contain opacity-95" priority />
        <div className="flex-1">
          <div className="text-[13px] font-semibold uppercase tracking-wider text-club-muted">{EYEBROW[section]}</div>
          <h1 className="text-[34px] font-bold leading-[1.2]">{TITLE[section]}</h1>
        </div>
      </header>

      {SUB[section].length > 0 && (
        <Segmented label={`${TITLE[section]} sections`} items={SUB[section].map((s) => ({ href: s.href + qs, label: s.label }))} />
      )}

      <main className="flex flex-col gap-4">{children}</main>

      <TabBar section={section} />
    </div>
  );
}

/** Bottom tab bar. Also shown on the password screens, so there is always a way back. */
export function TabBar({ section }: { section?: Section }) {
  return (
      <nav
        className="glass-bar safe-bottom fixed inset-x-3 bottom-0 z-40 mx-auto mb-3 flex max-w-[536px] gap-1 rounded-3xl p-1.5 pb-1.5"
        aria-label="Main"
      >
        <Tab href="/nets" on={section === "nets"} label="Nets" icon={<Calendar className="h-[22px] w-[22px]" />} />
        <Tab href="/team" on={section === "team"} label="Team" icon={<Users className="h-[22px] w-[22px]" />} />
        <Tab href="/admin" on={section === "admin"} label="Admin" icon={<Lock className="h-[22px] w-[22px]" />} />
      </nav>
  );
}

function Tab({ href, on, label, icon }: { href: string; on: boolean; label: string; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex h-[52px] flex-1 flex-col items-center justify-center gap-[3px] rounded-[22px] text-[10px] font-medium tracking-[0.1px] transition-colors duration-200 active:opacity-60 ${
        on ? "bg-[rgba(118,118,128,0.12)] dark:rounded-[26px] dark:bg-[rgba(255,255,255,0.1)] font-semibold text-club dark:text-[#fff]" : "text-[#8E8E93] dark:text-[#C3CCCB]"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}
