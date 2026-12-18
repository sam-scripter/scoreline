// GET /api/fixtures/<id>: the match page data for one fixture, with the user's plan applied.
import { apiUser, json } from "@/lib/api";
import { getFixtureDetail } from "@/lib/predictions";

export async function GET(_req: Request, ctx: RouteContext<"/api/fixtures/[id]">) {
  const who = await apiUser();
  if (who instanceof Response) return who;
  const { id } = await ctx.params;
  const detail = await getFixtureDetail(id, who.access);
  return detail ? json(detail) : json({ error: "No such match." }, 404);
}
