/**
 * markets.test.ts: unit tests for markets.ts. Run with `npm test`.
 * Uses Node's built-in test runner, so no test packages are needed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { marketLabel, matchResult, noVigProbabilities, bookmakerMargin, pickFeatured, type FeaturedInput } from "./markets.ts";

test("labels use team names and fix the away handicap sign", () => {
  assert.equal(marketLabel("Home", "Arsenal", "Chelsea"), "Arsenal to win");
  assert.equal(marketLabel("1X", "Arsenal", "Chelsea"), "Arsenal or draw");
  assert.equal(marketLabel("Over 2.5", "A", "B"), "Over 2.5 goals");
  assert.equal(marketLabel("AH Home -0.5", "Arsenal", "Chelsea"), "Arsenal \u22120.5");
  assert.equal(marketLabel("AH Away -1.5", "Arsenal", "Chelsea"), "Chelsea +1.5"); // the model's naming quirk
  assert.equal(marketLabel("AH Away +1", "Arsenal", "Chelsea"), "Chelsea \u22121");
  assert.equal(marketLabel("AH Home 0", "Arsenal", "Chelsea"), "Arsenal 0");
  assert.equal(marketLabel("Over 9.5 Corners", "A", "B"), "Over 9.5 Corners");
});

test("no-vig probabilities remove the margin and add up to 1", () => {
  const odds = [2.35, 3.75, 2.7];
  const p = noVigProbabilities(odds)!;
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-12);
  assert.ok(Math.abs(bookmakerMargin(odds) - 0.0626) < 0.001); // 1/2.35 + 1/3.75 + 1/2.7 = 1.0626
  assert.ok(p[0] > p[2] && p[2] > p[1]); // shortest odds = most likely
  assert.equal(noVigProbabilities([2.1, null, 3]), null);
  assert.equal(noVigProbabilities([2.1, 0.9, 3]), null);
});

test("matchResult finds the favourite and the margin", () => {
  const r = matchResult([
    { family: "match_result", market: "Home", probability: 0.35, odds: null },
    { family: "match_result", market: "Draw", probability: 0.27, odds: null },
    { family: "match_result", market: "Away", probability: 0.38, odds: null },
  ]);
  assert.equal(r.favourite, "away");
  assert.ok(Math.abs(r.margin - 0.03) < 1e-9);
});

test("featured picks are distinct, ordered by rule, and capped", () => {
  const row = (id: string, o: Partial<FeaturedInput>): FeaturedInput =>
    ({ id, league: "L", home: "H" + id, away: "A" + id, favouriteP: 0.4, margin: 0.1, totalGoals: 2.5, edge: null, ...o });
  const rows = [
    row("1", { favouriteP: 0.63 }),
    row("2", { totalGoals: 3.4 }),
    row("3", { margin: 0.01 }),
    row("4", { home: "Inter", away: "Juventus" }),
    row("5", { edge: 0.08 }),
  ];
  assert.deepEqual(pickFeatured(rows).map((f) => [f.id, f.reason]), [
    ["1", "Most confident pick"],
    ["5", "Biggest gap vs the bookmaker"],
    ["2", "Most goals expected"],
    ["4", "Derby d\u2019Italia"],
  ]);
  // Without edge data (lower plans) the fifth rule fills in.
  const noEdge = rows.map((r) => ({ ...r, edge: null }));
  assert.deepEqual(pickFeatured(noEdge).map((f) => f.reason),
    ["Most confident pick", "Most goals expected", "Derby d\u2019Italia", "Closest call"]);
  // A fixture is never featured twice, even if it wins every rule.
  assert.equal(pickFeatured([row("1", { favouriteP: 0.9, totalGoals: 4, margin: 0 })]).length, 1);
  assert.deepEqual(pickFeatured([]), []);
});
