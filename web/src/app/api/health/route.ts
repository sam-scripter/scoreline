// GET /api/health: reports that the web app is running.
// Called by Docker's healthcheck, by deploy.sh after every deploy,
// and by the external uptime monitor. Keep it cheap and never return secrets.
import { NextResponse } from "next/server";

// Run on every request. Without this, Next.js could cache the response
// at build time, and a dead server would keep "looking" healthy.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "web",
    // Which git commit is live. deploy.sh will set APP_VERSION; locally it's "dev".
    version: process.env.APP_VERSION ?? "dev",
    time: new Date().toISOString(),
  });
}