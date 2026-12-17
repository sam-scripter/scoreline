// /reset: forgot password, step 1.
import { ResetForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";

export default function ResetPage() {
  return (
    <PageShell title="Reset your password">
      <p>Enter your number and we&apos;ll text you a code.</p>
      <ResetForm />
    </PageShell>
  );
}
