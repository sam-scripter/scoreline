/**
 * match-view.tsx: the full analysis of one match.
 *
 * Shown by the match page (/matches/[id]) and by custom predictions (/predict),
 * so it takes plain data (MatchDetail from lib/predictions.ts) and has no
 * server-only code. The data is already filtered for the user's plan: this
 * component only draws what it is given, plus "unlock" boxes for what isn't.
 */
import Link from "next/link";
import type { MatchDetail } from "@/lib/predictions";
import { kickoff, pct } from "@/lib/format";
import { Locked, MarketBar, ProbBar, TeamBadge } from "./bits";

export function MatchView({ d, backHref = "/matches", backLabel = "This week" }: { d: MatchDetail; backHref?: string; backLabel?: string }) {
  const mr = d.groups.find((g) => g.family === "match_result")?.markets ?? [];
  const p = (m: string) => mr.find((x) => x.market === m)?.probability ?? 0;
  const [home, draw, away] = [p("Home"), p("Draw"), p("Away")];
  const otherGroups = d.groups.filter((g) => g.family !== "match_result");

  return (
    <div className="flex flex-col gap-5">
      <section className="glass flex flex-wrap gap-6 rounded-[26px] p-5 sm:gap-7 sm:p-7">
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3.5">
          <Link href={backHref} className="self-start py-1.5 text-sm font-semibold text-muted">← {backLabel}</Link>
          <span className="font-mono text-[13px] text-muted">{d.league}{d.kickoffAt ? ` · ${kickoff(d.kickoffAt)}` : " · Custom prediction"}</span>
          <h1 className="flex flex-col gap-2">
            <span className="flex items-center gap-3.5"><TeamBadge name={d.home} size={48} /><span className="font-display text-[30px] leading-tight font-bold sm:text-[40px]">{d.home}</span></span>
            <span className="sr-only">versus</span>
            <span className="flex items-center gap-3.5"><TeamBadge name={d.away} size={48} /><span className="font-display text-[30px] leading-tight font-bold sm:text-[40px]">{d.away}</span></span>
          </h1>
          {d.result && <p className="font-semibold">Full time: {d.home} {d.result.homeGoals}–{d.result.awayGoals} {d.away}</p>}
        </div>
        {d.locked ? (
          <div className="flex flex-[1_1_380px] items-end"><div className="w-full"><Locked title={`${d.league} predictions`} plan={d.unlockPlan ?? "Basic"} /></div></div>
        ) : (
          <div className="flex min-w-0 flex-[1_1_380px] flex-col justify-end gap-3.5">
            <div className="grid grid-cols-3 gap-2.5">
              <Tile label={d.home} value={pct(home)} cls="text-home-text" />
              <Tile label="Draw" value={pct(draw)} cls="text-draw-text" />
              <Tile label={d.away} value={pct(away)} cls="text-away-text" />
            </div>
            <ProbBar home={home} draw={draw} away={away} height={12} />
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
              {d.expected.goals && <span>Expected goals <strong className="font-mono text-ink">{d.expected.goals.home.toFixed(1)} – {d.expected.goals.away.toFixed(1)}</strong></span>}
              {d.confidence != null && <span>Model confidence <strong className="font-mono text-ink">{pct(d.confidence)}</strong></span>}
            </div>
          </div>
        )}
      </section>

      {!d.locked && (
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-5">
            {otherGroups.map((g) => (
              <section key={g.family} className="glass rounded-[22px] px-5 py-4 sm:px-6">
                <h2 className="pb-1.5 text-[17px] font-semibold">{g.title}</h2>
                {/* Long lists come in pairs (Over/Under 2.5, Arsenal −1.5 / Chelsea +1.5):
                    on wider screens each pair shares a row. */}
                <div className={g.markets.length > 3 && g.markets.length % 2 === 0 ? "grid sm:grid-cols-2 sm:gap-x-6" : ""}>
                  {g.markets.map((m) => <MarketBar key={m.market} label={m.label} probability={m.probability} />)}
                </div>
              </section>
            ))}
            {otherGroups.length === 0 && (
              <section className="glass rounded-[22px] p-5 text-sm text-muted">Your plan includes the match result only. More markets are listed alongside.</section>
            )}
          </div>
          <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-5">
            {d.bookmaker && d.bookmaker.map((b) => (
              <section key={b.market} className="glass rounded-[22px] p-5">
                <h2 className="text-[17px] font-semibold">Model vs bookmaker · {b.market}</h2>
                <div className="mt-3 grid grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] gap-2 font-mono text-xs text-muted">
                  <span>OUTCOME</span><span>MODEL</span><span>MARKET</span><span>EDGE</span>
                </div>
                {b.rows.map((r) => (
                  <div key={r.label} className="grid grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] gap-2 border-t border-line pt-2 mt-2 text-sm">
                    <span className="truncate">{r.label}</span>
                    <span className="font-mono font-bold">{pct(r.model)}</span>
                    <span className="font-mono">{pct(r.bookmaker)}</span>
                    <span className={`font-mono font-bold ${r.edge > 0 ? "text-accent-ink" : "text-muted"}`}>{r.edge > 0 ? "+" : "−"}{Math.abs(Math.round(r.edge * 100))}</span>
                  </div>
                ))}
                <p className="mt-3 text-xs text-muted">Market = odds {b.rows.map((r) => r.odds.toFixed(2)).join(" / ")} with the bookmaker&apos;s {pct(b.margin)} margin removed. Edge is in percentage points.</p>
              </section>
            ))}
            {(d.expected.corners || d.expected.yellows) && (
              <section className="glass rounded-[22px] p-5">
                <h2 className="text-[17px] font-semibold">Corners &amp; cards</h2>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {d.expected.corners && <Tile label="Corners expected" value={d.expected.corners.total.toFixed(1)} />}
                  {d.expected.yellows && <Tile label="Yellow cards expected" value={d.expected.yellows.total.toFixed(1)} />}
                </div>
              </section>
            )}
            {d.lockedGroups.length > 0 && (
              <section className="glass flex flex-col gap-2.5 rounded-[22px] p-5">
                <h2 className="text-[17px] font-semibold">More with an upgrade</h2>
                {d.lockedGroups.map((l) => <Locked key={l.family} title={l.title} plan={l.plan} compact />)}
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, cls = "" }: { label: string; value: string; cls?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-tile px-3.5 py-3">
      <div className="truncate text-xs text-muted">{label}</div>
      <div className={`font-mono text-2xl font-bold sm:text-[30px] ${cls}`}>{value}</div>
    </div>
  );
}
