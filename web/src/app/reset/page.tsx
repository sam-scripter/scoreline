// /reset: forgot password, step 1: ask for a reset link by email.
import type { Metadata } from "next";
import { ResetRequestForm } from "@/components/account-forms";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Reset your password" };

export default function ResetPage() {
  return (
    <AuthShell title="Forgot your password?" intro="Enter your account’s email and we’ll send you a link to choose a new one.">
      <ResetRequestForm />
    </AuthShell>
  );
}
