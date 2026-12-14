import Link from "next/link";
import AuthCard from "@/components/AuthCard";

export default function ForgotPage() {
  return (
    <AuthCard
      title="Forgot your password?"
      sub="Ask a club admin for a reset link. They'll send it to you on WhatsApp. It works once and expires after 24 hours."
    >
      <Link href="/signin" className="btn-primary h-[52px] text-base">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
