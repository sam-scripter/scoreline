/**
 * predictions.ts: the data behind the dashboard and the match page, filtered by plan.
 *
 * Used by: the API routes in app/api/fixtures and app/api/custom, and (Phase 3C)
 * the dashboard and match pages, which call these functions directly on the server.
 *
 * The one rule everything here follows: filter on the SERVER. A Free user's
 * response simply does not contain corners or handicap numbers, so there is
 * nothing in the browser to unlock by editing the page. Where something is
 * locked we send only its name and which plan unlocks it, for the upgrade prompt.
 */
import "server-only";
import { cache } from "react";
import type { Access } from "./access";
import { sql } from "./db";
import {
  bookmakerMargin, marketLabel, matchResult, noVigProbabilities, pickFeatured, prob,
  type Expected, type FeaturedInput, type StoredMarket,
} from "./markets";

/** Families in the order the match page shows them, with their headings. */
const FAMILIES: [string, string][] = [
  ["match_result", "Match result"],
  ["double_chance", "Double chance"],
  ["draw_no_bet", "Draw no bet"],
  ["goals", "Total goals"],
  ["btts", "Both teams to score"],
  ["asian_handicap", "Asian handicap"],
  ["corners", "Corners"],
  ["cards", "Yellow cards"],
];

/** Fixtures shown: from 2 hours ago (still in play) to 8 days ahead. A function, so each query gets its own fragment. */
const inWindow = () => sql`f.kickoff_at > now() - interval '2 hours' AND f.kickoff_at < now() + interval '8 days'`;

// ---------------------------------------------------------------------------
// Plans: which plan unlocks what (for "Upgrade to Pro to see this")
// ---------------------------------------------------------------------------
type PlanRow = { code: string; name: string; families: string[]; leagues: string[] | null; features: string[] };

/** All active plans, cheapest first. cache(): read once per request. */
const getPlans = cache(async (): Promise<PlanRow[]> =>
  sql<PlanRow[]>`SELECT code, name, families, leagues, features FROM plans WHERE active ORDER BY sort_order`);

const firstPlan = (plans: PlanRow[], ok: (p: PlanRow) => boolean) => plans.find(ok)?.name ?? "Premium";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------
const canSeeLeague = (access: Access, league: string) => !access.leagues || access.leagues.includes(league);
const hasFeature = (access: Access, f: string) => access.features.includes(f);

/** Only the markets the plan includes. Bookmaker odds are removed unless the plan has model_vs_bookmaker. */
function visibleMarkets(markets: StoredMarket[], access: Access): StoredMarket[] {
  const showOdds = hasFeature(access, "model_vs_bookmaker");
  return markets
    .filter((m) => access.families.includes(m.family))
    .map((m) => (showOdds ? m : { ...m, odds: null }));
}

/** Largest model-minus-bookmaker gap on the 1X2 market, or null without odds. */
function resultEdge(markets: StoredMarket[]): number | null {
  const names = ["Home", "Draw", "Away"];
  const odds = names.map((n) => markets.find((m) => m.market === n)?.odds ?? null);
  const market = noVigProbabilities(odds);
  if (!market) return null;
  return Math.max(...names.map((n, i) => (prob(markets, n) ?? 0) - market[i]));
}

// ---------------------------------------------------------------------------
// Dashboard: the fixture list and the featured carousel
// ---------------------------------------------------------------------------
export type FixtureSummary = {
  id: string;
  league: string;
  home: string;
  away: string;
  kickoffAt: Date;
  /** null when the league isn't in the user's plan (then unlockPlan says which plan has it). */
  numbers: {
    home: number; draw: number; away: number;
    favourite: "home" | "draw" | "away";
    over25: number | null; // null if the plan has no goals markets
    btts: number | null; // null if the plan has no BTTS
  } | null;
  unlockPlan: string | null;
};

export type FeaturedSlide = FixtureSummary & { reason: string };

type FixtureRow = {
  id: string; league: string; home: string; away: string; kickoff_at: Date;
  markets: StoredMarket[]; expected: Expected;
};

/**
 * Upcoming fixtures (optionally one league), each with its latest prediction,
 * filtered for this user's plan; plus the featured picks and the league list.
 */
