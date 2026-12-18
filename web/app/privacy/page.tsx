import Link from "next/link";
import AuthCard from "@/components/AuthCard";

export default function PrivacyPage() {
  const li = "text-[15px] leading-relaxed text-club-ink2";
  return (
    <AuthCard title="Privacy notice" sub="MK Rifles Cricket Club · how this app uses your data">
      <ul className="flex list-disc flex-col gap-2 pl-5">
        <li className={li}><b>What we keep:</b> your name, email, phone (if you add it) and a scrambled copy of your password we can&apos;t read. Plus nets attendance, payments and match appearances.</li>
        <li className={li}><b>App use:</b> which screens you open each day and any errors you hit, so we can fix problems and see if the app is useful. Only admins see it. Daily use is deleted after 13 months, errors after 6.</li>
        <li className={li}><b>Why:</b> to run club nets, teams and fees (legitimate interest of a members&apos; club).</li>
        <li className={li}><b>Who sees it:</b> only club committee members with access. Teammates who are also available can see your name on a session. It isn&apos;t sold or shared with anyone else.</li>
        <li className={li}><b>Where:</b> a secure database (Supabase, Frankfurt, EU) and the app host (Vercel).</li>
        <li className={li}><b>How long:</b> while you&apos;re a member. Delete your account any time from Me; ask the committee to remove your history too.</li>
        <li className={li}><b>Your rights:</b> see, correct or delete your data by asking a committee member. You can also complain to the ICO (ico.org.uk).</li>
      </ul>
      <Link href="/" className="btn-ghost">Back</Link>
    </AuthCard>
  );
}
