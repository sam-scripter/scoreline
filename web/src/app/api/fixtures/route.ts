// GET /api/fixtures[?league=Premier League]
// This week's fixtures with the user's plan applied, the featured picks and the league list.
import { apiUser, json } from "@/lib/api";
import { listFixtures } from "@/lib/predictions";

export async function GET(req: Request) {
  const who = await apiUser();
  if (who instanceof Response) return who;
  const league = new URL(req.url).searchParams.get("league") ?? undefined;
  return json(await listFixtures(who.access, league || undefined));
}
