// GET /api/teams: every league and its current teams (for the custom-prediction form).
import { apiUser, json } from "@/lib/api";
import { listTeams } from "@/lib/custom";

export async function GET() {
  const who = await apiUser();
  if (who instanceof Response) return who;
  return json(await listTeams());
}