export async function listFixtures(access: Access, league?: string) {
  const plans = await getPlans();
  // LATERAL join: for each fixture, the single newest prediction.
  const rows = await sql<FixtureRow[]>`
    SELECT f.id::text, f.league, f.home, f.away, f.kickoff_at, p.markets, p.expected
    FROM fixtures f
    JOIN LATERAL (
      SELECT markets, expected FROM predictions
      WHERE fixture_id = f.id ORDER BY generated_at DESC LIMIT 1
    ) p ON true
    WHERE ${inWindow()} ${league ? sql`AND f.league = ${league}` : sql``}
    ORDER BY f.kickoff_at, f.league, f.home`;

  const fixtures: FixtureSummary[] = rows.map((r) => {
    const base = { id: r.id, league: r.league, home: r.home, away: r.away, kickoffAt: r.kickoff_at };
    if (!canSeeLeague(access, r.league)) {
      return { ...base, numbers: null, unlockPlan: firstPlan(plans, (p) => !p.leagues || p.leagues.includes(r.league)) };
    }
    const shown = visibleMarkets(r.markets, access);
    const mr = matchResult(shown);
    return {
      ...base,
      unlockPlan: null,
      numbers: {
        home: mr.home, draw: mr.draw, away: mr.away, favourite: mr.favourite,
        over25: prob(shown, "Over 2.5") ?? null,
        btts: prob(shown, "BTTS Yes") ?? null,
      },
    };
  });

  // Featured picks come only from fixtures the user can see.
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const inputs: FeaturedInput[] = rows
    .filter((r) => canSeeLeague(access, r.league))
    .map((r) => {
      const mr = matchResult(r.markets);
      return {
        id: r.id, league: r.league, home: r.home, away: r.away,
        favouriteP: mr.favouriteP, margin: mr.margin,
        totalGoals: r.expected.total_goals,
        edge: hasFeature(access, "model_vs_bookmaker") ? resultEdge(r.markets) : null,
      };
    });
  const featured: FeaturedSlide[] = pickFeatured(inputs).map((f) => ({ ...byId.get(f.id)!, reason: f.reason }));

  // Leagues with fixtures this week (for the filter pills), unfiltered by the `league` argument.
  const leagues = (await sql<{ league: string }[]>`
    SELECT DISTINCT f.league FROM fixtures f WHERE ${inWindow()} ORDER BY 1`).map((r) => r.league);

  return { fixtures, featured, leagues };
}

// ---------------------------------------------------------------------------
// Match page
// ---------------------------------------------------------------------------
export type MatchDetail = {
  id: string | null; // null for a custom prediction (it has no fixture row)
  league: string;
  home: string;
  away: string;
  kickoffAt: Date | null;
  generatedAt: Date | null;
  modelVersion: string | null;
  confidence: number | null;
  locked: boolean; // whole league not in plan
  unlockPlan: string | null;
  expected: {
    goals: { home: number; away: number; total: number } | null;
    corners: { home: number; away: number; total: number } | null;
    yellows: { home: number; away: number; total: number } | null;
  };
  groups: { family: string; title: string; markets: { market: string; label: string; probability: number }[] }[];
  lockedGroups: { family: string; title: string; plan: string }[];
  bookmaker: {
    market: string; // "Match result" or "Total goals 2.5"
    margin: number;
    rows: { label: string; model: number; bookmaker: number; edge: number; odds: number }[];
  }[] | null; // null if the plan lacks model_vs_bookmaker
  result: { homeGoals: number; awayGoals: number } | null;
};

const triple = (h?: number, a?: number, t?: number) =>
  h == null || a == null || t == null ? null : { home: h, away: a, total: t };

