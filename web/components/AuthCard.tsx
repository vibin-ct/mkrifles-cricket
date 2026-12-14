import Image from "next/image";

/** The centred card used by sign-in, request access and the other account screens (same look as the unlock screen). */
export default function AuthCard({ title, sub, logo = false, children, below }: { title: string; sub?: React.ReactNode; logo?: boolean; children: React.ReactNode; below?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center px-4 py-10">
      <div className="glass animate-rise flex flex-col gap-3.5 rounded-[28px] px-5 py-7">
        {logo && (
          <div className="flex justify-center">
            <Image src="/icons/logo.png" alt="MK Rifles Cricket Club" width={96} height={91} priority />
          </div>
        )}
        <div className={logo ? "text-center" : ""}>
          <h1 className="text-[22px] font-bold text-club-head">{title}</h1>
          {sub && <p className="mt-1 text-[15px] leading-relaxed text-club-ink2">{sub}</p>}
        </div>
        {children}
      </div>
      {below && <div className="mt-4 text-center text-[15px] text-club-muted">{below}</div>}
    </div>
  );
}
