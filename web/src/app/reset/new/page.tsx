// /reset/new?token=...: forgot password, step 2 — the page the emailed link opens.
import Link from "next/link";
import { NewPasswordForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";
import { resetTokenIsValid } from "@/lib/reset-tokens";

export default async function NewPasswordPage(props: PageProps<"/reset/new">) {
  const { token } = await props.searchParams;
  const valid = typeof token === "string" && (await resetTokenIsValid(token));
  return (
    <PageShell title="Choose a new password">
      {valid ? (
        <NewPasswordForm token={token} />
      ) : (
        <p>
          This link has expired or was already used.{" "}
          <Link href="/reset" className="underline">Ask for a new one</Link>.
        </p>
      )}
    </PageShell>
  );
}
