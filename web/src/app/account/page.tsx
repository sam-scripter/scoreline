// /account: who you are, your plan, and how long it lasts. Requires login.
import { logout } from "@/app/actions/auth";
import { PageShell } from "@/components/page-shell";
import { daysLeft, FAMILY_LABELS, getAccess } from "@/lib/access";
import { maskPhone } from "@/lib/phone";
import { requireUser } from "@/lib/session";

export default async function AccountPage() {
  const user = await requireUser("/account");
  const access = await getAccess(user.id);
  const days = daysLeft(access);

  return (
    <PageShell title="Your account">
      <p>Logged in as {user.email}</p>
      <p className="text-sm">Phone for M-Pesa: {maskPhone(user.phone)}</p>

      <section className="space-y-2 rounded border border-gray-300 p-4">
        <h2 className="font-semibold">
          {access.status === "trialing" ? `${access.planName} trial` : `${access.planName} plan`}
        </h2>
        {access.status === "free" ? (
          <p>You&apos;re on the free plan. Paid plans arrive soon.</p>
        ) : (
          <p>
            {days} {days === 1 ? "day" : "days"} left, until{" "}
            {access.accessUntil!.toLocaleDateString("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" })}.
          </p>
        )}
        <p className="text-sm">Includes:</p>
        <ul className="list-disc pl-5 text-sm">
          {access.families.map((f) => <li key={f}>{FAMILY_LABELS[f] ?? f}</li>)}
        </ul>
        <p className="text-sm">{access.leagues ? `Leagues: ${access.leagues.join(", ")}` : "All 15 leagues"}</p>
      </section>

      {/* A form with a Server Action: logging out works even before JavaScript loads. */}
      <form action={logout}>
        <button className="underline">Log out</button>
      </form>
    </PageShell>
  );
}
