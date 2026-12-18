// /login?next=/somewhere: log in, then return to the page that asked for it.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/account-forms";
import { AuthShell } from "@/components/auth-shell";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage(props: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/matches");
  const { next } = await props.searchParams;
  return (
    <AuthShell title="Welcome back" intro="Log in to see this week’s numbers.">
      <LoginForm next={typeof next === "string" ? next : "/matches"} />
    </AuthShell>
  );
}
