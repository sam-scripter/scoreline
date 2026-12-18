/**
 * markets.ts: pure functions for turning stored predictions into what people see.
 *
 * "Pure" means no database, no cookies, no network: just data in, data out.
 * That keeps them easy to test (src/lib/markets.test.ts, run with `npm test`)
 * and lets both server code (predictions.ts) and, later, browser code use them.
 *
 * Used by: lib/predictions.ts (dashboard and match data) and the API routes.
 */

/** One market from predictions.markets, exactly as the worker stores it. */
export type StoredMarket = {
  family: string; // match_result, goals, ... (worker/scoreline_worker/markets.py)
  market: string; // the model's own name: "Home", "Over 2.5", "AH Away -1.5" ...
  probability: number; // 0..1
  odds: number | null; // bookmaker decimal odds when the data has them, else null
};

/** The model's expected counts, from predictions.expected. */
export type Expected = {
  home_goals: number; away_goals: number; total_goals: number;
  home_corners?: number; away_corners?: number; total_corners?: number;
  home_yellows?: number; away_yellows?: number; total_yellows?: number;
};

/** Turn "+1.5" / "-1" / "0" into a number. */
const lineOf = (s: string) => Number(s.replace("+", ""));
/** Show a handicap line the way bettors write it: −1.5, +0.5, 0 (with a real minus sign). */
function showLine(n: number): string {
  if (n === 0) return "0";
  return (n > 0 ? "+" : "\u2212") + Math.abs(n);
}

/**
 * A readable label for one market, using the real team names.
 *
 * Asian handicap note: the model names BOTH sides by the HOME team's line.
 * "AH Home -1.5" is Home −1.5, and "AH Away -1.5" is its opposite, which is
 * Away +1.5 (checked against the probabilities: the two always add up to 1).
 * So for the away side we flip the sign before showing it.
 */
export function marketLabel(market: string, home: string, away: string): string {
  switch (market) {
    case "Home": return `${home} to win`;
    case "Draw": return "Draw";
    case "Away": return `${away} to win`;
    case "1X": return `${home} or draw`;
    case "X2": return `${away} or draw`;
    case "12": return `${home} or ${away} (no draw)`;
    case "DNB Home": return `${home}, draw no bet`;
    case "DNB Away": return `${away}, draw no bet`;
    case "BTTS Yes": return "Both teams to score";
    case "BTTS No": return "Not both teams to score";
  }
  let m = market.match(/^(Over|Under) (\d+(?:\.\d+)?)$/);
  if (m) return `${m[1]} ${m[2]} goals`;
  m = market.match(/^AH (Home|Away) ([+-]?\d+(?:\.\d+)?)$/);
  if (m) {
    const homeLine = lineOf(m[2]);
    return m[1] === "Home" ? `${home} ${showLine(homeLine)}` : `${away} ${showLine(-homeLine)}`;
  }
  return market; // corners and anything new: the model's name is already readable
}

/**
 * Bookmaker odds -> the probabilities the bookmaker really believes.
 *
 * 1/odds gives "implied" probabilities, but they add up to more than 100%:
 * the extra (often 5-8%) is the bookmaker's margin. Dividing each by the total
 * removes it, so the result can be compared fairly with the model's numbers.
 * Returns null if any of the odds is missing or invalid.
 */
export function noVigProbabilities(odds: (number | null)[]): number[] | null {
  if (odds.some((o) => o == null || !(o > 1))) return null;
  const implied = odds.map((o) => 1 / (o as number));
  const total = implied.reduce((a, b) => a + b, 0);
  return implied.map((p) => p / total);
}

/** The bookmaker's margin for a set of odds, e.g. 0.06 for 6%. */
export function bookmakerMargin(odds: number[]): number {
  return odds.reduce((a, o) => a + 1 / o, 0) - 1;
}

