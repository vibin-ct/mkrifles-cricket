"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

/** After a save, bring the section that was just changed (?tab=players etc.) back into view. */
export default function ScrollToSection() {
  const tab = useSearchParams().get("tab");
  useEffect(() => {
    if (tab) document.getElementById(tab)?.scrollIntoView({ block: "start" });
  }, [tab]);
  return null;
}
