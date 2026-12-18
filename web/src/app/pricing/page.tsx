// /pricing: the plans, read from the plans table (prices appear once the owners set them).
import type { Metadata } from "next";
import Link from "next/link";
import { getAccess, getFreeAccess } from "@/lib/access";
import { sql } from "@/lib/db";
import { longDate } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { Disclaimer, btn, btnGhost, chip } from "@/components/bits";
import { AppHeader, Frame, PublicHeader } from "@/components/headers";

export const metadata: Metadata = { title: "Plans" };

const FAMILY: Record<string, string> = {
  match_result: "Match result (home, draw, away)", double_chance: "Double chance", draw_no_bet: "Draw no bet",
  goals: "Over/under goals", btts: "Both teams to score", asian_handicap: "Asian handicap",
  corners: "Corners", cards: "Yellow cards",
};
const FEATURE: Record<string, string> = {
  model_vs_bookmaker: "Model vs bookmaker", custom_predictions: "Predict any match you pick",
  top_picks: "Weekly top picks (coming soon)", alerts: "Alerts (coming soon)",
};
const BLURB: Record<string, string> = {
  free: "Try the basics, for good.", basic: "Safer markets on every match.",
  pro: "Goals markets and the bookmaker view.", premium: "The whole model, every market.",
};

type Plan = { code: string; name: string; families: string[]; leagues: string[] | null; features: string[]; price_month_kes: number | null };

export default async function PricingPage() {
  const user = await getCurrentUser();
  const access = user ? await getAccess(user.id) : await getFreeAccess();
  const plans = await sql<Plan[]>`
    SELECT code, name, families, leagues, features, price_month_kes FROM plans WHERE active ORDER BY sort_order`;

  // Each plan lists what it adds to the one before ("Everything in Basic, plus ...").
  const cards = plans.map((p, i) => {
    const prev = plans[i - 1];
    const lines: string[] = [];
    if (prev) lines.push(`Everything in ${prev.name}`);
    if (!p.leagues && (!prev || prev.leagues)) lines.push("All covered leagues");
    if (p.leagues) lines.push(p.leagues.join(", "));
    for (const f of p.families) if (!prev?.families.includes(f)) lines.push(FAMILY[f] ?? f);
    for (const f of p.features) if (!prev?.features.includes(f)) lines.push(FEATURE[f] ?? f);
    return { ...p, lines };
  });

  return (
    <Frame tabs={!!user}>
      {user ? <AppHeader user={user} access={access} active="plans" /> : <PublicHeader />}
      <main className="flex flex-col gap-5">
        <div className="flex flex-col gap-2 px-1 pt-4">
          <h1 className="font-display text-4xl font-bold">Choose your plan</h1>
          <p className="text-muted">
            {access.status === "trialing" && access.accessUntil
              ? `Your ${access.planName} trial ends on ${longDate(access.accessUntil)}. Pick a plan to keep the markets you use.`
              : "Every new account starts with 7 days of Premium, free."}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((p) => {
            const current = user && access.planCode === p.code;
            const recommended = p.code === "pro";
            return (
              <section key={p.code} aria-labelledby={`plan-${p.code}`}
                       className={`glass flex flex-col gap-3.5 rounded-3xl p-5 ${recommended ? "border-2 border-accent-ink" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 id={`plan-${p.code}`} className="font-display text-[22px] font-bold">{p.name}</h2>
                  {current ? <span className={chip}>{access.status === "trialing" ? "Your trial" : "Your plan"}</span>
                    : recommended ? <span className={chip}>Recommended</span> : null}
                </div>
                <div>
                  <span className="font-mono text-[26px] font-bold">
                    {p.code === "free" ? "KES 0" : p.price_month_kes != null ? `KES ${p.price_month_kes.toLocaleString("en-KE")}` : "Price soon"}
                  </span>
                  {p.code !== "free" && p.price_month_kes != null && <span className="text-sm text-muted"> / month</span>}
                </div>
                <p className="text-sm text-muted">{BLURB[p.code] ?? ""}</p>
                <ul className="flex flex-1 flex-col gap-2.5">
                  {p.lines.map((l) => (
                    <li key={l} className="flex gap-2.5 text-sm leading-snug">
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-px shrink-0 text-accent-ink"><path d="M5 12l5 5 9-10" /></svg>
                      <span>{l}</span>
                    </li>
                  ))}
                </ul>
                {!user ? (
                  <Link href="/signup" className={p.code === "free" ? btnGhost : btn}>{p.code === "free" ? "Sign up free" : "Start free trial"}</Link>
                ) : p.code === "free" ? (
                  <span className={`${btnGhost} opacity-70`}>{current ? "Your plan" : "Always available"}</span>
                ) : (
                  // Paying arrives with M-Pesa in Phase 4; until then, say so honestly.
                  <button type="button" disabled className={btn}>M-Pesa payments soon</button>
                )}
              </section>
            );
          })}
        </div>
        <section className="glass flex flex-col gap-3.5 rounded-3xl p-6">
          <h2 className="font-display text-[22px] font-bold">Paying with M-Pesa</h2>
          <div className="grid gap-3.5 sm:grid-cols-3">
            {[["Pick a plan", "Monthly, no contract."], ["Approve on your phone", "An M-Pesa prompt asks for your PIN."], ["You\u2019re in", "Access starts as soon as M-Pesa confirms."]].map(([a, b], i) => (
              <div key={a} className="flex gap-3"><span className="font-mono font-bold text-accent-ink">0{i + 1}</span><div><div className="font-semibold">{a}</div><div className="text-sm text-muted">{b}</div></div></div>
            ))}
          </div>
          <p className="text-[13px] text-muted">Cancel any time: you keep access until the end of the month you paid for.</p>
        </section>
        <Disclaimer />
      </main>
    </Frame>
  );
}
