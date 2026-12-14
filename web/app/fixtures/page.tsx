import { redirect } from "next/navigation";

/** Fixtures now lives in My Club › Matches. */
export default function FixturesPage() {
  redirect("/club/matches");
}
