// /signup: create an account (email, phone, password) and start the 7-day trial.
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";
import { getCurrentUser } from "@/lib/session";

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/account"); // already logged in
  return (
    <PageShell title="Create your account">
      <p>7 days of Premium free. No card needed.</p>
      <SignupForm />
    </PageShell>
  );
}