/** Build the match-page data from a stored prediction. Shared by fixtures and custom predictions. */
async function buildDetail(
  head: { id: string | null; league: string; home: string; away: string; kickoffAt: Date | null },
  pred: { markets: StoredMarket[]; expected: Expected; confidence: number | null; generatedAt: Date | null; modelVersion: string | null },
  access: Access,
  result: MatchDetail["result"] = null,
): Promise<MatchDetail> {
  const plans = await getPlans();
  const base = { ...head, generatedAt: pred.generatedAt, modelVersion: pred.modelVersion, result };

  if (!canSeeLeague(access, head.league)) {
    return {
      ...base, confidence: null, locked: true,
      unlockPlan: firstPlan(plans, (p) => !p.leagues || p.leagues.includes(head.league)),
      expected: { goals: null, corners: null, yellows: null },
      groups: [], lockedGroups: [], bookmaker: null,
    };
  }

  const shown = visibleMarkets(pred.markets, access);
  const has = (f: string) => access.families.includes(f);
  const e = pred.expected;

  const groups: MatchDetail["groups"] = [];
  const lockedGroups: MatchDetail["lockedGroups"] = [];
  for (const [family, title] of FAMILIES) {
    if (has(family)) {
      const markets = shown.filter((m) => m.family === family)
        .map((m) => ({ market: m.market, label: marketLabel(m.market, head.home, head.away), probability: m.probability }));
      if (markets.length) groups.push({ family, title, markets });
      // "cards" has no market lines (only expected counts), so it may have no group: that's fine.
    } else {
      lockedGroups.push({ family, title, plan: firstPlan(plans, (p) => p.families.includes(family)) });
    }
  }

  // Model vs bookmaker: compare against the bookmaker's own (margin-free) view.
  let bookmaker: MatchDetail["bookmaker"] = null;
  if (hasFeature(access, "model_vs_bookmaker")) {
    bookmaker = [];
    for (const [title, names] of [["Match result", ["Home", "Draw", "Away"]], ["Total goals 2.5", ["Over 2.5", "Under 2.5"]]] as const) {
      const ms = names.map((n) => shown.find((m) => m.market === n));
      if (ms.some((m) => !m)) continue; // that family isn't in the plan
      const odds = ms.map((m) => m!.odds);
      const fair = noVigProbabilities(odds);
      if (!fair) continue; // no bookmaker odds for this fixture
      bookmaker.push({
        market: title,
        margin: bookmakerMargin(odds as number[]),
        rows: ms.map((m, i) => ({
          label: marketLabel(m!.market, head.home, head.away),
          model: m!.probability, bookmaker: fair[i], edge: m!.probability - fair[i], odds: m!.odds!,
        })),
      });
    }
  }

  return {
    ...base,
    confidence: pred.confidence,
    locked: false,
    unlockPlan: null,
    expected: {
      goals: has("goals") ? triple(e.home_goals, e.away_goals, e.total_goals) : null,
      corners: has("corners") ? triple(e.home_corners, e.away_corners, e.total_corners) : null,
      yellows: has("cards") ? triple(e.home_yellows, e.away_yellows, e.total_yellows) : null,
    },
    groups, lockedGroups, bookmaker,
  };
}

/** The match page for one fixture, or null if there's no such fixture or prediction. */
export async function getFixtureDetail(fixtureId: string, access: Access): Promise<MatchDetail | null> {
  if (!/^\d{1,18}$/.test(fixtureId)) return null; // ids are numbers; anything else can't exist
  const [row] = await sql`
    SELECT f.id::text, f.league, f.home, f.away, f.kickoff_at,
           p.markets, p.expected, p.confidence, p.generated_at, p.model_version,
           r.home_goals, r.away_goals
    FROM fixtures f
    JOIN LATERAL (
      SELECT * FROM predictions WHERE fixture_id = f.id ORDER BY generated_at DESC LIMIT 1
    ) p ON true
    LEFT JOIN results r ON r.fixture_id = f.id
    WHERE f.id = ${fixtureId}`;
  if (!row) return null;
  return buildDetail(
    { id: row.id, league: row.league, home: row.home, away: row.away, kickoffAt: row.kickoff_at },
    { markets: row.markets, expected: row.expected, confidence: row.confidence, generatedAt: row.generated_at, modelVersion: row.model_version },
    access,
    row.home_goals == null ? null : { homeGoals: row.home_goals, awayGoals: row.away_goals },
  );
}

/** The match page for a finished custom prediction (jobs.result has the same shape the worker stores). */
export async function customDetail(
  job: { league: string; home: string; away: string },
  result: { markets: StoredMarket[]; expected: Expected; confidence: number | null; generated_at?: string; model_version?: string },
  access: Access,
): Promise<MatchDetail> {
  return buildDetail(
    { id: null, league: job.league, home: job.home, away: job.away, kickoffAt: null },
    {
      markets: result.markets, expected: result.expected, confidence: result.confidence,
      generatedAt: result.generated_at ? new Date(result.generated_at) : null, modelVersion: result.model_version ?? null,
    },
    access,
  );
}
