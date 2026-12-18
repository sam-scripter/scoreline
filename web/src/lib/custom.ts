/**
 * custom.ts: "predict any match you pick" (a Premium feature).
 *
 * Used by: app/api/custom (and the custom-prediction page in Phase 3C).
 *
 * How it works: the web app inserts a row into `jobs`; the worker's job runner
 * (worker/scoreline_worker/jobs.py) picks it up within a second, runs the model
 * and writes the result back; the page polls GET /api/custom/<id> until done.
 */
import "server-only";
import type { Access } from "./access";
import { sql } from "./db";
import { customDetail, type MatchDetail } from "./predictions";

const MAX_PER_DAY = 20; // per user: each prediction costs the server a few seconds

/** Every league and its current teams, for the form's dropdowns. */
export async function listTeams(): Promise<Record<string, string[]>> {
  const rows = await sql<{ league: string; name: string }[]>`SELECT league, name FROM teams ORDER BY league, name`;
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.league] ??= []).push(r.name);
  return out;
}

export type RequestResult = { id: string } | { error: string; status: number };

/** Queue a custom prediction. Returns the job id, or an error with the HTTP status to send. */
export async function requestCustom(userId: string, access: Access, league: string, home: string, away: string): Promise<RequestResult> {
  if (!access.features.includes("custom_predictions")) {
    return { error: "Custom predictions are part of the Premium plan.", status: 403 };
  }
  if (access.leagues && !access.leagues.includes(league)) {
    return { error: "This league isn't in your plan.", status: 403 };
  }
  if (!home || !away || home === away) return { error: "Pick two different teams.", status: 400 };

  // Only teams the model knows (both must be in that league's list).
  const [{ known }] = await sql`
    SELECT count(*)::int AS known FROM teams WHERE league = ${league} AND name IN (${home}, ${away})`;
  if (known !== 2) return { error: "Pick both teams from the list for that league.", status: 400 };

  const [{ today }] = await sql`
    SELECT count(*)::int AS today FROM jobs WHERE user_id = ${userId} AND created_at > now() - interval '1 day'`;
  if (today >= MAX_PER_DAY) {
    return { error: `You can run ${MAX_PER_DAY} custom predictions a day. Please try again tomorrow.`, status: 429 };
  }

  const [job] = await sql`
    INSERT INTO jobs (user_id, league, home, away) VALUES (${userId}, ${league}, ${home}, ${away}) RETURNING id::text`;
  return { id: job.id };
}

export type JobView =
  | { status: "queued" | "running"; league: string; home: string; away: string }
  | { status: "failed"; league: string; home: string; away: string; error: string }
  | { status: "done"; league: string; home: string; away: string; detail: MatchDetail };

/** One of THIS user's jobs (another user's job id returns null, like a missing one). */
export async function getCustomJob(userId: string, jobId: string, access: Access): Promise<JobView | null> {
  if (!/^\d{1,18}$/.test(jobId)) return null;
  const [job] = await sql`
    SELECT league, home, away, status, result, error FROM jobs WHERE id = ${jobId} AND user_id = ${userId}`;
  if (!job) return null;
  const head = { league: job.league, home: job.home, away: job.away };
  if (job.status === "done") return { status: "done", ...head, detail: await customDetail(head, job.result, access) };
  if (job.status === "failed") return { status: "failed", ...head, error: job.error ?? "The prediction failed." };
  return { status: job.status, ...head };
}
