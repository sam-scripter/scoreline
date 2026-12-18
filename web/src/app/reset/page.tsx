// /reset: forgot password, step 1 — ask for a reset link by email.
import { ResetRequestForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";

export default function ResetPage() {
  return (
    <PageShell title="Forgot your password?">
      <p>Enter your account&apos;s email and we&apos;ll send you a link to choose a new one.</p>
      <ResetRequestForm />
    </PageShell>
  );
}
