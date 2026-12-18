// /predict: run the model on any two teams (Premium). Requires login.
import type { Metadata } from "next";
import Link from "next/link";
import { getAccess } from "@/lib/access";
import { listTeams } from "@/lib/custom";
import { requireUser } from "@/lib/session";
import { Disclaimer, btn } from "@/components/bits";
import { AppHeader, Frame } from "@/components/headers";
import { PredictForm } from "@/components/predict-form";

export const metadata: Metadata = { title: "Predict a match" };

export default async function PredictPage() {
  const user = await requireUser("/predict");
  const access = await getAccess(user.id);
  const allowed = access.features.includes("custom_predictions");

  // Only the leagues in the user's plan go into the form.
  const teams = allowed ? await listTeams() : {};
  if (access.leagues) for (const l of Object.keys(teams)) if (!access.leagues.includes(l)) delete teams[l];

  return (
    <Frame tabs>
      <AppHeader user={user} access={access} active="predict" />
      <main className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5 px-1 pt-2">
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Predict any match</h1>
          <p className="text-muted">Pick two teams from the same league and the model runs on them now, with every market your plan includes.</p>
        </div>
        {allowed ? (
          <PredictForm teams={teams} />
        ) : (
          <section className="glass flex flex-col items-start gap-3 rounded-3xl p-6">
            <h2 className="text-lg font-semibold">Custom predictions are part of Premium</h2>
            <p className="text-muted">Premium runs the model on any fixture you choose, not just this week&apos;s matches.</p>
            <Link href="/pricing" className={btn}>See plans</Link>
          </section>
        )}
        <Disclaimer />
      </main>
    </Frame>
  );
}
