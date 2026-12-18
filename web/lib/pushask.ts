/** Has this phone been asked about notifications? The app asks once per phone, ever; after that it's the switch on Me. */
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

// The app asks once per phone, ever. After that, notifications are turned on from Me. Kept in storage and in a
// cookie, so it survives signing out and in, and other members signing in on the same phone.
const ASKED = "mkr-push-asked";
export const alreadyAsked = () => {
  if (get(ASKED) || get("mkr-push-later")) return true;
  try {
    return document.cookie.split("; ").includes(`${ASKED}=1`);
  } catch {
    return false;
  }
};
export const markAsked = () => {
  try {
    localStorage.setItem(ASKED, "1");
  } catch {}
  try {
    document.cookie = `${ASKED}=1; path=/; max-age=34560000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  } catch {}
};

