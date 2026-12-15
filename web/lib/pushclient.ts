/** Browser side of notifications, shared by the prompt (PushPrompt) and the switch on Me (PushToggle). */
import { savePushSubscription } from "@/app/actions";

// "Off" is remembered on the phone, so the app never asks or turns notifications back on against the player's choice.
const OFF = "mkr-push-off";
const LATER = "mkr-push-later";
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const put = (k: string, v: string | null) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {}
};
export const turnedOff = () => get(OFF) === "1";
export const setTurnedOff = (off: boolean) => put(OFF, off ? "1" : null);
export const askLater = (days: number) => put(LATER, String(Date.now() + days * 864e5));
export const waiting = () => Number(get(LATER) ?? 0) > Date.now();

export const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const keyBytes = (b64u: string) => {
  const s = atob(b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** Register this phone for the signed-in member. Permission must already be granted. Returns an error text, or null. */
export async function register(publicKey: string): Promise<string | null> {
  const reg = await navigator.serviceWorker.ready;
  const had = await reg.pushManager.getSubscription();
  const sub = had ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const r = await savePushSubscription(JSON.parse(JSON.stringify(sub)));
  if (r.ok) return null;
  if (!had) await sub.unsubscribe();
  return r.error ?? "Couldn't turn on notifications.";
}

/** Ask the phone for permission, then register. Call straight from a tap: iPhones refuse to ask otherwise. */
export async function turnOnPush(publicKey: string): Promise<{ state: "on" | "off" | "blocked"; error?: string }> {
  try {
    const p = await Notification.requestPermission();
    if (p === "denied") return { state: "blocked" };
    if (p !== "granted") return { state: "off" }; // closed without choosing
    const error = await register(publicKey);
    if (error) return { state: "off", error };
    setTurnedOff(false);
    return { state: "on" };
  } catch {
    return { state: "off", error: "Couldn't turn on notifications on this phone." };
  }
}
