"use client";
/**
 * featured-carousel.tsx: the hero of the dashboard: the week's featured matches.
 *
 * A Client Component because it moves: it changes slide every 7 seconds,
 * responds to dots, arrows and swipes, and has a pause button (accessibility
 * guidelines require one on anything that moves by itself).
 * It stays still for anyone whose device asks to reduce motion.
 *
 * The slides are chosen on the server (lib/markets.ts pickFeatured) and passed
 * in already filtered for the user's plan.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FeaturedSlide } from "@/lib/predictions";
import { kickoff, pct } from "@/lib/format";
import { ProbBar, TeamBadge, btn, chip } from "./bits";

const SECONDS = 7;

export function FeaturedCarousel({ slides }: { slides: FeaturedSlide[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const touchX = useRef<number | null>(null);

  const go = useCallback((d: number) => setI((x) => (x + d + slides.length) % slides.length), [slides.length]);

  // Auto-advance. Restarts whenever the slide changes, so a click gives the new slide its full 7 s.
  useEffect(() => {
    if (paused || reduced || slides.length < 2) return;
    const t = setTimeout(() => go(1), SECONDS * 1000);
    return () => clearTimeout(t);
  }, [i, paused, reduced, slides.length, go]);

  if (slides.length === 0) return null;
  const s = slides[i];
  const n = s.numbers!; // featured slides are never from a locked league
  const pick = n.favourite === "home" ? { p: n.home, label: `${s.home} to win`, cls: "text-home-text" }
    : n.favourite === "away" ? { p: n.away, label: `${s.away} to win`, cls: "text-away-text" }
    : { p: n.draw, label: "Draw", cls: "text-draw-text" };

  return (
    <section aria-roledescription="carousel" aria-label="Featured matches"
             className="relative overflow-hidden rounded-[28px] border border-line bg-hero backdrop-blur-xl"
             onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
             onTouchEnd={(e) => {
               if (touchX.current == null) return;
               const dx = e.changedTouches[0].clientX - touchX.current;
               if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
               touchX.current = null;
             }}>
      <div aria-hidden="true" className="sl-beam pointer-events-none absolute -top-[40%] left-0 h-[180%] w-[30%]" />
      {/* key: a new slide remounts, so its entrance animation plays again. */}
      <div key={s.id} aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`}
           className="sl-in relative flex flex-wrap gap-6 p-5 pb-2 sm:gap-10 sm:p-10 sm:pb-4">
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-4 sm:gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className={chip}>{s.reason}</span>
            <span className="font-mono text-xs text-muted sm:text-[13px]">{s.league} · {kickoff(s.kickoffAt, false)}</span>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3 sm:gap-4"><TeamBadge name={s.home} size={44} /><span className="font-display text-[26px] leading-tight font-bold sm:text-[44px]">{s.home}</span></div>
            <div className="flex items-center gap-3 sm:gap-4"><TeamBadge name={s.away} size={44} /><span className="font-display text-[26px] leading-tight font-bold sm:text-[44px]">{s.away}</span></div>
          </div>
          <div className="hidden sm:block">
            <Link href={`/matches/${s.id}`} className={btn}>Full match analysis <span aria-hidden="true">→</span></Link>
          </div>
        </div>
        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-3.5 sm:rounded-[22px] sm:border sm:border-line sm:bg-tile sm:p-6">
          <div className="hidden text-[13px] font-semibold text-muted sm:block">The model&apos;s pick</div>
          <div className="flex flex-wrap items-baseline gap-3">
            <span className={`font-mono text-[44px] leading-none font-bold sm:text-[72px] ${pick.cls}`}>{pct(pick.p)}</span>
            <span className="text-base font-semibold sm:text-lg">{pick.label}</span>
          </div>
          <ProbBar home={n.home} draw={n.draw} away={n.away} height={12} grow />
          <div className="flex justify-between font-mono text-xs sm:text-[13px]">
            <span className="text-home-text">Home {pct(n.home)}</span>
            <span className="text-draw-text">Draw {pct(n.draw)}</span>
            <span className="text-away-text">Away {pct(n.away)}</span>
          </div>
          {(n.over25 != null || n.btts != null) && (
            <div className="grid grid-cols-2 gap-2.5">
              {n.over25 != null && <Stat label="Over 2.5 goals" value={pct(n.over25)} />}
              {n.btts != null && <Stat label="Both teams score" value={pct(n.btts)} />}
            </div>
          )}
          <Link href={`/matches/${s.id}`} className={`${btn} sm:hidden`}>Full match analysis</Link>
        </div>
      </div>
      <div className="relative flex items-center gap-2 px-3 pb-3 sm:px-10 sm:pb-7">
        <div className="flex">
          {slides.map((sl, k) => (
            <button key={sl.id} type="button" onClick={() => setI(k)} aria-label={`Show ${sl.home} v ${sl.away}`}
                    aria-current={k === i} className="grid h-11 w-9 place-items-center">
              <span className={`block h-2 rounded-full transition-all ${k === i ? "w-7 bg-ink" : "w-2 bg-track"}`} />
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          {!reduced && slides.length > 1 && (
            <RoundButton label={paused ? "Play featured matches" : "Pause featured matches"} onClick={() => setPaused(!paused)}>
              {paused ? <path d="M7 5l12 7-12 7z" /> : <path d="M9 5v14M15 5v14" />}
            </RoundButton>
          )}
          <RoundButton label="Previous match" onClick={() => go(-1)}><path d="M15 6l-6 6 6 6" /></RoundButton>
          <RoundButton label="Next match" onClick={() => go(1)}><path d="M9 6l6 6-6 6" /></RoundButton>
        </div>
      </div>
    </section>
  );
}

/** The device's reduce-motion setting, kept up to date if it changes while the page is open. */
const REDUCE = "(prefers-reduced-motion: reduce)";
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(REDUCE);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(REDUCE).matches,
    () => true, // on the server: assume still, so nothing starts moving before the browser decides
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line px-3.5 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-mono text-[22px] font-bold">{value}</div>
    </div>
  );
}

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
            className="grid size-11 place-items-center rounded-full border border-line bg-tile text-ink">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
    </button>
  );
}
