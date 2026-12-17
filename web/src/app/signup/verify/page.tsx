// /signup/verify?phone=+2547...: step 2 of sign-up, after the SMS code was sent.
import { redirect } from "next/navigation";
import { SignupVerifyForm } from "@/components/account-forms";
import { PageShell } from "@/components/page-shell";
import { maskPhone, normalizeKenyanPhone } from "@/lib/phone";

export default async function SignupVerifyPage(props: PageProps<"/signup/verify">) {
  // In this Next.js version searchParams is a Promise and must be awaited.
  const { phone: raw } = await props.searchParams;
  const phone = normalizeKenyanPhone(typeof raw === "string" ? raw : "");
  if (!phone) redirect("/signup");
  return (
    <PageShell title="Check your phone">
      <p>We sent a 6-digit code to {maskPhone(phone)}. It expires in 10 minutes.</p>
      <SignupVerifyForm phone={phone} />
    </PageShell>
  );
}
