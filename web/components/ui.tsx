export function Card({ children, className = "", tight = false }: { children: React.ReactNode; className?: string; tight?: boolean }) {
  return <section className={`glass ${tight ? "p-0 overflow-hidden" : "p-4"} ${className}`}>{children}</section>;
}

/** One badge palette everywhere: teal = upcoming/open/regular/selected, emerald = paid/full XI,
 *  amber = payments due/occasional/due a game, crimson = rare/overdue. */
const KIND: Record<string, string> = {
  teal: "bg-[#CCFBF1] text-[#0F766E] dark:bg-[rgba(20,184,166,0.18)] dark:text-[#5EEAD4]",
  paid: "bg-[#DCFCE7] text-[#15803D] dark:bg-[rgba(34,197,94,0.16)] dark:text-[#4ADE80]",
  due: "bg-[#FEF3C7] text-[#B45309] dark:bg-[rgba(245,158,11,0.16)] dark:text-[#FBBF24]",
  part: "bg-[#FEF3C7] text-[#B45309] dark:bg-[rgba(245,158,11,0.16)] dark:text-[#FBBF24]",
  red: "bg-[#FFE4E6] text-[#BE123C] dark:bg-[rgba(244,63,94,0.16)] dark:text-[#FB7185]",
  grey: "bg-[#E9EEEC] text-[#46524B] dark:bg-[#2C3530] dark:text-[#B9C5BD]",
  blue: "bg-[#CCFBF1] text-[#0F766E] dark:bg-[rgba(20,184,166,0.18)] dark:text-[#5EEAD4]", // = teal
};
export function Pill({ kind, children }: { kind: keyof typeof KIND | string; children: React.ReactNode }) {
  return <span className={`pill ${KIND[kind] ?? KIND.grey}`}>{children}</span>;
}

export function Metric({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "green" | "red" | "amber" }) {
  const c = tone === "green" ? "text-club" : tone === "red" ? "text-club-red" : tone === "amber" ? "text-[#B45309] dark:text-[#FBBF24]" : "";
  return (
    <div className="rounded-2xl border border-white/90 bg-white/65 px-3.5 py-3">
      <div className="text-[13px] font-semibold text-club-muted">{label}</div>
      <div className={`mt-0.5 text-[22px] font-bold tabular-nums ${c}`}>{value}</div>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between px-1 pt-1">
      <h2 className="h2">{children}</h2>
      {right && <span className="text-[13px] text-club-muted">{right}</span>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="glass px-4 py-6 text-center text-[15px] text-club-muted">{children}</div>;
}

export function DateBlock({ mon, day, muted = false }: { mon: string; day: string; muted?: boolean }) {
  return (
    <div className={`w-12 shrink-0 text-center ${muted ? "text-club-soft" : ""}`}>
      <div className={`text-[11px] font-bold uppercase ${muted ? "" : "text-club-red"}`}>{mon}</div>
      <div className="text-[22px] font-bold leading-tight">{day}</div>
    </div>
  );
}

const BAR = { green: "bg-club", amber: "bg-[#F59E0B]", orange: "bg-[#F59E0B]", red: "bg-[#F43F5E]" } as const;

export function Bar({ pct, tone = "green" }: { pct: number; tone?: keyof typeof BAR }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-club/10">
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${BAR[tone]}`}
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  );
}
