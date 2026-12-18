"use client";
/**
 * predict-form.tsx: the custom-prediction form and its result.
 *
 * Flow: POST /api/custom queues the job -> poll GET /api/custom/<id> every
 * 1.5 s -> when "done", draw the result with the same MatchView as the match page.
 * The worker usually answers within a few seconds; we give up after 90 s.
 */
import { useState } from "react";
import type { MatchDetail } from "@/lib/predictions";
import { btn, field } from "./bits";
import { MatchView } from "./match-view";

type Phase = { kind: "idle" } | { kind: "waiting" } | { kind: "error"; message: string } | { kind: "done"; detail: MatchDetail };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function PredictForm({ teams }: { teams: Record<string, string[]> }) {
  const leagues = Object.keys(teams).sort();
  const [league, setLeague] = useState(leagues[0] ?? "");
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const names = teams[league] ?? [];

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setPhase({ kind: "waiting" });
    const res = await fetch("/api/custom", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ league, home, away }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return setPhase({ kind: "error", message: body.error ?? "Something went wrong." });

    for (let tries = 0; tries < 60; tries++) {
      await sleep(1500);
      const job = await fetch(`/api/custom/${body.id}`).then((r) => r.json()).catch(() => null);
      if (job?.status === "done") return setPhase({ kind: "done", detail: job.detail });
      if (job?.status === "failed") return setPhase({ kind: "error", message: job.error });
    }
    setPhase({ kind: "error", message: "This is taking longer than usual. Please try again in a minute." });
  }

  const select = `${field} appearance-none`;
  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={run} className="glass grid gap-4 rounded-3xl p-5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end sm:p-6">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">League
          <select className={select} value={league} onChange={(e) => { setLeague(e.target.value); setHome(""); setAway(""); }}>
            {leagues.map((l) => <option key={l}>{l}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">Home team
          <select className={select} value={home} onChange={(e) => setHome(e.target.value)} required>
            <option value="">Choose…</option>
            {names.map((n) => <option key={n} disabled={n === away}>{n}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">Away team
          <select className={select} value={away} onChange={(e) => setAway(e.target.value)} required>
            <option value="">Choose…</option>
            {names.map((n) => <option key={n} disabled={n === home}>{n}</option>)}
          </select>
        </label>
        <button className={btn} disabled={phase.kind === "waiting" || !home || !away}>
          {phase.kind === "waiting" ? "Running the model…" : "Predict"}
        </button>
      </form>
      {/* aria-live: screen readers hear the status and the result as they arrive. */}
      <div aria-live="polite">
        {phase.kind === "error" && <p role="alert" className="glass rounded-2xl p-4 text-danger">{phase.message}</p>}
        {phase.kind === "done" && <MatchView d={phase.detail} backHref="/predict" backLabel="New prediction" />}
      </div>
    </div>
  );
}
