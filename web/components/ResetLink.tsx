"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { makeResetLink } from "@/app/actions";

/** Make a one-time reset link for a member and send it on WhatsApp (or copy it). */
export default function ResetLink({ id, name }: { id: number; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ url: string; phone?: string } | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  async function make() {
    setBusy(true);
    setErr("");
    try {
      const r = await makeResetLink(id);
      if (r.confirm) return router.push(`/confirm?next=${encodeURIComponent("/admin?tab=members")}`);
      if (!r.ok || !r.url) return setErr(r.error ?? "Couldn't make a link.");
      setLink({ url: r.url, phone: r.phone });
    } catch {
      setErr("Couldn't make a link. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!link)
    return (
      <div className="flex flex-col gap-1">
        <button type="button" onClick={make} disabled={busy} className="btn-ghost w-full">
          {busy ? "Making link…" : "Send password reset link"}
        </button>
        {err && <p className="text-[13px] text-[#BE123C] dark:text-[#FB7185]">{err}</p>}
      </div>
    );

  const first = name.split(" ")[0];
  const text = `Hi ${first}, here's your MK Rifles app password reset link. It works once and expires in 24 hours: ${link.url}`;
  const digits = (link.phone ?? "").replace(/\D/g, "");
  const intl = digits.startsWith("0") ? `44${digits.slice(1)}` : digits;
  const wa = `https://wa.me/${intl.length >= 8 ? intl : ""}?text=${encodeURIComponent(text)}`;
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-club/[0.06] p-3">
      <p className="break-all font-mono text-[12px] text-club-ink2">{link.url}</p>
      <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-primary !bg-[#25D366] !text-[#052e16]">
        Send via WhatsApp{intl.length >= 8 ? "" : " (choose chat)"}
      </a>
      <button
        type="button"
        className="btn-ghost"
        onClick={async () => {
          await navigator.clipboard?.writeText(link.url).catch(() => {});
          setCopied(true);
        }}
      >
        {copied ? "Copied ✓" : "Copy link"}
      </button>
      <p className="text-[12px] text-club-muted">Works once · expires in 24 hours · only send it to {first}</p>
    </div>
  );
}
