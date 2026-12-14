"use client";

import { useEffect, useState } from "react";
import { removePushSubscription, savePushSubscription } from "@/app/actions";

type State = "loading" | "unsupported" | "iphone-browser" | "blocked" | "off" | "on" | "busy";

const keyBytes = (b64u: string) => {
  const s = atob(b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** "Turn on notifications" for this phone. iPhones only allow it in the home-screen app. */
export default function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
        return setState(ios && !standalone ? "iphone-browser" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.ready;
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const turnOn = async () => {
    setErr("");
    setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) });
      const r = await savePushSubscription(JSON.parse(JSON.stringify(sub)));
      if (!r.ok) {
        await sub.unsubscribe();
        setErr(r.error ?? "Couldn't turn on notifications.");
        return setState("off");
      }
      setState("on");
    } catch {
      setErr("Couldn't turn on notifications on this phone.");
      setState("off");
    }
  };
  const turnOff = async () => {
    setState("busy");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await removePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
  };

  const text: Record<State, string> = {
    loading: "Checking…",
    unsupported: "This browser can't show notifications.",
    "iphone-browser": "On iPhone, add the app to your Home Screen first, then open it from there and turn notifications on.",
    blocked: "Notifications are blocked for this app. Allow them in your phone's settings, then come back.",
    off: "Get a notification when a nets session is booked.",
    on: "On for this phone. You'll hear when a nets session is booked.",
    busy: "One moment…",
  };
  return (
    <section className="glass flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[16px] font-semibold">Notifications</span>
        {state === "on" && <span className="text-[14px] font-semibold text-club">On</span>}
      </div>
      <p className="text-[14px] text-club-muted">{publicKey ? text[state] : "Notifications aren't set up on this server yet."}</p>
      {publicKey && state === "off" && (
        <button className="btn-primary" onClick={turnOn}>
          Turn on notifications
        </button>
      )}
      {publicKey && state === "on" && (
        <button className="btn-ghost" onClick={turnOff}>
          Turn off for this phone
        </button>
      )}
      {err && <p className="text-[14px] font-semibold text-club-red" role="alert">{err}</p>}
    </section>
  );
}
