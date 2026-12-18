// /account: plan, profile, appearance and payments. Requires login.
import type { Metadata } from "next";
import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { daysLeft, getAccess } from "@/lib/access";
import { sql } from "@/lib/db";
import { longDate } from "@/lib/format";
import { maskPhone } from "@/lib/phone";
import { requireUser } from "@/lib/session";
import { getTheme } from "@/lib/theme";
import { btn, btnGhost, chip } from "@/components/bits";
import { AppHeader, Frame } from "@/components/headers";
import { InstallApp } from "@/components/pwa";
import { ThemeChoice } from "@/components/theme-controls";

export const metadata: Metadata = { title: "Account" };

const TRIAL_DAYS = 7;

export default async function AccountPage() {
  const user = await requireUser("/account");
  const access = await getAccess(user.id);
  const [{ created_at }] = await sql`SELECT created_at FROM users WHERE id = ${user.id}`;
  const days = daysLeft(access);
  const card = "glass flex flex-col gap-3.5 rounded-3xl p-5 sm:p-6";
  const row = "flex items-center justify-between gap-3 border-t border-line py-3 text-sm";

  return (
    <Frame tabs>
      <AppHeader user={user} access={access} active="account" />
      <main className="flex flex-col gap-5">
        <h1 className="px-1 pt-3 font-display text-4xl font-bold">Account</h1>
        <div className="grid items-start gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-5">
            <section aria-labelledby="plan-h" className={card}>
              <div className="flex items-center justify-between gap-2">
                <h2 id="plan-h" className="text-[17px] font-semibold">Your plan</h2>
                <span className={chip}>{access.status === "trialing" ? "Trialing" : access.status === "active" ? "Active" : "Free"}</span>
              </div>
              <div className="font-display text-3xl font-bold">{access.planName}{access.status === "trialing" ? " trial" : ""}</div>
              {access.accessUntil ? (
                <div className="flex flex-col gap-1.5">
                  {access.status === "trialing" && (
                    <div aria-hidden="true" className="h-2 rounded-full bg-track">
                      <div className="h-2 rounded-full bg-accent-ink" style={{ width: `${Math.min(100, ((TRIAL_DAYS - days) / TRIAL_DAYS) * 100)}%` }} />
                    </div>
                  )}
                  <div className="flex justify-between text-[13px] text-muted">
                    <span>{days} {days === 1 ? "day" : "days"} left</span><span>Ends {longDate(access.accessUntil)}</span>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted">The match result for the Premier League, La Liga and Serie A, free for good.</p>
              )}
              {access.status === "trialing" && <p className="text-sm text-muted">After the trial you move to Free unless you choose a plan.</p>}
              <Link href="/pricing" className={btn}>{access.status === "free" ? "See plans" : "Choose a plan"}</Link>
            </section>
            <section aria-labelledby="pay-h" className={card}>
              <h2 id="pay-h" className="text-[17px] font-semibold">Payments</h2>
              <p className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">No payments yet. M-Pesa receipts will appear here.</p>
            </section>
          </div>
          <div className="flex flex-col gap-5">
            <section aria-labelledby="profile-h" className={card}>
              <h2 id="profile-h" className="text-[17px] font-semibold">Profile</h2>
              <div>
                <div className={row}><span className="text-muted">Email</span><span className="truncate">{user.email}</span></div>
                <div className={row}><span className="text-muted">Phone (M-Pesa)</span><span className="font-mono">{maskPhone(user.phone)}</span></div>
                <div className={row}><span className="text-muted">Member since</span><span>{longDate(created_at)}</span></div>
              </div>
              <div className="flex flex-wrap gap-2.5 border-t border-line pt-3">
                <Link href="/reset" className={`${btnGhost} min-h-11 text-sm`}>Change password</Link>
                {/* A form with a Server Action: logging out works even before JavaScript loads. */}
                <form action={logout}><button className={`${btnGhost} min-h-11 text-sm`}>Log out</button></form>
              </div>
            </section>
            <section aria-labelledby="theme-h" className={card}>
              <h2 id="theme-h" className="text-[17px] font-semibold">Appearance</h2>
              <p className="text-sm text-muted">System follows your device&apos;s light or dark setting.</p>
              <ThemeChoice initial={await getTheme()} />
            </section>
            <InstallApp />
          </div>
        </div>
        <p className="text-xs text-muted">Need a break from betting? You can close your account any time by contacting us. 18+ only.</p>
      </main>
    </Frame>
  );
}
