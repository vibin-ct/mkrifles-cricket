export function Card({ children, className = "", tight = false }: { children: React.ReactNode; className?: string; tight?: boolean }) {
  return <section className={`glass ${tight ? "p-0 overflow-hidden" : "p-4"} ${className}`}>{children}</section>;
}

const KIND: Record<string, string> = {
  paid: "bg-[#DCF2E3] text-[#0F5132] dark:bg-[#183D28] dark:text-[#8FE0AE]",
  due: "bg-[#FDE8D7] text-[#8A3B12] dark:bg-[#4A2915] dark:text-[#F7B488]",
  part: "bg-[#FFF1C2] text-[#6B4E00] dark:bg-[#433710] dark:text-[#F2D27A]",
  grey: "bg-[#E6EAE8] text-[#46524B] dark:bg-[#2C3530] dark:text-[#B9C5BD]",
  blue: "bg-[#E3ECF7] text-[#1E4A7A] dark:bg-[#1A3150] dark:text-[#A3C7F2]",
  red: "bg-[#FBE2DF] text-[#8E1E17] dark:bg-[#4C1E1A] dark:text-[#FF9E95]",
};
export function Pill({ kind, children }: { kind: keyof typeof KIND | string; children: React.ReactNode }) {
  return <span className={`pill ${KIND[kind] ?? KIND.grey}`}>{children}</span>;
}

export function Metric({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "green" | "red" | "amber" }) {
  const c = tone === "green" ? "text-club" : tone === "red" ? "text-club-red" : tone === "amber" ? "text-[#8A3B12] dark:text-[#F7B488]" : "";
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

const BAR = { green: "bg-club", amber: "bg-[#C2410C]", orange: "bg-[#F5820B] dark:bg-[#E3A064]", red: "bg-[#D92D20] dark:bg-[#E07870]" } as const;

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
