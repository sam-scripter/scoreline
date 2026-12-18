// /signup: create an account (email, phone, password) and start the 7-day trial.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/account-forms";
import { AuthShell } from "@/components/auth-shell";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Start your free trial" };

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/matches"); // already logged in
  return (
    <AuthShell title="Create your account" intro="7 days of Premium free. No card needed." wide>
      <SignupForm />
    </AuthShell>
  );
}
