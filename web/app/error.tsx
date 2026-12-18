"use client";

import { useEffect, useState } from "react";
import { reportProblem } from "@/lib/report";
import { reloadIfOutdated } from "@/lib/version";

/** Shown if a page or a save fails. Reloads by itself when the cause is a newer version of the app. */
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    reloadIfOutdated().then((reloading) => {
      if (reloading) return;
      setChecking(false);
      reportProblem("screen", error);
    });
  }, [error]);
  return (
    <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-[22px] font-bold">{checking ? "Updating…" : "Something went wrong"}</h1>
      {!checking && (
        <>
          <p className="text-[15px] text-club-muted">Nothing was lost. Try again, or reload the app.</p>
          <div className="flex gap-2.5">
            <button className="btn-ghost" onClick={() => reset()}>Try again</button>
            <button className="btn-primary" onClick={() => location.reload()}>Reload</button>
          </div>
        </>
      )}
    </div>
  );
}
