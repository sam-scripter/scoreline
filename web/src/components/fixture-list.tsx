/**
 * fixture-list.tsx: "This week": every fixture with its numbers, filterable by league.
 * A table on wide screens, compact cards on phones. Locked leagues show which plan has them.
 */
import Link from "next/link";
import type { FixtureSummary } from "@/lib/predictions";
import { kickoff, pct } from "@/lib/format";
import { ProbBar } from "./bits";

export function FixtureList({ fixtures, leagues, current }: { fixtures: FixtureSummary[]; leagues: string[]; current?: string }) {
  const pill = (on: boolean) => `inline-flex min-h-10 items-center rounded-full px-3.5 text-[13px] ${on ? "bg-solid font-semibold text-solid-ink" : "border border-line font-medium"}`;
  return (
    <section aria-labelledby="week" className="glass rounded-3xl p-4 sm:px-6 sm:py-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 id="week" className="font-display text-2xl font-bold">This week</h2>
        <nav aria-label="Leagues" className="flex gap-1.5 overflow-x-auto sm:ml-auto sm:flex-wrap">
          <Link href="/matches" className={pill(!current)} aria-current={!current ? "page" : undefined}>All</Link>
          {leagues.map((l) => (
            <Link key={l} href={`/matches?league=${encodeURIComponent(l)}`} className={`${pill(current === l)} shrink-0`}
                  aria-current={current === l ? "page" : undefined}>{l}</Link>
          ))}
        </nav>
      </div>

      {fixtures.length === 0 && (
        <p className="py-6 text-sm text-muted">No fixtures in the next week yet. Predictions refresh every 6 hours.</p>
      )}

      {/* Wide screens: a table. */}
      {fixtures.length > 0 && (
        <div className="hidden md:block">
          <div className="grid grid-cols-[minmax(0,2.4fr)_repeat(5,minmax(0,1fr))] gap-3 px-3.5 py-2 font-mono text-[11px] tracking-wider text-muted">
            <span>MATCH</span><span>HOME</span><span>DRAW</span><span>AWAY</span><span>OVER 2.5</span><span>BTTS</span>
          </div>
          {fixtures.map((f) => (
            <Link key={f.id} href={`/matches/${f.id}`}
                  className="grid grid-cols-[minmax(0,2.4fr)_repeat(5,minmax(0,1fr))] items-center gap-3 rounded-2xl border-t border-line px-3.5 py-3 hover:bg-tile">
              <span className="flex min-w-0 flex-col gap-1.5">
                <span className="truncate text-[15px] font-semibold">{f.home} v {f.away}</span>
                <span className="text-xs text-muted">{f.league} · {kickoff(f.kickoffAt)}</span>
                {f.numbers && <span className="max-w-[180px]"><ProbBar home={f.numbers.home} draw={f.numbers.draw} away={f.numbers.away} height={4} /></span>}
              </span>
              {f.numbers ? (
                <>
                  <span className="font-mono font-bold text-home-text">{pct(f.numbers.home)}</span>
                  <span className="font-mono font-bold text-draw-text">{pct(f.numbers.draw)}</span>
                  <span className="font-mono font-bold text-away-text">{pct(f.numbers.away)}</span>
                  <span className="font-mono">{f.numbers.over25 != null ? pct(f.numbers.over25) : <LockDash plan="Pro" />}</span>
                  <span className="font-mono">{f.numbers.btts != null ? pct(f.numbers.btts) : <LockDash plan="Pro" />}</span>
                </>
              ) : (
                <span className="col-span-5 text-sm text-muted">Included in {f.unlockPlan}</span>
              )}
            </Link>
          ))}
        </div>
      )}

      {/* Phones: cards. */}
      <div className="flex flex-col gap-2 md:hidden">
        {fixtures.map((f) => (
          <Link key={f.id} href={`/matches/${f.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-tile px-3.5 py-3">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-sm font-semibold">{f.home} v {f.away}</span>
              <span className="truncate text-[11px] text-muted">{f.league} · {kickoff(f.kickoffAt, false)}</span>
            </span>
            {f.numbers ? (
              <span className="flex gap-2.5 font-mono text-[13px] font-bold" aria-label={`Home ${pct(f.numbers.home)}, draw ${pct(f.numbers.draw)}, away ${pct(f.numbers.away)}`}>
                <span className="text-home-text">{Math.round(f.numbers.home * 100)}</span>
                <span className="text-draw-text">{Math.round(f.numbers.draw * 100)}</span>
                <span className="text-away-text">{Math.round(f.numbers.away * 100)}</span>
              </span>
            ) : (
              <span className="text-xs text-muted">{f.unlockPlan}</span>
            )}
          </Link>
        ))}
        {fixtures.length > 0 && <p className="px-1 pt-1 text-[11px] text-muted">Home · Draw · Away, in %</p>}
      </div>
    </section>
  );
}

function LockDash({ plan }: { plan: string }) {
  return <span className="text-xs text-muted" title={`Included in ${plan}`}>{plan}</span>;
}
