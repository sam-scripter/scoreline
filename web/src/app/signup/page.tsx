// /signup: step 1 of sign-up. Already logged in? Go to the account page instead.
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";
import { getCurrentUser } from "@/lib/session";

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/account");
  return (
    <PageShell title="Start your free 7-day trial">
      <p>Full access to every prediction for 7 days. No payment needed to start.</p>
      <SignupForm />
    </PageShell>
  );
}
