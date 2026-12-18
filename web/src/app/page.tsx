// /: the public landing page. Logged-in visitors go straight to their matches.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFreeAccess } from "@/lib/access";
import { kickoff, pct } from "@/lib/format";
import { listFixtures } from "@/lib/predictions";
import { getCurrentUser } from "@/lib/session";
import { ProbBar, TeamBadge, btn, btnGhost, chip } from "@/components/bits";
import { Frame, PublicHeader } from "@/components/headers";

const STEPS = [
  ["The model reads the data", "Past results, shots and form from Europe\u2019s top leagues feed a machine-learning model blended with a classic goals model."],
  ["You get probabilities", "Win, draw, goals, both teams to score, handicaps, corners and cards for every fixture, refreshed through the week."],
  ["You check the record", "Every prediction is settled after full time, so you can see how the model really performs before you trust it."],
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/matches");
  // A real sample: this week's most confident pick among the Free plan's leagues.
  const { featured } = await listFixtures(await getFreeAccess());
  const sample = featured[0];

  return (
    <Frame>
      <PublicHeader />
      <main className="flex flex-col gap-10">
        <section className="flex flex-wrap items-center gap-10 px-1 pt-6 sm:pt-10">
          <div className="flex min-w-0 flex-[1_1_460px] flex-col gap-5">
            <span className={`${chip} self-start`}>Premier League · La Liga · Serie A and more</span>
            <h1 className="font-display text-[44px] leading-[1.02] font-bold tracking-tight sm:text-6xl">Every match,<br />as probabilities.</h1>
            <p className="max-w-[540px] text-lg leading-relaxed text-muted">
              Scoreline runs a statistical model on every fixture and shows the chances of each result, goals, both
              teams scoring and more. No tipsters, no hype: just the numbers, and a public record of how they did.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/signup" className={btn}>Start 7-day free trial</Link>
              <Link href="/pricing" className={btnGhost}>See pricing</Link>
            </div>
            <p className="text-[13px] text-muted">Sign up with your email · Pay with M-Pesa · 18+ only</p>
          </div>
          {sample?.numbers && (
            <div className="min-w-0 flex-[1_1_360px]">
              <div className="glass flex flex-col gap-3.5 rounded-3xl p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <span className={chip}>Sample · this week</span>
                  <span className="font-mono text-xs text-muted">{sample.league} · {kickoff(sample.kickoffAt, false)}</span>
                </div>
                <div className="flex items-center gap-3"><TeamBadge name={sample.home} size={44} /><span className="font-display text-[28px] font-bold">{sample.home}</span></div>
                <div className="flex items-center gap-3"><TeamBadge name={sample.away} size={44} /><span className="font-display text-[28px] font-bold">{sample.away}</span></div>
                <div className="flex justify-between font-mono text-sm">
                  <span className="text-home-text">Home {pct(sample.numbers.home)}</span>
                  <span className="text-draw-text">Draw {pct(sample.numbers.draw)}</span>
                  <span className="text-away-text">Away {pct(sample.numbers.away)}</span>
                </div>
                <ProbBar home={sample.numbers.home} draw={sample.numbers.draw} away={sample.numbers.away} />
                <p className="text-xs text-muted">Goals, both teams to score, handicaps, corners and cards are inside.</p>
              </div>
            </div>
          )}
        </section>

        <section id="how" aria-labelledby="how-h" className="flex flex-col gap-4">
          <h2 id="how-h" className="font-display text-[28px] font-bold">How it works</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {STEPS.map(([t, b], i) => (
              <div key={t} className="glass flex flex-col gap-2.5 rounded-[22px] p-5">
                <span className="font-mono text-sm font-bold text-accent-ink">0{i + 1}</span>
                <h3 className="text-lg font-semibold">{t}</h3>
                <p className="leading-relaxed text-muted">{b}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="glass flex flex-wrap items-center justify-between gap-5 rounded-3xl p-6">
          <div className="max-w-[560px]">
            <h2 className="font-display text-2xl font-bold">An open track record</h2>
            <p className="mt-2 text-muted">Settled predictions will be published every week: how often the favourite won, and whether a 60% call really comes in about 60% of the time.</p>
          </div>
          <Link href="/signup" className={btn}>Start free trial</Link>
        </section>

        <footer className="flex flex-wrap justify-between gap-3 px-1 text-xs text-muted">
          <span>18+ only. Predictions are probabilities, not guarantees. Bet only what you can afford to lose.</span>
          <span>© Scoreline · AngaCore Labs</span>
        </footer>
      </main>
    </Frame>
  );
}
