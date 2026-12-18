/**
 * bits.tsx: small pieces used across many pages (badge, bar, chips, buttons).
 * Plain components with no server-only code, so both server pages and
 * browser components (the carousel, the custom-prediction page) can use them.
 */
import Link from "next/link";
import { club } from "@/lib/clubs";
import { pct } from "@/lib/format";

/** Shared class strings, so buttons and chips look the same everywhere. */
export const btn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-solid px-5 font-semibold text-solid-ink disabled:opacity-50";
export const btnGhost = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-line bg-tile px-5 font-semibold text-ink";
export const chip = "inline-flex items-center rounded-full bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-ink";
export const field = "min-h-12 w-full rounded-2xl border border-line bg-tile px-4 text-base text-ink placeholder:text-muted/70";

/** A club-colour circle with the team's code. Decorative: the name is always written next to it. */
export function TeamBadge({ name, size = 40 }: { name: string; size?: number }) {
  const c = club(name);
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-full border-2 border-line font-display font-bold"
          style={{ width: size, height: size, background: c.bg, color: c.fg, fontSize: Math.max(10, size * 0.3) }}>
      {c.code}
    </span>
  );
}

/** The home / draw / away bar. `grow` animates it filling in (the carousel). */
export function ProbBar({ home, draw, away, height = 10, grow = false }: { home: number; draw: number; away: number; height?: number; grow?: boolean }) {
  return (
    <div role="img" aria-label={`Home ${pct(home)}, draw ${pct(draw)}, away ${pct(away)}`}
         className={`flex gap-[3px] ${grow ? "sl-grow" : ""}`} style={{ height }}>
      <span className="rounded-full bg-home" style={{ width: `${home * 100}%` }} />
      <span className="rounded-full bg-draw" style={{ width: `${draw * 100}%` }} />
      <span className="rounded-full bg-away" style={{ width: `${away * 100}%` }} />
    </div>
  );
}

/** A single-market bar with label and percentage (match page markets list). */
export function MarketBar({ label, probability }: { label: string; probability: number }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-line py-3">
      <div className="flex justify-between gap-3 text-sm"><span>{label}</span><span className="font-mono font-bold">{pct(probability)}</span></div>
      <div aria-hidden="true" className="h-1.5 rounded-full bg-track"><div className="h-1.5 rounded-full bg-accent-ink" style={{ width: `${probability * 100}%` }} /></div>
    </div>
  );
}

/** "Unlock with Pro" box, used wherever the plan hides something. */
export function Locked({ title, plan, compact = false }: { title: string; plan: string; compact?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-2xl border border-dashed border-line ${compact ? "px-4 py-3" : "p-4"}`}>
      <div>
        <div className="font-semibold">{title}</div>
        <div className="text-sm text-muted">Included in {plan}</div>
      </div>
      <Link href="/pricing" className="rounded-full border border-line px-3 py-2 text-xs font-bold tracking-wide text-muted">{plan.toUpperCase()}</Link>
    </div>
  );
}

export function Logo() {
  return <span className="font-display text-[22px] font-bold">score<span className="text-accent-ink">line</span></span>;
}

export function Disclaimer({ className = "" }: { className?: string }) {
  return <p className={`text-xs text-muted ${className}`}>Model probabilities, not guarantees · 18+ only · Bet only what you can afford to lose.</p>;
}