/** Find one market's probability by name (undefined if absent or not allowed). */
export function prob(markets: StoredMarket[], name: string): number | undefined {
  return markets.find((m) => m.market === name)?.probability;
}

/** The 1X2 summary for a fixture: probabilities and which outcome the model favours. */
export function matchResult(markets: StoredMarket[]) {
  const home = prob(markets, "Home") ?? 0;
  const draw = prob(markets, "Draw") ?? 0;
  const away = prob(markets, "Away") ?? 0;
  const ranked = [
    { pick: "home" as const, p: home }, { pick: "draw" as const, p: draw }, { pick: "away" as const, p: away },
  ].sort((a, b) => b.p - a.p);
  return { home, draw, away, favourite: ranked[0].pick, favouriteP: ranked[0].p, margin: ranked[0].p - ranked[1].p };
}

// ---------------------------------------------------------------------------
// Featured matches (the hero carousel)
// ---------------------------------------------------------------------------

/** The little a fixture needs for the featured rule. */
export type FeaturedInput = {
  id: string;
  league: string;
  home: string;
  away: string;
  favouriteP: number; // top 1X2 probability
  margin: number; // gap between the top two 1X2 outcomes
  totalGoals: number; // expected total goals
  edge: number | null; // biggest model-minus-market gap on 1X2, if the user may see it
};

export type Featured = { id: string; reason: string };

// A known derby/rivalry gets its own slide. Names must match the model's team names.
const RIVALRIES: [string, string, string][] = [
  ["Inter", "Milan", "Derby della Madonnina"],
  ["Inter", "Juventus", "Derby d\u2019Italia"],
  ["Roma", "Lazio", "Derby della Capitale"],
  ["Barcelona", "Real Madrid", "El Cl\u00e1sico"],
  ["Real Madrid", "Ath Madrid", "Madrid derby"],
  ["Arsenal", "Tottenham", "North London derby"],
  ["Liverpool", "Everton", "Merseyside derby"],
  ["Man United", "Man City", "Manchester derby"],
  ["Man United", "Liverpool", "North-West derby"],
  ["Dortmund", "Bayern Munich", "Der Klassiker"],
  ["Paris SG", "Marseille", "Le Classique"],
  ["Celtic", "Rangers", "Old Firm derby"],
];

function rivalry(home: string, away: string): string | null {
  for (const [a, b, name] of RIVALRIES) {
    if ((home === a && away === b) || (home === b && away === a)) return name;
  }
  return null;
}

/**
 * Pick up to `max` featured fixtures, each for a different reason, never the
 * same fixture twice. Order of preference:
 *   1. Most confident pick: highest top 1X2 probability.
 *   2. Biggest edge vs the bookmaker (only when the user's plan includes it).
 *   3. Most goals expected.
 *   4. A big derby, if one is on.
 *   5. Closest call: smallest gap between the top two outcomes.
 * The input should already be limited to fixtures the user may see.
 */
export function pickFeatured(rows: FeaturedInput[], max = 4): Featured[] {
  const chosen: Featured[] = [];
  const used = new Set<string>();
  const take = (row: FeaturedInput | undefined, reason: string) => {
    if (row && !used.has(row.id) && chosen.length < max) { used.add(row.id); chosen.push({ id: row.id, reason }); }
  };
  const best = (score: (r: FeaturedInput) => number | null) =>
    rows.filter((r) => !used.has(r.id) && score(r) != null)
        .sort((a, b) => (score(b) as number) - (score(a) as number))[0];

  take(best((r) => r.favouriteP), "Most confident pick");
  take(best((r) => (r.edge != null && r.edge > 0.03 ? r.edge : null)), "Biggest gap vs the bookmaker");
  take(best((r) => r.totalGoals), "Most goals expected");
  const derby = rows.find((r) => !used.has(r.id) && rivalry(r.home, r.away));
  if (derby) take(derby, rivalry(derby.home, derby.away)!);
  take(best((r) => -r.margin), "Closest call");
  return chosen;
}
