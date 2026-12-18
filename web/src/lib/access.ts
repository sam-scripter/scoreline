/**
 * access.ts: what a user is allowed to see right now.
 *
 * Every page and API that shows predictions asks getAccess() first and
 * filters by its answer ON THE SERVER, so locked data never reaches the browser.
 *
 * The rule: among the user's subscriptions that have started and not ended,
 * the highest plan wins (so buying Basic during a Premium trial doesn't cut the
 * trial short). With none, the user is on Free.
 */
import "server-only";
import { cache } from "react";
import { sql } from "./db";

export type Access = {
  planCode: string;
  planName: string;
  status: "trialing" | "active" | "free";
  accessUntil: Date | null; // null on Free
  families: string[]; // market families, as in worker/scoreline_worker/markets.py
  leagues: string[] | null; // null = all leagues
  features: string[];
};

export const getAccess = cache(async (userId: string): Promise<Access> => {
  const [current] = await sql`
    SELECT s.status, s.access_until, p.code, p.name, p.families, p.leagues, p.features
    FROM subscriptions s JOIN plans p ON p.code = s.plan_code
    WHERE s.user_id = ${userId}
      AND s.starts_at <= now() AND s.access_until > now()
    ORDER BY p.sort_order DESC, s.access_until DESC
    LIMIT 1`;
  if (current) {
    return {
      planCode: current.code,
      planName: current.name,
      status: current.status,
      accessUntil: current.access_until,
      families: current.families,
      leagues: current.leagues,
      features: current.features,
    };
  }

  return getFreeAccess();
});

/** The Free plan's access. Also used for visitors who aren't logged in (the landing page sample). */
export const getFreeAccess = cache(async (): Promise<Access> => {
  const [free] = await sql`SELECT code, name, families, leagues, features FROM plans WHERE code = 'free'`;
  return {
    planCode: free.code,
    planName: free.name,
    status: "free",
    accessUntil: null,
    families: free.families,
    leagues: free.leagues,
    features: free.features,
  };
});

/** Whole days of access left, rounded up (0 on Free). */
export function daysLeft(access: Access): number {
  if (!access.accessUntil) return 0;
  return Math.max(0, Math.ceil((access.accessUntil.getTime() - Date.now()) / 86_400_000));
}

/** Labels for showing market families to people. */
export const FAMILY_LABELS: Record<string, string> = {
  match_result: "Match result (home / draw / away)",
  double_chance: "Double chance",
  draw_no_bet: "Draw no bet",
  goals: "Total goals over / under",
  btts: "Both teams to score",
  asian_handicap: "Asian handicap",
  corners: "Corners",
  cards: "Yellow cards",
};
