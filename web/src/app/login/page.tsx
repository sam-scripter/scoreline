// /login?next=/somewhere: log in, then return to the page that asked for it.
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";
import { getCurrentUser } from "@/lib/session";

export default async function LoginPage(props: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/account");
  const { next } = await props.searchParams;
  return (
    <PageShell title="Log in">
      <LoginForm next={typeof next === "string" ? next : "/account"} />
    </PageShell>
  );
}
