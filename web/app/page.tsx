import { redirect } from "next/navigation";
import { getSettings } from "@/lib/auth";
import { accountsOn, getMember, homeFor } from "@/lib/members";

/** Home: signed-in members go to their own start page; before accounts, everyone starts on Nets as today. */
export default async function Home() {
  const m = await getMember();
  if (m) redirect(homeFor(m));
  if (accountsOn(await getSettings())) redirect("/signin");
  redirect("/nets");
}
