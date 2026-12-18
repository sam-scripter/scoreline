// /reset/new?token=...: forgot password, step 2: the page the emailed link opens.
import type { Metadata } from "next";
import Link from "next/link";
import { NewPasswordForm } from "@/components/account-forms";
import { AuthShell } from "@/components/auth-shell";
import { resetTokenIsValid } from "@/lib/reset-tokens";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function NewPasswordPage(props: PageProps<"/reset/new">) {
  const { token } = await props.searchParams;
  const valid = typeof token === "string" && (await resetTokenIsValid(token));
  return (
    <AuthShell title="Choose a new password">
      {valid ? (
        <NewPasswordForm token={token} />
      ) : (
        <p>This link has expired or was already used. <Link href="/reset" className="font-semibold underline">Ask for a new one</Link>.</p>
      )}
    </AuthShell>
  );
}
