// POST /api/custom  {"league": "...", "home": "...", "away": "..."}
// Queue a custom prediction (Premium). Answers {"id": "..."}; then poll GET /api/custom/<id>.
import { apiUser, json, sameOrigin } from "@/lib/api";
import { requestCustom } from "@/lib/custom";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Bad origin." }, 403);
  const who = await apiUser();
  if (who instanceof Response) return who;

  const body = await req.json().catch(() => null); // bad JSON -> null -> 400 below
  const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");
  if (!body || typeof body !== "object") return json({ error: "Send league, home and away." }, 400);

  const result = await requestCustom(who.user.id, who.access, str(body.league), str(body.home), str(body.away));
  return "id" in result ? json(result, 202) : json({ error: result.error }, result.status);
}
