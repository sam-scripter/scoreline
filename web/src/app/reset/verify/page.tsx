// /reset/verify?phone=+2547...: forgot password, step 2.
import { redirect } from "next/navigation";
import { ResetVerifyForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";
import { maskPhone, normalizeKenyanPhone } from "@/lib/phone";

export default async function ResetVerifyPage(props: PageProps<"/reset/verify">) {
  const { phone: raw } = await props.searchParams;
  const phone = normalizeKenyanPhone(typeof raw === "string" ? raw : "");
  if (!phone) redirect("/reset");
  return (
    <PageShell title="Choose a new password">
      {/* Same wording whether or not the number has an account (see requestResetCode). */}
      <p>If {maskPhone(phone)} has an account, we sent it a 6-digit code.</p>
      <ResetVerifyForm phone={phone} />
    </PageShell>
  );
}
