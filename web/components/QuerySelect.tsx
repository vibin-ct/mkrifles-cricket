"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** A dropdown that changes one URL parameter (e.g. ?team=2), so the choice survives reloads and links. */
export default function QuerySelect({
  name,
  label,
  value,
  options,
  reset = [],
}: {
  name: string;
  label: string;
  value: string | number;
  options: { value: string | number; label: string }[];
  reset?: string[]; // other params to clear when this one changes
}) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const id = `qs-${name}`;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <select
        id={id}
        className="field font-semibold"
        value={String(value)}
        onChange={(e) => {
          const p = new URLSearchParams(sp.toString());
          p.set(name, e.target.value);
          for (const r of reset) p.delete(r);
          router.push(`${path}?${p.toString()}`, { scroll: false });
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
