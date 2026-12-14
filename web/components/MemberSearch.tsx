"use client";

import { useState } from "react";

/** Filters the Members list as you type (name, email, role or linked player). Works on the rows already on the page. */
export default function MemberSearch() {
  const [none, setNone] = useState(false);
  const filter = (e: React.ChangeEvent<HTMLInputElement>) => {
    const q = e.target.value.trim().toLowerCase();
    const rows = document.querySelectorAll<HTMLElement>("#members [data-member]");
    let shown = 0;
    rows.forEach((r) => {
      const hit = !q || (r.querySelector("summary")?.textContent ?? "").toLowerCase().includes(q);
      r.hidden = !hit;
      if (hit) shown++;
    });
    setNone(rows.length > 0 && shown === 0);
  };
  return (
    <div className="px-4 pb-2 pt-1">
      <input type="search" onChange={filter} placeholder="Search name, email or role" aria-label="Search members" className="field" autoComplete="off" />
      {none && <p className="pt-2 text-[14px] text-club-muted">No members match.</p>}
    </div>
  );
}
