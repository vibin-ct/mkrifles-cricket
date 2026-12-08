import Image from "next/image";
import Link from "next/link";
import { Calendar, Lock, Users } from "./Icons";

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
    { href: "/team/appearances", label: "Appearances" },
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
        <Image src="/icons/logo.png" alt="MK Rifles Cricket Club" width={44} height={42} className="h-11 w-11 object-contain" priority />
        <div className="flex-1">
          <div className="text-[13px] font-semibold uppercase tracking-wider text-club-muted">{EYEBROW[section]}</div>
          <h1 className="text-[34px] font-bold leading-[1.1] tracking-[-0.02em]">{TITLE[section]}</h1>
        </div>
      </header>

      {SUB[section].length > 0 && (
        <nav className="glass mb-4 flex gap-1 rounded-[14px] p-1" aria-label={`${TITLE[section]} sections`}>
          {SUB[section].map((s) => {
            const on = s.href === active;
            return (
              <Link
                key={s.href}
                href={s.href + qs}
                aria-current={on ? "page" : undefined}
                className={`flex h-9 flex-1 items-center justify-center rounded-[10px] text-[15px] font-semibold transition duration-150 ${
                  on ? "bg-white text-club shadow-sm" : "text-[#3F5247] hover:bg-white/50"
                }`}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
      )}

      <main className="animate-rise flex flex-col gap-4">{children}</main>

      <nav
        className="glass safe-bottom fixed inset-x-3 bottom-0 z-40 mx-auto mb-3 flex max-w-[536px] gap-1 rounded-3xl p-1.5 pb-1.5"
        aria-label="Main"
      >
        <Tab href="/nets" on={section === "nets"} label="Nets" icon={<Calendar className="h-[22px] w-[22px]" />} />
        <Tab href="/team" on={section === "team"} label="Team" icon={<Users className="h-[22px] w-[22px]" />} />
        <Tab href="/admin" on={section === "admin"} label="Admin" icon={<Lock className="h-[22px] w-[22px]" />} />
      </nav>
    </div>
  );
}

function Tab({ href, on, label, icon }: { href: string; on: boolean; label: string; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition duration-150 active:scale-95 ${
        on ? "bg-club/10 text-club" : "text-club-muted hover:bg-white/50"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}
