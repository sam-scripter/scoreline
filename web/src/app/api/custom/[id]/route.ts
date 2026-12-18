// GET /api/custom/<id>: status of one of your custom predictions, with the full result when done.
import { apiUser, json } from "@/lib/api";
import { getCustomJob } from "@/lib/custom";

export async function GET(_req: Request, ctx: RouteContext<"/api/custom/[id]">) {
  const who = await apiUser();
  if (who instanceof Response) return who;
  const { id } = await ctx.params;
  const job = await getCustomJob(who.user.id, id, who.access);
  return job ? json(job) : json({ error: "No such prediction." }, 404);
}
