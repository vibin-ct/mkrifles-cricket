"use client";

import { useEffect, useRef, useState } from "react";
import { emailFix, isEmail } from "@/lib/validate";

/** Email box that checks itself when you leave it: says what's wrong, and offers a fix for common slips (gmial.com). */
export default function EmailField({ start = "" }: { start?: string }) {
  const [v, setV] = useState(start);
  const [left, setLeft] = useState(false);
  const text = v.trim();
  const fix = left ? emailFix(text) : null;
  const bad = left && text !== "" && !isEmail(text);
  const box = useRef<HTMLInputElement>(null);
  // The form can't be sent while the address is wrong; putting it right (typing or tapping the fix) clears that.
  useEffect(() => box.current?.setCustomValidity(bad ? "Enter a valid email address, like name@gmail.com" : ""), [bad]);
  return (
    <div>
      <label htmlFor="email" className="label">Email</label>
      <input
        ref={box}
        id="email"
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        maxLength={254}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => setLeft(true)}
        aria-invalid={bad}
        aria-describedby="email-help"
        className={`field h-[50px] ${bad ? "!border-club-red" : ""}`}
      />
      <p id="email-help" aria-live="polite" className="ml-0.5 text-[13px]">
        {fix ? (
          <button type="button" onClick={() => setV(fix)} className="min-h-[36px] text-left text-club-ink2">
            Did you mean <b className="text-club">{fix}</b>?
          </button>
        ) : bad ? (
          <span className="mt-1 block text-club-red">Check your email. It should look like name@gmail.com</span>
        ) : null}
      </p>
    </div>
  );
}
